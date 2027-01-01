/**
 * Drive the analysis sandbox (DESIGN.md section 2.1): a fresh VM with no
 * network, the normalized repack of the verified archive, and
 * /opt/cr/bin/cr-analyze.sh running Semgrep, GuardDog and YARA. The VM never
 * runs repo code, so the detonation cannot tamper with these results. Killed in
 * `finally` like every other session.
 */

import { parseCrYara, parseGuardDog, parseSemgrep } from "../static/scanners";
import type { StaticFinding } from "../types";
import { packFiles } from "./pack";
import { bootSandbox, runOnBooted, type BootedSandbox, type KillHooks, type SandboxProvider, type SandboxSession } from "./provider";

export const ANALYZE_SCRIPT = "/opt/cr/bin/cr-analyze.sh";

export type AnalysisTool = "semgrep" | "guarddog-npm" | "guarddog-pypi" | "yara";

export interface AnalysisInput {
  runId: string;
  files: Map<string, Uint8Array>;
  /** The whole repo was fetched into this VM by vmfetch.ts; nothing is uploaded. */
  prefetched?: boolean;
  ecosystems: Array<"npm" | "python">;
  sandboxTimeoutMs: number;
  commandTimeoutMs: number;
}

export interface AnalysisResult {
  findings: StaticFinding[];
  errors: string[];
  /** True when every expected tool exited 0 and its output parsed. */
  complete: boolean;
  tools: Partial<Record<AnalysisTool, { exit: number; ms: number; parsed: boolean }>>;
  sandboxId: string;
}

export interface AnalysisHooks extends KillHooks {
  onLine?: (tool: "semgrep" | "guarddog" | "yara", stream: "stdout" | "stderr", text: string) => void;
}

const dec = new TextDecoder();

async function readText(s: SandboxSession, path: string): Promise<string | null> {
  try {
    return dec.decode(await s.readFile(path));
  } catch {
    return null;
  }
}

export function expectedTools(ecosystems: Array<"npm" | "python">): AnalysisTool[] {
  const tools: AnalysisTool[] = ["semgrep", "yara"];
  if (ecosystems.includes("npm")) tools.push("guarddog-npm");
  if (ecosystems.includes("python")) tools.push("guarddog-pypi");
  return tools;
}

const PARSERS: Record<AnalysisTool, (text: string) => { findings: StaticFinding[]; errors: string[] }> = {
  semgrep: (t) => parseSemgrep(t),
  yara: (t) => parseCrYara(t),
  "guarddog-npm": (t) => parseGuardDog(t),
  "guarddog-pypi": (t) => parseGuardDog(t),
};

/** Boot the analysis VM (no egress at all) ahead of the archive; see `runAnalysisOn`. */
export function bootAnalysis(provider: SandboxProvider, opts: { runId: string; sandboxTimeoutMs: number }, hooks: KillHooks = {}): BootedSandbox {
  return bootSandbox(provider, { purpose: "analyze", runId: opts.runId, timeoutMs: opts.sandboxTimeoutMs, network: "none" }, hooks);
}

export async function runAnalysis(provider: SandboxProvider, input: AnalysisInput, hooks: AnalysisHooks = {}): Promise<AnalysisResult> {
  return runAnalysisOn(bootAnalysis(provider, input, hooks), input, hooks);
}

/** Run the scanners on a booted analysis VM; the VM is released (killed) in `finally`. */
export async function runAnalysisOn(vm: BootedSandbox, input: AnalysisInput, hooks: Pick<AnalysisHooks, "onLine"> = {}): Promise<AnalysisResult> {
  return runOnBooted(vm, (s) => analyzeOnSession(s, input, hooks));
}

/**
 * The harness command, in an empty network namespace. The scanners need no network, and the VM drops every packet, so a
 * tool that tries one waits for an answer that never comes: GuardDog refreshes its popular-package lists once they are
 * 30 days old, with no time limit, and was killed with no output in every scan after that. With no interface at all the
 * attempt fails at once and the tool carries on with the lists it has. Where a namespace cannot be made, the harness
 * runs as it is.
 */
export function analyzeCommand(dirs: { srcDir?: string; outDir?: string } = {}, script = ANALYZE_SCRIPT): string {
  const env = `${dirs.outDir ? `CR_ANALYZE_OUT='${dirs.outDir}' ` : ""}${dirs.srcDir ? `CR_ANALYZE_SRC='${dirs.srcDir}' ` : ""}`;
  return `${env}$(unshare --net true 2>/dev/null && echo unshare --net) bash ${script}`;
}

/**
 * The scanners on an open session, without killing it. In the one-VM scan
 * (vmfetch.ts) they run in the detonation VM before any repo code, on the tree
 * already extracted at `srcDir`, writing to `outDir`.
 */
export async function analyzeOnSession(
  s: SandboxSession,
  input: Pick<AnalysisInput, "ecosystems" | "commandTimeoutMs"> & Partial<Pick<AnalysisInput, "files" | "prefetched">> & { srcDir?: string; outDir?: string },
  hooks: Pick<AnalysisHooks, "onLine"> = {},
): Promise<AnalysisResult> {
  {
    const out = input.outDir ?? "/root/out";
    const toolTimeoutS = Math.max(4, Math.floor(input.commandTimeoutMs / 1000) - 2);
    await Promise.all([
      // A VM-fetched repo is already in the VM (whole repo, vmfetch.ts).
      ...(input.prefetched || input.srcDir || !input.files ? [] : [s.writeFile("/root/in/src.tgz", packFiles(input.files))]),
      s.writeFile("/root/in/analyze.json", JSON.stringify({ ecosystems: input.ecosystems, tool_timeout_s: toolTimeoutS })),
    ]);
    const run = await s.run(analyzeCommand(input), { timeoutMs: input.commandTimeoutMs });
    const errors: string[] = [];
    if (run.exitCode !== 0) errors.push(`cr-analyze.sh exited ${run.exitCode}: ${run.stderr.slice(-400)}`);
    // Every output file in one parallel round of reads (each read is a round trip to the VM).
    const wanted = expectedTools(input.ecosystems);
    const [statusText, outputs] = await Promise.all([
      readText(s, `${out}/status.json`),
      Promise.all(wanted.map((tool) => Promise.all([readText(s, `${out}/${tool}.json`), readText(s, `${out}/${tool}.err`)]))),
    ]);
    let status: Record<string, { exit?: number; ms?: number }> = {};
    if (statusText) {
      try {
        status = JSON.parse(statusText) as typeof status;
      } catch {
        errors.push("status.json is not valid JSON");
      }
    }
    const findings: StaticFinding[] = [];
    const tools: AnalysisResult["tools"] = {};
    let complete = run.exitCode === 0;
    for (const [i, tool] of wanted.entries()) {
      const st = status[tool];
      const exit = typeof st?.exit === "number" ? st.exit : -1;
      const ms = typeof st?.ms === "number" ? st.ms : 0;
      const [text, errText] = outputs[i]!;
      const family = tool.startsWith("guarddog") ? "guarddog" : (tool as "semgrep" | "yara");
      if (errText && errText.trim()) hooks.onLine?.(family, "stderr", errText.slice(-4000));
      let parsed = false;
      if (text !== null && text.trim()) {
        try {
          const p = PARSERS[tool](text);
          findings.push(...p.findings);
          errors.push(...p.errors.map((e) => `${tool}: ${e}`));
          parsed = true;
          hooks.onLine?.(family, "stdout", `${tool}: ${p.findings.length} finding(s)`);
        } catch (err) {
          errors.push(`${tool}: ${(err as Error).message}`);
        }
      } else {
        errors.push(`${tool}: no output`);
      }
      // Semgrep exits 0 with findings; a non-zero exit or an unparsed output is incomplete coverage.
      if (exit !== 0 || !parsed) complete = false;
      tools[tool] = { exit, ms, parsed };
    }
    return { findings, errors, complete, tools, sandboxId: s.id };
  }
}

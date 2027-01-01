/**
 * Node crash and diagnostic files must never be in this public repository: a diagnostic report holds every
 * environment variable, home folder paths and network addresses of the machine that wrote it. They are caught by
 * name and, whatever they are called, by the report's own structure. Only file names are ever printed.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const skip = !existsSync(path.join(root, ".git"));
const NAME = /(^|\/)(report\.\d{8}\.\d{6}\..*\.json|core\.\d+|[^/]+\.(heapsnapshot|heapprofile|cpuprofile))$/i;

function isCrashFile(file: string, text = ""): boolean {
  if (NAME.test(file)) return true;
  return /"reportVersion"\s*:/.test(text) && /"(javascriptStack|nativeStack)"\s*:/.test(text) && /"(environmentVariables|networkInterfaces)"\s*:/.test(text);
}

test("the check knows a crash file by its name and by its contents", () => {
  const report = JSON.stringify({ header: { reportVersion: 3, networkInterfaces: [] }, javascriptStack: {}, environmentVariables: {} });
  assert.equal(isCrashFile("report.20260101.101010.123.0.001.json"), true);
  assert.equal(isCrashFile("docs/core.4242"), true);
  assert.equal(isCrashFile("docs/heap.heapsnapshot"), true);
  assert.equal(isCrashFile("renamed.json", report), true);
  assert.equal(isCrashFile("package.json", '{"name":"x"}'), false);
  assert.equal(isCrashFile("lib/report-row.ts"), false);
});

test("no tracked file is a Node crash file", { skip }, () => {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter((f) => f && existsSync(path.join(root, f)));
  assert.ok(files.length > 100);
  const found = files.filter((f) => isCrashFile(f, /\.(json|txt|log)$/i.test(f) ? readFileSync(path.join(root, f), "utf8") : ""));
  assert.deepEqual(found, []);
});

test("git ignores crash files, so `git add -A` leaves them out", { skip }, () => {
  for (const f of ["report.20260101.101010.123.0.001.json", "cli/report.20260101.101010.123.0.001.json", "core.4242", "x.heapsnapshot", "x.cpuprofile"]) {
    assert.equal(spawnSync("git", ["check-ignore", "-q", "--no-index", f], { cwd: root }).status, 0, f);
  }
  assert.equal(spawnSync("git", ["check-ignore", "-q", "--no-index", "lib/report-row.ts"], { cwd: root }).status, 1);
});

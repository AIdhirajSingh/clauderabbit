/**
 * A `/mcp` tool call answers in one JSON response, so it has to answer before Vercel stops the function
 * (`maxDuration` 300 s in route.ts). A scan ends itself at 280 s (lib/engine/config.ts scanMs), but a request that
 * joined another request's scan may wait 295 s, and the time before the scan starts counts too.
 */
export const ANSWER_BY_MS = 290_000;

/** `work`'s result, or `late()` when `work` has not settled by `deadline` (epoch ms). `work` itself is not cancelled. */
export async function answerBy<T>(work: Promise<T>, deadline: number, late: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(late()), Math.max(0, deadline - Date.now()));
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

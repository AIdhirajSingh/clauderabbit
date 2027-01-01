import assert from "node:assert/strict";
import { test } from "node:test";
import { ANSWER_BY_MS, answerBy } from "./answer-by.ts";
import { maxDuration } from "./route.ts";

test("a scan that never settles still gets an answer at the deadline", async () => {
  const r = await answerBy(new Promise<string>(() => {}), Date.now() + 30, () => "late");
  assert.equal(r, "late");
});

test("a scan that finishes in time returns its own result, and its failure is passed on", async () => {
  assert.equal(await answerBy(Promise.resolve("done"), Date.now() + 5_000, () => "late"), "done");
  await assert.rejects(answerBy(Promise.reject(new Error("boom")), Date.now() + 5_000, () => "late"), /boom/);
});

test("the answer deadline is inside the function's own limit", () => {
  assert.ok(ANSWER_BY_MS <= maxDuration * 1000 - 5_000);
});

import test from "node:test";
import assert from "node:assert/strict";
import { estimate, plan, evaluate } from "./placement.mjs";
import { example, presets } from "./scenarios.mjs";

function run(options) {
  const { job, workers } = example(options);
  return plan(job, workers);
}

test("two transfer directions, one RTT, and queued local work", () => {
  const { routes, choices } = run();
  assert.deepEqual(routes[1].parts, { rtt: 24, upload: 80, queue: 0, cold: 0, compute: 24, download: 10 });
  assert.deepEqual(routes.map(r => r.totalMs), [262, 138]);
  assert.deepEqual(choices, { nearest: "near", fastest: "far", aware: "far" });
});

test("1 decimal MB at 8 Mbps takes one second, return bandwidth is independent", () => {
  const { parts } = run({ request: 1, up: 8, down: 16 }).routes[1];
  assert.equal(parts.upload, 1000);
  assert.equal(parts.download, 250);
});

test("the fastest GPU loses on a slow upload, slow return path, or cold start", () => {
  for (const options of [presets.slow, { down: 20 }, presets.cold]) {
    assert.equal(run(options).choices.fastest, "far");
    assert.equal(run(options).choices.aware, "near");
  }
});

test("ties preserve input order, 1 ms more queue flips placement", () => {
  assert.equal(run({ queue: 56 }).choices.aware, "near");
  assert.equal(run({ queue: 57 }).choices.aware, "far");
});

test("all policies enforce trust and VRAM before optimizing, including equality", () => {
  for (const options of [{ trusted: false }, { capacity: 9 }]) {
    assert.deepEqual(Object.values(run(options).choices), ["near", "near", "near"]);
  }
  assert.equal(run({ capacity: 10 }).choices.aware, "far");
  assert.deepEqual(run({ capacity: 9, trusted: false }).routes[1].blockers, ["untrusted", "vram"]);
});

test("no eligible workers means no dispatch or fake zero-time result", () => {
  for (const decision of [run(presets.blocked), plan(example().job, [])]) {
    for (const row of evaluate(decision)) {
      assert.equal(row.id, null);
      assert.equal(row.completionMs, null);
      assert.equal(row.regretMs, null);
    }
  }
});

test("stale queue counterexample: regret reverses without changing the prediction", () => {
  const decision = run();
  assert.deepEqual(evaluate(decision).map(r => r.regretMs), [124, 0, 0]);
  assert.deepEqual(evaluate(decision, { far: 250 }).map(r => r.regretMs), [0, 126, 126]);
  assert.equal(decision.choices.aware, "far");
  assert.equal(decision.routes[1].totalMs, 138);
});

test("reject invalid bandwidth, negative times and duplicate IDs", () => {
  const { job, workers } = example();
  for (const bad of [{ upMbps: 0 }, { downMbps: NaN }, { coldMs: -1 }, { queueMs: Infinity }]) {
    assert.throws(() => estimate(job, { ...workers[0], ...bad }), RangeError);
  }
  assert.throws(() => plan(job, [workers[0], workers[0]]), TypeError);
});

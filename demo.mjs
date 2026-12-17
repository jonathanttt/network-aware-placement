import { plan, evaluate } from "./placement.mjs";
import { example, presets } from "./scenarios.mjs";

console.log("Synthetic whole-request placement. All times in ms.");
for (const [name, settings] of Object.entries(presets)) {
  const { job, workers } = example(settings);
  const decision = plan(job, workers);
  console.log("\n%s | extra remote queue after selection: %d", name, settings.surprise ?? 0);
  console.table(decision.routes.map(({ id, parts, totalMs, blockers }) =>
    ({ id, ...parts, totalMs, blockers: blockers.join(", ") })));
  console.table(evaluate(decision, { far: settings.surprise ?? 0 }));
}

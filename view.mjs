import { plan, evaluate } from "./placement.mjs";
import { example, presets } from "./scenarios.mjs";
import { connectHostInput } from "./host.mjs";
import { mount } from "./walk.mjs";

const lab = document.querySelector("#lab");
const node = id => lab.querySelector("#np-" + id);
let report = null;
const names = { near: "近端", far: "遠端" };
const policies = { nearest: "最低 RTT", fastest: "最快 GPU", aware: "完整延遲" };
const parts = [
  ["rtt", "RTT", "#839aaf"], ["upload", "上傳", "var(--blue)"], ["queue", "排隊", "var(--orange)"],
  ["cold", "冷啟動", "#d28cd2"], ["compute", "運算", "var(--green)"], ["download", "回傳", "#92d6fa"],
];
const sliders = [
  ["queue", "近端排隊", 0, 500, 1, "ms"],
  ["request", "請求大小", 0.5, 10, 0.5, "MB"],
  ["up", "遠端上傳", 8, 800, 1, "Mbps"],
  ["down", "遠端回傳", 8, 800, 1, "Mbps"],
  ["required", "工作需求", 4, 24, 1, "GiB"],
  ["capacity", "遠端可用 VRAM", 4, 24, 1, "GiB"],
  ["surprise", "決策後遠端新增排隊", 0, 500, 1, "ms"],
];
const fmt = ms => ms === null ? "—" : Number(ms.toFixed(2)) + " ms";
lab.innerHTML = `
<style>
#lab .np-bars{display:flex;height:34px;overflow:hidden;border-radius:8px;background:var(--soft);margin-top:8px}
#lab .np-line{display:grid;grid-template-columns:1.25fr 1fr 1fr;gap:6px;padding:6px 0;font-size:14px;text-align:right}
#lab .np-line>*:first-child{text-align:left}
#lab .np-line i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:7px}
#lab .np-results .np-line{grid-template-columns:1.2fr .7fr 1fr 1fr;padding:10px 0;border-top:1px solid var(--line)}
#lab .np-results .np-line:last-child,#np-choice{font-weight:650;color:var(--green)}
#lab .np-heading:has(#np-total:empty) #np-choice{color:var(--orange)}
#lab .np-summary{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
#lab .np-heading{padding-bottom:12px;border-bottom:1px solid var(--line)}
#lab .np-heading .metric{font-size:30px}
#lab .np-controls{gap:12px}
#lab .np-controls label{display:block}
#lab .np-controls select{margin-top:6px}
#lab .np-controls input[type=range]{margin:5px 0 0}
#lab .np-stop{color:var(--orange);font-size:14px;background:var(--soft);padding:7px 10px;border-radius:8px;margin-top:8px}
#lab .np-warn{background:#34261f;color:var(--orange)}
@media(max-width:520px){#lab .np-line{font-size:12px;gap:3px}#lab .np-results .np-line{grid-template-columns:1fr .65fr 1.2fr 1.2fr}}
</style>
<div class="workspace">
  <div class="stack">
    <section class="panel stack">
      <div class="row np-heading">
        <div><div class="eyebrow">單次請求 · 預測完成時間</div><h2>整個工作交給哪一台？</h2></div>
        <div class="np-summary"><span class="metric" id="np-choice"></span><strong id="np-total"></strong></div>
      </div>
      <div id="np-bars" class="stack"></div>
      <div id="np-parts"></div>
      <div id="np-explain" class="tip" aria-live="polite"></div>
    </section>
    <section class="panel stack">
      <div class="row"><h2>決策後回放</h2><span class="muted">合成情境 · 非實測</span></div>
      <div id="np-results" class="np-results"></div>
      <p id="np-replay" class="tip"></p>
      <p class="muted">三種策略都先檢查授權與 VRAM。同分優先近端。多等時間是與事後最佳可用節點的差距。</p>
    </section>
    <p class="muted">每次只選一台 GPU，不拆模型。兩端回傳皆為 0.5 MB，近端雙向 1,000 Mbps。串行估算一次 RTT、傳輸、排隊、冷啟動與運算，不含連線建立。</p>
  </div>
  <aside class="panel stack np-controls">
    <label>情境
      <select id="np-preset">
        <option value="busy">近端忙碌，遠端閒置</option>
        <option value="slow">上傳受限</option>
        <option value="cold">遠端冷啟動</option>
        <option value="stale">反例 · 遠端排隊突增</option>
        <option value="blocked">沒有可用節點</option>
        <option value="custom" disabled>自訂參數</option>
      </select>
    </label>
    ${sliders.slice(0, 6).map(slider).join("")}
    <label><input id="np-trusted" type="checkbox">遠端已授權</label>
    <label><input id="np-cold" type="checkbox">遠端冷啟動 +300 ms</label>
    <hr style="border:0;border-top:1px solid var(--line);width:100%;margin:3px 0">
    <div class="eyebrow">回放限定 · 選路時未知</div>
    ${slider(sliders[6])}
    <button type="button" id="np-counter">看反例 · 排隊突增</button>
    <button type="button" id="np-reset">重設條件</button>
  </aside>
</div>
<section class="panel stack" style="margin-top:16px;grid-template-columns:minmax(0,1fr)">
  <div class="row"><h3>代入遠端 GPU 的顯存快照</h3><a href="https://jonathanttt.github.io/compute-lab-integration/">整合實驗 ↗</a></div>
  <p class="muted">選擇遠端的 preflight.mjs 報告。扣除 2 GiB 保留空間後，以剩餘整數 GiB 限制選機。遠端授權、傳輸速率與排隊仍是模擬條件。檔案只在本機讀取。</p>
  <div class="row"><input id="np-host" type="file" accept=".json" aria-label="遠端主機 JSON" style="max-width:100%;min-width:0"><button id="np-clear">移除快照</button></div>
  <div id="np-report" aria-live="polite" class="muted" style="overflow-wrap:anywhere"></div>
</section>`;

const walkthrough = mount(loadPreset);

function slider([key, label, min, max, step]) {
  return `<label><span class="row">${label}<output id="np-${key}-val" for="np-${key}"></output></span>
    <input type="range" id="np-${key}" min="${min}" max="${max}" step="${step}"></label>`;
}

function loadPreset(key) {
  const options = presets[key];
  const { workers: [near, far], job } = example(options);
  node("preset").value = key;
  const data = { queue: near.queueMs, request: job.requestMB, up: far.upMbps, down: far.downMbps,
    capacity: far.capacityGiB, required: job.requiredGiB, surprise: options.surprise ?? 0 };
  for (const [id] of sliders) node(id).value = data[id];
  node("cold").checked = far.coldMs > 0;
  node("trusted").checked = far.trusted;
  render();
}

function render() {
  const input = { trusted: node("trusted").checked, cold: node("cold").checked };
  for (const [id, , , , , unit] of sliders) {
    input[id] = node(id).valueAsNumber;
    node(id + "-val").textContent = input[id] + " " + unit;
  }
  node("capacity").disabled = report !== null;
  node("clear").disabled = report === null;
  node("report").textContent = !report ? "目前採用模擬容量。"
    : !report.ok ? "遠端停用 · " + report.issue
    : report.capturedAt + " · 可用 " + report.freeMiB + " MiB · 已套用 " + report.usableGiB + " GiB。";
  if (report) {
    input.capacity = report.usableGiB;
    node("capacity-val").textContent = input.capacity + " GiB（快照）";
  }
  node("capacity").style.display = report ? "none" : "";
  const { job, workers } = example(input);
  const decision = plan(job, workers);
  const { routes, choices } = decision;
  const chosen = routes.find(r => r.id === choices.aware);
  const scale = Math.max(1, ...routes.map(r => r.totalMs ?? 0));
  node("choice").textContent = chosen ? names[chosen.id] : "拒絕派送";
  node("total").textContent = chosen ? fmt(chosen.totalMs) : "";
  node("bars").innerHTML = routes.map(({ id, blockers, parts: values, totalMs }, i) => {
    const reasons = blockers.map(x => x === "untrusted" ? "未授權" : "VRAM 不足");
    if (id === "far" && report && !report.ok) reasons.splice(0, reasons.length, "快照未通過檢查");
    const bar = values
      ? `<div class="np-bars" aria-hidden="true">${parts.map(([key, title, color]) =>
          `<span style="width:${100 * values[key] / scale}%;background:${color}" title="${title} ${fmt(values[key])}"></span>`
        ).join("")}</div>`
      : `<div class="np-stop">不可用 · ${reasons.join("、")}</div>`;
    return `<div><div class="row"><strong>${names[id]} GPU</strong><span class="muted">可用 ${workers[i].capacityGiB} GiB</span>
      <strong>${fmt(totalMs)}</strong></div>${bar}</div>`;
  }).join("");
  node("parts").innerHTML = '<div class="np-line muted"><span>預測拆解</span><span>近端</span><span>遠端</span></div>' +
    parts.map(([key, title, color]) => `<div class="np-line"><span><i style="background:${color}"></i>${title}</span>
      ${routes.map(r => `<span>${fmt(r.parts?.[key] ?? null)}</span>`).join("")}</div>`).join("");
  const diff = routes.every(r => r.parts) ? Math.abs(routes[0].totalMs - routes[1].totalMs) : null;
  node("explain").textContent = !chosen ? "沒有同時符合授權與記憶體要求的候選節點。"
    : diff === null ? "只有" + names[chosen.id] + "符合要求，所有策略都選它。"
    : diff === 0 ? "預測完成時間相同，依候選順序選近端。"
    : names[chosen.id] + "預計快 " + fmt(diff) + "。" +
      (chosen.id === "far" ? "省下的排隊與運算時間足以抵銷較長的網路時間。" : "遠端 GPU 運算較快，但傳輸與啟動成本吃掉了優勢。");

  const results = evaluate(decision, { far: input.surprise });
  node("results").innerHTML = '<div class="np-line muted"><span>策略</span><span>選擇</span><span>完成時間</span><span>多等時間</span></div>' +
    results.map(r => `<div class="np-line"><span>${policies[r.policy]}</span><span>${names[r.id] ?? "拒絕"}</span>
      <span>${fmt(r.completionMs)}</span><span>${fmt(r.regretMs)}</span></div>`).join("");
  const { regretMs } = results.find(r => r.policy === "aware");
  node("replay").classList.toggle("np-warn", regretMs > 0);
  node("replay").textContent = !chosen ? "沒有送出請求，無法計算完成時間。"
    : regretMs > 0 ? "決策後遠端排隊增加 " + fmt(input.surprise) + "。預測選了遠端，結果比近端多等 " + fmt(regretMs) + "。"
    : input.surprise ? "遠端新增的排隊時間只影響回放。本次完整延遲策略仍達到最短完成時間。"
    : "目前回放沿用預測值。試試「排隊突增」，看看舊資料如何讓選路失準。";
  walkthrough({ active: node("preset").value, report, job, workers, decision, results, surprise: input.surprise });
}

node("preset").addEventListener("change", e => loadPreset(e.target.value));
for (const el of lab.querySelectorAll("input:not([type=file])")) el.addEventListener("input", () => {
  node("preset").value = "custom";
  render();
});
node("reset").addEventListener("click", () => loadPreset("busy"));
node("counter").addEventListener("click", () => loadPreset("stale"));
connectHostInput(node("host"), node("clear"), value => { report = value; render(); });
loadPreset("busy");

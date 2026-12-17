import { teach } from "./teach.mjs";

const css = `
.npw{display:grid;gap:13px;min-width:0;color:#ecf9f9;font-size:13px}
.npw .npw-host{display:grid;gap:6px}
.npw .npw-head,.npw .npw-key{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.npw .npw-head b{font-size:15px}
.npw .npw-head strong{font-size:16px;color:#a5f4db}
.npw .npw-head small{font:inherit;color:#c5dfe3}
.npw .npw-desc,.npw .npw-key{color:#c0dce0}
.npw .npw-desc{min-height:1.5em}
.npw .npw-key{font-size:12px;gap:5px}
.npw .npw-key i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:5px}
.npw .npw-track{position:relative;height:18px;border-radius:5px;background:#ffffff10;display:flex;overflow:hidden}
.npw .npw-track span{height:100%;transform-origin:left;transform:scaleX(0)}
.npw .npw-track i{position:absolute;display:block;width:3px;height:100%;top:0;background:white;box-shadow:0 0 7px #ffffffab}
.npw .npw-track .npw-limit{width:2px;box-shadow:none}
.npw .npw-stop{color:#ffc591;display:flex;align-items:center;border-left:3px solid;padding-left:8px}
.npw .npw-bad .npw-head strong{color:#ffc591}
@media(max-width:480px){.npw{font-size:12px}.npw .npw-head strong,.npw .npw-head b{font-size:14px}.npw .npw-key{font-size:11px}.npw .npw-key i{margin-right:3px}}
`;

const scenes = {
  busy: ["近端排長隊", "近端的網路比較快，卻得排隊 180 ms。把整個請求交給較遠的 GPU，會更早拿到回答嗎？"],
  slow: ["上傳受限", "仍要送 2 MB，但通往遠端的上傳速度從 200 降到 40 Mbps。看哪一段時間變長。"],
  cold: ["遠端還沒就緒", "遠端要先花 300 ms 啟動模型，近端已經準備好。算得快的 GPU 還有優勢嗎？"],
  stale: ["選完才塞車", "先用目前的排隊時間選一台。選好後，遠端突然多了一批工作，原來的選擇還划算嗎？"],
  blocked: ["兩台都不能用", "工作需要 14 GiB。近端只有 12 GiB，遠端沒授權。看看系統會不會硬把工作送出去。"],
};
const names = { near: "近端", far: "遠端" };
const ms = x => Number(x.toFixed(2)) + " ms";
const colors = ["#8abafa", "#ffc489", "#68e3bc", "#cbb4ff"];
const labels = ["往返＋上傳","排隊＋啟動","運算","回傳"];

function blockers(route, report) {
  if (route.id === "far" && report && !report.ok) return "快照未通過";
  return route.blockers.map(x => x === "untrusted" ? "未授權" : "顯存不足").join("、");
}
function tickBars(root, fraction) {
  const p = Math.min(1, fraction * 1.3);
  const tracks = [...root.querySelectorAll(".npw-track")];
  // Common clock for both bars. The shorter segment finishes first.
  const span = Math.max(0, ...tracks.map(t => Number(t.dataset.length)));
  for(const track of tracks) {
    const pos = Number(track.dataset.begin) + Math.min(p * span, Number(track.dataset.length));
    for(const part of track.querySelectorAll("span")) {
      const ratio = Math.min(1, Math.max(0,(pos - Number(part.dataset.start)) / Number(part.dataset.width)));
      part.style.transform = "scaleX(" + ratio + ")";
    }
    const marker = track.querySelector(".npw-now");
    if (marker) marker.style.left = "min(calc(100% - 3px), " + Math.min(100,pos) + "%)";
  }
}

function track(parts, scale, before, threshold) {
  let end = 0;
  const bar = parts.map((value,i) => {
    if (!value) return "";
    const start = end, width = 100 * value / scale;
    end += width;
    return `<span data-start="${start}" data-width="${width}" style="width:${width}%;background:${colors[i]}"></span>`;
  }).join("");
  const begin = 100 * before / scale;
  return `<div class="npw-track" data-begin="${begin}" data-length="${end-begin}" aria-hidden="true">${bar}
    ${threshold ? `<i class="npw-limit" style="left:${100 * threshold / scale}%"></i>` : '<i class="npw-now"></i>'}
  </div>`;
}

function eligibility({job,workers,decision:{routes},report}, auth = true) {
  const scale = Math.max(job.requiredGiB, ...workers.map(w => w.capacityGiB))*1.1;
  return `<div class="npw">
    <div class="npw-key">白線代表需求量 · ${job.requiredGiB} GiB</div>
    ${workers.map((w,i) => {
      const reason = auth ? blockers(routes[i],report) :
        w.capacityGiB < job.requiredGiB ? "顯存不足" : "";
      const desc = auth ? (w.trusted ? "已授權" : "未授權") : "顯存檢查";
      return `<div class="npw-host ${reason ? "npw-bad":""}">
        <div class="npw-head"><b>${names[w.id]}</b><small>${w.capacityGiB} GiB · ${desc}</small><strong>${reason || "通過"}</strong></div>
        ${track([w.capacityGiB],scale,0,job.requiredGiB)}
      </div>`;
    }).join("")}
  </div>`;
}

// Only the final replay may add the surprise to a predicted queue.
// The displayed winner remains frozen at the pre-dispatch decision.
function race({decision:{routes,choices}, report, surprise}, phase) {
  const replay = phase === 4;
  const extra = r => replay && r.id === "far" ? surprise : 0;
  const scale = Math.max(1,...routes.map(r => r.parts ? r.totalMs + extra(r) : 0));
  const body = routes.map(r => {
    const who = names[r.id], p = r.parts;
    if (!p) return `<div class="npw-host"><b>${who}</b><div class="npw-stop">${blockers(r,report)}，不參與比較</div></div>`;
    const network = p.rtt + p.upload, waiting = p.queue + p.cold + extra(r);
    const parts = [network,waiting,p.compute,p.download];
    const values = parts.slice(0,phase >= 3 ? 4 : phase);
    const sum = phase >= 3 ? r.totalMs + extra(r) : values.reduce((acc,n) => acc+n, 0);
    const detail = [
      "", "往返 " + ms(p.rtt) + " ＋ 上傳 " + ms(p.upload),
      "排隊 " + ms(p.queue) + " ＋ 啟動 " + ms(p.cold),
      "運算 " + ms(p.compute) + " ＋ 回傳 " + ms(p.download),
      "原估 " + ms(r.totalMs) + (extra(r) ? " ＋ 多等 " + ms(extra(r)) : " · 排隊時間不變"),
    ][phase];
    const tag = phase >= 3 ? choices.aware === r.id ? "選用" : "對照" : "累計";
    const before = phase === 2 ? network : phase === 3 ? network + waiting : 0;
    return `<div class="npw-host">
      <div class="npw-head"><b>${who} · ${tag}</b><strong>${ms(sum)}</strong></div>
      ${track(values,scale,before)}
      <div class="npw-desc">${detail}</div>
    </div>`;
  }).join("");
  const key = routes.some(r => r.parts) ? labels.map((name,i)=>`<span><i style="background:${colors[i]}"></i>${name}</span>`).join("") :
    "沒有合格的 GPU，請求留在原地。";
  return `<div class="npw">${body}
    <div class="npw-key">${key}</div>
  </div>`;
}

export function placementSteps(data) {
  const {job,decision:{routes,choices},results,surprise} = data;
  const feasible = routes.filter(r => r.parts);
  const [a,b] = routes.map(r => r.parts);
  const step = (title,text,html) => ({title,text,html,tick:tickBars,duration:3400});
  if (!feasible.length) return [
    step("先看顯存", "整個工作需要 " + job.requiredGiB + " GiB，這次不拆模型。兩台的容量不能相加。",
      eligibility(data,false)),
    step("再看授權", "即使裝得下，也要確認主機允許使用，才會列入候選名單。", eligibility(data)),
    step("停止派送","兩台都沒通過完整檢查。沒有派送任何請求，也就沒有完成時間。",race(data,1)),
  ];
  const chosen = names[choices.aware];
  const only = feasible.length === 1;
  const check = only ? "只有" + chosen + "通過檢查。其餘主機排除，後面只估算這一台。" :
    "這個工作需要 " + job.requiredGiB + " GiB 顯存。兩台都裝得下，也都已授權。接下來只會挑一台。";
  const net = "預估送出 " + job.requestMB + " MB。藍色加總一次網路來回和上傳所需的時間。" +
    (only ? "" : "這一輪近端領先。");
  const wait = only ? "工作送到後，還要排隊等 GPU。模型還沒就緒時，再加啟動時間。" :
    b.cold ? "遠端沒人排隊，卻得先花 " + ms(b.cold) + " 啟動模型。橘色包含排隊和啟動。" :
    "橘色是等待時間。近端要排 " + ms(a.queue) + "，遠端可以直接算。";
  const diff = only ? 0 : Math.abs(routes[0].totalMs-routes[1].totalMs);
  const decision = only ? "加入運算和回傳時間。只有" + chosen + "可用，預估 " + ms(feasible[0].totalMs) + " 完成。" :
    diff === 0 ? "加入運算和回傳後兩台一樣快。同分先選近端。" :
    "再加上運算和回傳，" + chosen + "預計快 " + ms(diff) + "。只把工作交給" + chosen + "，另一台僅供對照。";
  const replay = results.find(r => r.policy === "aware");
  const after = replay.regretMs > 0 ? "選定遠端後，排隊突然多了 " + ms(surprise) +
    "。現在要等 " + ms(replay.completionMs) + "，比當初選近端多等 " + ms(replay.regretMs) + "。" :
    surprise && b ? "選定後，遠端多等 " + ms(surprise) + "。這次選" + chosen + "仍然最快或並列第一。" :
      "模擬條件維持不變，" + chosen + "需要 " + ms(replay.completionMs) +
      "。這是公式推估。" + (!only ? "試試「選完才塞車」，看結果會不會翻轉。" : "");
  return [
    step("誰能接工作？",check,eligibility(data)),
    step("送出請求",net,race(data,1)),
    step("等待 GPU",wait,race(data,2)),
    step("算完再回傳",decision,race(data,3)),
    step("選完後再驗證",after,race(data,4)),
  ];
}

export function mount(apply) {
  const player = teach({title:"哪台 GPU 先交回答案？",css});
  const cases = Object.entries(scenes).map(([id,[label]]) => ({id,label,select:()=>apply(id)}));
  return data => {
    const {active,report} = data;
    const intro = scenes[active]?.[1] ?? "你已調整條件。觀察哪個環節花最多時間，再看派出去後有沒有變化。";
    const imported = !report ? "" : report.ok ? " 遠端可用顯存套用快照的 " + report.usableGiB + " GiB。" :
      " 遠端快照未通過，停止使用遠端。";
    player.show({cases,active,intro:intro+imported,steps:placementSteps(data)});
  };
}

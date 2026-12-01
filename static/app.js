import { createCity } from "./scene.js";

const $ = (s) => document.querySelector(s);
const money = (v) => "$" + Math.round(v).toLocaleString("en-US");
const kmoney = (v) => (v >= 1000 ? `$${Math.round(v / 1000)}k` : money(v));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PARTS = [
  ["BasePay", "Base pay", "var(--base)"],
  ["OvertimePay", "Overtime", "var(--ot)"],
  ["OtherPay", "Other pay", "var(--other)"],
  ["Benefits", "Benefits*", "var(--ben)"],
];

let city = null;
try { city = createCity($("#bg")); } catch (err) { console.warn("WebGL unavailable", err); }

let meta = null;
let year = 2014;
let lastTitle = "";

function toast(html, ms = 4500) {
  const t = $("#toast");
  t.innerHTML = html;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), ms);
}

// ---------------- year selector ----------------
function renderYears(years) {
  $("#years").innerHTML = years.map((y) =>
    `<button type="button" role="radio" aria-checked="${y === year}" data-y="${y}">${y}</button>`).join("");
  $("#years").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    year = Number(b.dataset.y);
    renderYears(years);
    if (lastTitle) estimate(lastTitle);
  }));
}

// ---------------- autocomplete ----------------
const input = $("#job");
const list = $("#suggest");
let items = [], active = -1, searchTimer = null;

async function search(q) {
  const res = await fetch(`/api/jobs?q=${encodeURIComponent(q)}&limit=10`);
  items = res.ok ? await res.json() : [];
  active = -1;
  list.innerHTML = items.map((j, i) =>
    `<li role="option" data-i="${i}"><span>${esc(j.title)}</span><small>${kmoney(j.median)} · ${j.count.toLocaleString()} ppl</small></li>`).join("");
  list.classList.toggle("open", items.length > 0 && document.activeElement === input);
  list.querySelectorAll("li").forEach((li) => li.addEventListener("mousedown", (e) => {
    e.preventDefault();
    pick(items[Number(li.dataset.i)].title);
  }));
}
function highlight() {
  list.querySelectorAll("li").forEach((li, i) => li.setAttribute("aria-selected", i === active));
  list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
}
function pick(title) {
  input.value = title;
  list.classList.remove("open");
  estimate(title);
}
input.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => search(input.value), 120);
});
input.addEventListener("focus", () => search(input.value));
input.addEventListener("blur", () => setTimeout(() => list.classList.remove("open"), 120));
input.addEventListener("keydown", (e) => {
  if (!list.classList.contains("open")) return;
  if (e.key === "ArrowDown") { active = Math.min(items.length - 1, active + 1); highlight(); e.preventDefault(); }
  if (e.key === "ArrowUp") { active = Math.max(0, active - 1); highlight(); e.preventDefault(); }
  if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active].title); }
  if (e.key === "Escape") list.classList.remove("open");
});
$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = input.value.trim();
  if (v.length < 2) return toast("Type a job title first");
  list.classList.remove("open");
  estimate(v);
});

// ---------------- estimate ----------------
async function estimate(title) {
  try {
    const res = await fetch("/api/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_title: title, year }),
    });
    const data = await res.json();
    if (res.status === 404) {
      const s = (data.suggestions || []).slice(0, 3);
      toast(s.length
        ? `Unknown job title. Did you mean ${s.map((x) => `<button data-s="${esc(x)}">${esc(x)}</button>`).join(" / ")}?`
        : "Unknown job title - try another spelling.");
      document.querySelectorAll("#toast button").forEach((b) => b.addEventListener("click", () => pick(b.dataset.s)));
      return;
    }
    if (!res.ok) throw new Error(data.detail || res.statusText);
    lastTitle = data.job_title;
    render(data);
  } catch (err) {
    toast(`Something went wrong: ${esc(err.message)}`);
  }
}

function countUp(el, to) {
  const from = Number(el.dataset.v || 0), t0 = performance.now(), dur = 800;
  el.dataset.v = to;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(from + (to - from) * e).toLocaleString("en-US");
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function render(d) {
  const box = $("#result");
  const first = box.hidden;
  box.hidden = false;
  $("#rTitle").textContent = `${d.job_title} · ${d.year}`;
  countUp($("#rPay"), d.predicted_total_pay);
  $("#rSub").innerHTML = `Typical range <b>${money(d.range_p25)} – ${money(d.range_p75)}</b> · job median ${money(d.job_median)}`;
  const vs = $("#kVs");
  vs.textContent = `${d.vs_city_pct > 0 ? "+" : ""}${d.vs_city_pct.toFixed(0)}%`;
  vs.className = d.vs_city_pct >= 0 ? "up" : "down";
  $("#kPct").textContent = `${Math.round(d.city_percentile)}th`;
  $("#kN").textContent = d.employees.toLocaleString();

  // range bar (scale = 0 .. max(p90, city median, prediction) * 1.08)
  const hi = Math.max(d.p90, d.city_median, d.predicted_total_pay) * 1.08;
  const pct = (v) => `${(v / hi) * 100}%`;
  Object.assign($("#rWhisker").style, { left: pct(d.p10), width: `calc(${pct(d.p90)} - ${pct(d.p10)})` });
  Object.assign($("#rBox").style, { left: pct(d.range_p25), width: `calc(${pct(d.range_p75)} - ${pct(d.range_p25)})` });
  $("#rPred").style.left = pct(d.predicted_total_pay);
  $("#rCity").style.left = pct(d.city_median);
  const ticks = 5;
  $("#rScale").innerHTML = Array.from({ length: ticks + 1 }, (_, i) =>
    `<span style="left:${(i / ticks) * 100}%">${kmoney((hi * i) / ticks)}</span>`).join("");

  // breakdown
  const total = PARTS.reduce((s, [k]) => s + Math.max(0, d.breakdown[k] || 0), 0) || 1;
  $("#stack").innerHTML = PARTS.map(([k, , c]) =>
    `<div style="width:${(Math.max(0, d.breakdown[k] || 0) / total) * 100}%;background:${c}"></div>`).join("");
  $("#stackLegend").innerHTML = PARTS.map(([k, label, c]) =>
    `<li><i style="background:${c}"></i>${label}<b>${money(d.breakdown[k] || 0)}</b></li>`).join("") +
    `<li class="tiny" style="margin:4px 0 0">*Benefits were not published for 2011.</li>`;

  // yearly medians
  const ys = Object.entries(d.by_year);
  const max = Math.max(...ys.map(([, v]) => v)) || 1;
  $("#trend").innerHTML = ys.map(([y, v]) =>
    `<div class="col"><span class="v">${kmoney(v)}</span><div class="barv ${Number(y) === d.year ? "sel" : ""}" style="height:${Math.max(4, (v / max) * 100)}px"></div><span class="y">${y}</span></div>`).join("");

  $("#similar").innerHTML = d.similar_jobs.map((j) =>
    `<li data-t="${esc(j.title)}"><span>${esc(j.title)}</span><b>${money(j.median)}</b></li>`).join("");
  document.querySelectorAll("#similar li").forEach((li) => li.addEventListener("click", () => pick(li.dataset.t)));

  if (city) city.setSalary(d.predicted_total_pay / d.city_median);
  if (first) box.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------------- static panels ----------------
function bars(el, rows, { max, fmt, win } = {}) {
  const top = max ?? Math.max(...rows.map((r) => r.value));
  el.innerHTML = rows.map((r) =>
    `<div class="bar"><span class="lbl" title="${esc(r.label)}">${esc(r.label)}</span><span class="track"><span class="fill ${r.label === win ? "win" : ""}" style="width:${Math.max(2, (r.value / top) * 100)}%"></span></span><span class="val">${fmt(r.value)}</span></div>`).join("");
}

async function boot() {
  try {
    meta = await fetch("/api/meta").then((r) => r.json());
    $("#pills").innerHTML = [
      "Gradient Boosting",
      `Test R² ${meta.test_metrics.r2.toFixed(3)}`,
      `${meta.n_jobs.toLocaleString()} job titles`,
      `${(meta.n_rows / 1000).toFixed(0)}k records`,
    ].map((t) => `<span class="pill">${t}</span>`).join("");
    renderYears(meta.years);

    bars($("#scoreboard"), [
      { label: "PayScope model", value: meta.test_metrics.r2, mae: meta.test_metrics.mae },
      { label: "Baseline: job average", value: meta.baselines.job_mean.r2, mae: meta.baselines.job_mean.mae },
      { label: "Baseline: job median", value: meta.baselines.job_median.r2, mae: meta.baselines.job_median.mae },
    ], { max: 1, fmt: (v) => `R² ${v.toFixed(3)}`, win: "PayScope model" });
    $("#scoreboard").insertAdjacentHTML("beforeend",
      `<p class="tiny" style="margin-top:6px">Mean absolute error: <b>${money(meta.test_metrics.mae)}</b> (model) vs ${money(meta.baselines.job_mean.mae)} (job average).</p>`);
    bars($("#topJobs"), meta.top_paid_jobs.map((j) => ({ label: j.title, value: j.median })), { fmt: kmoney });
    document.querySelectorAll("#topJobs .bar").forEach((b, i) => {
      b.style.cursor = "pointer";
      b.addEventListener("click", () => pick(meta.top_paid_jobs[i].title));
    });

    const quick = ["Registered Nurse", "Firefighter", "Police Officer 3", "Transit Operator", "Custodian", "Deputy Sheriff"];
    $("#quick").innerHTML = quick.map((q) => `<button type="button">${q}</button>`).join("");
    $("#quick").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => pick(b.textContent)));
  } catch (err) {
    console.error(err);
    toast("Could not reach the API");
  }
}
boot();

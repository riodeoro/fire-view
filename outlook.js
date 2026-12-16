import { R2_BASE } from "./config.js";
import { safeName } from "./data.js";
import { axisStyle, FONT_FAMILY } from "./charts.js";
import { DAY_MS, doyOf, dayIndex, dateLabel, daily, median } from "./climate.js";

export const OUTLOOK_PREFIX = "outlook";
const FORMAT_VERSIONS = [1, 2, 3];
const CACHE_MAX = 16;
const FIRST_WEEK = 12;
const LAST_WEEK = 44;
const AHEAD_DAYS = 14;
const PLOT_H = 230;
const CUM_DAYS_366 = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];
const BASE_COLOR = "#c9c7c5";
const AHEAD_COLOR = "#d55e00";
const DOT_COLOR = "#353433";
const CONFIG = { responsive: true, displaylogo: false, displayModeBar: false, showTips: false };

const _cache = new Map();

function lruGet(key) {
  if (!_cache.has(key)) return undefined;
  const v = _cache.get(key);
  _cache.delete(key);
  _cache.set(key, v);
  return v;
}

function lruSet(key, value) {
  if (_cache.has(key)) _cache.delete(key);
  else if (_cache.size >= CACHE_MAX) _cache.delete(_cache.keys().next().value);
  _cache.set(key, value);
}

export function outlookUrl(station) {
  return `${R2_BASE}/${OUTLOOK_PREFIX}/${safeName(station)}.json`;
}

export function loadOutlook(station) {
  if (!station) return Promise.resolve(null);
  const key = safeName(station);
  const hit = lruGet(key);
  if (hit) return hit;
  const p = fetch(outlookUrl(station), { credentials: "omit" })
    .then((res) => (res.ok ? res.json() : null))
    .then((o) => (o && FORMAT_VERSIONS.includes(o.v) && "fires" in o ? o : null))
    .catch(() => null);
  lruSet(key, p);
  return p;
}

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function fmt(v, digits) {
  return Number.isFinite(v) ? v.toFixed(digits || 0) : "–";
}

function weekOfDoy(doy) {
  return Math.min(52, Math.floor((doy - 1) / 7));
}

function doyMs(doy) {
  return Date.UTC(2001, 0, 1) + (doy - 1 - (doy > 60 ? 1 : 0)) * DAY_MS;
}

function weekLabel(w) {
  return dateLabel(doyMs(w * 7 + 1));
}

function seg(options, current, onPick) {
  const wrap = el("div", "wx-grid-seg");
  const buttons = [];
  for (const [value, label] of options) {
    const b = el("button", value === current ? "on" : null, label);
    b.type = "button";
    b.addEventListener("click", () => {
      for (const x of buttons) x.className = x === b ? "on" : "";
      onPick(value);
    });
    buttons.push(b);
    wrap.appendChild(b);
  }
  return wrap;
}

function card(title) {
  const node = el("div", "wx-card wx-ol-card");
  const head = el("div", "wx-ol-head");
  head.appendChild(el("div", "wx-ol-title", title));
  const tools = el("div", "wx-ol-tools");
  head.appendChild(tools);
  const sum = el("div", "wx-ol-sum");
  const body = el("div", "wx-ol-body");
  node.appendChild(head);
  node.appendChild(sum);
  node.appendChild(body);
  return { node, tools, sum, body };
}

function line(parent, text, cls) {
  const p = el("div", cls || "wx-ol-line", text);
  parent.appendChild(p);
  return p;
}

function layoutFor(yTitle, extra) {
  return Object.assign(
    {
      height: PLOT_H,
      margin: { l: 48, r: 12, t: 8, b: 40 },
      plot_bgcolor: "#ffffff",
      paper_bgcolor: "white",
      font: { size: 11, color: "#474543", family: FONT_FAMILY },
      showlegend: false,
      hovermode: "x unified",
      hoverlabel: { bgcolor: "white", bordercolor: "#d8d8d8", font: { color: "#2d2d2d" } },
      bargap: 0.15,
      xaxis: Object.assign(axisStyle(""), { type: "category", tickangle: 0, nticks: 8 }),
      yaxis: Object.assign(axisStyle(yTitle), { rangemode: "tozero" }),
    },
    extra || {}
  );
}

function plot(div, data, layout) {
  const fig = { data, layout };
  if (typeof window.quietHoverFigure === "function") window.quietHoverFigure(fig);
  if (div._fullLayout) {
    Plotly.react(div, fig.data, fig.layout, CONFIG);
    return;
  }
  const p = Plotly.newPlot(div, fig.data, fig.layout, CONFIG);
  const wire = () => {
    if (typeof window.wireChartHover === "function") window.wireChartHover(div);
  };
  if (p && typeof p.then === "function") p.then(wire, () => {});
  else wire();
}

function noFile(c) {
  line(c.body, "The outlook statistics for this station haven't been built yet.", "wx-ol-note");
}

function spanLabel(a, b) {
  const da = new Date(a);
  const db = new Date(b);
  return da.getUTCMonth() === db.getUTCMonth() ? `${dateLabel(a)}–${db.getUTCDate()}` : `${dateLabel(a)}–${dateLabel(b)}`;
}

const FIRE_LIGHTNING = "#255a90";
const FIRE_HUMAN = "#8a6a2b";
const FIRE_UNKNOWN = "#c9c7c5";
const FIRE_SHADE = "rgba(213, 94, 0, 0.12)";
const FIRE_COLS = [
  ["ISI", "ISI", "max", "daily high ISI"],
  ["FWI", "FWI", "max", "daily high FWI"],
  ["BUI", "BUI", "last", "end-of-day BUI"],
  ["Rh", "RH", "min", "daily low RH"],
];
let _fireCol = "ISI";

function fireDoy(iso) {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return CUM_DAYS_366[m - 1] + d;
}

function fireMs(iso) {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
}

function perYear(n, years) {
  const v = n / years;
  return v >= 10 ? v.toFixed(0) : v.toFixed(1);
}

function fireStartsCard(ctx) {
  const c = card("Fire starts nearby");
  const f = ctx.file && ctx.file.fires;
  if (!f || !Array.isArray(f.list)) {
    if (!ctx.file) noFile(c);
    else line(c.sum, ctx.file.v >= 2 && "fires" in ctx.file
      ? "No fire records near this station."
      : "Re-run the outlook job to add fire records for this station.");
    return c.node;
  }
  const big = f.list.filter((x) => Number.isFinite(x[2]) && x[2] >= f.large_ha).length;
  line(
    c.sum,
    `${f.list.length.toLocaleString()} fires started within ${f.radius_km} km of this station ` +
      `(and closer to it than to any other) in ${f.years[0]}–${f.years[1]}; ${big} reached ${f.large_ha} ha.`
  );
  const endDay = dayIndex(ctx.endMs);
  const winYear = new Date(ctx.endMs).getUTCFullYear();
  if (new Date(ctx.startMs).getUTCFullYear() > f.years[1]) {
    line(c.sum, `Fire records run to ${f.years[1]}, so fires in this window aren't included yet.`);
  } else {
    const startDay = dayIndex(ctx.startMs);
    const mine = f.list.filter((x) => {
      const k = Math.floor(fireMs(x[0]) / DAY_MS);
      return k >= startDay && k <= endDay;
    });
    const grew = mine.filter((x) => Number.isFinite(x[2]) && x[2] >= f.large_ha).length;
    line(
      c.sum,
      `This window: ${mine.length} fire${mine.length === 1 ? "" : "s"} started nearby` +
        (mine.length ? ` (${grew} reached ${f.large_ha} ha).` : ".")
    );
  }
  const a = doyOf((endDay + 1) * DAY_MS);
  const b = a + AHEAD_DAYS - 1;
  const ahead = f.list.filter((x) => {
    const d = fireDoy(x[0]);
    return d >= a && d <= b && Number(x[0].slice(0, 4)) !== winYear;
  });
  const years = f.nyears - (winYear >= f.years[0] && winYear <= f.years[1] ? 1 : 0);
  if (years > 0) {
    const n = (cause) => ahead.filter((x) => x[1] === cause).length;
    const large = ahead.filter((x) => Number.isFinite(x[2]) && x[2] >= f.large_ha).length;
    line(
      c.sum,
      `${spanLabel((endDay + 1) * DAY_MS, (endDay + AHEAD_DAYS) * DAY_MS)} in past years: about ${perYear(ahead.length, years)} ` +
        `fire starts a year (${perYear(n("L"), years)} lightning, ${perYear(n("P"), years)} human), ` +
        `${perYear(large, years)} reaching ${f.large_ha} ha.`,
      "wx-ol-big"
    );
  }
  const counts = { L: new Array(53).fill(0), P: new Array(53).fill(0), U: new Array(53).fill(0) };
  for (const x of f.list) {
    const w = weekOfDoy(fireDoy(x[0]));
    (counts[x[1]] || counts.U)[w] += 1;
  }
  const x = [];
  const series = { L: [], P: [], U: [] };
  const nextWeeks = [];
  for (let w = FIRST_WEEK; w <= LAST_WEEK; w++) {
    x.push(weekLabel(w));
    for (const k of ["L", "P", "U"]) series[k].push(Math.round((100 * counts[k][w]) / f.nyears) / 100);
  }
  for (let k = 1; k <= AHEAD_DAYS; k++) {
    const w = weekOfDoy(doyOf((endDay + k) * DAY_MS));
    if (w >= FIRST_WEEK && w <= LAST_WEEK && !nextWeeks.includes(w)) nextWeeks.push(w);
  }
  const shapes = nextWeeks.map((w) => ({
    type: "rect", xref: "x", yref: "paper", layer: "below", line: { width: 0 }, fillcolor: FIRE_SHADE,
    x0: w - FIRST_WEEK - 0.5, x1: w - FIRST_WEEK + 0.5, y0: 0, y1: 1,
  }));
  const div = el("div", "wx-ol-plot");
  c.body.appendChild(div);
  line(
    c.body,
    `Average fire starts a year by week, ${f.years[0]}–${f.years[1]}. Blue: lightning. Brown: human. ` +
      `Grey: unknown cause. Shaded: the ${AHEAD_DAYS} days after this window.`,
    "wx-ol-note"
  );
  const layout = layoutFor("Fires a year", { barmode: "stack", shapes });
  ctx.later.push(() =>
    plot(div, [
      { type: "bar", x, y: series.L, name: "Lightning", marker: { color: FIRE_LIGHTNING },
        hovertemplate: "Lightning: %{y:.2f} a year<extra></extra>" },
      { type: "bar", x, y: series.P, name: "Human", marker: { color: FIRE_HUMAN },
        hovertemplate: "Human: %{y:.2f} a year<extra></extra>" },
      { type: "bar", x, y: series.U, name: "Unknown", marker: { color: FIRE_UNKNOWN },
        hovertemplate: "Unknown: %{y:.2f} a year<extra></extra>" },
    ], layout)
  );
  return c.node;
}

function windowValues(series, col, how) {
  const out = [];
  for (const d of daily(series, col).values()) {
    if (how !== "last" && d.count < 18) continue;
    const v = how === "max" ? d.max : how === "min" ? d.min : d.last;
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

function rankIn(value, q, pcts) {
  if (!q || !Number.isFinite(value)) return null;
  if (value <= q[0]) return pcts[0];
  if (value >= q[q.length - 1]) return pcts[pcts.length - 1];
  for (let i = 1; i < q.length; i++) {
    if (value <= q[i]) {
      return q[i] > q[i - 1] ? pcts[i - 1] + ((value - q[i - 1]) / (q[i] - q[i - 1])) * (pcts[i] - pcts[i - 1]) : pcts[i];
    }
  }
  return null;
}

function fireWeatherCard(ctx) {
  const c = card("Weather on fire-start days");
  const f = ctx.file && ctx.file.fires;
  if (!f || !f.weather || !Object.keys(f.weather).length) {
    if (!ctx.file) noFile(c);
    else line(c.sum, "Not enough fire records near this station to compare.");
    return c.node;
  }
  const cols = FIRE_COLS.filter(([k]) => f.weather[k]);
  if (!cols.some(([k]) => k === _fireCol)) _fireCol = cols[0][0];
  const sum = el("div");
  const big = el("div", "wx-ol-big");
  const mine = el("div");
  c.sum.appendChild(big);
  c.sum.appendChild(sum);
  c.sum.appendChild(mine);
  const div = el("div", "wx-ol-plot");
  c.body.appendChild(div);
  const note = line(c.body, "", "wx-ol-note");
  const pcts = (f.quants || [0.1, 0.25, 0.5, 0.75, 0.9]).map((q) => q * 100);
  const draw = () => {
    const [key, label, how, phrase] = cols.find(([k]) => k === _fireCol);
    const w = f.weather[key];
    const rows = [
      ["Fires reaching " + f.large_ha + " ha", w.large, w.n[2], AHEAD_COLOR],
      ["All fire starts", w.fire, w.n[1], FIRE_LIGHTNING],
      ["Every day, Apr–Oct", w.all, w.n[0], BASE_COLOR],
    ];
    const unit = key === "Rh" ? "%" : "";
    const q = (arr) => `${fmt(arr[2])}${unit} (middle half ${fmt(arr[1])}–${fmt(arr[3])}${unit})`;
    big.textContent = w.large
      ? `Fires that reached ${f.large_ha} ha started on days with a median ${phrase} of ${q(w.large)}. A typical day: ${fmt(w.all[2])}${unit}.`
      : `Too few fires reached ${f.large_ha} ha near this station to compare.`;
    sum.textContent = w.fire ? `All fire starts: median ${q(w.fire)}.` : "";
    const vals = windowValues(ctx.series, key, how);
    const med = median(vals);
    let marker = null;
    if (Number.isFinite(med)) {
      const r = rankIn(med, w.all, pcts);
      const rl = rankIn(med, w.large, pcts);
      const parts = [];
      const side = key === "Rh" ? "below" : "above";
      const flip = (v) => Math.round(key === "Rh" ? 100 - v : v);
      if (r !== null) parts.push(`about ${flip(r)}% of typical days`);
      if (rl !== null) parts.push(`${flip(rl)}% of large-fire start days`);
      mine.textContent = `This window: median ${phrase} of ${fmt(med)}${unit}` + (parts.length ? `, ${side} ${parts.join(" and ")}.` : ".");
      marker = med;
    } else {
      mine.textContent = `No complete days of ${label} in this window.`;
    }
    const data = [];
    for (const [name, arr, n, color] of rows) {
      if (!arr) continue;
      data.push({
        type: "box", orientation: "h", y: [name], name,
        q1: [arr[1]], median: [arr[2]], q3: [arr[3]], lowerfence: [arr[0]], upperfence: [arr[4]],
        fillcolor: color, line: { color: "#474543", width: 1 }, whiskerwidth: 0.4,
        hovertemplate: `${name} (${n} days)<br>Median %{median}${unit}, middle half %{q1}–%{q3}${unit}<extra></extra>`,
      });
    }
    const shapes = marker === null ? [] : [{
      type: "line", xref: "x", yref: "paper", x0: marker, x1: marker, y0: 0, y1: 1,
      line: { color: DOT_COLOR, width: 2, dash: "dash" },
    }];
    const layout = layoutFor("", { shapes, hovermode: "closest" });
    layout.xaxis = Object.assign(axisStyle(""), { type: "linear", rangemode: "tozero" });
    layout.xaxis.title = { text: `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}${unit ? " (%)" : ""}`, font: { color: "#2d2d2d", size: 12 } };
    layout.yaxis = Object.assign(axisStyle(""), { type: "category", automargin: true });
    layout.margin = { l: 130, r: 12, t: 8, b: 44 };
    plot(div, data, layout);
    note.textContent =
      `Station weather on the day each fire started, Apr–Oct ${f.years[0]}–${f.years[1]}. ` +
      `Boxes: middle half of days. Whiskers: 10th to 90th percentile. Dashed line: this window's median.`;
  };
  c.tools.appendChild(seg(cols.map(([k, label]) => [k, label]), _fireCol, (k) => {
    _fireCol = k;
    draw();
  }));
  ctx.later.push(draw);
  return c.node;
}

export function mountOutlook(host, opts) {
  host.innerHTML = "";
  const top = el("div", "wx-ol-top");
  const grid = el("div", "wx-ol-grid");
  host.appendChild(top);
  host.appendChild(grid);
  const wait = el("div", "wx-plot-wait");
  wait.appendChild(el("div", "wx-plot-spin"));
  grid.appendChild(wait);
  if (typeof window.ensureGridToggleStyles === "function") window.ensureGridToggleStyles();

  let alive = true;
  const plots = () => Array.from(host.querySelectorAll(".wx-ol-plot"));

  loadOutlook(opts.station).then((file) => {
    if (!alive || !host.isConnected) return;
    grid.innerHTML = "";
    top.appendChild(el("div", "wx-ol-intro", file && file.fires
      ? `Fires near ${file.station || opts.station} in ${file.fires.years[0]}–${file.fires.years[1]}, and the station's weather on the days they started.`
      : "Fires near this station, and the station's weather on the days they started."));
    if (file && file.built) top.appendChild(el("span", "wx-ol-basis", `Built ${file.built}`));
    const ctx = { file, series: opts.series, startMs: opts.startMs, endMs: opts.endMs, later: [] };
    grid.appendChild(fireStartsCard(ctx));
    grid.appendChild(fireWeatherCard(ctx));
    requestAnimationFrame(() => {
      if (!alive) return;
      for (const fn of ctx.later) fn();
    });
  });

  return () => {
    alive = false;
    for (const pd of plots()) {
      try {
        Plotly.purge(pd);
      } catch (e) {
        void e;
      }
    }
  };
}
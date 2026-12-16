import { axisStyle, FONT_FAMILY, isoStamp } from "./charts.js";
import { loadPerimeter, mountFireMap } from "./fireperim.js";
import { loadSeries, stationCoords } from "./detail.js";
import {
  loadFireIndex,
  loadFireGrowth,
  distanceKm,
  bearing,
  fireTitle,
  sizeText,
  CAUSE_TEXT,
} from "./fires.js";

const DAY_MS = 24 * 3600 * 1000;
const HOUR_MS = 3600 * 1000;
const STATION_REACH_KM = 60;
const STATION_CHOICES = 6;
const STATION_MAX = 3;
const STATION_DEFAULT = 1;
const AFTER_CAP_DAYS = 90;
const SPAN_MAX_DAYS = 366;
const STATION_COLORS = ["#353433", "#255a90", "#44aa99"];
const GROWTH_COLOR = "#d55e00";
const START_COLOR = "#d55e00";
const PEAK_FILL = "rgba(213, 94, 0, 0.08)";
const ERA5_COLOR = "#9f9d9c";
const PANEL_H = 118;
const GROWTH_H = 150;
const SOLO_H = 320;
const GAP = 0.018;
const CONFIG = { responsive: true, displaylogo: false, displayModeBar: false, showTips: false };
const CLOSE_STYLE_ID = "fv-close-styles";

const PANELS = [
  { key: "growth", label: "Growth", title: "Growth (ha/day)" },
  { key: "Temp", label: "Temp", title: "Temp (°C)", era: "tmax", eraLabel: "ERA5 max temp" },
  { key: "Rh", label: "RH", title: "RH (%)", era: "rh", eraLabel: "ERA5 RH" },
  { key: "Wspd", label: "Wind", title: "Wind (km/h)", era: "ws", eraLabel: "ERA5 wind" },
  { key: "Mx_Spd", label: "Gust", title: "Gust (km/h)" },
  { key: "Rn_1", label: "Rain", title: "Rain (mm/h)", bar: true, era: "prec", eraLabel: "ERA5 rain (mm/day)" },
  { key: "FFMC", label: "FFMC", title: "FFMC", era: "ffmc", eraLabel: "ERA5 FFMC" },
  { key: "ISI", label: "ISI", title: "ISI", era: "isi", eraLabel: "ERA5 ISI" },
  { key: "FWI", label: "FWI", title: "FWI", era: "fwi", eraLabel: "ERA5 FWI" },
  { key: "BUI", label: "BUI", title: "BUI", era: "bui", eraLabel: "ERA5 BUI" },
  { key: "DC", label: "DC", title: "DC" },
];
const ARROW_SIZE = 8;
const ARROW_MISSING_SIZE = 3;
const DEFAULT_PANELS = ["growth", "Temp", "Rh", "Wspd", "Rn_1", "ISI", "FWI", "BUI"];
const BEFORE_CHOICES = [[3, "3 d"], [7, "7 d"], [14, "14 d"]];

const view = {
  panels: new Set(DEFAULT_PANELS),
  before: 14,
  after: "out",
  era: false,
};

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function ensureCloseStyles() {
  if (document.getElementById(CLOSE_STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = CLOSE_STYLE_ID;
  st.textContent = [
    ".fv-close{all:unset;box-sizing:border-box;margin-left:auto;align-self:center;flex:0 0 auto;",
    "display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;",
    "border-radius:var(--radius);font-size:20px;line-height:1;color:var(--text-muted);cursor:pointer;}",
    ".fv-close:hover{background:var(--hover);color:var(--text);}",
    ".fv-close:focus-visible{outline:2px solid var(--focus);outline-offset:1px;}",
    "@media (max-width:768px){.fv-close{width:36px;height:36px;}}",
  ].join("");
  document.head.appendChild(st);
}

function seg(options, current, onPick) {
  const wrap = el("div", "fv-seg");
  const buttons = [];
  for (const [value, label, disabled] of options) {
    const b = el("button", value === current ? "on" : null, label);
    b.type = "button";
    if (disabled) b.disabled = true;
    b.addEventListener("click", () => {
      for (const x of buttons) x.className = x === b ? "on" : "";
      onPick(value);
    });
    buttons.push(b);
    wrap.appendChild(b);
  }
  return wrap;
}

function chip(label, on, onToggle, title) {
  const b = el("button", "fv-chip" + (on ? " on" : ""), label);
  b.type = "button";
  if (title) b.title = title;
  b.addEventListener("click", () => onToggle(b));
  return b;
}

function fmtInt(v) {
  return Number.isFinite(v) ? Math.round(v).toLocaleString("en-CA") : "–";
}

function dateLabel(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function growthFor(f, growth) {
  if (!f || !f.cfsds || !growth) return null;
  const g = growth.get(f.cfsds);
  return g && g.ms.length ? g : null;
}

function growthSummary(g) {
  if (!g) return null;
  let first = -1;
  let last = -1;
  let total = 0;
  let peak = -1;
  for (let i = 0; i < g.area.length; i++) {
    const a = g.area[i];
    if (!(a > 0)) continue;
    if (first < 0) first = i;
    last = i;
    total += a;
    if (peak < 0 || a > g.area[peak]) peak = i;
  }
  if (first < 0) return null;
  const order = g.area
    .map((a, i) => [a, i])
    .filter((p) => p[0] > 0)
    .sort((a, b) => b[0] - a[0]);
  return {
    firstMs: g.ms[first],
    lastMs: g.ms[last],
    total,
    peak,
    days: order.length,
    big: order.slice(0, 3).map((p) => p[1]),
    over1000: order.filter((p) => p[0] >= 1000).length,
  };
}

function windowFor(f, gsum) {
  const start = f.startMs - view.before * DAY_MS;
  let endDay;
  if (view.after === "growth" && gsum) endDay = gsum.lastMs + 3 * DAY_MS;
  else if (view.after === "out" && Number.isFinite(f.outMs)) endDay = f.outMs;
  else if (typeof view.after === "number") endDay = f.startMs + view.after * DAY_MS;
  else endDay = f.startMs + 14 * DAY_MS;
  endDay = Math.min(endDay, f.startMs + AFTER_CAP_DAYS * DAY_MS, start + (SPAN_MAX_DAYS - 1) * DAY_MS);
  const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  endDay = Math.min(endDay, today);
  return [start, Math.max(endDay, f.startMs) + DAY_MS - HOUR_MS];
}

function nearestStations(f, coords) {
  const out = [];
  for (const c of coords.values()) {
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
    const km = distanceKm(f.lat, f.lon, c.lat, c.lon);
    if (km <= STATION_REACH_KM) out.push({ name: c.name, km, dir: bearing(f.lat, f.lon, c.lat, c.lon), elev: c.elev, lat: c.lat, lon: c.lon });
  }
  return out.sort((a, b) => a.km - b.km).slice(0, STATION_CHOICES);
}

function domains(n, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  const free = 1 - GAP * (n - 1);
  const out = [];
  let top = 1;
  for (let i = 0; i < n; i++) {
    const h = (free * weights[i]) / total;
    out.push([Math.max(0, top - h), top]);
    top -= h + GAP;
  }
  return out;
}

function buildFigure(f, g, gsum, loaded, range) {
  const panels = PANELS.filter((p) => view.panels.has(p.key) && (p.key !== "growth" || g));
  const usable = panels.filter((p) => p.key === "growth" || loaded.some((s) => s.series && s.series[p.key]));
  if (!usable.length) return null;
  const dom = domains(usable.length, usable.map((p) => (p.key === "growth" ? GROWTH_H : PANEL_H)));
  const data = [];
  const layout = {
    height: usable.length === 1 ? SOLO_H + 70 : usable.reduce((a, p) => a + (p.key === "growth" ? GROWTH_H : PANEL_H), 0) + 70,
    margin: { l: 64, r: 64, t: 10, b: 36 },
    plot_bgcolor: "#ffffff",
    paper_bgcolor: "white",
    font: { size: 11, color: "#474543", family: FONT_FAMILY },
    showlegend: false,
    hovermode: "x unified",
    hoverlabel: { bgcolor: "white", bordercolor: "#d8d8d8", font: { color: "#2d2d2d" } },
    bargap: 0.1,
    shapes: [],
    annotations: [],
  };
  const xRange = [isoStamp(range[0]), isoStamp(range[1])];
  usable.forEach((p, i) => {
    const n = i === 0 ? "" : String(i + 1);
    const yid = "y" + n;
    const xid = "x" + n;
    layout["yaxis" + n] = Object.assign(axisStyle(p.title), {
      domain: dom[i],
      anchor: xid,
      rangemode: "tozero",
      automargin: true,
    });
    layout["yaxis" + n].title.font.size = 11;
    if (p.key === "Rh") layout["yaxis" + n].range = [0, 100];
    layout["xaxis" + n] = Object.assign(axisStyle(""), {
      type: "date",
      range: xRange,
      anchor: yid,
      matches: i === 0 ? undefined : "x",
      showticklabels: i === usable.length - 1,
    });
    if (p.key === "growth") {
      const x = g.ms.map((ms) => isoStamp(ms + 12 * HOUR_MS));
      data.push({
        type: "bar", x, y: g.area, xaxis: xid, yaxis: yid, name: "Growth",
        marker: { color: GROWTH_COLOR }, width: DAY_MS * 0.8,
        hovertemplate: "Growth: %{y:,.0f} ha<extra></extra>",
      });
      const cumAxis = "yaxis" + (usable.length + 1);
      layout[cumAxis] = Object.assign(axisStyle("Total (ha)"), {
        overlaying: yid, side: "right", showgrid: false, rangemode: "tozero", anchor: xid,
      });
      layout[cumAxis].title.font.size = 11;
      data.push({
        type: "scatter", mode: "lines", x, y: g.cum, xaxis: xid, yaxis: "y" + (usable.length + 1),
        name: "Total", line: { color: "#353433", width: 1.5 },
        hovertemplate: "Total: %{y:,.0f} ha<extra></extra>",
      });
      return;
    }
    loaded.forEach((s, k) => {
      const v = s.series && s.series[p.key];
      if (!v) return;
      const color = STATION_COLORS[k % STATION_COLORS.length];
      const dir = p.key === "Wspd" ? s.series.Dir : null;
      if (dir) {
        const ax = [];
        const ay = [];
        const angle = [];
        const symbol = [];
        const size = [];
        const text = [];
        for (let j = 0; j < s.series.n; j++) {
          if (!Number.isFinite(v[j])) continue;
          const d = Number.isFinite(dir[j]) ? Math.round(dir[j]) % 360 : null;
          ax.push(isoStamp(s.series.t[j]));
          ay.push(v[j]);
          angle.push(d === null ? 0 : (d + 180) % 360);
          symbol.push(d === null ? "circle" : "arrow-open");
          size.push(d === null ? ARROW_MISSING_SIZE : ARROW_SIZE);
          text.push(`<br>Dir: ${d === null ? "n/a" : d + "°"}`);
        }
        data.push({
          type: "scatter", mode: "lines", x: ax, y: ay, xaxis: xid, yaxis: yid, name: s.name,
          line: { color, width: 1 }, opacity: 0.4, hoverinfo: "skip",
        });
        data.push({
          type: "scatter", mode: "markers", x: ax, y: ay, xaxis: xid, yaxis: yid, name: s.name, text,
          marker: { color, size, symbol, angle, opacity: 0.9, line: { width: 1.1, color } },
          hovertemplate: `${p.label} · ${s.name}: %{y:.1f}%{text}<extra></extra>`,
        });
        return;
      }
      const x = new Array(s.series.n);
      for (let j = 0; j < s.series.n; j++) x[j] = isoStamp(s.series.t[j]);
      let finite = 0;
      for (let j = 0; j < v.length; j++) if (Number.isFinite(v[j])) finite += 1;
      const sparse = finite > 0 && finite < v.length * 0.3;
      data.push(p.bar
        ? { type: "bar", x, y: Array.from(v), xaxis: xid, yaxis: yid, name: s.name, marker: { color },
            opacity: loaded.length > 1 ? 0.7 : 1, hovertemplate: `${p.label} · ${s.name}: %{y:.1f}<extra></extra>` }
        : { type: "scatter", x, y: Array.from(v), xaxis: xid, yaxis: yid, name: s.name,
            line: { color, width: 1.3 }, connectgaps: sparse, mode: sparse ? "lines+markers" : "lines",
            marker: { color, size: 3 }, hovertemplate: `${p.label} · ${s.name}: %{y:.1f}<extra></extra>` });
    });
    if (view.era && g && p.era && g[p.era]) {
      data.push({
        type: "scatter", mode: "markers", x: g.ms.map((ms) => isoStamp(ms + 12 * HOUR_MS)), y: g[p.era],
        xaxis: xid, yaxis: yid, name: p.eraLabel,
        marker: { color: ERA5_COLOR, size: 6, symbol: "diamond", line: { color: "white", width: 1 } },
        hovertemplate: `${p.eraLabel} (noon): %{y:.1f}<extra></extra>`,
      });
    }
  });
  const vline = (ms, color, width, dash) => ({
    type: "line", xref: "x", yref: "paper", x0: isoStamp(ms), x1: isoStamp(ms), y0: 0, y1: 1,
    line: { color, width, dash }, layer: "above",
  });
  if (f.startMs >= range[0] && f.startMs <= range[1]) {
    layout.shapes.push(vline(f.startMs, START_COLOR, 2, "solid"));
    layout.annotations.push({
      xref: "x", yref: "paper", x: isoStamp(f.startMs), y: 1, yanchor: "bottom", showarrow: false,
      text: "Start", font: { color: START_COLOR, size: 11 },
    });
  }
  if (Number.isFinite(f.outMs) && f.outMs >= range[0] && f.outMs <= range[1]) {
    layout.shapes.push(vline(f.outMs, "#6b6966", 1.5, "dash"));
    layout.annotations.push({
      xref: "x", yref: "paper", x: isoStamp(f.outMs), y: 1, yanchor: "bottom", showarrow: false,
      text: "Out", font: { color: "#6b6966", size: 11 },
    });
  }
  if (gsum) {
    for (const i of gsum.big) {
      layout.shapes.push({
        type: "rect", xref: "x", yref: "paper", x0: isoStamp(g.ms[i]), x1: isoStamp(g.ms[i] + DAY_MS),
        y0: 0, y1: 1, fillcolor: PEAK_FILL, line: { width: 0 }, layer: "below",
      });
    }
  }
  return { data, layout };
}

export function mountFireView(host, opts) {
  host.innerHTML = "";
  let alive = true;
  let seq = 0;
  let mapHandle = null;
  const label = opts.fire;
  const head = el("div", "fv-head");
  const split = el("div", "fv-split");
  const main = el("div", "fv-main");
  const aside = el("div", "fv-aside");
  const body = el("div", "fv-body");
  host.appendChild(head);
  host.appendChild(split);
  split.appendChild(main);
  split.appendChild(aside);
  main.appendChild(body);
  let close = null;
  if (typeof opts.onClose === "function") {
    ensureCloseStyles();
    close = el("button", "fv-close", "×");
    close.type = "button";
    close.title = opts.closeTitle || "Close";
    close.setAttribute("aria-label", close.title);
    close.addEventListener("click", () => opts.onClose());
    const bar = el("div", "fv-title");
    bar.appendChild(close);
    head.appendChild(bar);
  }
  const wait = el("div", "wx-plot-wait");
  wait.appendChild(el("div", "wx-plot-spin"));
  body.appendChild(wait);
  if (typeof window.ensureGridToggleStyles === "function") window.ensureGridToggleStyles();

  Promise.all([loadFireIndex(), loadFireGrowth().catch(() => new Map()), stationCoords()])
    .then(([index, growth, coords]) => {
      if (!alive) return;
      const f = index.byLabel.get(String(label || "").toUpperCase());
      if (!f) {
        body.innerHTML = "";
        body.appendChild(el("div", "wx-detail-msg", `${label} not found in index.`));
        return;
      }
      const g = growthFor(f, growth);
      const gsum = growthSummary(g);
      view.after = Number.isFinite(f.outMs) ? "out" : gsum ? "growth" : 14;
      const stations = nearestStations(f, coords);
      const picked = new Set(stations.slice(0, STATION_DEFAULT).map((s) => s.name));

      head.innerHTML = "";
      const title = el("div", "fv-title");
      title.appendChild(el("span", "t", fireTitle(f)));
      if (close) title.appendChild(close);
      head.appendChild(title);
      const facts = el("div", "fv-facts");
      const fact = (k, v) => {
        const d = el("div", "fv-fact");
        d.appendChild(el("div", "k", k));
        d.appendChild(el("div", "v", v));
        facts.appendChild(d);
      };
      fact("Start", f.start);
      fact("Out", f.out || "–");
      fact("Cause", CAUSE_TEXT[f.cause] || "Unknown");
      fact("Final size", sizeText(f.size));
      if (gsum) {
        fact("Growth days", String(gsum.days));
        fact("Max daily growth", `${fmtInt(g.area[gsum.peak])} ha`);
        fact("Days ≥ 1,000 ha", String(gsum.over1000));
      }
      head.appendChild(facts);
      if (!g) {
        head.appendChild(el("div", "wx-ol-note", f.cfsds ? "CFSDS growth failed to load." : "No CFSDS growth record."));
      }

      const mapPanel = el("div", "fv-panel fv-mappanel");
      const mapHost = el("div", "fv-maphost");
      mapPanel.appendChild(mapHost);
      aside.appendChild(mapPanel);

      const controls = el("div", "fv-controls");
      main.insertBefore(controls, body);
      const stRow = el("div", "fv-row");
      stRow.appendChild(el("span", "wx-ol-label", "Stations"));
      const stBox = el("div", "fv-chips");
      stRow.appendChild(stBox);
      controls.appendChild(stRow);
      const winRow = el("div", "fv-row");
      winRow.appendChild(el("span", "wx-ol-label", "Before start"));
      winRow.appendChild(seg(BEFORE_CHOICES, view.before, (v) => {
        view.before = v;
        refresh();
      }));
      controls.appendChild(winRow);
      const panRow = el("div", "fv-row");
      panRow.appendChild(el("span", "wx-ol-label", "Variables"));
      const panBox = el("div", "fv-chips");
      for (const p of PANELS) {
        if (p.key === "growth" && !g) continue;
        panBox.appendChild(chip(p.label, view.panels.has(p.key), (b) => {
          if (view.panels.has(p.key)) view.panels.delete(p.key);
          else view.panels.add(p.key);
          b.classList.toggle("on", view.panels.has(p.key));
          redraw();
        }));
      }
      if (g) {
        panBox.appendChild(chip("ERA5 (CFSDS)", view.era, (b) => {
          view.era = !view.era;
          b.classList.toggle("on", view.era);
          redraw();
        }, "ERA5-Land daily noon values from the CFSDS record"));
      }
      panRow.appendChild(panBox);
      controls.appendChild(panRow);

      const status = el("div", "wx-ol-note fv-status");
      let plotDiv = el("div", "fv-plot");
      body.innerHTML = "";
      body.appendChild(status);
      body.appendChild(plotDiv);

      let loaded = [];
      let range = windowFor(f, gsum);

      const pickedOrder = () => stations.filter((s) => picked.has(s.name)).map((s) => s.name);
      const startMap = (perimeter) => {
        if (!alive) return;
        mapHost.innerHTML = "";
        mapHandle = mountFireMap(mapHost, {
          fire: f,
          perimeter,
          stations,
          picked: pickedOrder(),
          colors: STATION_COLORS,
          height: Math.max(340, Math.min(640, (window.innerHeight || 900) - 340)),
          onToggle: (name) => toggleStation(name),
          onDay: (date) => {
            dayMark = date;
            placeDay();
          },
        });
      };
      if (f.cfsds) {
        mapHost.appendChild(el("div", "wx-ol-note", "Loading perimeters…"));
        loadPerimeter(f.cfsds).then(startMap);
      } else {
        startMap(null);
      }

      const toggleStation = (name) => {
        if (picked.has(name)) picked.delete(name);
        else {
          if (picked.size >= STATION_MAX) return;
          picked.add(name);
        }
        refresh();
      };

      const drawStations = () => {
        if (mapHandle) mapHandle.setStations(stations, pickedOrder(), STATION_COLORS);
        stBox.innerHTML = "";
        if (!stations.length) {
          stBox.appendChild(el("span", "wx-ol-note", `No stations within ${STATION_REACH_KM} km.`));
          return;
        }
        stations.forEach((s) => {
          const on = picked.has(s.name);
          const k = loaded.findIndex((x) => x.name === s.name);
          const state = k >= 0 ? loaded[k].state : null;
          const elev = Number.isFinite(s.elev) ? ` · ${Math.round(s.elev)} m` : "";
          const b = chip(s.name, on, () => {
            toggleStation(s.name);
          }, `Distance and bearing from start location${typeof opts.onStation === "function" ? ". Double-click to open station" : ""}`);
          b.appendChild(el("span", "fv-chip-sub", `${s.km.toFixed(0)} km ${s.dir}${elev}`));
          if (state === "none") b.appendChild(el("span", "fv-chip-nd", "no data"));
          if (on && k >= 0) b.style.setProperty("--c", STATION_COLORS[k % STATION_COLORS.length]);
          if (typeof opts.onStation === "function") {
            b.addEventListener("dblclick", () => opts.onStation(s.name, range[0], range[1]));
          }
          stBox.appendChild(b);
        });
      };

      let dayMark = null;
      const placeDay = () => {
        const band = plotDiv.querySelector(":scope > .fv-playhead");
        const fl = plotDiv._fullLayout;
        const xa = fl && fl.xaxis;
        if (!dayMark || !xa || typeof xa.l2p !== "function" || !fl._size) {
          if (band) band.remove();
          return;
        }
        const t0 = Date.UTC(Number(dayMark.slice(0, 4)), Number(dayMark.slice(5, 7)) - 1, Number(dayMark.slice(8, 10)));
        const a = xa._offset + xa.l2p(t0);
        const b = xa._offset + xa.l2p(t0 + DAY_MS);
        const lo = Math.max(xa._offset, Math.min(a, b));
        const hi = Math.min(xa._offset + xa._length, Math.max(a, b));
        if (!(hi > lo)) {
          if (band) band.remove();
          return;
        }
        const node = band || plotDiv.appendChild(el("div", "fv-playhead"));
        node.style.left = `${lo}px`;
        node.style.width = `${Math.max(2, hi - lo)}px`;
        node.style.top = `${fl._size.t}px`;
        node.style.height = `${fl._size.h}px`;
      };

      const redraw = () => {
        if (!alive) return;
        try {
          Plotly.purge(plotDiv);
        } catch (e) {
          void e;
        }
        const fresh = el("div", "fv-plot");
        plotDiv.replaceWith(fresh);
        plotDiv = fresh;
        for (const sp of body.querySelectorAll(":scope > .wx-grid-spike")) sp.remove();
        const ok = loaded.filter((s) => s.series);
        const fig = buildFigure(f, g, gsum, ok, range);
        if (!fig) {
          plotDiv.appendChild(el("div", "wx-detail-msg", "No data. Select a station or variable."));
          return;
        }
        if (typeof window.quietHoverFigure === "function") window.quietHoverFigure(fig);
        plotDiv.style.height = `${fig.layout.height}px`;
        const p = Plotly.newPlot(plotDiv, fig.data, fig.layout, CONFIG);
        const target = plotDiv;
        const wire = () => {
          if (typeof window.wireDetailHover === "function") window.wireDetailHover(target);
          else if (typeof window.wireChartHover === "function") window.wireChartHover(target);
          if (typeof target.on === "function") target.on("plotly_afterplot", placeDay);
          placeDay();
        };
        if (p && typeof p.then === "function") p.then(wire, () => {});
        else wire();
      };

      const refresh = () => {
        const token = ++seq;
        range = windowFor(f, gsum);
        const names = stations.filter((s) => picked.has(s.name)).map((s) => s.name);
        status.textContent = names.length ? `Loading ${names.join(", ")}…` : "";
        loaded = names.map((name) => ({ name, series: null, state: "loading" }));
        drawStations();
        Promise.all(names.map((name) =>
          loadSeries(name, range[0], range[1])
            .then((p) => ({ name, series: p.series, state: "ok" }))
            .catch(() => ({ name, series: null, state: "none" }))
        )).then((list) => {
          if (!alive || token !== seq) return;
          loaded = list;
          const missing = list.filter((s) => s.state === "none").map((s) => s.name);
          status.textContent = missing.length
            ? `No data for ${missing.join(", ")}, ${dateLabel(range[0])} to ${dateLabel(range[1])}.`
            : "";
          drawStations();
          redraw();
        });
      };

      refresh();
    })
    .catch((e) => {
      if (!alive) return;
      console.warn("fire view failed", e);
      body.innerHTML = "";
      body.appendChild(el("div", "wx-detail-msg", e && e.code === "MISSING"
        ? "Fire index not found (fires/fire_index.parquet)."
        : "Fire records failed to load."));
    });

  return () => {
    alive = false;
    if (mapHandle) mapHandle.destroy();
    for (const pd of host.querySelectorAll(".fv-plot")) {
      try {
        Plotly.purge(pd);
      } catch (e) {
        void e;
      }
    }
  };
}
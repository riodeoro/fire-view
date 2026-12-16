import { R2_BASE } from "./config.js";
import { registerFile, qTable, pack, num, str } from "./duck.js";
import { mapStyle, satelliteOn, setSatellite, addCompass, PAPER, fitView } from "./fireperim.js";
import { loadFireIndex, fireTitle, sizeText } from "./fires.js";
import { FONT_FAMILY } from "./charts.js";
import { stationCoords } from "./detail.js";

const AREA_PREFIX = "data/area";
const MAP_H = 520;
const BC_BOUNDS = [{ lat: 48.2, lon: -139.1 }, { lat: 60.0, lon: -114.0 }];
const CONFIG = { responsive: true, displaylogo: false, displayModeBar: false, scrollZoom: true, showTips: false };
const BOX_CONFIG = { responsive: true, displaylogo: false, displayModeBar: false };
const FIRES_SRC = "ar-fires";
const DRAW_SRC = "ar-draw";
const STN_SRC = "ar-stations";
const FOCUS_SRC = "ar-focus";
const LAYERS = ["ar-fill", "ar-line", "ar-pts", "ar-draw-fill", "ar-draw-line", "ar-draw-pts", "ar-stn", "ar-focus-case", "ar-focus-line", "ar-focus-pt"];
const CLOSE_PX = 10;
const DUP_PX = 4;
const EASE_MS = 600;
const RETRY_MAX = 40;
const WIRE_POLL_MS = 250;
const WIRE_TRIES = 120;
const FETCH_CONCURRENCY = 6;
const MIN_BOX_N = 5;
const SEL_FILL = "#d55e00";
const SEL_EDGE = "#9a3f00";
const OFF_FILL = "#f3c9a8";
const BASE_FILL = "#898785";
const BASE_EDGE = "#6b6966";
const DRAW_COLOR = "#013366";
const STN_COLOR = "#2d2d2d";
const FOCUS_COLOR = "#2d2d2d";
const FOCUS_SAT = "#ffd84d";
const FOCUS_ZOOM = 8;
const FOCUS_OUT = 1.6;
const FOCUS_MAX = 10;
const HINT_IDLE = "Click a fire to open it, or draw an area to compare fires.";
const HINT_DRAW = "Click to add corners, double-click to finish. Esc cancels.";
const HINT_HOVER = "";

const CLASSES = [
  { key: ">=1000", label: "≥ 1,000 ha", color: "#9a3f00" },
  { key: "100-1000", label: "100–1,000 ha", color: "#d55e00" },
  { key: "<100", label: "< 100 ha", color: "#f3c9a8" },
];
const SEASON = { key: "season", label: "Normal for these dates", color: "#c8c6c4" };
const WINDOW_DAYS = 15;
const DAY_MS = 86400000;

const VARS = [
  { key: "temp_max", label: "Max temp", unit: "°C" },
  { key: "temp_min", label: "Min temp", unit: "°C" },
  { key: "rh_min", label: "Min RH", unit: "%", low: true },
  { key: "rh_max", label: "Max RH", unit: "%", low: true },
  { key: "wspd_max", label: "Gust", unit: "km/h" },
  { key: "gust_max", label: "Max gust", unit: "km/h" },
  { key: "rain_24h", label: "Rain, 24 h", unit: "mm", low: true },
  { key: "temp_13", label: "13:00 temp", unit: "°C" },
  { key: "rh_13", label: "13:00 RH", unit: "%", low: true },
  { key: "wspd_13", label: "13:00 wind", unit: "km/h" },
  { key: "ffmc_13", label: "FFMC", unit: "" },
  { key: "dmc_13", label: "DMC", unit: "" },
  { key: "dc_13", label: "DC", unit: "" },
  { key: "isi_13", label: "ISI", unit: "" },
  { key: "bui_13", label: "BUI", unit: "" },
  { key: "fwi_13", label: "FWI", unit: "" },
];
const HIGH_P = [0.9, 0.95, 0.98];
const LOW_P = [0.1, 0.05, 0.02];

let _fires = null;
let _days = null;
const _stations = new Map();

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function fmtInt(v) {
  return Number.isFinite(v) ? Math.round(v).toLocaleString("en-CA") : "–";
}

function fmtVal(v) {
  if (!Number.isFinite(v)) return "–";
  return Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-CA") : v.toFixed(1);
}

function normName(s) {
  return String(s == null ? "" : s).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function safeName(s) {
  return String(s == null ? "" : s).trim().replace(/[^A-Za-z0-9_-]/g, "_");
}

async function fetchBytes(url) {
  const res = await fetch(url, { credentials: "omit", cache: "no-cache" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

function loadAreaFires() {
  if (_fires) return _fires;
  _fires = fetch(`${R2_BASE}/${AREA_PREFIX}/fires.json`, { credentials: "omit", cache: "no-cache" })
    .then((res) => {
      if (!res.ok) {
        const err = new Error(`fires.json ${res.status}`);
        err.code = res.status === 404 ? "MISSING" : "FAILED";
        throw err;
      }
      return res.json();
    });
  _fires.catch(() => {
    _fires = null;
  });
  return _fires;
}

function loadFireDays() {
  if (_days) return _days;
  _days = (async () => {
    const bytes = await fetchBytes(`${R2_BASE}/${AREA_PREFIX}/fire_days.parquet`);
    if (!bytes) {
      const err = new Error("fire_days.parquet missing");
      err.code = "MISSING";
      throw err;
    }
    const name = "area_fire_days.parquet";
    await registerFile(name, bytes);
    const sel = ["label", "strftime(CAST(date AS DATE), '%Y-%m-%d') AS d", "CAST(area_ha AS DOUBLE) AS area_ha", "class",
      "station", "CAST(station_km AS DOUBLE) AS station_km"]
      .concat(VARS.map((v) => `CAST("${v.key}" AS DOUBLE) AS "${v.key}"`));
    const res = pack(await qTable(`SELECT ${sel.join(", ")} FROM read_parquet('${name}')`));
    const label = str(res, "label");
    const d = str(res, "d");
    const area = num(res, "area_ha");
    const cls = str(res, "class");
    const station = str(res, "station");
    const km = num(res, "station_km");
    const cols = {};
    for (const v of VARS) cols[v.key] = num(res, v.key);
    const byFire = new Map();
    for (let i = 0; i < res.n; i++) {
      const row = { label: String(label[i] || "").toUpperCase(), date: d[i], area: area[i], cls: cls[i], station: station[i], km: km[i] };
      for (const v of VARS) row[v.key] = cols[v.key][i];
      if (!byFire.has(row.label)) byFire.set(row.label, []);
      byFire.get(row.label).push(row);
    }
    return byFire;
  })();
  _days.catch(() => {
    _days = null;
  });
  return _days;
}

function dayOfYear(iso) {
  const s = String(iso || "");
  const y = Number(s.slice(0, 4));
  const ms = Date.UTC(y, Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Number.isFinite(ms) ? Math.round((ms - Date.UTC(y, 0, 1)) / DAY_MS) + 1 : 0;
}

function weightedQuantile(order, vals, cum, total, q) {
  const target = q * total;
  let lo = 0;
  let hi = order.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] >= target) hi = mid;
    else lo = mid + 1;
  }
  return vals[order[lo]];
}

function weightedSummary(vals, wts, low) {
  const n = vals.length;
  if (!n) return summary([], low);
  const order = Array.from({ length: n }, (_, k) => k).sort((a, b) => vals[a] - vals[b]);
  const cum = new Float64Array(n);
  let total = 0;
  for (let k = 0; k < n; k++) {
    total += wts[order[k]];
    cum[k] = total;
  }
  const at = (q) => weightedQuantile(order, vals, cum, total, q);
  return {
    n,
    sorted: null,
    min: vals[order[0]],
    max: vals[order[n - 1]],
    ps: (low ? LOW_P : HIGH_P).map(at),
    q1: at(0.25),
    med: at(0.5),
    q3: at(0.75),
    p02: at(0.02),
    p98: at(0.98),
  };
}

function matchedBaseline(rows, byStation) {
  const counts = new Map();
  for (const r of rows) {
    if (!r.station || !byStation.get(r.station)) continue;
    let m = counts.get(r.station);
    if (!m) {
      m = new Uint16Array(368);
      counts.set(r.station, m);
    }
    const c = dayOfYear(r.date);
    for (let k = Math.max(1, c - WINDOW_DAYS); k <= Math.min(366, c + WINDOW_DAYS); k++) m[k] += 1;
  }
  const vals = {};
  const wts = {};
  for (const v of VARS) {
    vals[v.key] = [];
    wts[v.key] = [];
  }
  let n = 0;
  for (const [name, m] of counts) {
    const s = byStation.get(name);
    for (let i = 0; i < s.n; i++) {
      const w = m[s.doy[i]];
      if (!w) continue;
      n += 1;
      for (const v of VARS) {
        const x = s[v.key][i];
        if (Number.isFinite(x)) {
          vals[v.key].push(x);
          wts[v.key].push(w);
        }
      }
    }
  }
  const out = {};
  for (const v of VARS) out[v.key] = weightedSummary(vals[v.key], wts[v.key], v.low);
  out.days = n;
  return out;
}

function loadStation(name) {
  const key = safeName(name);
  if (_stations.has(key)) return _stations.get(key);
  const p = (async () => {
    const bytes = await fetchBytes(`${R2_BASE}/${AREA_PREFIX}/stations/${encodeURIComponent(key)}.parquet`);
    if (!bytes) return null;
    const file = `area_st_${key}.parquet`;
    await registerFile(file, bytes);
    const sel = ["strftime(CAST(date AS DATE), '%Y-%m-%d') AS d"].concat(VARS.map((v) => `CAST("${v.key}" AS DOUBLE) AS "${v.key}"`));
    const res = pack(await qTable(`SELECT ${sel.join(", ")} FROM read_parquet('${file}')`));
    const d = str(res, "d");
    const doy = new Int16Array(res.n);
    for (let i = 0; i < res.n; i++) doy[i] = dayOfYear(d[i]);
    const out = { n: res.n, doy };
    for (const v of VARS) out[v.key] = num(res, v.key);
    return out;
  })();
  p.catch(() => {
    if (_stations.get(key) === p) _stations.delete(key);
  });
  _stations.set(key, p);
  return p;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k], k);
    }
  });
  await Promise.all(workers);
  return out;
}

export function encodePoly(poly) {
  return (poly || []).map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(";");
}

export function decodePoly(text) {
  if (!text) return null;
  const pts = String(text).split(";").map((p) => p.split(",").map(Number));
  const ok = pts.filter((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
  return ok.length >= 3 ? ok : null;
}

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function cross(ax, ay, bx, by, cx, cy) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segsCross(a, b, c, d) {
  const d1 = cross(c[0], c[1], d[0], d[1], a[0], a[1]);
  const d2 = cross(c[0], c[1], d[0], d[1], b[0], b[1]);
  const d3 = cross(a[0], a[1], b[0], b[1], c[0], c[1]);
  const d4 = cross(a[0], a[1], b[0], b[1], d[0], d[1]);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

function polyBox(poly) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

function fireInPoly(f, poly, box) {
  if (!f.rings || !f.rings.length) return Number.isFinite(f.lon) && Number.isFinite(f.lat) && inRing(f.lon, f.lat, poly);
  const b = f.bbox;
  if (b && (b[2] < box[0] || b[0] > box[2] || b[3] < box[1] || b[1] > box[3])) return false;
  for (const ring of f.rings) {
    for (const p of ring) if (inRing(p[0], p[1], poly)) return true;
    for (const p of poly) if (inRing(p[0], p[1], ring)) return true;
    for (let i = 0; i < ring.length - 1; i++) {
      for (let j = 0; j < poly.length; j++) {
        if (segsCross(ring[i], ring[i + 1], poly[j], poly[(j + 1) % poly.length])) return true;
      }
    }
  }
  return false;
}

function quantile(sorted, q) {
  const n = sorted.length;
  if (!n) return NaN;
  const h = (n - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.min(n - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

function summary(values, low) {
  const s = Float64Array.from(values.filter(Number.isFinite)).sort();
  const ps = (low ? LOW_P : HIGH_P).map((q) => quantile(s, q));
  return {
    n: s.length,
    sorted: s,
    min: s.length ? s[0] : NaN,
    max: s.length ? s[s.length - 1] : NaN,
    ps,
    q1: quantile(s, 0.25),
    med: quantile(s, 0.5),
    q3: quantile(s, 0.75),
    p02: quantile(s, 0.02),
    p98: quantile(s, 0.98),
  };
}

export function mountAreaView(host, opts) {
  host.innerHTML = "";
  let alive = true;
  let plot = null;
  let boxPlot = null;
  let gl = null;
  let home = null;
  let fires = null;
  let days = null;
  let index = null;
  let poly = decodePoly(opts.poly);
  let mode = "idle";
  let verts = [];
  let cursor = null;
  let selected = [];
  const memo = opts.memo || {};
  if (memo.poly !== encodePoly(poly)) {
    memo.poly = encodePoly(poly);
    memo.excluded = [];
    memo.view = null;
  }
  const excluded = new Set(memo.excluded || []);
  let cls = CLASSES.some((c) => c.key === memo.cls) ? memo.cls : CLASSES[0].key;
  const months = new Set(memo.months || []);
  const remember = () => {
    memo.poly = encodePoly(poly);
    memo.cls = cls;
    memo.months = Array.from(months);
    memo.excluded = Array.from(excluded);
  };
  let token = 0;
  let side = null;
  let drawBtn = null;
  let hintEl = null;
  let coords = new Map();
  let usedStations = new Map();
  let focus = null;
  let focusEl = null;
  const body = el("div", "fv-mappanel");
  host.appendChild(body);
  const res = el("div", "ar-res");
  host.appendChild(res);
  const wait = el("div", "wx-plot-wait");
  wait.style.height = MAP_H + "px";
  wait.appendChild(el("div", "wx-plot-spin"));
  body.appendChild(wait);

  const findGl = () => {
    if (gl) return gl;
    const sub = plot && plot._fullLayout && plot._fullLayout.map && plot._fullLayout.map._subplot;
    gl = sub && sub.map ? sub.map : null;
    return gl;
  };

  const selSet = () => new Set(selected);

  const firesData = () => {
    const on = selSet();
    const feats = [];
    for (const [label, f] of Object.entries(fires)) {
      const sel = on.has(label) ? (excluded.has(label) ? 2 : 1) : 0;
      if (f.rings && f.rings.length) {
        feats.push({
          type: "Feature",
          geometry: f.rings.length === 1 ? { type: "Polygon", coordinates: [f.rings[0]] } : { type: "MultiPolygon", coordinates: f.rings.map((r) => [r]) },
          properties: { label, sel },
        });
      } else if (Number.isFinite(f.lon) && Number.isFinite(f.lat)) {
        feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [f.lon, f.lat] }, properties: { label, sel } });
      }
    }
    const rank = (x) => (x === 1 ? 2 : x === 2 ? 1 : 0);
    feats.sort((a, b) => rank(a.properties.sel) - rank(b.properties.sel));
    return { type: "FeatureCollection", features: feats };
  };

  const drawData = () => {
    const feats = [];
    const pts = mode === "draw" ? verts : poly || [];
    if (mode !== "draw" && poly && poly.length >= 3) {
      feats.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [poly.concat([poly[0]])] }, properties: {} });
    } else if (mode === "draw" && verts.length) {
      const line = cursor ? verts.concat([cursor]) : verts.slice();
      if (line.length >= 2) feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: line }, properties: {} });
    }
    for (const p of pts) feats.push({ type: "Feature", geometry: { type: "Point", coordinates: p }, properties: {} });
    return { type: "FeatureCollection", features: feats };
  };

  const stationsData = () => ({
    type: "FeatureCollection",
    features: Array.from(usedStations.entries())
      .map(([name, n]) => {
        const c = coords.get(normName(name));
        return c ? { type: "Feature", geometry: { type: "Point", coordinates: [c.lon, c.lat] }, properties: { name, n } } : null;
      })
      .filter(Boolean),
  });

  const focusData = () => {
    const feats = [];
    if (focus) {
      const f = fires && fires[focus];
      if (f && f.rings && f.rings.length) {
        for (const r of f.rings) feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: r }, properties: {} });
      } else {
        const g = index && index.byLabel.get(focus);
        const lon = f && Number.isFinite(f.lon) ? f.lon : g && g.lon;
        const lat = f && Number.isFinite(f.lat) ? f.lat : g && g.lat;
        if (Number.isFinite(lon) && Number.isFinite(lat)) feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: {} });
      }
    }
    return { type: "FeatureCollection", features: feats };
  };

  const refreshSource = (id, data) => {
    const map = findGl();
    const src = map && map.getSource(id);
    if (src && typeof src.setData === "function") src.setData(data);
  };

  const selCase = (on, off, dim) => ["match", ["get", "sel"], 1, on, 2, dim, off];
  const focusColor = () => (satelliteOn() ? FOCUS_SAT : FOCUS_COLOR);
  const focusCase = () => (satelliteOn() ? "rgba(0,0,0,0.75)" : "rgba(255,255,255,0.9)");
  const fillOpacity = () => (satelliteOn() ? selCase(0.35, 0.15, 0.25) : selCase(0.55, 0.22, 0.45));
  const edgeColor = () => selCase(SEL_EDGE, satelliteOn() ? "#ffffff" : BASE_EDGE, SEL_FILL);

  const addLayers = () => {
    const map = findGl();
    if (!map || !alive || !fires) return;
    if (!map.getSource(FIRES_SRC)) map.addSource(FIRES_SRC, { type: "geojson", data: firesData() });
    if (!map.getSource(DRAW_SRC)) map.addSource(DRAW_SRC, { type: "geojson", data: drawData() });
    if (!map.getSource(STN_SRC)) map.addSource(STN_SRC, { type: "geojson", data: stationsData() });
    if (!map.getSource(FOCUS_SRC)) map.addSource(FOCUS_SRC, { type: "geojson", data: focusData() });
    if (!map.getLayer("ar-fill")) {
      map.addLayer({
        id: "ar-fill", type: "fill", source: FIRES_SRC, filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": selCase(SEL_FILL, BASE_FILL, OFF_FILL), "fill-opacity": fillOpacity() },
      });
    }
    if (!map.getLayer("ar-line")) {
      map.addLayer({
        id: "ar-line", type: "line", source: FIRES_SRC, filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "line-color": edgeColor(), "line-width": selCase(1.1, 0.5, 0.8), "line-opacity": 0.9 },
      });
    }
    if (!map.getLayer("ar-pts")) {
      map.addLayer({
        id: "ar-pts", type: "circle", source: FIRES_SRC, filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 3.5, "circle-color": selCase(SEL_FILL, BASE_FILL, OFF_FILL), "circle-stroke-color": "#353433", "circle-stroke-width": 0.8 },
      });
    }
    if (!map.getLayer("ar-draw-fill")) {
      map.addLayer({
        id: "ar-draw-fill", type: "fill", source: DRAW_SRC, filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": DRAW_COLOR, "fill-opacity": 0.06 },
      });
    }
    if (!map.getLayer("ar-draw-line")) {
      map.addLayer({
        id: "ar-draw-line", type: "line", source: DRAW_SRC, filter: ["!=", ["geometry-type"], "Point"],
        paint: { "line-color": satelliteOn() ? "#ffffff" : DRAW_COLOR, "line-width": 2 },
      });
    }
    if (!map.getLayer("ar-draw-pts")) {
      map.addLayer({
        id: "ar-draw-pts", type: "circle", source: DRAW_SRC, filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 4, "circle-color": "#ffffff", "circle-stroke-color": DRAW_COLOR, "circle-stroke-width": 2 },
      });
    }
    if (!map.getLayer("ar-focus-case")) {
      map.addLayer({
        id: "ar-focus-case", type: "line", source: FOCUS_SRC, filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": focusCase(), "line-width": 6 },
      });
    }
    if (!map.getLayer("ar-focus-line")) {
      map.addLayer({
        id: "ar-focus-line", type: "line", source: FOCUS_SRC, filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": focusColor(), "line-width": 2.5 },
      });
    }
    if (!map.getLayer("ar-focus-pt")) {
      map.addLayer({
        id: "ar-focus-pt", type: "circle", source: FOCUS_SRC, filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 7, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": focusColor(), "circle-stroke-width": 2.5 },
      });
    }
    if (!map.getLayer("ar-stn")) {
      map.addLayer({
        id: "ar-stn", type: "circle", source: STN_SRC,
        paint: { "circle-radius": 4, "circle-color": STN_COLOR, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 },
      });
    }
  };

  const tryAdd = (tries) => {
    const map = findGl();
    if (!map || !alive) return;
    try {
      addLayers();
    } catch (e) {
      if (tries >= RETRY_MAX) {
        console.warn("area map layers failed", e);
        return;
      }
      map.once("idle", () => tryAdd(tries + 1));
    }
  };

  const setHint = () => {
    if (!hintEl) return;
    hintEl.textContent = mode === "draw" ? HINT_DRAW : poly ? HINT_HOVER : HINT_IDLE;
  };

  const updateSide = () => {
    if (!side) return;
    const inc = selected.filter((l) => !excluded.has(l));
    side.count.textContent = poly ? fmtInt(inc.length) + (excluded.size ? ` of ${fmtInt(selected.length)}` : "") : "–";
    let nd = 0;
    for (const l of inc) nd += (days.get(l) || []).length;
    side.days.textContent = poly ? fmtInt(nd) : "–";
  };

  const viewFor = (pts, out, cap, width) => {
    const v = fitView(pts.map(([lon, lat]) => ({ lon, lat })), width || 700, MAP_H);
    return { center: v.center, zoom: Math.max(4, Math.min(cap || 22, v.zoom - (out || 0.3))) };
  };

  const focusPoints = (label) => {
    const f = fires && fires[label];
    if (f && f.bbox) return { pts: [[f.bbox[0], f.bbox[1]], [f.bbox[2], f.bbox[3]]], point: false };
    const g = index && index.byLabel.get(label);
    const lon = f && Number.isFinite(f.lon) ? f.lon : g && g.lon;
    const lat = f && Number.isFinite(f.lat) ? f.lat : g && g.lat;
    return Number.isFinite(lon) && Number.isFinite(lat) ? { pts: [[lon, lat]], point: true } : null;
  };

  const focusView = (label, width) => {
    const fp = focusPoints(label);
    if (!fp) return null;
    if (fp.point) return { center: { lon: fp.pts[0][0], lat: fp.pts[0][1] }, zoom: FOCUS_ZOOM };
    return viewFor(fp.pts, FOCUS_OUT, FOCUS_MAX, width);
  };

  const applyPoly = (keep) => {
    if (!fires) return;
    if (!keep) excluded.clear();
    if (poly) {
      const box = polyBox(poly);
      selected = Object.keys(fires).filter((label) => fireInPoly(fires[label], poly, box));
    } else {
      selected = [];
    }
    refreshSource(FIRES_SRC, firesData());
    refreshSource(DRAW_SRC, drawData());
    updateSide();
    setHint();
    renderResults();
  };

  const startDraw = () => {
    const map = findGl();
    mode = "draw";
    verts = [];
    cursor = null;
    if (map) {
      map.doubleClickZoom.disable();
      map.getCanvas().style.cursor = "crosshair";
    }
    if (drawBtn) {
      drawBtn.textContent = "Finish";
      drawBtn.classList.add("on");
    }
    refreshSource(DRAW_SRC, drawData());
    setHint();
  };

  const stopDraw = () => {
    const map = findGl();
    mode = "idle";
    cursor = null;
    if (map) {
      map.getCanvas().style.cursor = "";
      setTimeout(() => {
        if (alive && mode === "idle") map.doubleClickZoom.enable();
      }, 0);
    }
    if (drawBtn) {
      drawBtn.textContent = "Draw area";
      drawBtn.classList.remove("on");
    }
  };

  const finishDraw = () => {
    if (verts.length < 3) return;
    poly = verts.slice();
    verts = [];
    stopDraw();
    if (typeof opts.onPoly === "function") opts.onPoly(encodePoly(poly));
    applyPoly();
  };

  const cancelDraw = () => {
    verts = [];
    stopDraw();
    refreshSource(DRAW_SRC, drawData());
    setHint();
  };

  const clearArea = () => {
    if (mode === "draw") stopDraw();
    poly = null;
    verts = [];
    if (typeof opts.onPoly === "function") opts.onPoly("");
    applyPoly();
  };

  const pxDist = (map, a, b) => {
    const pa = map.project(a);
    const pb = map.project(b);
    return Math.hypot(pa.x - pb.x, pa.y - pb.y);
  };

  const onKey = (e) => {
    if (e.key === "Escape" && mode === "draw") cancelDraw();
  };
  window.addEventListener("keydown", onKey);

  const showFocus = () => {
    if (!focusEl) return;
    focusEl.innerHTML = "";
    if (!focus) return;
    const g = index && index.byLabel.get(focus);
    focusEl.appendChild(el("div", "fp-muted", "Selected"));
    focusEl.appendChild(el("div", "fp-sel", g ? fireTitle(g) : focus));
    if (g) focusEl.appendChild(el("div", null, `${g.start} · ${sizeText(g.size)}`));
    const n = (days.get(focus) || []).length;
    if (n) focusEl.appendChild(el("div", null, `${fmtInt(n)} growth day${n === 1 ? "" : "s"}`));
    if (fires && !fires[focus]) focusEl.appendChild(el("div", "fp-muted", "Start location only."));
    const open = el("button", "fp-tool fp-open", "Open fire");
    open.type = "button";
    const target = focus;
    open.addEventListener("click", () => {
      if (typeof opts.onOpen === "function") opts.onOpen(target);
    });
    focusEl.appendChild(open);
  };

  const focusFire = (label) => {
    focus = label ? String(label).toUpperCase() : null;
    refreshSource(FOCUS_SRC, focusData());
    showFocus();
    const map = findGl();
    if (!map || !focus) return;
    const v = focusView(focus, plot.clientWidth);
    if (v) map.easeTo({ center: [v.center.lon, v.center.lat], zoom: v.zoom, duration: EASE_MS });
  };

  const fireName = (label) => {
    const f = index && index.byLabel.get(label);
    return f ? fireTitle(f) : label;
  };

  const build = () => {
    body.innerHTML = "";
    const grid = el("div", "fp-grid");
    const stage = el("div", "fp-stage");
    stage.style.height = MAP_H + "px";
    plot = el("div", "fp-map");
    const tip = el("div", "fp-tip");
    const tools = el("div", "fp-tools");
    drawBtn = el("button", "fp-tool", "Draw area");
    drawBtn.type = "button";
    const clearBtn = el("button", "fp-tool", "Clear");
    clearBtn.type = "button";
    const resetBtn = el("button", "fp-tool", "Reset");
    resetBtn.type = "button";
    const satBtn = el("button", "fp-tool" + (satelliteOn() ? " on" : ""), "Satellite");
    satBtn.type = "button";
    satBtn.setAttribute("aria-pressed", satelliteOn() ? "true" : "false");
    tools.appendChild(satBtn);
    tools.appendChild(drawBtn);
    tools.appendChild(clearBtn);
    tools.appendChild(resetBtn);
    stage.appendChild(plot);
    stage.appendChild(tip);
    stage.appendChild(tools);
    const compass = addCompass(stage, () => findGl());
    grid.appendChild(stage);

    const panel = el("div", "fp-side");
    const block = (k) => {
      const d = el("div");
      d.appendChild(el("div", "fp-muted", k));
      const big = el("div", "fp-big", "–");
      d.appendChild(big);
      panel.appendChild(d);
      return big;
    };
    const count = block("Fires in area");
    const dcount = block("Growth days");
    hintEl = el("div", "fp-muted fp-hint", HINT_IDLE);
    panel.appendChild(hintEl);
    focusEl = el("div", "fp-focus");
    panel.appendChild(focusEl);
    grid.appendChild(panel);
    body.appendChild(grid);
    side = { count, days: dcount };
    updateSide();
    setHint();

    home = fitView(BC_BOUNDS, stage.clientWidth || 700, MAP_H);
    const startFocus = focus;
    const start = (focus && focusView(focus, stage.clientWidth)) || memo.view || (poly && viewFor(poly, 0.3, 22, stage.clientWidth)) || home;
    const layout = {
      height: MAP_H,
      margin: { l: 0, r: 0, t: 0, b: 0 },
      showlegend: false,
      paper_bgcolor: PAPER,
      map: { style: mapStyle(), center: start.center, zoom: start.zoom },
    };
    const traces = [{ type: "scattermap", mode: "markers", lon: [], lat: [], hoverinfo: "skip", showlegend: false }];

    const showHover = (label, pt) => {
      const map = findGl();
      if (label && label.station) {
        if (map && mode !== "draw") map.getCanvas().style.cursor = "";
        tip.innerHTML = "";
        tip.appendChild(el("div", null, label.station));
        tip.appendChild(el("div", "fp-tipsub", `Used on ${fmtInt(label.n)} growth day${label.n === 1 ? "" : "s"}`));
        tip.style.display = "block";
        tip.style.transform = `translate(${Math.round(pt.x + 12)}px, ${Math.round(pt.y + 12)}px)`;
        return;
      }
      if (map && mode !== "draw") map.getCanvas().style.cursor = label ? "pointer" : "";
      if (!label) {
        tip.style.display = "none";
        return;
      }
      const f = index && index.byLabel.get(label);
      const n = (days.get(label) || []).length;
      tip.innerHTML = "";
      tip.appendChild(el("div", null, fireName(label)));
      const sub = [];
      if (f) sub.push(f.start, sizeText(f.size));
      if (n) sub.push(`${fmtInt(n)} growth day${n === 1 ? "" : "s"}`);
      if (sub.length) tip.appendChild(el("div", "fp-tipsub", sub.join(" · ")));
      tip.style.display = "block";
      tip.style.transform = `translate(${Math.round(pt.x + 12)}px, ${Math.round(pt.y + 12)}px)`;
    };

    const hitAt = (pt) => {
      const map = findGl();
      if (!map || !map.getLayer("ar-fill")) return null;
      if (map.getLayer("ar-stn")) {
        const st = map.queryRenderedFeatures([[pt.x - 5, pt.y - 5], [pt.x + 5, pt.y + 5]], { layers: ["ar-stn"] });
        if (st.length) return { station: st[0].properties.name, n: Number(st[0].properties.n) };
      }
      const feats = map.queryRenderedFeatures([[pt.x - 3, pt.y - 3], [pt.x + 3, pt.y + 3]], { layers: ["ar-fill", "ar-pts"] });
      if (!feats.length) return null;
      feats.sort((a, b) => (b.properties.sel || 0) - (a.properties.sel || 0));
      return feats[0].properties.label;
    };

    let wired = false;
    let polls = 0;
    const wire = () => {
      if (wired || !alive) return;
      const map = findGl();
      if (!map) {
        if (polls++ < WIRE_TRIES) setTimeout(wire, WIRE_POLL_MS);
        return;
      }
      wired = true;
      compass.wire(map);
      tryAdd(0);
      map.on("moveend", () => {
        const c = map.getCenter();
        memo.view = { center: { lon: c.lng, lat: c.lat }, zoom: map.getZoom() };
      });
      map.on("styledata", () => {
        if (alive && fires && LAYERS.some((id) => !map.getLayer(id))) tryAdd(0);
      });
      let moveFrame = 0;
      let moveEvent = null;
      map.on("mousemove", (e) => {
        moveEvent = e;
        if (moveFrame) return;
        moveFrame = requestAnimationFrame(() => {
          moveFrame = 0;
          if (alive && moveEvent) onMove(moveEvent);
        });
      });
      const onMove = (e) => {
        if (mode === "draw") {
          cursor = [e.lngLat.lng, e.lngLat.lat];
          refreshSource(DRAW_SRC, drawData());
          showHover(null, null);
          return;
        }
        showHover(hitAt(e.point), e.point);
      };
      map.on("mouseout", () => {
        if (mode === "draw") {
          cursor = null;
          refreshSource(DRAW_SRC, drawData());
        }
        showHover(null, null);
      });
      map.on("click", (e) => {
        if (mode === "draw") {
          const p = [e.lngLat.lng, e.lngLat.lat];
          if (verts.length >= 3 && pxDist(map, verts[0], p) <= CLOSE_PX) {
            finishDraw();
            return;
          }
          if (verts.length && pxDist(map, verts[verts.length - 1], p) <= DUP_PX) return;
          verts.push(p);
          refreshSource(DRAW_SRC, drawData());
          return;
        }
        const label = hitAt(e.point);
        if (typeof label === "string" && typeof opts.onOpen === "function") opts.onOpen(label);
      });
      map.on("dblclick", (e) => {
        if (mode !== "draw") return;
        e.preventDefault();
        finishDraw();
      });
      drawBtn.addEventListener("click", () => {
        if (mode === "draw") {
          if (verts.length >= 3) finishDraw();
          else cancelDraw();
        } else {
          startDraw();
        }
      });
      clearBtn.addEventListener("click", clearArea);
      satBtn.addEventListener("click", () => {
        setSatellite(map, !satelliteOn());
        satBtn.classList.toggle("on", satelliteOn());
        satBtn.setAttribute("aria-pressed", satelliteOn() ? "true" : "false");
        try {
          if (map.getLayer("ar-line")) map.setPaintProperty("ar-line", "line-color", edgeColor());
          if (map.getLayer("ar-fill")) map.setPaintProperty("ar-fill", "fill-opacity", fillOpacity());
          if (map.getLayer("ar-focus-case")) map.setPaintProperty("ar-focus-case", "line-color", focusCase());
          if (map.getLayer("ar-focus-line")) map.setPaintProperty("ar-focus-line", "line-color", focusColor());
          if (map.getLayer("ar-focus-pt")) map.setPaintProperty("ar-focus-pt", "circle-stroke-color", focusColor());
          if (map.getLayer("ar-draw-line")) map.setPaintProperty("ar-draw-line", "line-color", satelliteOn() ? "#ffffff" : DRAW_COLOR);
        } catch (e) {
          void e;
        }
      });
      resetBtn.addEventListener("click", () => {
        focus = null;
        refreshSource(FOCUS_SRC, focusData());
        showFocus();
        if (typeof opts.onUnfocus === "function") opts.onUnfocus();
        map.easeTo({ center: [home.center.lon, home.center.lat], zoom: home.zoom, pitch: 0, bearing: 0, duration: EASE_MS });
      });
      if (focus && focus !== startFocus) focusFire(focus);
    };
    const done = Plotly.newPlot(plot, traces, layout, CONFIG);
    if (done && typeof done.then === "function") done.then(wire, wire);
    wire();
  };

  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthOf = (d) => Number(String(d.date || "").slice(5, 7));
  const monthOk = (d) => !months.size || months.has(monthOf(d));

  const monthSeg = (present) => {
    const box = el("div", "fv-chips");
    const all = el("button", "fv-chip" + (months.size ? "" : " on"), "All");
    all.type = "button";
    all.addEventListener("click", () => {
      if (!months.size) return;
      months.clear();
      renderResults();
    });
    box.appendChild(all);
    for (const m of present) {
      const b = el("button", "fv-chip" + (months.has(m) ? " on" : ""), MONTH_NAMES[m - 1]);
      b.type = "button";
      b.addEventListener("click", () => {
        if (months.has(m)) months.delete(m);
        else months.add(m);
        renderResults();
      });
      box.appendChild(b);
    }
    return box;
  };

  const classSeg = () => {
    const box = el("div", "fv-seg");
    for (const c of CLASSES) {
      const b = el("button", c.key === cls ? "on" : null, c.label);
      b.type = "button";
      b.addEventListener("click", () => {
        if (cls === c.key) return;
        cls = c.key;
        renderResults();
      });
      box.appendChild(b);
    }
    return box;
  };

  const statsTable = (groups, season) => {
    const table = el("table", "wx-ol-table ar-table");
    const h1 = el("tr");
    const th = (text, cn, span) => {
      const c = el("th", cn || null, text);
      if (span) c.colSpan = span;
      return c;
    };
    h1.appendChild(th("", "m"));
    h1.appendChild(th(`Growth days ${CLASSES.find((c) => c.key === cls).label}`, "grp", 7));
    h1.appendChild(th(`Normal for these dates (±${WINDOW_DAYS} days, all years)`, "grp", 4));
    table.appendChild(h1);
    const h2 = el("tr");
    for (const [t, cn] of [["Variable", "m"], ["Days", "grp"], ["Min", null], ["P90", null], ["P95", null], ["P98", null], ["Max", null], ["Beyond normal P90", null],
      ["Days", "grp"], ["P90", null], ["P95", null], ["P98", null]]) h2.appendChild(th(t, cn));
    table.appendChild(h2);
    for (const v of VARS) {
      const s = groups[cls][v.key];
      const b = season[v.key];
      const tr = el("tr");
      const name = el("td", "m");
      name.appendChild(document.createTextNode(v.unit ? `${v.label} (${v.unit})` : v.label));
      if (v.low) name.appendChild(el("span", "r", " · low tail"));
      tr.appendChild(name);
      const cell = (val, cn, title) => {
        const td = el("td", cn || null, val);
        if (title) td.title = title;
        tr.appendChild(td);
      };
      const tails = v.low ? ["P10", "P5", "P2"] : ["P90", "P95", "P98"];
      cell(fmtInt(s.n), "grp");
      cell(fmtVal(s.min));
      s.ps.forEach((x, k) => cell(fmtVal(x), "ar-hi", tails[k]));
      cell(fmtVal(s.max));
      const edge = b ? b.ps[0] : NaN;
      let beyond = NaN;
      if (s.n && Number.isFinite(edge)) {
        let k = 0;
        for (const x of s.sorted) if (v.low ? x < edge : x > edge) k += 1;
        beyond = (100 * k) / s.n;
      }
      cell(Number.isFinite(beyond) ? `${Math.round(beyond)}%` : "–", null,
        v.low ? "Share of growth days below the normal 10th percentile (10% expected)" : "Share of growth days above the normal 90th percentile (10% expected)");
      cell(fmtInt(b ? b.n : NaN), "grp");
      (b ? b.ps : [NaN, NaN, NaN]).forEach((x, k) => cell(fmtVal(x), null, tails[k]));
      table.appendChild(tr);
    }
    return table;
  };

  const dotFigure = (groups, normal) => {
    const cols = 4;
    const rows = Math.ceil(VARS.length / cols);
    const gapX = 0.06;
    const gapY = 0.1;
    const w = (1 - gapX * (cols - 1)) / cols;
    const h = (1 - gapY * (rows - 1)) / rows;
    const cats = [SEASON].concat(CLASSES.slice().reverse());
    const data = [];
    const layout = {
      height: rows * 170 + 50,
      margin: { l: 132, r: 16, t: 28, b: 24 },
      paper_bgcolor: "white",
      plot_bgcolor: "white",
      font: { size: 11, color: "#474543", family: FONT_FAMILY },
      showlegend: false,
      hovermode: "closest",
      hoverlabel: { bgcolor: "white", bordercolor: "#d8d8d8", font: { color: "#2d2d2d" } },
      annotations: [],
    };
    VARS.forEach((v, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const n = i + 1;
      const sfx = n === 1 ? "" : String(n);
      const x0 = c * (w + gapX);
      const y1 = 1 - r * (h + gapY);
      layout["xaxis" + sfx] = {
        domain: [x0, x0 + w], anchor: "y" + sfx, gridcolor: "#edebe9", zeroline: false,
        showline: true, linecolor: "#d8d8d8", tickfont: { size: 10, color: "#6b6966" }, fixedrange: true,
      };
      layout["yaxis" + sfx] = {
        domain: [y1 - h, y1], anchor: "x" + sfx, type: "category",
        categoryorder: "array", categoryarray: cats.map((k) => k.label).reverse(),
        showticklabels: c === 0, tickfont: { size: 10, color: "#474543" }, showgrid: true, gridcolor: "#f3f2f1", fixedrange: true,
      };
      layout.annotations.push({
        text: (v.unit ? `${v.label} (${v.unit})` : v.label) + (v.low ? " · low tail" : ""),
        xref: "paper", yref: "paper", x: x0, y: y1, xanchor: "left", yanchor: "bottom",
        showarrow: false, font: { size: 12, color: "#2d2d2d" },
      });
      const tails = v.low ? ["P10", "P5", "P2"] : ["P90", "P95", "P98"];
      for (const k of cats) {
        const s = k.key === "season" ? normal[v.key] : groups[k.key][v.key];
        if (!s || s.n < MIN_BOX_N) continue;
        const xs = [s.med].concat(s.ps);
        const names = ["Median"].concat(tails);
        data.push({
          type: "scatter", mode: "lines", x: [s.med, s.ps[2]], y: [k.label, k.label],
          xaxis: "x" + sfx, yaxis: "y" + sfx, hoverinfo: "skip",
          line: { color: k.key === "season" ? "#9f9d9c" : k.color, width: 2 },
        });
        data.push({
          type: "scatter", mode: "markers", x: xs, y: xs.map(() => k.label),
          xaxis: "x" + sfx, yaxis: "y" + sfx,
          marker: {
            size: [7, 7, 8, 9],
            symbol: ["circle-open", "circle", "circle", "circle"],
            color: k.key === "season" ? "#6b6966" : k.color,
            line: { color: k.key === "season" ? "#6b6966" : k.color, width: 1.5 },
          },
          customdata: names,
          hovertemplate: `${k.label}, ${fmtInt(s.n)} days<br>%{customdata} %{x:.1f}<extra></extra>`,
        });
      }
    });
    return { data, layout };
  };

  const fireTable = (inArea) => {
    const wrap = el("div", "fv-table-wrap");
    const table = el("table", "wx-ol-table ar-fires");
    const h = el("tr");
    for (const [t, cn] of [["", "m"], ["Fire", "m"], ["Start", null], ["Final size (ha)", null], ["Days ≥ 1,000 ha", null],
      ["100–1,000", null], ["< 100", null], ["Largest day (ha)", null], ["Station", "m"]]) h.appendChild(el("th", cn, t));
    table.appendChild(h);
    for (const r of inArea) {
      const tr = el("tr", excluded.has(r.label) ? "off" : null);
      const tdc = el("td", "m");
      const box = el("input");
      box.type = "checkbox";
      box.checked = !excluded.has(r.label);
      box.title = "Include in the statistics";
      box.addEventListener("change", () => {
        if (box.checked) excluded.delete(r.label);
        else excluded.add(r.label);
        refreshSource(FIRES_SRC, firesData());
        updateSide();
        renderResults();
      });
      tdc.appendChild(box);
      tr.appendChild(tdc);
      const name = el("td", "m");
      const a = el("a", "ar-link", fireName(r.label));
      a.href = "#";
      a.addEventListener("click", (e) => {
        e.preventDefault();
        if (typeof opts.onOpen === "function") opts.onOpen(r.label);
      });
      name.appendChild(a);
      tr.appendChild(name);
      tr.appendChild(el("td", null, r.start || "–"));
      tr.appendChild(el("td", null, fmtInt(r.size)));
      tr.appendChild(el("td", null, fmtInt(r.counts[">=1000"])));
      tr.appendChild(el("td", null, fmtInt(r.counts["100-1000"])));
      tr.appendChild(el("td", null, fmtInt(r.counts["<100"])));
      tr.appendChild(el("td", null, r.top ? `${fmtInt(r.top.area)} · ${r.top.date.slice(5)}` : "–"));
      tr.appendChild(el("td", "m", r.station ? `${r.station} · ${fmtInt(r.km)} km` : "–"));
      table.appendChild(tr);
    }
    wrap.appendChild(table);
    return wrap;
  };

  const renderResults = () => {
    const t = ++token;
    remember();
    if (boxPlot) {
      try {
        Plotly.purge(boxPlot);
      } catch (e) {
        void e;
      }
      boxPlot = null;
    }
    res.innerHTML = "";
    usedStations = new Map();
    if (!poly || !selected.length) refreshSource(STN_SRC, stationsData());
    if (!poly) {
      return;
    }
    if (!selected.length) {
      res.appendChild(el("div", "wx-detail-msg", "No fires with CFSDS daily growth touch this area."));
      return;
    }
    const inArea = selected.map((label) => {
      const list = days.get(label) || [];
      const f = index && index.byLabel.get(label);
      const counts = { ">=1000": 0, "100-1000": 0, "<100": 0 };
      let top = null;
      const st = new Map();
      for (const d of list) {
        if (!monthOk(d)) continue;
        if (counts[d.cls] !== undefined) counts[d.cls] += 1;
        if (!top || d.area > top.area) top = d;
        if (d.station) {
          const e = st.get(d.station) || { n: 0, km: d.km };
          e.n += 1;
          st.set(d.station, e);
        }
      }
      let station = null;
      let km = NaN;
      for (const [name, e] of st) {
        if (!station || e.n > st.get(station).n) {
          station = name;
          km = e.km;
        }
      }
      return { label, start: f ? f.start : null, size: f ? f.size : NaN, counts, top, station, km };
    });
    inArea.sort((a, b) => (Number.isFinite(b.size) ? b.size : -1) - (Number.isFinite(a.size) ? a.size : -1));
    const inc = inArea.filter((r) => !excluded.has(r.label));
    const present = Array.from(new Set(selected.flatMap((l) => (days.get(l) || []).map(monthOf)))).filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b);
    for (const m of Array.from(months)) if (!present.includes(m)) months.delete(m);
    const rowsIn = [];
    for (const r of inc) for (const d of days.get(r.label) || []) if (monthOk(d)) rowsIn.push(d);
    const withStation = rowsIn.filter((d) => d.station);
    const stations = Array.from(new Set(withStation.map((d) => d.station))).sort();
    for (const d of withStation) usedStations.set(d.station, (usedStations.get(d.station) || 0) + 1);
    refreshSource(STN_SRC, stationsData());

    const facts = el("div", "fv-facts");
    const fact = (k, v) => {
      const d = el("div", "fv-fact");
      d.appendChild(el("div", "k", k));
      d.appendChild(el("div", "v", v));
      facts.appendChild(d);
    };
    fact("Fires", fmtInt(inc.length));
    for (const c of CLASSES) fact(`Days ${c.label}`, fmtInt(rowsIn.filter((d) => d.cls === c.key).length));
    fact("Days with a station", `${fmtInt(withStation.length)} of ${fmtInt(rowsIn.length)}`);
    fact("Stations", fmtInt(stations.length));
    res.appendChild(facts);

    const mrow = el("div", "fv-row");
    mrow.appendChild(el("span", "wx-ol-label", "Months"));
    mrow.appendChild(monthSeg(present));
    res.appendChild(mrow);
    const row = el("div", "fv-row");
    row.appendChild(el("span", "wx-ol-label", "Growth class"));
    row.appendChild(classSeg());
    res.appendChild(row);
    if (!withStation.length) {
      res.appendChild(el("div", "wx-detail-msg", "No weather station within 75 km of these fires on their growth days."));
      res.appendChild(el("div", "fv-sub", `Fires in the area (${fmtInt(inArea.length)})`));
      res.appendChild(fireTable(inArea));
      return;
    }
    const tableHost = el("div", "fv-table-wrap");
    const holdWait = el("div", "wx-plot-wait");
    holdWait.style.height = "120px";
    holdWait.appendChild(el("div", "wx-plot-spin"));
    tableHost.appendChild(holdWait);
    res.appendChild(tableHost);
    res.appendChild(el("div", "wx-ol-note",
      "Beyond normal P90: share of growth days past the normal P90 (P10 for low tail). 10% is expected by chance."));
    res.appendChild(el("div", "fv-sub", "Tail percentiles"));
    const boxHost = el("div", "ar-boxes");
    res.appendChild(boxHost);
    res.appendChild(el("div", "wx-ol-note",
      `Open dot: median. Solid dots: P90, P95, P98 (P10, P5, P2 for low tail). Normal: same stations, ±${WINDOW_DAYS} days of each growth day, all years.`));
    res.appendChild(el("div", "fv-sub", `Fires in the area (${fmtInt(inArea.length)})`));
    res.appendChild(fireTable(inArea));

    const groups = {};
    for (const c of CLASSES) {
      groups[c.key] = {};
      const sub = withStation.filter((d) => d.cls === c.key);
      for (const v of VARS) groups[c.key][v.key] = summary(sub.map((d) => d[v.key]), v.low);
    }

    mapLimit(stations, FETCH_CONCURRENCY, (name) => loadStation(name).catch(() => null)).then((loaded) => {
      if (!alive || t !== token) return;
      const byStation = new Map();
      stations.forEach((name, k) => {
        if (loaded[k]) byStation.set(name, loaded[k]);
      });
      const matched = matchedBaseline(withStation.filter((d) => d.cls === cls), byStation);
      const all = matchedBaseline(withStation, byStation);
      tableHost.innerHTML = "";
      tableHost.appendChild(statsTable(groups, matched));
      const fig = dotFigure(groups, all);
      boxPlot = el("div", "ar-box-plot");
      boxHost.innerHTML = "";
      boxHost.appendChild(boxPlot);
      if (typeof window.quietHoverFigure === "function") window.quietHoverFigure(fig);
      boxPlot.style.height = `${fig.layout.height}px`;
      const drawn = Plotly.newPlot(boxPlot, fig.data, fig.layout, BOX_CONFIG);
      const target = boxPlot;
      const wire = () => {
        if (typeof window.wireChartHover === "function") window.wireChartHover(target);
      };
      if (drawn && typeof drawn.then === "function") drawn.then(wire, () => {});
      else wire();
    });
  };

  Promise.all([loadAreaFires(), loadFireDays(), loadFireIndex(), stationCoords().catch(() => new Map())])
    .then(([f, d, idx, c]) => {
      coords = c || new Map();
      if (!alive) return;
      fires = {};
      for (const [k, v] of Object.entries(f || {})) fires[k.toUpperCase()] = v;
      days = d;
      index = idx;
      build();
      applyPoly(true);
      showFocus();
    })
    .catch((e) => {
      if (!alive) return;
      console.warn("area view failed", e);
      body.innerHTML = "";
      body.appendChild(el("div", "wx-detail-msg", e && e.code === "MISSING"
        ? "Area data not found (data/area/). Run build_area_data.py to upload it."
        : "Area data failed to load."));
    });

  return {
    focus(label) {
      if (!alive) return;
      if (!fires) {
        focus = label ? String(label).toUpperCase() : null;
        return;
      }
      focusFire(label);
    },
    destroy() {
      alive = false;
      window.removeEventListener("keydown", onKey);
      for (const p of [plot, boxPlot]) {
        if (!p) continue;
        try {
          Plotly.purge(p);
        } catch (e) {
          void e;
        }
      }
    },
  };
}
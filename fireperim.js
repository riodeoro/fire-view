import { R2_BASE } from "./config.js";

export const PERIMETER_PREFIX = "data/perimeters";

const DEM_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const DEM_ATTRIBUTION =
  "Elevation: Terrain Tiles, Mapzen / AWS Open Data (SRTM, GMTED2010, ETOPO1, NRCan CDEM, USGS NED)";
export const PAPER = "#edebe9";
export const MAP_STYLE = {
  version: 8,
  sources: {
    dem: {
      type: "raster-dem",
      tiles: [DEM_TILES],
      tileSize: 256,
      maxzoom: 15,
      encoding: "terrarium",
      attribution: DEM_ATTRIBUTION,
    },
  },
  layers: [
    { id: "paper", type: "background", paint: { "background-color": PAPER } },
    {
      id: "relief-fill",
      type: "hillshade",
      source: "dem",
      paint: {
        "hillshade-illumination-direction": 20,
        "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 5, 0.12, 9, 0.2, 12, 0.28],
        "hillshade-shadow-color": "#7a7a7a",
        "hillshade-highlight-color": "#ffffff",
        "hillshade-accent-color": "#9a9a9a",
      },
    },
    {
      id: "relief",
      type: "hillshade",
      source: "dem",
      paint: {
        "hillshade-illumination-direction": 315,
        "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 5, 0.3, 9, 0.45, 12, 0.6],
        "hillshade-shadow-color": "#626262",
        "hillshade-highlight-color": "#ffffff",
        "hillshade-accent-color": "#8c8c8c",
      },
    },
  ],
};
const YLORRD = [[128, 0, 38], [189, 0, 38], [227, 26, 28], [252, 78, 42], [253, 141, 60], [254, 178, 76], [254, 217, 118], [255, 255, 204]];
const PLAY_MS = 450;
const MAP_H = 460;
const ZOOM_MIN = 4;
const ZOOM_MAX = 13;
const ZOOM_PAD = 0.35;
const FILL_ALPHA = 200;
const DAY_ALPHA_SAT = 180;
const SAT_RAMP_FROM = 2;
const LINE_SAT = "#ffffff";
const LINE_MAP = "#6b6966";
const EDGE_SAT = "#ffd84d";
const EDGE_MAP = "#2d2d2d";
const CASE_SAT = "rgba(0,0,0,0.7)";
const CASE_MAP = "rgba(255,255,255,0.9)";
const LINE_SRC = { final: "fp-line-final", prev: "fp-line-prev", edge: "fp-line-edge" };
const LINE_CACHE_MAX = 40;
const PIECE_PX_MIN = 32;
const PIECE_PX_MAX = 1024;
const GRID_PX_MAX = 4000000;
const PIECE_PREFIX = "fp-piece-";
const RETRY_MAX = 40;
const WIRE_POLL_MS = 250;
const WIRE_TRIES = 120;
const STAR_PATH = "M12 2.2l2.95 6.2 6.8.8-5.03 4.67 1.33 6.73L12 17.25 5.95 20.6l1.33-6.73L2.25 9.2l6.8-.8z";
const START_COLOR = "#d55e00";
const OTHER_COLOR = "#2d2d2d";
const HINT = "Hover for burn date.";
const TERRAIN_SOURCE = "terrain-dem";
const TERRAIN_EXAGGERATION = 1.5;
const TERRAIN_PITCH = 72;
const PITCH_MAX = 80;
const EASE_MS = 700;
const TERRAIN_KEY = "wxfire.terrain";
const SAT_KEY = "wxfire.satellite";
const SAT_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const SAT_ATTRIBUTION = "Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community";
const SAT_LAYER = "basemap-satellite";
const SAT_PAPER = "#4a4d47";
const SAT_PAINT = {
  "raster-fade-duration": 250,
  "raster-resampling": "linear",
  "raster-brightness-min": ["interpolate", ["linear"], ["zoom"], 4, 0.14, 8, 0.08, 10, 0.12, 13, 0.12, 14.5, 0],
  "raster-contrast": ["interpolate", ["linear"], ["zoom"], 4, -0.18, 8, -0.08, 13, -0.1, 14.5, 0],
  "raster-saturation": ["interpolate", ["linear"], ["zoom"], 4, -0.2, 8, -0.1, 10, 0],
};
const COMPASS_SVG = '<svg viewBox="-12 -12 24 24" aria-hidden="true"><path d="M0,-9L3.2,0H-3.2Z" fill="#ce3e39"/><path d="M0,9L3.2,0H-3.2Z" fill="#9f9d9c"/></svg>';

export function addCompass(stage, getMap) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "fp-compass";
  btn.title = "Reset north";
  btn.setAttribute("aria-label", "Reset north");
  btn.innerHTML = COMPASS_SVG;
  stage.appendChild(btn);
  const sync = () => {
    const map = getMap();
    if (!map) return;
    const svg = btn.firstChild;
    const pitch = map.getPitch() || 0;
    svg.style.transform = `scale(1, ${Math.max(0.35, Math.cos((pitch * Math.PI) / 180)).toFixed(3)}) rotate(${-map.getBearing()}deg)`;
  };
  btn.addEventListener("click", () => {
    const map = getMap();
    if (map) map.easeTo({ bearing: 0, duration: 400 });
  });
  return {
    wire(map) {
      map.on("rotate", sync);
      map.on("pitch", sync);
      sync();
    },
  };
}
let _satOn = readFlag(SAT_KEY);
let _terrainOn = readTerrain();

function readFlag(key) {
  try {
    return window.localStorage.getItem(key) !== "0";
  } catch (e) {
    return true;
  }
}

function saveFlag(key, on) {
  try {
    window.localStorage.setItem(key, on ? "1" : "0");
  } catch (e) {
    void e;
  }
}

export function satelliteOn() {
  return _satOn;
}

export function mapStyle() {
  return Object.assign({}, MAP_STYLE, {
    sources: Object.assign({}, MAP_STYLE.sources, {
      satellite: { type: "raster", tiles: [SAT_TILES], tileSize: 256, maxzoom: 17, attribution: SAT_ATTRIBUTION },
    }),
    layers: MAP_STYLE.layers.map((l) => (l.id === "paper"
      ? Object.assign({}, l, { paint: { "background-color": _satOn ? SAT_PAPER : PAPER } })
      : l.type === "hillshade" ? Object.assign({}, l, { layout: { visibility: _satOn ? "none" : "visible" } }) : l)).concat([
      { id: SAT_LAYER, type: "raster", source: "satellite", layout: { visibility: _satOn ? "visible" : "none" }, paint: SAT_PAINT },
    ]),
  });
}

export function setSatellite(map, on) {
  _satOn = !!on;
  saveFlag(SAT_KEY, _satOn);
  try {
    if (map && map.getLayer(SAT_LAYER)) map.setLayoutProperty(SAT_LAYER, "visibility", _satOn ? "visible" : "none");
    for (const id of ["relief-fill", "relief"]) {
      if (map && map.getLayer(id)) map.setLayoutProperty(id, "visibility", _satOn ? "none" : "visible");
    }
    if (map && map.getLayer("paper")) map.setPaintProperty("paper", "background-color", _satOn ? SAT_PAPER : PAPER);
  } catch (e) {
    void e;
  }
}

function readTerrain() {
  try {
    return window.localStorage.getItem(TERRAIN_KEY) === "1";
  } catch (e) {
    return false;
  }
}

function saveTerrain(on) {
  try {
    window.localStorage.setItem(TERRAIN_KEY, on ? "1" : "0");
  } catch (e) {
    void e;
  }
}
const CONFIG = { responsive: true, displaylogo: false, displayModeBar: false, scrollZoom: true, showTips: false };
const _cache = new Map();
const _yearCache = new Map();

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function ramp(t) {
  t = Math.max(0, Math.min(1, t)) * (YLORRD.length - 1);
  const i = Math.min(Math.floor(t), YLORRD.length - 2);
  const k = t - i;
  const a = YLORRD[i];
  const b = YLORRD[i + 1];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k].map(Math.round);
}

function rampFrom(t, from) {
  const stops = YLORRD.slice(from);
  t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(Math.floor(t), stops.length - 2);
  const k = t - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k].map(Math.round);
}

function dayDiff(a, b) {
  return Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
}

function fmt(n) {
  return n == null ? "–" : Number(n).toLocaleString("en-CA");
}

async function fetchJson(url) {
  const res = await fetch(url, { credentials: "omit", cache: "no-cache" });
  if (!res.ok) return null;
  return res.json();
}

export function loadPerimeter(cfsds) {
  if (!cfsds) return Promise.resolve(null);
  if (_cache.has(cfsds)) return _cache.get(cfsds);
  const year = String(cfsds).slice(0, 4);
  const p = fetchJson(`${R2_BASE}/${PERIMETER_PREFIX}/${encodeURIComponent(cfsds)}.json`)
    .catch(() => null)
    .then((one) => {
      if (one && one.png) return one;
      return loadYearPerimeters(year).then((all) => (all && all[cfsds] && all[cfsds].png ? all[cfsds] : null));
    });
  _cache.set(cfsds, p);
  p.then((v) => {
    if (!v) _cache.delete(cfsds);
  });
  return p;
}

export function loadYearPerimeters(year) {
  const key = String(year);
  if (_yearCache.has(key)) return _yearCache.get(key);
  const p = fetch(`${R2_BASE}/${PERIMETER_PREFIX}/progression_${key}.json`, { credentials: "omit", cache: "no-cache" })
    .then((res) => {
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`progression_${key}.json ${res.status}`);
      return res.json();
    })
    .then((all) => (all && typeof all === "object" ? all : null))
    .catch(() => {
      if (_yearCache.get(key) === p) _yearCache.delete(key);
      return null;
    });
  _yearCache.set(key, p);
  return p;
}

function mercY(lat) {
  return Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
}

export function fitView(points, w, h) {
  let lonLo = Infinity;
  let lonHi = -Infinity;
  let yLo = Infinity;
  let yHi = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
    const y = mercY(p.lat);
    lonLo = Math.min(lonLo, p.lon);
    lonHi = Math.max(lonHi, p.lon);
    yLo = Math.min(yLo, y);
    yHi = Math.max(yHi, y);
  }
  const lonSpan = Math.max(lonHi - lonLo, 0.05);
  const ySpan = Math.max(yHi - yLo, (0.05 * Math.PI) / 180);
  const zx = Math.log2((w * 360) / (512 * lonSpan));
  const zy = Math.log2((h * 2 * Math.PI) / (512 * ySpan));
  const zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.min(zx, zy) - ZOOM_PAD));
  const yMid = (yLo + yHi) / 2;
  return {
    center: { lon: (lonLo + lonHi) / 2, lat: ((2 * Math.atan(Math.exp(yMid)) - Math.PI / 2) * 180) / Math.PI },
    zoom,
  };
}

function mx(lon) {
  return (lon + 180) / 360;
}

function my(lat) {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}

function lonOf(x) {
  return x * 360 - 180;
}

function latOf(y) {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
}

export function mercatorPieces(p, rank) {
  const c = p.corners.map(([lat, lon]) => [mx(lon), my(lat)]);
  const [tl, tr, , bl] = c;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [x, y] of c) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const span = Math.max(x1 - x0, y1 - y0, 1e-9);
  const z = Math.min(22, Math.max(0, Math.floor(-Math.log2(span)) + 1));
  const n = 2 ** z;
  const tx0 = Math.floor(x0 * n);
  const ty0 = Math.floor(y0 * n);
  const nx = Math.floor(x1 * n) - tx0 + 1;
  const ny = Math.floor(y1 * n) - ty0 + 1;
  const ax = tr[0] - tl[0];
  const ay = tr[1] - tl[1];
  const bx = bl[0] - tl[0];
  const by = bl[1] - tl[1];
  const det = ax * by - ay * bx;
  const ppu = Math.max(p.w / (Math.hypot(ax, ay) || 1e-12), p.h / (Math.hypot(bx, by) || 1e-12));
  let t = Math.min(PIECE_PX_MAX, Math.max(PIECE_PX_MIN, Math.ceil(ppu / n)));
  while (t > PIECE_PX_MIN && nx * ny * t * t > GRID_PX_MAX) t = Math.max(PIECE_PX_MIN, Math.floor(t / 2));
  if ((t & (t - 1)) === 0) t += 1;
  const W = nx * t;
  const H = ny * t;
  const out = new Uint8Array(W * H);
  if (det) {
    for (let j = 0; j < H; j++) {
      const dy = (ty0 + (j + 0.5) / t) / n - tl[1];
      for (let i = 0; i < W; i++) {
        const dx = (tx0 + (i + 0.5) / t) / n - tl[0];
        const u = (dx * by - dy * bx) / det;
        const v = (ax * dy - ay * dx) / det;
        if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
        out[j * W + i] = rank[Math.floor(v * p.h) * p.w + Math.floor(u * p.w)];
      }
    }
  }
  const pieces = [];
  for (let ky = 0; ky < ny; ky++) {
    for (let kx = 0; kx < nx; kx++) {
      const X0 = lonOf((tx0 + kx) / n);
      const X1 = lonOf((tx0 + kx + 1) / n);
      const Y0 = latOf((ty0 + ky) / n);
      const Y1 = latOf((ty0 + ky + 1) / n);
      pieces.push({ sx: kx * t, sy: ky * t, coords: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]] });
    }
  }
  return { rank: out, W, H, t, pieces };
}

function traceRings(rank, w, h, lim) {
  const W1 = w + 1;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rank[y * w + x] > 0 && rank[y * w + x] <= lim;
  const next = new Map();
  const add = (a, b) => {
    let l = next.get(a);
    if (!l) next.set(a, (l = []));
    l.push(b);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) add(y * W1 + x, y * W1 + x + 1);
      if (!inside(x + 1, y)) add(y * W1 + x + 1, (y + 1) * W1 + x + 1);
      if (!inside(x, y + 1)) add((y + 1) * W1 + x + 1, (y + 1) * W1 + x);
      if (!inside(x - 1, y)) add((y + 1) * W1 + x, y * W1 + x);
    }
  }
  const rings = [];
  for (const [start, list] of next) {
    while (list.length) {
      const ring = [start];
      let cur = list.pop();
      let guard = 0;
      while (cur !== start && guard++ < 10000000) {
        ring.push(cur);
        const l = next.get(cur);
        if (!l || !l.length) break;
        cur = l.pop();
      }
      if (ring.length > 4) rings.push(ring.map((k) => [k % W1, Math.floor(k / W1)]));
    }
  }
  return rings;
}

function smoothRing(ring) {
  const n = ring.length;
  const corners = [];
  for (let i = 0; i < n; i++) {
    const a = ring[(i + n - 1) % n];
    const b = ring[i];
    const c = ring[(i + 1) % n];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) corners.push(b);
  }
  if (corners.length < 3) return null;
  const m = corners.length;
  let pts = [];
  for (let i = 0; i < m; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % m];
    pts.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  const k = pts.length;
  const out = [];
  for (let i = 0; i < k; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % k];
    out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
    out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
  }
  out.push(out[0]);
  pts = out;
  return pts;
}

function shortName(name) {
  return String(name || "").replace(/\s+/g, " ").trim();
}

export function mountFireMap(host, opts) {
  host.innerHTML = "";
  const fire = opts.fire;
  const p = opts.perimeter || null;
  let stations = opts.stations || [];
  let picked = opts.picked || [];
  let colors = opts.colors || [];
  let alive = true;
  let timer = null;
  let P = null;
  let gl = null;
  let pieceUrls = null;

  let ctrl = null;
  let slider = null;
  let play = null;
  if (p) {
    ctrl = el("div", "fp-ctrl");
    play = el("button", "fp-btn", "Play");
    play.type = "button";
    slider = el("input", "fp-slider");
    slider.type = "range";
    slider.min = "0";
    slider.max = String(p.days.length - 1);
    slider.step = "1";
    slider.value = String(p.days.length - 1);
    ctrl.appendChild(play);
    ctrl.appendChild(slider);
    host.appendChild(ctrl);
  }

  const grid = el("div", p ? "fp-grid" : "fp-grid one");
  const stage = el("div", "fp-stage");
  const mapH = opts.height || MAP_H;
  stage.style.height = mapH + "px";
  const plot = el("div", "fp-map");
  const labels = el("div", "fp-labels");
  const tip = el("div", "fp-tip");
  const tools = el("div", "fp-tools");
  const satBtn = el("button", "fp-tool" + (_satOn ? " on" : ""), "Satellite");
  satBtn.type = "button";
  satBtn.setAttribute("aria-pressed", _satOn ? "true" : "false");
  const terrainBtn = el("button", "fp-tool", "3D");
  terrainBtn.type = "button";
  terrainBtn.title = "Terrain. Right-drag or Ctrl+drag to tilt and rotate";
  const resetBtn = el("button", "fp-tool", "Reset");
  resetBtn.type = "button";
  tools.appendChild(satBtn);
  tools.appendChild(terrainBtn);

  tools.appendChild(resetBtn);
  stage.appendChild(plot);
  stage.appendChild(labels);
  stage.appendChild(tip);
  stage.appendChild(tools);
  const compass = addCompass(stage, () => findGl());
  grid.appendChild(stage);
  const side = el("div", "fp-side");
  let bDate = null;
  let bNew = null;
  let bCum = null;
  let legendBar = null;
  const hover = el("div", "fp-muted fp-hover", p ? HINT : "");
  if (p) {
    const block = (k) => {
      const d = el("div");
      d.appendChild(el("div", "fp-muted", k));
      const big = el("div", "fp-big", "–");
      const sub = el("div", "fp-muted", "");
      d.appendChild(big);
      d.appendChild(sub);
      side.appendChild(d);
      return { big, sub };
    };
    bDate = block("Date");
    bNew = block("Daily growth");
    bCum = block("Cumulative area");
    const legend = el("div");
    legendBar = el("div", "fp-legend" + (_satOn ? " sat" : ""));
    legend.appendChild(legendBar);
    const lg = el("div", "fp-lg");
    lg.appendChild(el("span", null, "Day 1"));
    lg.appendChild(el("span", null, `Day ${dayDiff(p.dates[0], p.dates[p.dates.length - 1]) + 1}`));
    legend.appendChild(lg);
    side.appendChild(legend);
    side.appendChild(hover);
    grid.appendChild(side);
  }
  host.appendChild(grid);

  const corners = p ? p.corners.map((c) => [c[1], c[0]]) : null;

  const paint = () => {
    if (!P) return null;
    const { grid } = P;
    const col = _satOn ? P.colSat : P.col;
    const rank = grid.rank;
    const sel = Math.max(P.sel, 0);
    const r1 = sel + 1;
    const w = grid.W;
    const h = grid.H;
    const img = P.offc.createImageData(w, h);
    const out = img.data;
    const dayAlpha = _satOn ? DAY_ALPHA_SAT : FILL_ALPHA;
    const put = (j, c, a) => {
      out[j] = c[0];
      out[j + 1] = c[1];
      out[j + 2] = c[2];
      out[j + 3] = a;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const v = rank[i];
        if (!v) continue;
        const j = i * 4;
        if (P.sel < 0 || v > r1) continue;
        put(j, col[v - 1], dayAlpha);
      }
    }
    P.offc.putImageData(img, 0, 0);
    return grid.pieces.map((pc) => {
      pc.ctx.clearRect(0, 0, grid.t, grid.t);
      pc.ctx.drawImage(P.off, pc.sx, pc.sy, grid.t, grid.t, 0, 0, grid.t, grid.t);
      return pc.canvas.toDataURL("image/png");
    });
  };

  const side_ = () => {
    if (!P) return;
    const sel = Math.max(P.sel, 0);
    const date = p.dates[sel];
    bDate.big.textContent = P.sel < 0 ? "–" : date;
    bDate.sub.textContent = P.sel < 0 ? "" : `Day ${dayDiff(p.dates[0], date) + 1} · growth day ${sel + 1}/${p.days.length}`;
    bNew.big.textContent = P.sel < 0 ? "–" : `${fmt(Math.round(p.ha[sel]))} ha`;
    bCum.big.textContent = P.sel < 0 ? "–" : `${fmt(Math.round(P.cum[sel]))} ha`;
    bCum.sub.textContent = P.sel < 0 ? "" : `${Math.round((100 * P.cum[sel]) / P.cum[P.cum.length - 1])}% of final`;
    if (P.touched && typeof opts.onDay === "function") opts.onDay(P.sel < 0 ? null : date);
  };

  const findGl = () => {
    if (gl) return gl;
    const sub = plot._fullLayout && plot._fullLayout.map && plot._fullLayout.map._subplot;
    gl = sub && sub.map ? sub.map : null;
    return gl;
  };

  const addPieces = () => {
    const map = findGl();
    if (!map || !alive || !P || !pieceUrls) return;
    P.grid.pieces.forEach((pc, k) => {
      const id = PIECE_PREFIX + k;
      if (!map.getSource(id)) map.addSource(id, { type: "image", url: pieceUrls[k], coordinates: pc.coords });
      if (!map.getLayer(id)) {
        map.addLayer({
          id,
          type: "raster",
          source: id,
          paint: { "raster-opacity": 1, "raster-resampling": "nearest", "raster-fade-duration": 0 },
        });
      }
    });
    addLines(map);
  };

  const lineCache = new Map();
  const ringsFor = (lim) => {
    if (!P || lim <= 0) return { type: "FeatureCollection", features: [] };
    if (lineCache.has(lim)) return lineCache.get(lim);
    const [tl, tr, , bl] = corners;
    const lines = [];
    for (const ring of traceRings(P.rank, p.w, p.h, lim)) {
      const pts = smoothRing(ring);
      if (!pts) continue;
      lines.push(pts.map(([gx, gy]) => {
        const u = gx / p.w;
        const v = gy / p.h;
        return [tl[0] + u * (tr[0] - tl[0]) + v * (bl[0] - tl[0]), tl[1] + u * (tr[1] - tl[1]) + v * (bl[1] - tl[1])];
      }));
    }
    const fc = { type: "FeatureCollection", features: lines.length ? [{ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: lines } }] : [] };
    if (lineCache.size >= LINE_CACHE_MAX) lineCache.delete(lineCache.keys().next().value);
    lineCache.set(lim, fc);
    return fc;
  };

  const lineLimits = () => {
    const last = p.days.length;
    if (!P || P.sel < 0) return { final: last, prev: 0, edge: 0 };
    return { final: last, prev: P.sel, edge: P.sel + 1 };
  };

  const lineColors = () => ({
    line: _satOn ? LINE_SAT : LINE_MAP,
    edge: _satOn ? EDGE_SAT : EDGE_MAP,
    cas: _satOn ? CASE_SAT : CASE_MAP,
  });

  const addLines = (map) => {
    if (!P) return;
    const lim = lineLimits();
    const c = lineColors();
    for (const k of Object.keys(LINE_SRC)) {
      if (!map.getSource(LINE_SRC[k])) map.addSource(LINE_SRC[k], { type: "geojson", data: ringsFor(lim[k]) });
    }
    const layer = (id, src, paint) => {
      if (!map.getLayer(id)) map.addLayer({ id, type: "line", source: src, layout: { "line-join": "round", "line-cap": "round" }, paint });
    };
    layer("fp-final-line", LINE_SRC.final, { "line-color": c.line, "line-width": 1, "line-dasharray": [3, 2], "line-opacity": 0.9 });
    layer("fp-prev-case", LINE_SRC.prev, { "line-color": c.cas, "line-width": 2.4 });
    layer("fp-prev-line", LINE_SRC.prev, { "line-color": c.line, "line-width": 1 });
    layer("fp-edge-case", LINE_SRC.edge, { "line-color": c.cas, "line-width": 3.2 });
    layer("fp-edge-line", LINE_SRC.edge, { "line-color": c.edge, "line-width": 1.6 });
  };

  const syncLines = () => {
    const map = findGl();
    if (!map || !P) return;
    const lim = lineLimits();
    for (const k of Object.keys(LINE_SRC)) {
      const src = map.getSource(LINE_SRC[k]);
      if (src && typeof src.setData === "function") src.setData(ringsFor(lim[k]));
    }
    const c = lineColors();
    const set = (id, prop, val) => {
      try {
        if (map.getLayer(id)) map.setPaintProperty(id, prop, val);
      } catch (e) {
        void e;
      }
    };
    set("fp-final-line", "line-color", c.line);
    set("fp-prev-case", "line-color", c.cas);
    set("fp-prev-line", "line-color", c.line);
    set("fp-edge-case", "line-color", c.cas);
    set("fp-edge-line", "line-color", c.edge);
  };

  const tryPieces = (tries) => {
    const map = findGl();
    if (!map || !alive) return;
    try {
      addPieces();
    } catch (e) {
      if (tries >= RETRY_MAX) {
        console.warn("perimeter layers failed", e);
        return;
      }
      map.once("idle", () => tryPieces(tries + 1));
    }
  };

  const updateImage = () => {
    if (!P || !alive) return;
    pieceUrls = paint();
    side_();
    if (legendBar) legendBar.classList.toggle("sat", _satOn);
    const map = findGl();
    if (!map || !pieceUrls) return;
    P.grid.pieces.forEach((pc, k) => {
      const src = map.getSource(PIECE_PREFIX + k);
      if (src && typeof src.updateImage === "function") src.updateImage({ url: pieceUrls[k], coordinates: pc.coords });
    });
    syncLines();
  };

  const placeLabels = () => {
    const map = findGl();
    labels.innerHTML = "";
    if (!map) return;
    const pickedSet = new Set(picked);
    const items = [];
    for (const s of stations) {
      const k = picked.indexOf(s.name);
      items.push({ s, on: pickedSet.has(s.name), color: k >= 0 ? colors[k % colors.length] : OTHER_COLOR });
    }
    items.sort((a, b) => Number(b.on) - Number(a.on));
    const taken = [];
    const free = (box) => !taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
    for (const it of items) {
      const pt = map.project([it.s.lon, it.s.lat]);
      const dot = el("i", it.on ? "on" : null);
      const r = it.on ? 4.5 : 3.5;
      dot.style.transform = `translate(${Math.round(pt.x - r)}px, ${Math.round(pt.y - r)}px)`;
      dot.style.background = it.on ? it.color : OTHER_COLOR;
      dot.style.borderColor = it.color;
      dot.title = `${it.s.name} · ${it.s.km.toFixed(1)} km ${it.s.dir}${Number.isFinite(it.s.elev) ? ` · ${Math.round(it.s.elev)} m` : ""}`;
      dot.addEventListener("click", () => {
        if (typeof opts.onToggle === "function") opts.onToggle(it.s.name);
      });
      labels.appendChild(dot);
      if (!it.on) continue;
      const text = shortName(it.s.name);
      const box = [pt.x + 7, pt.y - 6, pt.x + 7 + text.length * (it.on ? 6.4 : 6) + 8, pt.y + 6];
      if (!free(box)) continue;
      taken.push(box);
      const name = el("span", it.on ? "on" : null, text);
      name.style.transform = `translate(${Math.round(pt.x + 7)}px, ${Math.round(pt.y - 6)}px)`;
      labels.appendChild(name);
    }
    if (Number.isFinite(fire.lat) && Number.isFinite(fire.lon)) {
      const pt = map.project([fire.lon, fire.lat]);
      const star = el("i", "star");
      star.innerHTML = `<svg viewBox="0 0 24 24"><path d="${STAR_PATH}" fill="${START_COLOR}"/></svg>`;
      star.style.transform = `translate(${Math.round(pt.x - 8)}px, ${Math.round(pt.y - 8)}px)`;
      star.title = `Start location, ${fire.start}`;
      labels.appendChild(star);
    }
  };

  const onHover = (e) => {
    if (!P) return;
    const map = findGl();
    if (!map) return;
    const r = plot.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const at = map.unproject([px, py]);
    const tl = corners[0];
    const tr = corners[1];
    const bl = corners[3];
    const ax = tr[0] - tl[0];
    const ay = tr[1] - tl[1];
    const bx = bl[0] - tl[0];
    const by = bl[1] - tl[1];
    const det = ax * by - ay * bx;
    const off = () => {
      hover.textContent = HINT;
      tip.style.display = "none";
    };
    if (!det) return off();
    const dx = at.lng - tl[0];
    const dy = at.lat - tl[1];
    const u = (dx * by - dy * bx) / det;
    const v = (ax * dy - ay * dx) / det;
    const x = Math.floor(u * p.w);
    const y = Math.floor(v * p.h);
    if (x < 0 || y < 0 || x >= p.w || y >= p.h) return off();
    const k = P.rank[y * p.w + x];
    if (!k) return off();
    const text = `${p.dates[k - 1]} · day ${dayDiff(p.dates[0], p.dates[k - 1]) + 1}`;
    hover.textContent = `${text} · ${at.lat.toFixed(4)}, ${at.lng.toFixed(4)}`;
    tip.textContent = text;
    tip.style.display = "block";
    tip.style.transform = `translate(${Math.round(px + 12)}px, ${Math.round(py + 12)}px)`;
  };

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
    if (play) play.textContent = "Play";
  };

  const start = () => {
    if (!P) return;
    if (P.sel >= p.days.length - 1) P.sel = -1;
    play.textContent = "Pause";
    timer = setInterval(() => {
      if (!P || !alive || P.sel >= p.days.length - 1) {
        stop();
        return;
      }
      P.sel += 1;
      P.touched = true;
      slider.value = String(P.sel);
      updateImage();
    }, PLAY_MS);
  };

  let home = null;

  const syncTerrainBtn = () => {
    terrainBtn.classList.toggle("on", _terrainOn);
    terrainBtn.setAttribute("aria-pressed", _terrainOn ? "true" : "false");
  };

  const applyTerrain = (on, animate) => {
    const map = findGl();
    if (!map) return;
    try {
      if (on) {
        if (!map.getSource(TERRAIN_SOURCE)) {
          map.addSource(TERRAIN_SOURCE, {
            type: "raster-dem", tiles: [DEM_TILES], tileSize: 256, maxzoom: 15, encoding: "terrarium",
          });
        }
        map.setMaxPitch(PITCH_MAX);
        map.dragRotate.enable();
        map.touchZoomRotate.enableRotation();
        map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION });
        if (map.getPitch() < TERRAIN_PITCH - 1) map.easeTo({ pitch: TERRAIN_PITCH, duration: animate ? EASE_MS : 0 });
      } else {
        map.setTerrain(null);
        map.easeTo({ pitch: 0, bearing: 0, duration: animate ? EASE_MS : 0 });
      }
    } catch (e) {
      console.warn("terrain failed", e);
    }
    syncTerrainBtn();
    placeLabels();
  };

  satBtn.addEventListener("click", () => {
    const map = findGl();
    setSatellite(map, !_satOn);
    satBtn.classList.toggle("on", _satOn);
    satBtn.setAttribute("aria-pressed", _satOn ? "true" : "false");
    if (P) updateImage();
  });

  terrainBtn.addEventListener("click", () => {
    _terrainOn = !_terrainOn;
    saveTerrain(_terrainOn);
    applyTerrain(_terrainOn, true);
  });

  resetBtn.addEventListener("click", () => {
    const map = findGl();
    if (!map || !home) return;
    map.easeTo({
      center: [home.center.lon, home.center.lat],
      zoom: home.zoom,
      pitch: _terrainOn ? TERRAIN_PITCH : 0,
      bearing: 0,
      duration: EASE_MS,
    });
  });
  syncTerrainBtn();

  const draw = () => {
    const w = stage.clientWidth || 600;
    const pts = [{ lat: fire.lat, lon: fire.lon }];
    if (corners) for (const c of corners) pts.push({ lon: c[0], lat: c[1] });
    for (const name of picked) {
      const s = stations.find((x) => x.name === name);
      if (s) pts.push(s);
    }
    const view = fitView(pts, w, mapH);
    home = view;
    const layout = {
      height: mapH,
      margin: { l: 0, r: 0, t: 0, b: 0 },
      showlegend: false,
      paper_bgcolor: PAPER,
      map: {
        style: mapStyle(),
        center: view.center,
        zoom: view.zoom,
        pitch: _terrainOn ? TERRAIN_PITCH : 0,
      },
    };
    const data = [{ type: "scattermap", mode: "markers", lon: [], lat: [], hoverinfo: "skip", showlegend: false }];
    const done = Plotly.newPlot(plot, data, layout, CONFIG);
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
      if (map) {
        tryPieces(0);
        map.on("styledata", () => {
          if (alive && P && !map.getLayer(PIECE_PREFIX + "0")) tryPieces(0);
        });
        let labelFrame = 0;
        const queueLabels = () => {
          if (labelFrame) return;
          labelFrame = requestAnimationFrame(() => {
            labelFrame = 0;
            if (alive) placeLabels();
          });
        };
        map.on("move", queueLabels);
        map.on("resize", queueLabels);
        map.on("idle", queueLabels);
        if (_terrainOn) {
          const keep = () => {
            if (alive && _terrainOn && map.isStyleLoaded() && !map.getTerrain()) applyTerrain(true, false);
          };
          map.on("styledata", keep);
          map.on("idle", keep);
          let tries = 0;
          const poll = () => {
            if (!alive || !_terrainOn || map.getTerrain() || tries++ > 60) return;
            keep();
            setTimeout(poll, 250);
          };
          poll();
        }
        if (P) map.getCanvas().addEventListener("mousemove", onHover);
        map.getCanvas().addEventListener("mouseleave", () => {
          tip.style.display = "none";
          if (P) hover.textContent = HINT;
        });
      }
      placeLabels();
    };
    if (done && typeof done.then === "function") done.then(wire, wire);
    wire();
  };

  if (p) {
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      const src = document.createElement("canvas");
      src.width = p.w;
      src.height = p.h;
      const sc = src.getContext("2d");
      sc.drawImage(img, 0, 0);
      const d = sc.getImageData(0, 0, p.w, p.h).data;
      const rank = new Uint8Array(p.w * p.h);
      for (let i = 0; i < rank.length; i++) rank[i] = d[i * 4];
      const cum = [];
      let t = 0;
      for (const v of p.ha) {
        t += v;
        cum.push(t);
      }
      const span = Math.max(dayDiff(p.dates[0], p.dates[p.dates.length - 1]), 1);
      const col = p.dates.map((dt) => ramp(dayDiff(p.dates[0], dt) / span));
      const colSat = p.dates.map((dt) => rampFrom(dayDiff(p.dates[0], dt) / span, SAT_RAMP_FROM));
      const grid = mercatorPieces(p, rank);
      const off = document.createElement("canvas");
      off.width = grid.W;
      off.height = grid.H;
      for (const pc of grid.pieces) {
        pc.canvas = document.createElement("canvas");
        pc.canvas.width = grid.t;
        pc.canvas.height = grid.t;
        pc.ctx = pc.canvas.getContext("2d");
      }
      P = { rank, grid, cum, col, colSat, sel: p.days.length - 1, off, offc: off.getContext("2d") };
      pieceUrls = paint();
      side_();
      draw();
    };
    img.src = "data:image/png;base64," + p.png;
    slider.addEventListener("input", () => {
      if (!P) return;
      P.sel = Number(slider.value);
      P.touched = true;
      updateImage();
    });
    play.addEventListener("click", () => (timer ? stop() : start()));
  } else {
    draw();
  }

  return {
    setStations(nextStations, nextPicked, nextColors) {
      stations = nextStations || stations;
      picked = nextPicked || picked;
      colors = nextColors || colors;
      placeLabels();
    },
    destroy() {
      alive = false;
      stop();
      try {
        Plotly.purge(plot);
      } catch (e) {
        void e;
      }
    },
  };
}
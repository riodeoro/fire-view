import { R2_BASE } from "./config.js";
import { registerFile, qTable, pack, num, str } from "./duck.js";

export const FIRE_INDEX_URL = `${R2_BASE}/fires/fire_index.parquet`;
export const FIRE_GROWTH_URL = `${R2_BASE}/fires/fire_growth.parquet`;
export const NEAR_KM = 25;
export const CAUSE_TEXT = { L: "Lightning", P: "Human", U: "Unknown" };
export const CAUSE_COLOR = { L: "#255a90", P: "#8a6a2b", U: "#9f9d9c" };
export const FIRE_CENTRES = {
  2: "Coastal",
  3: "Northwest",
  4: "Prince George",
  5: "Kamloops",
  6: "Southeast",
  7: "Cariboo",
};

const DAY_MS = 24 * 3600 * 1000;
const EARTH_KM = 6371.0088;
const GROWTH_COLS = ["isi", "fwi", "bui", "ffmc", "rh", "ws", "prec", "tmax"];

let _index = null;
let _growth = null;

async function fetchParquet(url, name) {
  const res = await fetch(url, { credentials: "omit", cache: "no-cache" });
  if (!res.ok) {
    const err = new Error(`${url} ${res.status}`);
    err.code = res.status === 404 ? "MISSING" : "FAILED";
    throw err;
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  await registerFile(name, bytes);
  return name;
}

function dateMs(iso) {
  if (!iso) return NaN;
  const s = String(iso);
  return Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
}

async function columnsOf(name) {
  const t = await qTable(`SELECT * FROM read_parquet('${name}') LIMIT 0`);
  return t.schema.fields.map((f) => f.name);
}

export function loadFireIndex() {
  if (_index) return _index;
  _index = (async () => {
    const name = await fetchParquet(FIRE_INDEX_URL, "fire_index.parquet");
    const cols = new Set(await columnsOf(name));
    const opt = (c, expr) => (cols.has(c) ? expr : `NULL AS ${c}`);
    const sql =
      `SELECT label, ${opt("number", "number")}, ${opt("name", "name")}, ${opt("place", "place")}, ` +
      `strftime(CAST(start AS DATE), '%Y-%m-%d') AS start, ` +
      `${cols.has("out") ? "strftime(CAST(\"out\" AS DATE), '%Y-%m-%d')" : "NULL"} AS fout, ` +
      `cause, CAST(size AS DOUBLE) AS size, CAST(lat AS DOUBLE) AS lat, CAST(lon AS DOUBLE) AS lon, ` +
      `${opt("fc", "CAST(fc AS DOUBLE) AS fc")}, ${opt("response", "response")}, ${opt("cfsds", "cfsds")} ` +
      `FROM read_parquet('${name}')`;
    const res = pack(await qTable(sql));
    const label = str(res, "label");
    const number = str(res, "number");
    const nm = str(res, "name");
    const place = str(res, "place");
    const start = str(res, "start");
    const fout = str(res, "fout");
    const cause = str(res, "cause");
    const size = num(res, "size");
    const lat = num(res, "lat");
    const lon = num(res, "lon");
    const fc = num(res, "fc");
    const response = str(res, "response");
    const cfsds = str(res, "cfsds");
    const list = new Array(res.n);
    const byLabel = new Map();
    for (let i = 0; i < res.n; i++) {
      const f = {
        label: label[i],
        number: number[i] || label[i],
        name: nm[i],
        place: place[i],
        start: start[i],
        startMs: dateMs(start[i]),
        out: fout[i],
        outMs: dateMs(fout[i]),
        cause: cause[i] || "U",
        size: size[i],
        lat: lat[i],
        lon: lon[i],
        fc: Number.isFinite(fc[i]) ? fc[i] : null,
        response: response[i],
        cfsds: cfsds[i],
      };
      list[i] = f;
      if (f.label) byLabel.set(f.label.toUpperCase(), f);
    }
    return { list, byLabel };
  })();
  _index.catch(() => {
    _index = null;
  });
  return _index;
}

export function loadFireGrowth() {
  if (_growth) return _growth;
  _growth = (async () => {
    let name;
    try {
      name = await fetchParquet(FIRE_GROWTH_URL, "fire_growth.parquet");
    } catch (e) {
      if (e.code === "MISSING") return new Map();
      throw e;
    }
    const cols = new Set(await columnsOf(name));
    const extra = ["lat", "lon"].concat(GROWTH_COLS).filter((c) => cols.has(c));
    const sql =
      `SELECT cfsds, strftime(CAST(date AS DATE), '%Y-%m-%d') AS d, CAST(area AS DOUBLE) AS area, ` +
      `CAST(cum AS DOUBLE) AS cum${extra.map((c) => `, CAST(${c} AS DOUBLE) AS ${c}`).join("")} ` +
      `FROM read_parquet('${name}') ORDER BY cfsds, d`;
    const res = pack(await qTable(sql));
    const id = str(res, "cfsds");
    const d = str(res, "d");
    const area = num(res, "area");
    const cum = num(res, "cum");
    const ex = {};
    for (const c of extra) ex[c] = num(res, c);
    const out = new Map();
    for (let i = 0; i < res.n; i++) {
      let g = out.get(id[i]);
      if (!g) {
        g = { date: [], ms: [], area: [], cum: [] };
        for (const c of extra) g[c] = [];
        out.set(id[i], g);
      }
      g.date.push(d[i]);
      g.ms.push(dateMs(d[i]));
      g.area.push(area[i]);
      g.cum.push(cum[i]);
      for (const c of extra) g[c].push(ex[c][i]);
    }
    return out;
  })();
  _growth.catch(() => {
    _growth = null;
  });
  return _growth;
}

export function distanceKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const p1 = lat1 * r;
  const p2 = lat2 * r;
  const h =
    Math.sin((p2 - p1) / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function bearing(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
  const x =
    Math.cos(lat1 * r) * Math.sin(lat2 * r) -
    Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
  const deg = ((Math.atan2(y, x) / r) + 360) % 360;
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];
}

export async function firesNear(lat, lon, startMs, endMs, km, others) {
  const { list } = await loadFireIndex();
  const out = [];
  const reach = km || NEAR_KM;
  for (const f of list) {
    if (!(f.startMs >= startMs - DAY_MS && f.startMs <= endMs)) continue;
    if (!Number.isFinite(f.lat) || !Number.isFinite(f.lon)) continue;
    const d = distanceKm(lat, lon, f.lat, f.lon);
    if (d > reach) continue;
    if (others && others.some((o) => distanceKm(o[0], o[1], f.lat, f.lon) < d - 1e-6)) continue;
    out.push(Object.assign({ km: d }, f));
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

export function fireTitle(f) {
  if (!f) return "";
  return f.name ? `${f.number} · ${f.name}` : f.number;
}

export function sizeText(ha) {
  if (!Number.isFinite(ha)) return "size unknown";
  if (ha >= 100) return `${Math.round(ha).toLocaleString("en-CA")} ha`;
  if (ha >= 1) return `${ha.toFixed(1)} ha`;
  return `${ha.toFixed(2)} ha`;
}

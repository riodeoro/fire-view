export const DAY_MS = 24 * 3600 * 1000;
export const HOUR_MS = 3600 * 1000;
export const NIGHT_START = 20;
export const NIGHT_END = 8;
export const NIGHT_MIN_HOURS = 10;
export const NIGHT_LIMITS = [60, 70, 80];
export const DAY_MIN_HOURS = 18;
export const RAIN_MIN_HOURS = 20;
export const RAIN_EVENT_MM = 2;
export const FFMC_RECOVERED = 85;
export const RECOVERY_MAX_DAYS = 30;

const CUM_DAYS = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function doyOf(ms) {
  const d = new Date(ms);
  return CUM_DAYS[d.getUTCMonth()] + d.getUTCDate();
}

export function dayIndex(ms) {
  return Math.floor(ms / DAY_MS);
}

export function dateLabel(ms) {
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function isoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function meets(v, op, value) {
  if (!Number.isFinite(v)) return false;
  return op === "<" ? v < value : v >= value;
}

export function opText(op) {
  return op === "<" ? "<" : "≥";
}

export function daily(series, col) {
  const out = new Map();
  const v = series && series[col];
  if (!v) return out;
  for (let i = 0; i < series.n; i++) {
    const y = v[i];
    if (!Number.isFinite(y)) continue;
    const k = dayIndex(series.t[i]);
    let d = out.get(k);
    if (!d) {
      d = { max: -Infinity, min: Infinity, sum: 0, count: 0, last: NaN, lastT: -Infinity };
      out.set(k, d);
    }
    if (y > d.max) d.max = y;
    if (y < d.min) d.min = y;
    d.sum += y;
    d.count += 1;
    if (series.t[i] >= d.lastT) {
      d.lastT = series.t[i];
      d.last = y;
    }
  }
  return out;
}

export function hoursMeeting(series, col, op, value, keep) {
  const v = series && series[col];
  let hit = 0;
  let total = 0;
  if (!v) return { hit, total };
  for (let i = 0; i < series.n; i++) {
    const y = v[i];
    if (!Number.isFinite(y)) continue;
    if (keep && !keep(series.t[i])) continue;
    total += 1;
    if (meets(y, op, value)) hit += 1;
  }
  return { hit, total };
}

export function nights(series, col, keep) {
  const v = series && series[col];
  const out = new Map();
  if (!v) return [];
  for (let i = 0; i < series.n; i++) {
    const y = v[i];
    if (!Number.isFinite(y)) continue;
    const t = series.t[i];
    const h = new Date(t).getUTCHours();
    let owner;
    if (h >= NIGHT_START) owner = dayIndex(t);
    else if (h <= NIGHT_END) owner = dayIndex(t) - 1;
    else continue;
    let n = out.get(owner);
    if (!n) {
      n = { day: owner, max: -Infinity, count: 0 };
      out.set(owner, n);
    }
    if (y > n.max) n.max = y;
    n.count += 1;
  }
  const list = [];
  for (const n of out.values()) {
    if (n.count < NIGHT_MIN_HOURS) continue;
    if (keep && !keep(n.day * DAY_MS)) continue;
    list.push(n);
  }
  return list.sort((a, b) => a.day - b.day);
}

export function nightShare(list, limit) {
  let below = 0;
  for (const n of list) if (n.max < limit) below += 1;
  return { below, total: list.length };
}

export function growthDays(series, col, min) {
  const days = daily(series, col);
  const out = [];
  for (const [k, d] of days) {
    if (d.count < DAY_MIN_HOURS) continue;
    out.push({ day: k, grow: d.max >= min, max: d.max });
  }
  return out.sort((a, b) => a.day - b.day);
}

export function streakAtEnd(list) {
  if (!list.length) return null;
  const last = list[list.length - 1];
  let n = 0;
  let prev = null;
  for (let i = list.length - 1; i >= 0; i--) {
    const d = list[i];
    if (prev !== null && prev - d.day !== 1) break;
    if (d.grow !== last.grow) break;
    n += 1;
    prev = d.day;
  }
  return { grow: last.grow, days: n, endDay: last.day };
}

export function rainDays(series, col) {
  const out = [];
  for (const [k, d] of daily(series, col)) {
    if (d.count < RAIN_MIN_HOURS) continue;
    out.push({ day: k, mm: d.sum });
  }
  return out.sort((a, b) => a.day - b.day);
}

export function lastRainRecovery(series, rainCol, ffmcCol) {
  const rain = rainDays(series, rainCol);
  let event = null;
  for (let i = rain.length - 1; i >= 0; i--) {
    if (rain[i].mm >= RAIN_EVENT_MM) {
      event = rain[i];
      break;
    }
  }
  if (!event) return null;
  const ffmc = daily(series, ffmcCol);
  let lastDay = -Infinity;
  for (const k of ffmc.keys()) if (k > lastDay) lastDay = k;
  let back = null;
  for (let k = event.day + 1; k <= Math.min(lastDay, event.day + RECOVERY_MAX_DAYS); k++) {
    const d = ffmc.get(k);
    if (d && d.max >= FFMC_RECOVERED) {
      back = k - event.day;
      break;
    }
  }
  return {
    day: event.day,
    mm: event.mm,
    recovered: back,
    since: Number.isFinite(lastDay) ? lastDay - event.day : null,
  };
}

export function hourProfile(series, col, op, value) {
  const days = new Map();
  const v = series && series[col];
  if (!v) return [];
  for (let i = 0; i < series.n; i++) {
    const y = v[i];
    if (!Number.isFinite(y)) continue;
    const k = dayIndex(series.t[i]);
    let d = days.get(k);
    if (!d) {
      d = { day: k, count: 0, hours: 0 };
      days.set(k, d);
    }
    d.count += 1;
    if (meets(y, op, value)) d.hours += 1;
  }
  return Array.from(days.values())
    .filter((d) => d.count >= DAY_MIN_HOURS)
    .sort((a, b) => a.day - b.day);
}

export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function median(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  return quantile(s, 0.5);
}

export function pct(part, whole) {
  return whole > 0 ? Math.round((100 * part) / whole) : null;
}

export function sameDatesMask(startMs, endMs) {
  const out = new Uint8Array(367);
  for (let d = Math.floor(startMs / DAY_MS) * DAY_MS; d <= endMs; d += DAY_MS) {
    out[doyOf(d)] = 1;
  }
  return out;
}
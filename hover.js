"use strict";

function el(tag, className, html) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (html !== undefined) n.innerHTML = html;
  return n;
}

const TYPED_ARRAY_CTORS = {
  f8: Float64Array,
  f4: Float32Array,
  i4: Int32Array,
  u4: Uint32Array,
  i2: Int16Array,
  u2: Uint16Array,
  i1: Int8Array,
  u1: Uint8Array,
};

function decodeArray(v) {
  if (Array.isArray(v)) return v;
  if (!v || typeof v !== "object") return null;
  if (typeof v.bdata !== "string" || typeof v.dtype !== "string") return null;
  if (v.shape !== undefined && String(v.shape).indexOf(",") >= 0) return null;
  const Ctor = TYPED_ARRAY_CTORS[v.dtype];
  if (!Ctor) return null;
  try {
    const bin = atob(v.bdata);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.byteLength % Ctor.BYTES_PER_ELEMENT !== 0) return null;
    return Array.from(new Ctor(bytes.buffer, 0, bytes.byteLength / Ctor.BYTES_PER_ELEMENT));
  } catch (e) {
    return null;
  }
}

function ensureGridToggleStyles() {
  if (document.getElementById("wx-gridtoggle-styles")) return;
  const st = document.createElement("style");
  st.id = "wx-gridtoggle-styles";
  st.textContent = [
    ".wx-grid-toggle{display:flex;align-items:center;justify-content:flex-end;",
    "gap:14px;min-height:26px;margin:4px 0 2px 0;padding:0 40px 0 6px;",
    "user-select:none;}",
    ".wx-grid-toggle .wx-stnf{flex:0 0 auto;margin:0;height:auto;}",
    ".wx-grid-seg{display:inline-flex;align-items:center;gap:2px;flex:0 0 auto;}",
    ".wx-grid-seg button{font-family:inherit;font-size:12px;font-weight:400;",
    "line-height:1.4;color:var(--text-muted);",
    "background:transparent;border:1px solid transparent;border-radius:var(--radius);",
    "padding:2px 9px;margin:0;cursor:pointer;",
    "transition:color .12s ease,border-color .12s ease,background-color .12s ease;}",
    ".wx-grid-seg button:hover{color:var(--text);",
    "border-color:var(--line);}",
    ".wx-grid-seg button.on{color:var(--text);background:var(--hover);",
    "border-color:var(--line);}",
    ".wx-grid-toggle label{display:inline-flex;align-items:center;gap:6px;cursor:pointer;",
    "font-family:inherit;font-size:12px;font-weight:400;",
    "text-transform:none;color:var(--text-muted);background:transparent;",
    "border:1px solid transparent;border-radius:var(--radius);padding:2px 8px 2px 6px;",
    "transition:color .12s ease,border-color .12s ease;}",
    ".wx-grid-toggle label:hover{color:var(--text);border-color:var(--line);}",
    ".wx-grid-toggle label.on{color:var(--text);}",
    ".wx-grid-mode{display:none;flex:0 0 auto;align-items:center;gap:4px;",
    "font-family:inherit;font-size:12px;font-weight:400;",
    "line-height:1.4;color:var(--text-muted);background:transparent;",
    "border:none;border-radius:0;padding:0;margin:0;cursor:pointer;",
    "transition:color .12s ease;}",
    ".wx-grid-mode.show{display:inline-flex;}",
    ".wx-grid-mode.wx-grid-mode,.wx-grid-mode.wx-grid-mode:hover,",
    ".wx-grid-mode.wx-grid-mode:focus,.wx-grid-mode.wx-grid-mode:active{",
    "background:transparent;border:none;box-shadow:none;border-radius:0;padding:0;}",
    ".wx-grid-mode:hover{color:var(--text);}",
    ".wx-grid-mode.on{color:var(--text);}",
    ".wx-grid-mode .box{width:11px;height:11px;flex:0 0 auto;border-radius:2px;",
    "border:1px solid currentColor;background:transparent;opacity:.55;",
    "box-sizing:border-box;display:inline-flex;align-items:center;",
    "justify-content:center;}",
    ".wx-grid-mode.on .box{opacity:1;}",
    ".wx-grid-mode .box svg{width:9px;height:9px;fill:none;stroke:currentColor;",
    "stroke-width:2;stroke-linecap:round;stroke-linejoin:round;opacity:0;}",
    ".wx-grid-mode.on .box svg{opacity:1;}",
    ".wx-grid-toggle input[type=\"checkbox\"]{cursor:pointer;width:12px;height:12px;margin:0;",
    "accent-color:var(--accent);}",
    ".wx-grid-headwrap{display:none;align-items:baseline;margin-right:auto;",
    "min-width:0;flex:0 1 auto;}",
    ".wx-grid-headwrap.show{display:flex;}",
    ".wx-grid-head{display:none;min-width:0;flex:0 1 auto;",
    "font-size:13px;font-weight:700;color:var(--text);",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
    ".wx-grid-head.show{display:block;}",
    "@media (max-width:768px){.wx-grid-toggle{min-height:0;margin:2px 0;",
    "padding:0 6px;}}",
  ].join("");
  document.head.appendChild(st);
}

const INSTALL_SWATCH_FALLBACK = "#474543";

const BAND_GLYPH_FALLBACK = "rgb(137, 135, 133)";

const BAND_FILL_FALLBACK = "rgba(137, 135, 133, 0.22)";

function overlayHoverTemplate(ht) {
  if (typeof ht !== "string") return ht;
  return ht.replace(/<br>%\{x(\|[^}]*)?\}/g, "");
}

const STAMP_MS_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2})(?::(\d{2})(?::(\d{2})(\.\d+)?)?)?)?/;

function stampMs(v) {
  if (typeof v === "number") return v;
  if (v === null || v === undefined) return NaN;
  const m = STAMP_MS_RE.exec(String(v));
  if (!m) return NaN;
  const ms = Date.UTC(
    +m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)
  );
  return m[7] ? ms + Math.round(parseFloat(m[7]) * 1000) : ms;
}


const NEIGHBOUR_MAP_RING_FALLBACK = "#6b6966";

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function mapTimeLabel(ms) {
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${MONTH_ABBR[d.getUTCMonth()]} ${d.getUTCDate()} ${hh}:${mm}`;
}

let _plotDragging = false;

let _plotPress = null;

const _plotDragEnds = new Set();

const PLOT_PRESS_MOVE_PX = 3;

function safeCall(fn, arg) {
  try {
    fn(arg);
  } catch (e) {
    void e;
  }
}

function endPlotDrag(ev) {
  if (!_plotDragging) return;
  _plotDragging = false;
  const press = _plotPress;
  _plotPress = null;
  const at = ev && typeof ev.clientX === "number" ? { x: ev.clientX, y: ev.clientY } : null;
  const run = Array.from(_plotDragEnds);
  _plotDragEnds.clear();
  setTimeout(() => {
    for (const fn of run) safeCall(fn);
    if (!press) return;
    for (const w of press.watchers) {
      if (w.done) continue;
      w.done = true;
      safeCall(w.end, at);
    }
  }, 0);
}

document.addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0 || (ev.pointerType && ev.pointerType !== "mouse")) return;
  const t = ev.target;
  if (!t || !t.closest || !t.closest(".js-plotly-plot")) return;
  if (t.closest(".wx-nb-map")) return;
  _plotDragging = true;
  _plotPress = { x: ev.clientX, y: ev.clientY, moved: false, watchers: new Set() };
}, true);

document.addEventListener("pointermove", (ev) => {
  const press = _plotPress;
  if (!press || press.moved) return;
  if (
    Math.abs(ev.clientX - press.x) < PLOT_PRESS_MOVE_PX &&
    Math.abs(ev.clientY - press.y) < PLOT_PRESS_MOVE_PX
  ) {
    return;
  }
  press.moved = true;
  for (const w of press.watchers) {
    if (w.done) continue;
    w.done = true;
    safeCall(w.moved);
  }
}, true);

document.addEventListener("pointerup", endPlotDrag, true);

document.addEventListener("pointercancel", endPlotDrag, true);

window.addEventListener("blur", endPlotDrag);

function pointInside(node, at) {
  if (!at) return false;
  const hit = document.elementFromPoint(at.x, at.y);
  return !!hit && node.contains(hit);
}

function onPlotLeave(pd, fn) {
  pd.addEventListener("mouseleave", () => {
    const press = _plotPress;
    if (!_plotDragging || !press || press.moved) {
      fn();
      return;
    }
    press.watchers.add({
      done: false,
      moved: fn,
      end: (at) => {
        if (!pointInside(pd, at)) fn();
      },
    });
  });
}

const GANTT_TAG_RE = /<[^>]*>/g;

const HOVER_TIP_GAP = 14;

const HOVER_TIP_EDGE = 8;

const HOVER_TIP_GRACE_MS = 90;

const HOVER_ANCHOR_GAP = 16;

const HOVER_RANK_DEFAULT = 1000;

const HOVER_SVG_NS = "http://www.w3.org/2000/svg";

const HOVER_ARROW_PATH = "M0,-5L3.2,4.6L-3.2,4.6Z";

const HOVER_ARROW_STROKE = 1.3;

const HOVER_GLYPH_SIZE = 6;

const HOVER_GLYPH_MIN_R = 2;

const HOVER_GLYPH_MAX_R = 5;

const HOVER_GLYPH_MIN_ALPHA = 0.35;

const HOVER_ALERT_SIZE = 9;

const HOVER_BOX_SPEC = ".2f";

const HOVER_BOX_STATS = [
  ["max", "max"],
  ["uf", "upper fence"],
  ["q3", "q3"],
  ["med", "median"],
  ["mean", "mean"],
  ["q1", "q1"],
  ["lf", "lower fence"],
  ["min", "min"],
];

const HOVER_BARE_TYPES = new Set(["heatmap", "heatmapgl", "histogram2d", "contour"]);

const HOVER_BLANK_SWATCH = { shape: "box", fill: "transparent", edge: "transparent" };

const HOVER_WHITE_RE = /^(white|#fff(fff)?|rgba?\(\s*255\s*,\s*255\s*,\s*255\b.*)$/i;

const HOVER_BREAK_RE = /<br\s*\/?>/i;

const HOVER_EXTRA_RE = /<extra>[\s\S]*?<\/extra>/gi;

const HOVER_TOKEN_RE = /%\{([^}:|]+)(?::([^}|]*))?(?:\|([^}]*))?\}/g;

const HOVER_PATH_RE = /^([A-Za-z_][A-Za-z0-9_.]*)(?:\[(\d+)\])?$/;

const HOVER_NUM_RE = /^(,)?(?:\.(\d+))?([f%])?$/;

const HOVER_BOLD_RE = /<b>/i;

const HOVER_NEG_ZERO_RE = /^-0(?:\.0+)?$/;

const HOVER_ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'" };

const HOVER_ENTITY_RE = /&(amp|lt|gt|quot|#39);/g;

let _hoverTip = null;

function ensureHoverTipStyles() {
  if (document.getElementById("wx-hover-tip-styles")) return;
  const st = document.createElement("style");
  st.id = "wx-hover-tip-styles";
  st.textContent = [
    ".wx-hover-tip{position:fixed;left:0;top:0;z-index:60;display:none;pointer-events:none;",
    "box-sizing:border-box;max-width:320px;max-height:calc(100vh - 16px);overflow:hidden;",
    "padding:7px 9px;background:#fff;border:1px solid var(--line);border-radius:var(--radius);",
    "box-shadow:var(--shadow-float);font-size:12px;line-height:1.4;",
    "color:var(--text);}",
    ".wx-hover-tip.on{display:block;}",
    ".wx-hover-tip .h{font-size:12px;font-weight:700;",
    "color:var(--text-muted);}",
    ".wx-hover-tip .e{display:flex;align-items:flex-start;gap:7px;margin-top:5px;}",
    ".wx-hover-tip .e i{flex:0 0 auto;width:9px;height:9px;margin-top:3px;border-radius:2px;",
    "border:1px solid;box-sizing:border-box;}",
    ".wx-hover-tip .e i.line{height:3px;margin-top:6px;border-radius:2px;}",
    ".wx-hover-tip .e b{font-weight:700;}",
    ".wx-hover-tip .e.bare{display:block;}",
    ".wx-hover-tip .e svg{flex:0 0 auto;width:12px;height:12px;margin-top:1px;overflow:visible;}",
    ".wx-gantt-spike{position:absolute;top:0;left:0;width:0;display:none;pointer-events:none;",
    "z-index:2;border-left:1px dashed var(--text);opacity:.7;}",
    ".wx-gantt-spike.on{display:block;}",
  ].join("");
  document.head.appendChild(st);
}

function hoverTip() {
  ensureHoverTipStyles();
  if (!_hoverTip || !_hoverTip.isConnected) {
    _hoverTip = el("div", "wx-hover-tip");
    document.body.appendChild(_hoverTip);
  }
  return _hoverTip;
}

function hoverText(raw) {
  return String(raw)
    .replace(GANTT_TAG_RE, "")
    .replace(HOVER_ENTITY_RE, (m) => HOVER_ENTITIES[m] || m)
    .trim();
}

function hoverLines(html) {
  const out = [];
  for (const part of String(html == null ? "" : html).split(HOVER_BREAK_RE)) {
    const text = hoverText(part);
    if (text) out.push({ text: text, bold: HOVER_BOLD_RE.test(part) });
  }
  return out;
}

function fillHoverTip(tip, at, entries) {
  tip.innerHTML = "";
  if (at !== null && Number.isFinite(at)) tip.appendChild(el("div", "h", mapTimeLabel(at)));
  for (const entry of entries) {
    const row = el("div", "e");
    const sw = entry.swatch || {};
    if (!entry.swatch) {
      row.classList.add("bare");
    } else if (sw.shape === "glyph") {
      row.appendChild(hoverGlyph(sw));
    } else {
      const mark = el("i", sw.shape === "line" ? "line" : null);
      mark.style.background = sw.fill || "";
      mark.style.borderColor = sw.edge || sw.fill || "";
      row.appendChild(mark);
    }
    const body = el("div");
    entry.lines.forEach((line, i) => {
      if (i) body.appendChild(el("br"));
      if (line.bold) {
        const b = el("b");
        b.textContent = line.text;
        body.appendChild(b);
      } else {
        body.appendChild(document.createTextNode(line.text));
      }
    });
    row.appendChild(body);
    tip.appendChild(row);
  }
}

function pointerOf(e) {
  if (!e) return null;
  if (typeof e.clientX === "number") return { x: e.clientX, y: e.clientY };
  const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  return t ? { x: t.clientX, y: t.clientY } : null;
}

function boxAnchor(pt) {
  const b = pt && pt.bbox;
  if (!b) return null;
  const x = (Number(b.x0) + Number(b.x1)) / 2;
  const y = (Number(b.y0) + Number(b.y1)) / 2;
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x, y: y } : null;
}

function hoverAnchor(ev) {
  const pts = (ev && ev.points) || [];
  const first = pts[0];
  const xa = first && first.xaxis;
  if (!xa || typeof xa.d2l !== "function" || typeof xa.l2p !== "function") {
    return boxAnchor(first);
  }
  const x = xa._offset + xa.l2p(xa.d2l(first.x));
  if (!Number.isFinite(x)) return null;
  let sum = 0;
  let n = 0;
  for (const pt of pts) {
    const ya = pt && pt.yaxis;
    if (!ya || typeof ya.d2l !== "function" || typeof ya.l2p !== "function") continue;
    if (pt.y === undefined || pt.y === null) continue;
    const v = ya.d2l(pt.y);
    if (!Number.isFinite(v)) continue;
    const py = ya._offset + ya.l2p(v);
    if (!Number.isFinite(py)) continue;
    sum += py;
    n += 1;
  }
  const ya = first.yaxis;
  const y = n ? sum / n : ya ? ya._offset + ya._length / 2 : NaN;
  return Number.isFinite(y) ? { x: x, y: y } : null;
}

function wireHoverTip(pd, build, hooks, opts) {
  const anchored = !!(opts && opts.anchor);
  let showing = false;
  let pointer = null;
  let anchor = null;

  const placeAtPointer = (tip, w, h, vw, vh) => {
    let left = pointer.x + HOVER_TIP_GAP;
    if (left + w > vw - HOVER_TIP_EDGE) left = pointer.x - HOVER_TIP_GAP - w;
    left = Math.max(HOVER_TIP_EDGE, left);
    const top = Math.max(
      HOVER_TIP_EDGE,
      Math.min(vh - h - HOVER_TIP_EDGE, pointer.y - h / 2)
    );
    tip.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`;
  };

  const placeAtAnchor = (tip, w, h, vw, vh) => {
    const box = pd.getBoundingClientRect();
    const ax = box.left + anchor.x;
    const ay = box.top + anchor.y;
    const right = Math.min(vw - HOVER_TIP_EDGE, box.right);
    const px = pointer ? pointer.x : ax;
    let left = Math.max(ax, px) + HOVER_ANCHOR_GAP;
    if (left + w > right) left = Math.min(ax, px) - HOVER_ANCHOR_GAP - w;
    left = Math.max(HOVER_TIP_EDGE, left);
    const lo = Math.max(HOVER_TIP_EDGE, box.top);
    const hi = Math.min(vh - HOVER_TIP_EDGE, box.bottom) - h;
    let top = ay - h / 2;
    top = hi >= lo
      ? Math.max(lo, Math.min(hi, top))
      : Math.max(HOVER_TIP_EDGE, Math.min(vh - h - HOVER_TIP_EDGE, top));
    tip.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`;
  };

  const place = () => {
    if (!showing) return;
    if (anchored ? !anchor : !pointer) return;
    const tip = hoverTip();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const vw = window.innerWidth || 0;
    const vh = window.innerHeight || 0;
    if (anchored) placeAtAnchor(tip, w, h, vw, vh);
    else placeAtPointer(tip, w, h, vw, vh);
  };

  const overChart = () => {
    if (!pointer) return false;
    const hit = document.elementFromPoint(pointer.x, pointer.y);
    return !!hit && pd.contains(hit);
  };

  let tracking = false;
  let onScroll = null;
  const track = (on) => {
    if (on === tracking) return;
    tracking = on;
    if (on) window.addEventListener("scroll", onScroll, { passive: true });
    else window.removeEventListener("scroll", onScroll);
  };

  const hide = () => {
    showing = false;
    if (_hoverTip && _hoverTip._wxOwner === pd) _hoverTip.classList.remove("on");
    if (hooks && typeof hooks.hide === "function") hooks.hide();
  };

  let grace = 0;
  const cancelGrace = () => {
    if (!grace) return;
    clearTimeout(grace);
    grace = 0;
  };

  const leave = () => {
    cancelGrace();
    track(false);
    hide();
  };

  const softLeave = () => {
    cancelGrace();
    grace = setTimeout(() => {
      grace = 0;
      leave();
    }, HOVER_TIP_GRACE_MS);
  };

  onScroll = () => {
    if (overChart()) {
      place();
      return;
    }
    leave();
    try {
      if (window.Plotly && Plotly.Fx && typeof Plotly.Fx.unhover === "function") {
        Plotly.Fx.unhover(pd, { target: pd });
      }
    } catch (e) {
      void e;
    }
  };

  pd.on("plotly_hover", (ev) => {
    const at = pointerOf(ev && ev.event) || (pd.matches(":hover") ? pointer : null);
    if (!at) return;
    cancelGrace();
    pointer = at;
    track(true);
    const hit = build(ev);
    const spot = anchored ? hoverAnchor(ev) : null;
    if (!hit || !hit.entries.length || (anchored && !spot)) {
      hide();
      return;
    }
    const tip = hoverTip();
    tip._wxOwner = pd;
    fillHoverTip(tip, hit.at, hit.entries);
    tip.style.borderColor = hit.border || "";
    showing = true;
    tip.classList.add("on");
    anchor = spot;
    place();
    if (hooks && typeof hooks.show === "function") hooks.show(ev, hit);
  });
  pd.on("plotly_unhover", softLeave);
  onPlotLeave(pd, leave);
  pd.addEventListener("mousemove", (e) => {
    pointer = { x: e.clientX, y: e.clientY };
    place();
  });
}

function traceTemplate(tr) {
  if (!tr) return "";
  if (typeof tr.hovertemplate === "string") return tr.hovertemplate;
  if (typeof tr.wxTemplate === "string") return tr.wxTemplate;
  return "";
}

function quietTrace(tr) {
  if (!tr || tr.wxQuiet || tr.hoverinfo === "skip") return tr;
  const out = Object.assign({}, tr, {
    hoverinfo: "none",
    wxQuiet: true,
    wxInfo: tr.hoverinfo || "all",
  });
  if (tr.hovertemplate !== undefined) {
    out.wxTemplate = tr.hovertemplate;
    delete out.hovertemplate;
  }
  return out;
}

function quietHoverFigure(fig) {
  if (!fig) return fig;
  if (Array.isArray(fig.data)) fig.data = fig.data.map(quietTrace);
  const layout = fig.layout;
  if (layout) {
    for (const key of Object.keys(layout)) {
      if (!/^xaxis\d*$/.test(key) || !layout[key]) continue;
      layout[key] = Object.assign({}, layout[key], { showspikes: false });
    }
  }
  return fig;
}

function hoverPathValue(pt, key) {
  const m = HOVER_PATH_RE.exec(key);
  if (!m) return undefined;
  const path = m[1];
  let v;
  if (path.indexOf(".") > 0) {
    v = path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), pt);
  } else if (pt[path] !== undefined) {
    v = pt[path];
  } else {
    const tr = pt.data || {};
    const arr = decodeArray(tr[path]);
    v = arr ? arr[pt.pointNumber] : tr[path];
  }
  if (m[2] !== undefined) v = v == null ? undefined : v[Number(m[2])];
  return v;
}

function hoverNumber(v, spec) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  const m = HOVER_NUM_RE.exec(spec || "");
  if (!m || (m[1] === undefined && m[2] === undefined && m[3] === undefined)) {
    return String(Math.round(n * 10000) / 10000);
  }
  const x = m[3] === "%" ? n * 100 : n;
  const digits = m[2] !== undefined ? Number(m[2]) : m[3] ? 6 : 0;
  const raw = m[1]
    ? x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : x.toFixed(digits);
  const s = HOVER_NEG_ZERO_RE.test(raw) ? raw.slice(1) : raw;
  return m[3] === "%" ? s + "%" : s;
}

function hoverDate(v, fmt) {
  const ms = typeof v === "number" ? v : stampMs(v);
  if (!Number.isFinite(ms)) return String(v);
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return String(fmt).replace(/%([YymdeHMSb])/g, (m, c) => {
    switch (c) {
      case "Y": return String(d.getUTCFullYear());
      case "y": return p(d.getUTCFullYear() % 100);
      case "m": return p(d.getUTCMonth() + 1);
      case "d": return p(d.getUTCDate());
      case "e": return String(d.getUTCDate());
      case "H": return p(d.getUTCHours());
      case "M": return p(d.getUTCMinutes());
      case "S": return p(d.getUTCSeconds());
      case "b": return MONTH_ABBR[d.getUTCMonth()];
      default: return m;
    }
  });
}

function fillHoverTemplate(tpl, pt) {
  return String(tpl)
    .replace(HOVER_EXTRA_RE, "")
    .replace(HOVER_TOKEN_RE, (m, key, num, date) => {
      const v = hoverPathValue(pt, key.trim());
      if (v === undefined || v === null || v === "") return "";
      if (date !== undefined) return hoverDate(v, date);
      if (typeof v === "number" || num) return hoverNumber(v, num || "");
      return String(v);
    });
}

function pointValue(value, index) {
  if (Array.isArray(value)) return value[index];
  return value;
}

function hoverGlyph(sw) {
  const svg = document.createElementNS(HOVER_SVG_NS, "svg");
  svg.setAttribute("viewBox", "-6 -6 12 12");
  svg.setAttribute("aria-hidden", "true");
  const open = /-open$/.test(sw.symbol);
  const color = sw.fill || "";
  let shape;
  if (/^arrow/.test(sw.symbol)) {
    shape = document.createElementNS(HOVER_SVG_NS, "path");
    shape.setAttribute("d", HOVER_ARROW_PATH);
    shape.setAttribute("transform", `rotate(${sw.angle || 0})`);
    shape.setAttribute("fill", open ? "none" : color);
    shape.setAttribute("stroke", color);
    shape.setAttribute("stroke-width", String(HOVER_ARROW_STROKE));
    shape.setAttribute("stroke-linejoin", "round");
  } else {
    const r = Math.max(HOVER_GLYPH_MIN_R, Math.min(HOVER_GLYPH_MAX_R, (sw.size || HOVER_GLYPH_SIZE) / 2));
    shape = document.createElementNS(HOVER_SVG_NS, "circle");
    shape.setAttribute("r", String(r));
    shape.setAttribute("fill", open ? "none" : color);
    const lined =
      open ||
      (sw.edgeWidth > 0 && sw.edge && sw.edge !== color && !HOVER_WHITE_RE.test(sw.edge));
    shape.setAttribute("stroke", lined ? sw.edge || color : "none");
    if (lined) shape.setAttribute("stroke-width", "1");
  }
  svg.appendChild(shape);
  svg.style.opacity = String(Math.max(HOVER_GLYPH_MIN_ALPHA, Math.min(1, sw.opacity)));
  return svg;
}

function pointColor(value, index) {
  if (Array.isArray(value)) {
    const v = value[index];
    return typeof v === "string" ? v : null;
  }
  return typeof value === "string" ? value : null;
}

function hoverSwatch(pt) {
  const tr = pt.data || {};
  const full = pt.fullData || {};
  const meta = tr.meta || {};
  const type = String(tr.type || full.type || "scatter");
  if (HOVER_BARE_TYPES.has(type)) return null;
  if (meta.noswatch) return HOVER_BLANK_SWATCH;
  if (type === "bar") {
    const mk = tr.marker || {};
    const fullMk = full.marker || {};
    const fill = pointColor(mk.color, pt.pointNumber) || pointColor(fullMk.color, pt.pointNumber);
    const edge =
      pointColor(mk.line && mk.line.color, pt.pointNumber) ||
      pointColor(fullMk.line && fullMk.line.color, pt.pointNumber);
    return fill ? { shape: "box", fill: fill, edge: edge || fill } : null;
  }
  if (meta.install) {
    const color = meta.install_color || INSTALL_SWATCH_FALLBACK;
    return { shape: "line", fill: color, edge: color };
  }
  if (meta.band_hover) {
    const fill = meta.band_fill || BAND_FILL_FALLBACK;
    return { shape: "box", fill: fill, edge: solid(fill) || meta.band_color || BAND_GLYPH_FALLBACK };
  }
  const i = pt.pointNumber;
  const mode = String(tr.mode || full.mode || "");
  const mk = tr.marker || {};
  const fullMk = full.marker || {};
  const marker = pointColor(mk.color, i) || pointColor(fullMk.color, i);
  if (mode.indexOf("lines") < 0 && marker) {
    const symbol = pointValue(mk.symbol, i) || pointValue(fullMk.symbol, i) || "circle";
    const size = Number(pointValue(mk.size, i));
    const angle = Number(pointValue(mk.angle, i));
    const alpha = Number(pointValue(mk.opacity, i));
    const traceAlpha = Number(tr.opacity);
    const edge = pointColor(mk.line && mk.line.color, i);
    const edgeWidth = Number(mk.line && mk.line.width);
    return {
      shape: "glyph",
      symbol: String(symbol),
      size: Number.isFinite(size) ? size : HOVER_GLYPH_SIZE,
      angle: Number.isFinite(angle) ? angle : 0,
      opacity:
        (Number.isFinite(alpha) ? alpha : 1) * (Number.isFinite(traceAlpha) ? traceAlpha : 1),
      fill: marker,
      edge: edgeWidth > 0 && edge ? edge : marker,
      edgeWidth: Number.isFinite(edgeWidth) ? edgeWidth : 0,
    };
  }
  const width = tr.line && tr.line.width !== undefined ? Number(tr.line.width) : 1;
  const fill = tr.fillcolor || full.fillcolor;
  if (!(width > 0) && fill) return { shape: "box", fill: fill, edge: solid(fill) || fill };
  const line =
    pointColor(tr.line && tr.line.color, i) ||
    pointColor(full.line && full.line.color, i) ||
    marker ||
    fill ||
    "";
  return { shape: "line", fill: line, edge: line };
}

function hoverPointLines(pt) {
  const tr = pt.data || {};
  const raw = Array.isArray(tr.wxTemplate) ? tr.wxTemplate[pt.pointNumber] : tr.wxTemplate;
  if (typeof raw === "string" && raw) {
    return hoverLines(fillHoverTemplate(overlayHoverTemplate(raw), pt));
  }
  const info = String(tr.wxInfo || "all");
  const scalar = (v) => (typeof v === "string" ? v : undefined);
  const text =
    pt.hovertext !== undefined ? pt.hovertext
      : pt.text !== undefined ? pt.text
        : scalar(tr.hovertext) !== undefined ? tr.hovertext
          : scalar(tr.text);
  if ((info === "all" || info.indexOf("text") >= 0) && text) return hoverLines(text);
  if (pt.y === undefined || pt.y === null) return [];
  const name = typeof tr.name === "string" && tr.name ? tr.name + ": " : "";
  return [{ text: name + hoverNumber(pt.y, ""), bold: false }];
}

function alertGlyph(color) {
  const fill = solid(color) || color || NEIGHBOUR_MAP_RING_FALLBACK;
  return {
    shape: "glyph",
    symbol: "circle",
    size: HOVER_ALERT_SIZE,
    angle: 0,
    opacity: 1,
    fill: fill,
    edge: fill,
    edgeWidth: 0,
  };
}

function boxStatsAt(pd, pt) {
  const cd = pd && pd.calcdata && pd.calcdata[pt.curveNumber];
  if (!Array.isArray(cd)) return null;
  const tr = pt.data || {};
  const pa = tr.orientation === "h" ? pt.yaxis : pt.xaxis;
  const raw = tr.orientation === "h" ? pt.y : pt.x;
  if (!pa || typeof pa.d2c !== "function") return null;
  const pos = pa.d2c(raw);
  for (const box of cd) {
    if (box && Number.isFinite(box.pos) && Math.abs(box.pos - pos) < 1e-6) return box;
  }
  return null;
}

function templateSpec(tr, key) {
  const tpl = traceTemplate(tr);
  const m = tpl ? new RegExp("%\\{" + key + ":([^}|]+)\\}").exec(tpl) : null;
  return m ? m[1] : HOVER_BOX_SPEC;
}

function boxExtent(tr, name) {
  const all = tr && tr.meta && tr.meta.box_extent;
  const ext = all && typeof all === "object" ? all[name] : null;
  return Array.isArray(ext) && ext.length === 2 ? ext : null;
}

function boxEntry(pd, pts) {
  const pt = pts[0];
  const tr = pt.data || {};
  const full = pt.fullData || {};
  const horizontal = tr.orientation === "h";
  const valueKey = horizontal ? "x" : "y";
  const spec = templateSpec(tr, valueKey);
  const vals = pts.map((p) => Number(p[valueKey])).filter(Number.isFinite);
  const cat = horizontal ? pt.y : pt.x;
  const lines = [{ text: hoverText(cat), bold: true }];
  const box = boxStatsAt(pd, pt);
  const ext = boxExtent(tr, String(cat));
  if (box) {
    for (const [key, label] of HOVER_BOX_STATS) {
      const own = ext && (key === "min" ? ext[0] : key === "max" ? ext[1] : null);
      const known = own !== null && own !== undefined;
      const v = Number(known ? own : box[key]);
      if (!Number.isFinite(v)) continue;
      const tol = 1e-9 * Math.max(1, Math.abs(v));
      if (!known && !vals.some((y) => Math.abs(y - v) <= tol)) continue;
      lines.push({ text: `${label}: ${hoverNumber(v, spec)}`, bold: false });
    }
  }
  if (lines.length === 1) {
    for (const v of vals.slice().sort((a, b) => b - a)) {
      lines.push({ text: hoverNumber(v, spec), bold: false });
    }
  }
  const fill = tr.fillcolor || full.fillcolor || "";
  const edge = (tr.line && tr.line.color) || (full.line && full.line.color) || fill;
  const legendRank = Number(tr.legendrank);
  return {
    rank: Number.isFinite(legendRank) ? legendRank : HOVER_RANK_DEFAULT,
    order: pt.curveNumber,
    sub: 0,
    lines: lines,
    swatch: fill || edge ? { shape: "box", fill: fill || edge, edge: edge } : null,
  };
}

function hoverBorder(pt, fl) {
  const hl = pt && pt.data && pt.data.hoverlabel;
  const own = hl ? pointValue(hl.bordercolor, pt.pointNumber) : null;
  if (typeof own === "string" && own) return own;
  const shared = fl && fl.hoverlabel && fl.hoverlabel.bordercolor;
  return typeof shared === "string" && shared ? shared : null;
}

const ALERT_HOVER_PX = 8;

function axisMsPerPx(xa) {
  if (!xa || !(xa._length > 0)) return 0;
  const r = Array.isArray(xa._rl) ? xa._rl : xa.range;
  if (!Array.isArray(r) || r.length !== 2) return 0;
  const lo = stampMs(r[0]);
  const hi = stampMs(r[1]);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return 0;
  return Math.abs(hi - lo) / xa._length;
}

function alertsNear(pt) {
  const list = pt && pt.data && pt.data.wxAlerts;
  const i = pt ? pt.pointNumber : null;
  if (!Array.isArray(list) || typeof i !== "number") {
    const own = pointValue(list, i);
    return Array.isArray(own) ? own : [];
  }
  const xs = pt.data.x;
  const x0 = Array.isArray(xs) ? stampMs(xs[i]) : NaN;
  const reach = ALERT_HOVER_PX * axisMsPerPx(pt.xaxis);
  if (!Number.isFinite(x0) || !(reach > 0)) return Array.isArray(list[i]) ? list[i] : [];
  const near = [];
  const take = (j) => {
    if (!Array.isArray(list[j])) return;
    const d = Math.abs(stampMs(xs[j]) - x0);
    for (const a of list[j]) near.push({ a: a, d: d, j: j });
  };
  take(i);
  for (let j = i - 1; j >= 0; j--) {
    const t = stampMs(xs[j]);
    if (Number.isFinite(t) && x0 - t > reach) break;
    take(j);
  }
  for (let j = i + 1; j < list.length; j++) {
    const t = stampMs(xs[j]);
    if (Number.isFinite(t) && t - x0 > reach) break;
    take(j);
  }
  near.sort((p, q) => p.d - q.d || p.j - q.j);
  const seen = new Set();
  const out = [];
  for (const n of near) {
    const key = String((n.a && n.a.text) || "") + "|" + String((n.a && n.a.color) || "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(n.a);
  }
  return out;
}

function onePointPerTrace(points) {
  const lead = points.find((pt) => pt && pt.data);
  if (!lead) return points;
  const at = stampMs(lead.x);
  const dist = (pt) => {
    const v = stampMs(pt.x);
    return Number.isFinite(v) && Number.isFinite(at) ? Math.abs(v - at) : Infinity;
  };
  const key = (pt) =>
    pt.data.name ? pt.data.name + "|" + (pt.data.yaxis || "y") : "#" + pt.curveNumber;
  const best = new Map();
  for (const pt of points) {
    if (!pt || !pt.data || pt.hoverOnBox) continue;
    const have = best.get(key(pt));
    if (!have || dist(pt) < dist(have)) best.set(key(pt), pt);
  }
  return points.filter((pt) => !pt || !pt.data || pt.hoverOnBox || best.get(key(pt)) === pt);
}

function chartHoverAt(ev, pd) {
  const fl = pd && pd._fullLayout;
  const unified = !!(fl && /unified/.test(String(fl.hovermode || "")));
  const entries = [];
  const boxes = new Map();
  let first = null;
  const points = unified ? onePointPerTrace((ev && ev.points) || []) : (ev && ev.points) || [];
  for (const pt of points) {
    if (!pt || !pt.data) continue;
    if (!first) first = pt;
    if (pt.hoverOnBox) {
      const key = pt.curveNumber + "|" + String(pt.data.orientation === "h" ? pt.y : pt.x);
      if (!boxes.has(key)) boxes.set(key, []);
      boxes.get(key).push(pt);
      continue;
    }
    const lines = hoverPointLines(pt);
    if (!lines.length) continue;
    const legendRank = Number(pt.data.legendrank);
    const rank = Number.isFinite(legendRank) ? legendRank : HOVER_RANK_DEFAULT;
    entries.push({
      rank: rank,
      order: pt.curveNumber,
      sub: 0,
      lines: lines,
      swatch: hoverSwatch(pt),
    });
    const folded = alertsNear(pt);
    if (!folded.length) continue;
    folded.forEach((a, k) => {
      const text = hoverLines(a && a.text);
      if (!text.length) return;
      entries.push({
        rank: rank,
        order: pt.curveNumber,
        sub: k + 1,
        lines: text,
        swatch: alertGlyph(a.color),
      });
    });
  }
  for (const group of boxes.values()) entries.push(boxEntry(pd, group));
  entries.sort((a, b) => a.rank - b.rank || a.order - b.order || a.sub - b.sub);
  const xa = first && first.xaxis;
  const dated = unified && !!xa && xa.type === "date";
  return {
    at: dated ? stampMs(first.x) : NaN,
    entries: entries,
    border: unified ? null : hoverBorder(first, fl),
  };
}

function wireChartHover(pd) {
  if (!pd || typeof pd.on !== "function" || pd._wxChartHoverWired) return;
  pd._wxChartHoverWired = true;
  wireHoverTip(pd, (ev) => chartHoverAt(ev, pd), null, { anchor: true });
}

function plotYSpan(pd) {
  const fl = pd && pd._fullLayout;
  if (!fl) return null;
  let top = Infinity;
  let bottom = -Infinity;
  for (const key of Object.keys(fl)) {
    if (!/^yaxis\d*$/.test(key)) continue;
    const ya = fl[key];
    if (!ya || ya.visible === false || typeof ya._offset !== "number" || !ya._length) continue;
    top = Math.min(top, ya._offset);
    bottom = Math.max(bottom, ya._offset + ya._length);
  }
  return bottom > top ? { top: top, height: bottom - top } : null;
}

function wireDetailHover(pd) {
  if (!pd || typeof pd.on !== "function" || pd._wxDetailHoverWired) return;
  pd._wxDetailHoverWired = true;
  wireChartHover(pd);
  const host = pd.parentNode;
  if (!host) return;
  ensureGridSpikeStyles();
  if (window.getComputedStyle(host).position === "static") host.style.position = "relative";
  const line = el("div", "wx-grid-spike");
  host.appendChild(line);

  let raf = 0;
  let timer = 0;
  let pending = null;

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
  };

  const hide = () => {
    cancel();
    pending = null;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    line.className = "wx-grid-spike";
  };

  const paint = () => {
    raf = 0;
    const job = pending;
    pending = null;
    const xa = pd._fullLayout && pd._fullLayout.xaxis;
    const span = plotYSpan(pd);
    if (!job || !xa || !span || !pd.isConnected) {
      line.className = "wx-grid-spike";
      return;
    }
    let px = NaN;
    try {
      px = xa.c2p(job);
    } catch (e) {
      void e;
    }
    if (!Number.isFinite(px)) {
      line.className = "wx-grid-spike";
      return;
    }
    line.style.left = Math.round(pd.offsetLeft + xa._offset + px) + "px";
    line.style.top = Math.round(pd.offsetTop + span.top) + "px";
    line.style.height = Math.round(span.height) + "px";
    line.className = "wx-grid-spike on";
  };

  const place = (xval) => {
    cancel();
    if (xval === null || xval === undefined || !Number.isFinite(Number(xval))) {
      hide();
      return;
    }
    pending = Number(xval);
    if (!raf) raf = requestAnimationFrame(paint);
  };

  pd._wxSpikeAt = place;
  pd._wxSpikeOff = hide;

  pd.on("plotly_hover", (ev) => {
    const pt = ev && ev.points && ev.points[0];
    const xval = pt ? axisValue(hoverAxis(pd, pt), pt.x) : null;
    place(xval);
  });
  pd.on("plotly_unhover", () => {
    cancel();
    timer = setTimeout(() => {
      timer = 0;
      hide();
    }, HOVER_HOLD_MS);
  });
  pd.on("plotly_relayout", hide);
  onPlotLeave(pd, hide);
}

const RGBA_RE = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i;

function solid(color) {
  const raw = String(color || "");
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw;
  const m = RGBA_RE.exec(raw);
  return m ? `rgb(${m[1]}, ${m[2]}, ${m[3]})` : null;
}

function ensureDetailStyles() {
  if (document.getElementById("wx-detail-styles")) return;
  const st = document.createElement("style");
  st.id = "wx-detail-styles";
  st.textContent = [
    ".wx-detail-head{display:flex;align-items:center;gap:10px;margin-bottom:8px;}",
    ".wx-detail-head .t{flex:1 1 auto;min-width:0;font-size:14px;font-weight:700;",
    "overflow:hidden;text-overflow:ellipsis;",
    "white-space:nowrap;}",
    ".wx-detail-head button{flex:0 0 auto;font-size:12px;padding:4px 11px;}",
    ".wx-detail-body{min-height:0;}",
    ".wx-detail-controls{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:4px;}",
    ".wx-detail-controls > .t{align-self:flex-end;flex:0 1 auto;min-width:0;",
    "max-width:260px;margin-right:6px;font-size:14px;font-weight:700;",
    "line-height:28px;overflow:hidden;",
    "text-overflow:ellipsis;white-space:nowrap;}",
    ".wx-detail-spacer{visibility:hidden;flex:0 0 0;width:0;min-width:0;",
    "overflow:hidden;}",
    ".al-loading.wx-detail-hold{padding:0;box-sizing:border-box;}",
    ".wx-detail-controls > .wx-detail-close{align-self:flex-end;flex:0 0 auto;",
    "margin-left:auto;font-size:12px;padding:4px 11px;min-height:28px;}",
    ".wx-detail-control{display:flex;flex-direction:column;gap:2px;min-width:150px;}",
    ".wx-detail-control label{font-size:12px;}",
    ".wx-detail-select{font-family:inherit;font-size:12px;font-weight:400;",
    "color:var(--text);background:var(--surface);",
    "border:1px solid var(--line);border-radius:var(--radius);padding:4px 8px;",
    "min-height:28px;box-sizing:border-box;cursor:pointer;}",
    ".wx-detail-select:hover{border-color:var(--line-strong);}",
    ".wx-detail-msg{padding:40px 8px;font-size:13px;line-height:1.6;",
    "color:var(--text-muted);text-align:center;}",
    "@media (min-width:769px){.wx-detail-plot .nsewdrag{cursor:crosshair!important;}}",
    "@media (max-width:768px){.wx-detail-control{min-width:0;flex:1 1 100%;}",
    ".wx-detail-select{min-height:44px;font-size:16px;}",
    ".wx-detail-head button{min-height:40px;}}",
  ].join("");
  document.head.appendChild(st);
}

function ensureGridSpikeStyles() {
  if (document.getElementById("wx-gridspike-styles")) return;
  const st = document.createElement("style");
  st.id = "wx-gridspike-styles";
  st.textContent = [
    ".wx-graph{position:relative;}",
    ".wx-grid-spike{position:absolute;left:0;top:0;width:0;height:0;",
    "border-left:1px dotted var(--line-strong);pointer-events:none;",
    "opacity:0;z-index:4;}",
    ".wx-grid-spike.on{opacity:.9;}",
  ].join("");
  document.head.appendChild(st);
}

function fullXAxis(fl, id) {
  const key = !id || id === "x" ? "xaxis" : "xaxis" + id.slice(1);
  return fl[key] || null;
}

function anchoredYAxis(fl, xa) {
  const anchor =
    typeof xa.anchor === "string" && xa.anchor.charAt(0) === "y" ? xa.anchor : "y";
  return fl[anchor === "y" ? "yaxis" : "yaxis" + anchor.slice(1)] || null;
}

function axisValue(xa, v) {
  if (!xa) return null;
  try {
    const c = typeof xa.d2c === "function" ? xa.d2c(v) : Number(v);
    return isFinite(c) ? c : null;
  } catch (e) {
    return null;
  }
}

function hoverAxis(pd, pt) {
  const fl = pd && pd._fullLayout;
  if (!fl || !pt) return null;
  if (pt.xaxis && typeof pt.xaxis._offset === "number") return pt.xaxis;
  return fullXAxis(fl, (pt.data && pt.data.xaxis) || "x");
}

const HOVER_HOLD_MS = 160;
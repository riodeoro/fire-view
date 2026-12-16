import { warmEngine, warmConfig } from "./detail.js";
import { mountFireView } from "./fireview.js";
import { mountAreaView } from "./area.js";
import { loadFireIndex, sizeText } from "./fires.js";

const FIRE_LIST_MAX = 1000;
const TITLE = "WX Fire Weather";

const $error = document.getElementById("conn-error");
const $fvList = document.getElementById("fv-list");
const $fvCount = document.getElementById("fv-count");
const $fvHost = document.getElementById("fv-host");
const $fvWrap = document.getElementById("fv-wrap");
const $fvYear = document.getElementById("fv-year");
const $fvQ = document.getElementById("fv-q");

const state = { fire: null, area: "", focus: null, sort: "size" };
const areaMemo = {};
let fireCleanup = null;
let fireIndex = null;
let areaView = null;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function waitNode() {
  const box = el("div", "al-loading");
  box.appendChild(el("div", "spinner"));
  box.appendChild(el("span", null, "Loading…"));
  return box;
}

function showError(text) {
  $error.textContent = text;
  $error.style.display = "block";
}

function writeRoute(push) {
  const q = new URLSearchParams();
  if (state.fire) q.set("fire", state.fire);
  if (state.area) q.set("area", state.area);
  const qs = q.toString();
  const url = qs ? `${location.pathname}?${qs}` : location.pathname;
  if (url === location.pathname + location.search) return;
  if (push) history.pushState(null, "", url);
  else history.replaceState(null, "", url);
}

function readRoute() {
  const q = new URLSearchParams(location.search);
  return { fire: q.get("fire") || null, area: q.get("area") || "" };
}

function fireFilters() {
  return {
    year: $fvYear.value ? Number($fvYear.value) : null,
    q: $fvQ.value.trim().toUpperCase(),
  };
}

function matches(f, flt) {
  if (!f.cfsds) return false;
  if (flt.year && Number(f.start.slice(0, 4)) !== flt.year) return false;
  if (flt.q) {
    const hay = `${f.label} ${f.number} ${f.name || ""} ${f.place || ""}`.toUpperCase();
    if (hay.indexOf(flt.q) < 0) return false;
  }
  return true;
}

function matchingFires(flt) {
  return fireIndex ? fireIndex.list.filter((f) => matches(f, flt)) : [];
}

function markRows(label) {
  for (const tr of $fvList.querySelectorAll("tr[data-label]")) tr.classList.toggle("on", tr.dataset.label === label);
}

function dropArea() {
  if (!areaView) return;
  try {
    areaView.destroy();
  } catch (e) {
    void e;
  }
  areaView = null;
}

function focusInArea(label) {
  if (!areaView) return;
  state.focus = label;
  markRows(label);
  areaView.focus(label);
}

function syncListMode() {
  const before = $fvWrap.classList.contains("fv-fire");
  $fvWrap.classList.toggle("fv-fire", !!state.fire);
  if (before !== !!state.fire) requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}

function fireRow(f) {
  const on = f.label === (state.fire || state.focus);
  const tr = el("tr", "fv-row-item" + (on ? " on" : ""));
  tr.dataset.label = f.label;
  const name = el("td", "m");
  name.appendChild(el("div", "fv-num", f.number));
  if (f.name || f.place) name.appendChild(el("div", "fv-sub2", f.name || f.place));
  tr.appendChild(name);
  tr.appendChild(el("td", null, f.start));
  tr.appendChild(el("td", null, sizeText(f.size).replace(" ha", "")));
  return tr;
}

function showFireList() {
  if (!fireIndex) {
    $fvList.innerHTML = "";
    $fvList.appendChild(waitNode());
    loadFireIndex()
      .then((idx) => {
        fireIndex = idx;
        fillFireYears();
        showFireList();
      })
      .catch((e) => {
        $fvList.innerHTML = "";
        $fvList.appendChild(el("div", "wx-detail-msg", e && e.code === "MISSING"
          ? "Fire index not found (fires/fire_index.parquet)."
          : "Fire index failed to load."));
      });
    return;
  }
  const rows = matchingFires(fireFilters());
  rows.sort(state.sort === "start"
    ? (a, b) => b.startMs - a.startMs
    : (a, b) => (Number.isFinite(b.size) ? b.size : -1) - (Number.isFinite(a.size) ? a.size : -1));
  $fvCount.textContent = rows.length > FIRE_LIST_MAX
    ? `${rows.length.toLocaleString("en-CA")} fires (first ${FIRE_LIST_MAX})`
    : `${rows.length.toLocaleString("en-CA")} fire${rows.length === 1 ? "" : "s"}`;
  const table = el("table", "fv-list-table");
  const head = el("tr");
  const th = (text, sort) => {
    const h = el("th", sort ? "sort" + (state.sort === sort ? " on" : "") : null, text);
    if (sort) h.addEventListener("click", () => {
      state.sort = sort;
      showFireList();
    });
    head.appendChild(h);
  };
  th("Fire");
  th("Start", "start");
  th("ha", "size");
  table.appendChild(head);
  for (const f of rows.slice(0, FIRE_LIST_MAX)) table.appendChild(fireRow(f));
  table.addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-label]");
    if (!tr) return;
    if (!state.fire && areaView) focusInArea(tr.dataset.label);
    else openFire(tr.dataset.label, true);
  });
  table.addEventListener("dblclick", (e) => {
    const tr = e.target.closest("tr[data-label]");
    if (tr && !state.fire) openFire(tr.dataset.label, true);
  });
  $fvList.innerHTML = "";
  if (!rows.length) $fvList.appendChild(el("div", "wx-detail-msg", "No matching fires."));
  else $fvList.appendChild(table);
}

function fillFireYears() {
  if (!fireIndex || $fvYear.options.length) return;
  const years = Array.from(new Set(fireIndex.list.filter((f) => f.cfsds).map((f) => Number(f.start.slice(0, 4))))).sort((a, b) => b - a);
  $fvYear.appendChild(new Option("All years", ""));
  for (const y of years) $fvYear.appendChild(new Option(String(y), String(y)));
  $fvYear.value = "";
}

function showFire() {
  if (fireCleanup) {
    try {
      fireCleanup();
    } catch (e) {
      void e;
    }
    fireCleanup = null;
  }
  dropArea();
  syncListMode();
  $fvHost.innerHTML = "";
  markRows(state.fire || state.focus);
  if (!state.fire) {
    document.title = TITLE;
    areaView = mountAreaView($fvHost, {
      poly: state.area,
      memo: areaMemo,
      onPoly: (text) => {
        state.area = text || "";
        writeRoute(false);
      },
      onOpen: (label) => openFire(label, true),
      onUnfocus: () => {
        state.focus = null;
        markRows(null);
      },
    });
    if (state.focus) focusInArea(state.focus);
    return;
  }
  document.title = `${state.fire} · ${TITLE}`;
  fireCleanup = mountFireView($fvHost, {
    fire: state.fire,
    onClose: closeFire,
    closeTitle: "Back to map",
  });
}

function closeFire() {
  if (!state.fire) return;
  state.focus = state.fire;
  state.fire = null;
  showFire();
  writeRoute(true);
}

function openFire(label, push) {
  state.fire = label;
  state.focus = label;
  showFire();
  writeRoute(push);
  $fvWrap.scrollIntoView({ block: "start" });
}

function buildFireControls() {
  $fvYear.addEventListener("change", () => showFireList());
  let t = 0;
  $fvQ.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if ($fvQ.value.trim() && $fvYear.value) $fvYear.value = "";
      showFireList();
    }, 200);
  });
  $fvQ.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const first = $fvList.querySelector("tr[data-label]");
    if (first) openFire(first.dataset.label, true);
  });
}

async function start() {
  if (typeof window.ensureDetailStyles === "function") window.ensureDetailStyles();
  buildFireControls();
  warmEngine();
  const rows = await warmConfig();
  if (!rows || !rows.length) {
    showError("Station list failed to load. Check the connection and reload.");
  }
  const route = readRoute();
  state.fire = route.fire;
  state.focus = route.fire;
  state.area = route.area;
  showFireList();
  showFire();
  window.addEventListener("popstate", () => {
    const r = readRoute();
    if (state.fire && !r.fire) state.focus = state.fire;
    state.fire = r.fire;
    if (r.fire) state.focus = r.fire;
    state.area = r.area;
    showFire();
  });
}

function registerWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  }, { once: true });
}

registerWorker();
start();
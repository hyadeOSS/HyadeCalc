// HyadeCalc's workbook model: pure, no DOM, tested in test/model.test.js.
// A sheet keeps only the cells that exist (a Map), so a sheet with a million rows costs nothing
// until you use them. Row and column sizes are sparse too (Axis).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HyadeCalcModel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const MAX_ROWS = 1048576, MAX_COLS = 16384;

  // ------------------------------------------------------------------ references
  function colName(index) {
    let n = index + 1, out = "";
    while (n > 0) { const m = (n - 1) % 26; out = String.fromCharCode(65 + m) + out; n = Math.floor((n - 1) / 26); }
    return out;
  }
  function colIndex(name) {
    let n = 0;
    for (const ch of name.toUpperCase()) { if (ch < "A" || ch > "Z") return -1; n = n * 26 + (ch.charCodeAt(0) - 64); }
    return n - 1;
  }
  // "B12" or "$B$12" → { r: 11, c: 1 }; null when it isn't a cell in range.
  function parseRef(text) {
    const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(String(text).trim());
    if (!m) return null;
    const c = colIndex(m[1]), r = Number(m[2]) - 1;
    return c >= 0 && c < MAX_COLS && r >= 0 && r < MAX_ROWS ? { r, c } : null;
  }
  const formatRef = (r, c) => colName(c) + (r + 1);
  // "A1:C3", "A1", "B:B", "3:5" → normalized { r1, c1, r2, c2 }; null if not a range.
  function parseRange(text) {
    const parts = String(text).trim().split(":");
    if (parts.length > 2) return null;
    const one = s => {
      const cell = parseRef(s);
      if (cell) return cell;
      return null;
    };
    if (parts.length === 1) { const a = one(parts[0]); return a ? { r1: a.r, c1: a.c, r2: a.r, c2: a.c } : null; }
    const colOnly = parts.every(p => /^\$?[A-Za-z]{1,3}$/.test(p.trim()));
    if (colOnly) { const a = colIndex(parts[0].replace("$", "")), b = colIndex(parts[1].replace("$", "")); return a < 0 || b < 0 || a >= MAX_COLS || b >= MAX_COLS ? null : { r1: 0, r2: MAX_ROWS - 1, c1: Math.min(a, b), c2: Math.max(a, b) }; }
    const rowOnly = parts.every(p => /^\$?\d{1,7}$/.test(p.trim()));
    if (rowOnly) { const a = Number(parts[0].replace("$", "")) - 1, b = Number(parts[1].replace("$", "")) - 1; return a < 0 || b < 0 || a >= MAX_ROWS || b >= MAX_ROWS ? null : { c1: 0, c2: MAX_COLS - 1, r1: Math.min(a, b), r2: Math.max(a, b) }; }
    const a = one(parts[0]), b = one(parts[1]);
    return a && b ? { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) } : null;
  }
  function formatRange(rg) {
    if (rg.r1 === 0 && rg.r2 === MAX_ROWS - 1) return colName(rg.c1) + ":" + colName(rg.c2);
    if (rg.c1 === 0 && rg.c2 === MAX_COLS - 1) return (rg.r1 + 1) + ":" + (rg.r2 + 1);
    return rg.r1 === rg.r2 && rg.c1 === rg.c2 ? formatRef(rg.r1, rg.c1) : formatRef(rg.r1, rg.c1) + ":" + formatRef(rg.r2, rg.c2);
  }
  const key = (r, c) => r * MAX_COLS + c;
  const unkey = k => ({ r: Math.floor(k / MAX_COLS), c: k % MAX_COLS });

  // ------------------------------------------------------------------ Axis: sizes of rows or columns
  // Every index has the default size unless overridden. offset(i) and indexAt(px) are O(log n).
  const cloneObject = o => ({ ...o, range: o.range && { ...o.range }, sources: o.sources && JSON.parse(JSON.stringify(o.sources)) });

  class Axis {
    constructor(def, count) { this.def = def; this.count = count; this.over = new Map(); this.hid = new Set(); this.fil = new Set(); this._dirty = true; this._keys = []; this._cum = []; }
    // size of item i; hidden items take no room
    _eff(i) { return this.hid.has(i) || this.fil.has(i) ? 0 : this.over.has(i) ? this.over.get(i) : this.def; }
    _build() {
      const keys = new Set(this.over.keys()); for (const k of this.hid) keys.add(k); for (const k of this.fil) keys.add(k);
      this._keys = [...keys].sort((a, b) => a - b);
      let sum = 0;
      this._cum = this._keys.map(k => (sum += this._eff(k) - this.def));   // _cum[j]: extra size of overrides 0..j
      this._dirty = false;
    }
    size(i) { return this._eff(i); }
    // the size the item has when shown (what unhiding gives back)
    shownSize(i) { return this.over.has(i) ? this.over.get(i) : this.def; }
    set(i, size) { if (size === this.def) this.over.delete(i); else this.over.set(i, size); this._dirty = true; }
    isHidden(i) { return this.hid.has(i); }
    isFiltered(i) { return this.fil.has(i); }
    setHidden(i, hidden) { if (hidden) this.hid.add(i); else this.hid.delete(i); this._dirty = true; }
    hiddenList() { return [...this.hid].sort((a, b) => a - b); }
    // top of item i
    offset(i) {
      if (this._dirty) this._build();
      let lo = 0, hi = this._keys.length;                 // number of overrides with index < i
      while (lo < hi) { const mid = (lo + hi) >> 1; if (this._keys[mid] < i) lo = mid + 1; else hi = mid; }
      return i * this.def + (lo ? this._cum[lo - 1] : 0);
    }
    total() { return this.offset(this.count); }
    // the item that contains pixel px (clamped)
    indexAt(px) {
      if (px <= 0) return 0;
      let lo = 0, hi = this.count - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.offset(mid) <= px) lo = mid; else hi = mid - 1; }
      return lo;
    }
    toJSON() { const o = {}; for (const k of [...this.over.keys()].sort((a, b) => a - b)) o[k] = this.over.get(k); return o; }
    load(obj, hidden) {
      this.over.clear(); this.hid.clear();
      for (const [k, v] of Object.entries(obj || {})) if (Number(v) > 0 && Number(v) !== this.def) this.over.set(Number(k), Number(v));
      for (const k of hidden || []) if (Number.isInteger(k) && k >= 0 && k < this.count) this.hid.add(k);
      this._dirty = true;
    }
    // a copy of the sizes (for undo of structure changes)
    snapshot() { return { over: new Map(this.over), hid: new Set(this.hid), fil: new Set(this.fil) }; }
    restore(snap) { this.over = new Map(snap.over); this.hid = new Set(snap.hid); this.fil = new Set(snap.fil || []); this._dirty = true; }
  }

  // ------------------------------------------------------------------ typing into a cell
  // What a user types becomes a cell: { v } for a value, { f } for a formula (text after "=").
  function parseInput(text) {
    if (text == null || text === "") return null;
    const s = String(text);
    if (s[0] === "'") return { v: s.slice(1) };                          // 'text forces text
    if (s[0] === "=" && s.length > 1) return { f: s.slice(1) };
    const t = s.trim();
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return { v: Number(t) };
    if (/^[+-]?(\d+\.?\d*|\.\d+)%$/.test(t)) return { v: Number(t.slice(0, -1)) / 100 };
    const up = t.toUpperCase();
    if (up === "TRUE" || up === "FALSE") return { v: up === "TRUE" };
    return { v: s };
  }
  // The text of a cell as it is edited: formulas get their "=" back.
  const editText = cell => !cell ? "" : cell.f != null ? "=" + cell.f : typeof cell.v === "boolean" ? (cell.v ? "TRUE" : "FALSE") : cell.v == null ? "" : String(cell.v);
  // What the grid shows. Step 3's engine fills cell.v for formulas; until then the formula is shown as typed.
  function display(cell, decimal) {
    if (!cell) return "";
    if (cell.f != null && cell.v === undefined) return "=" + cell.f;
    const v = cell.v;
    if (v == null) return "";
    if (typeof v === "object" && typeof v.err === "string") return v.err;
    if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
    if (typeof v === "number") { if (!Number.isFinite(v)) return "#NUM!"; const t = String(Math.round(v * 1e12) / 1e12); return decimal && decimal !== "." ? t.replace(".", decimal) : t; }
    return String(v);
  }

  // ------------------------------------------------------------------ styles
  // A style is a small object: { b, i, u, st (bold, italic, underline, strike), f (font), z (size in pt), c (text colour),
  // fl (fill), al (l|c|r), va (t|m|b), w (wrap), ind (indent), nf (number format code), bd: { t, r, b, l: [kind, colour] } }.
  // Cells keep only a number, s, that points into the workbook's table of styles.
  const BORDER_SIDES = ["t", "r", "b", "l"];
  function cleanStyle(st) {
    const out = {};
    for (const k of Object.keys(st || {}).sort()) {
      const v = st[k];
      if (v == null || v === false || v === "" || v === 0) continue;
      if (k === "b" || k === "i" || k === "u" || k === "st" || k === "w") { out[k] = true; continue; }
      if (k === "bd") { const bd = {}; for (const side of BORDER_SIDES) if (v[side]) bd[side] = v[side]; if (Object.keys(bd).length) out.bd = bd; continue; }
      out[k] = v;
    }
    return out;
  }
  // a patch sets what it names and removes what it sets to null / false / "" ({ b: null } removes bold)
  function mergeStyle(base, patch) {
    const out = { ...(base || {}) };
    for (const [k, v] of Object.entries(patch || {})) {
      if (k === "bd") { const bd = { ...(out.bd || {}) }; for (const [side, val] of Object.entries(v || {})) { if (val == null) delete bd[side]; else bd[side] = val; } out.bd = bd; }
      else if (v == null || v === false || v === "") delete out[k];
      else out[k] = v;
    }
    return cleanStyle(out);
  }

  // two cells are the same edit when they hold the same value or the same formula (a formula's computed value doesn't count)
  function sameCell(a, b) {
    if (!a || !b) return !a && !b;
    if ((a.s || 0) !== (b.s || 0)) return false;
    if (a.f != null || b.f != null) return a.f === b.f;
    return a.v === b.v;
  }

  // ------------------------------------------------------------------ floating objects: images and charts
  // { id, type: "image"|"chart", r, c, dx, dy (the cell it hangs on and the offset in it), w, h, ... }
  const num = (v, lo, hi, d) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
  function cleanObject(x) {
    if (!x || typeof x !== "object" || (x.type !== "image" && x.type !== "chart") || typeof x.id !== "string") return null;
    const o = { ...x, r: num(x.r, 0, MAX_ROWS - 1, 0), c: num(x.c, 0, MAX_COLS - 1, 0), dx: num(x.dx, -5000, 5000, 0), dy: num(x.dy, -5000, 5000, 0), w: num(x.w, 20, 4000, 320), h: num(x.h, 20, 4000, 200) };
    if (x.type === "image" && (typeof x.src !== "string" || !x.src.startsWith("data:image/"))) return null;
    if (x.type === "chart") { if (!x.range || !Number.isFinite(x.range.r1)) return null; }
    return o;
  }

  // ------------------------------------------------------------------ Sheet
  // Page setup for printing (kept in the file): unknown or out-of-range values are dropped
  const PAPERS = ["A4", "A3", "Letter", "Legal"];
  function cleanPage(p) {
    if (!p || typeof p !== "object") return null;
    const num = (v, lo, hi, d) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d, out = {};
    if (PAPERS.includes(p.paper)) out.paper = p.paper;
    if (p.landscape === true) out.landscape = true;
    if (p.margins && typeof p.margins === "object") { out.margins = {}; for (const k of ["t", "r", "b", "l"]) if (Number.isFinite(p.margins[k])) out.margins[k] = num(p.margins[k], 0, 10, 1.8); }
    if (p.scale && typeof p.scale === "object") { out.scale = { mode: ["fixed", "width", "page"].includes(p.scale.mode) ? p.scale.mode : "fixed", pct: num(p.scale.pct, 10, 400, 100) }; }
    if (Number.isFinite(p.repeatRows) && p.repeatRows > 0) out.repeatRows = Math.min(100, p.repeatRows | 0);
    if (p.gridlines === true) out.gridlines = true;
    if (p.centerH === true) out.centerH = true;
    for (const k of ["header", "footer"]) if (typeof p[k] === "string") out[k] = p[k].slice(0, 200);
    const a = p.area;
    if (a && [a.r1, a.c1, a.r2, a.c2].every(Number.isInteger) && a.r1 >= 0 && a.c1 >= 0 && a.r2 >= a.r1 && a.c2 >= a.c1 && a.r2 < MAX_ROWS && a.c2 < MAX_COLS) out.area = { r1: a.r1, c1: a.c1, r2: a.r2, c2: a.c2 };
    return Object.keys(out).length ? out : null;
  }

  // An AutoFilter: the block (its first row holds the headers) and, per column, the values still shown
  function cleanFilter(f) {
    if (!f || typeof f !== "object" || ![f.r1, f.c1, f.r2, f.c2].every(Number.isInteger) || f.r1 < 0 || f.c1 < 0 || f.r2 <= f.r1 || f.c2 < f.c1 || f.r2 >= MAX_ROWS || f.c2 >= MAX_COLS) return null;
    const out = { r1: f.r1, c1: f.c1, r2: f.r2, c2: f.c2, cols: {} };
    for (const [k, v] of Object.entries(f.cols || {})) { const c = Number(k); if (Number.isInteger(c) && c >= f.c1 && c <= f.c2 && v && Array.isArray(v.show)) out.cols[c] = { show: v.show.filter(x => typeof x === "string").slice(0, 5000) }; }
    return out;
  }
  // how a value is listed in a filter and compared in a sort
  const filterKey = v => v == null ? "" : typeof v === "object" && v.err ? v.err : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : String(v);
  // Excel's order: numbers, then text, then logical values, then errors; blanks always last
  const rankOf = v => v == null || v === "" ? 4 : typeof v === "number" ? 0 : typeof v === "string" ? 1 : typeof v === "boolean" ? 2 : 3;
  function compareValues(a, b, desc) {
    const ra = rankOf(a), rb = rankOf(b);
    if (ra === 4 || rb === 4) return ra === rb ? 0 : ra === 4 ? 1 : -1;            // blanks last, whichever way
    let d;
    if (ra !== rb) d = ra - rb;
    else if (ra === 0) d = a - b;
    else if (ra === 1) { const x = a.toLowerCase(), y = b.toLowerCase(); d = x < y ? -1 : x > y ? 1 : 0; }
    else if (ra === 2) d = (a ? 1 : 0) - (b ? 1 : 0);
    else d = String(a.err).localeCompare(String(b.err));
    return desc ? -d : d;
  }
  // the block of filled cells around (r, c), as Ctrl+A would select it
  function regionAround(sheet, r, c) {
    const has = (rr, cc) => rr >= 0 && cc >= 0 && rr < MAX_ROWS && cc < MAX_COLS && !!sheet.get(rr, cc) && (sheet.get(rr, cc).v != null && sheet.get(rr, cc).v !== "" || sheet.get(rr, cc).f != null);
    let r1 = r, r2 = r, c1 = c, c2 = c, grew = true, guard = 0;
    while (grew && guard++ < 2000) {
      grew = false;
      const rowHas = rr => { for (let cc = c1 - 1; cc <= c2 + 1; cc++) if (has(rr, cc)) return true; return false; };
      const colHas = cc => { for (let rr = r1 - 1; rr <= r2 + 1; rr++) if (has(rr, cc)) return true; return false; };
      if (r1 > 0 && rowHas(r1 - 1)) { r1--; grew = true; } if (r2 < MAX_ROWS - 1 && rowHas(r2 + 1)) { r2++; grew = true; }
      if (c1 > 0 && colHas(c1 - 1)) { c1--; grew = true; } if (c2 < MAX_COLS - 1 && colHas(c2 + 1)) { c2++; grew = true; }
    }
    return has(r, c) || r1 !== r2 || c1 !== c2 ? { r1, c1, r2, c2 } : { r1: r, c1: c, r2: r, c2: c };
  }

  // A table: a styled block with a header row (and maybe a totals row); formulas can refer to it by name
  const TABLE_STYLES = ["blue", "green", "orange", "gray", "none"];
  const TABLE_NAME = /^[A-Za-z_\\][A-Za-z0-9_.]{0,59}$/;
  function cleanTable(t) {
    if (!t || typeof t !== "object" || typeof t.name !== "string" || !TABLE_NAME.test(t.name)) return null;
    const g = t.range; if (!g || ![g.r1, g.c1, g.r2, g.c2].every(Number.isInteger) || g.r1 < 0 || g.c1 < 0 || g.r2 < g.r1 || g.c2 < g.c1 || g.r2 >= MAX_ROWS || g.c2 >= MAX_COLS) return null;
    const out = { id: String(t.id || t.name), name: t.name, range: { r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2 }, header: t.header !== false, total: t.total === true, style: TABLE_STYLES.includes(t.style) ? t.style : "blue", banded: t.banded !== false };
    if (out.range.r2 - out.range.r1 < (out.header ? 1 : 0) + (out.total ? 1 : 0)) { out.total = false; if (out.range.r2 - out.range.r1 < (out.header ? 1 : 0)) return null; }
    return out;
  }

  class Sheet {
    constructor(name) { this.name = name; this.cells = new Map(); this.rows = new Axis(20, MAX_ROWS); this.cols = new Axis(88, MAX_COLS); this.colStyles = new Map(); this.rowStyles = new Map(); this.merges = []; this.freeze = { rows: 0, cols: 0 }; this.objects = []; this.page = null; this.filter = null; this.validations = []; this.condFormats = []; this.pivots = []; this.tables = []; this.sparklines = []; }
    get(r, c) { return this.cells.get(key(r, c)) || null; }
    // a cell exists while it holds a value, a formula or a style
    set(r, c, cell) { if (cell == null || (cell.v == null && cell.f == null && !cell.s)) this.cells.delete(key(r, c)); else this.cells.set(key(r, c), cell); }
    // the merged block that contains a cell, or null
    mergeAt(r, c) { for (const m of this.merges) if (r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) return m; return null; }
    // the style a cell without one of its own would have: its row's, else its column's
    defaultStyle(r, c) { return this.rowStyles.get(r) || this.colStyles.get(c) || 0; }
    // bounding box of the used cells, or null
    usedRange() {
      if (!this.cells.size) return null;
      let r1 = Infinity, c1 = Infinity, r2 = -1, c2 = -1;
      for (const k of this.cells.keys()) { const { r, c } = unkey(k); if (r < r1) r1 = r; if (r > r2) r2 = r; if (c < c1) c1 = c; if (c > c2) c2 = c; }
      return { r1, c1, r2, c2 };
    }
    toJSON(options) {
      const cells = {}, spills = options && options.spills;
      for (const k of [...this.cells.keys()].sort((a, b) => a - b)) { const x = this.cells.get(k); if (x.sp !== undefined && !spills) continue; const { r, c } = unkey(k); cells[formatRef(r, c)] = x; }
      const o = { name: this.name, cells };
      const rows = this.rows.toJSON(), cols = this.cols.toJSON();
      if (Object.keys(rows).length) o.rows = rows;
      if (Object.keys(cols).length) o.cols = cols;
      if (this.colStyles.size) o.colStyles = Object.fromEntries(this.colStyles);
      if (this.rowStyles.size) o.rowStyles = Object.fromEntries(this.rowStyles);
      if (this.rows.hid.size) o.hiddenRows = this.rows.hiddenList();
      if (this.cols.hid.size) o.hiddenCols = this.cols.hiddenList();
      if (this.cols.def !== 88) o.colWidth = this.cols.def;
      if (this.rows.def !== 20) o.rowHeight = this.rows.def;
      if (this.objects.length) o.objects = this.objects.map(x => ({ ...x }));
      if (this.merges.length) o.merges = this.merges.map(m => [m.r1, m.c1, m.r2, m.c2]);
      if (this.freeze.rows || this.freeze.cols) o.freeze = { ...this.freeze };
      if (this.page) o.page = this.page;
      if (this.filter) o.filter = this.filter;
      if (this.validations.length) o.validations = this.validations;
      if (this.condFormats.length) o.condFormats = this.condFormats;
      if (this.pivots.length) o.pivots = this.pivots;
      if (this.tables.length) o.tables = this.tables;
      if (this.sparklines.length) o.sparklines = this.sparklines;
      return o;
    }
    static fromJSON(o) {
      const sheet = new Sheet(typeof o.name === "string" && o.name ? o.name : "Sheet1");
      if (Number.isFinite(o.colWidth) && o.colWidth >= 8 && o.colWidth <= 1200) sheet.cols = new Axis(o.colWidth, MAX_COLS);
      if (Number.isFinite(o.rowHeight) && o.rowHeight >= 8 && o.rowHeight <= 800) sheet.rows = new Axis(o.rowHeight, MAX_ROWS);
      for (const [ref, cell] of Object.entries(o.cells || {})) { const p = parseRef(ref); if (p && cell && typeof cell === "object") sheet.set(p.r, p.c, { ...cell }); }
      sheet.rows.load(o.rows, o.hiddenRows); sheet.cols.load(o.cols, o.hiddenCols);
      for (const [k, v] of Object.entries(o.colStyles || {})) if (v) sheet.colStyles.set(Number(k), v);
      for (const [k, v] of Object.entries(o.rowStyles || {})) if (v) sheet.rowStyles.set(Number(k), v);
      for (const m of o.merges || []) if (Array.isArray(m) && m.length === 4 && m[2] >= m[0] && m[3] >= m[1] && (m[2] > m[0] || m[3] > m[1])) sheet.merges.push({ r1: m[0], c1: m[1], r2: m[2], c2: m[3] });
      for (const x of o.objects || []) { const clean = cleanObject(x); if (clean) sheet.objects.push(clean); }
      if (o.freeze) sheet.freeze = { rows: Math.max(0, Math.min(1000, o.freeze.rows | 0)), cols: Math.max(0, Math.min(100, o.freeze.cols | 0)) };
      const page = cleanPage(o.page); if (page) sheet.page = page;
      const filter = cleanFilter(o.filter); if (filter) sheet.filter = filter;
      const V = (typeof globalThis !== "undefined" && globalThis.HyadeCalcValidation) || null;
      const CF = (typeof globalThis !== "undefined" && globalThis.HyadeCalcCondFmt) || null;
      if (CF && Array.isArray(o.condFormats)) o.condFormats.slice(0, 500).forEach((x, i) => { const c = CF.clean({ ...x, id: x.id || "cf" + (i + 1) }, MAX_ROWS, MAX_COLS); if (c) sheet.condFormats.push(c); });
      const PV = (typeof globalThis !== "undefined" && globalThis.HyadeCalcPivot) || null;
      if (PV && Array.isArray(o.pivots)) o.pivots.slice(0, 100).forEach((x, i) => { const c = PV.clean({ ...x, id: x.id || "p" + (i + 1) }, MAX_ROWS, MAX_COLS); if (c) sheet.pivots.push(c); });
      const SP = (typeof globalThis !== "undefined" && globalThis.HyadeCalcSparkline) || null;
      if (SP && Array.isArray(o.sparklines)) o.sparklines.slice(0, 2000).forEach((x, i) => { const c = SP.clean({ ...x, id: x.id || "sp" + (i + 1) }, MAX_ROWS, MAX_COLS); if (c) sheet.sparklines.push(c); });
      if (Array.isArray(o.tables)) for (const x of o.tables.slice(0, 200)) { const c = cleanTable(x); if (c) sheet.tables.push(c); }
      if (V && Array.isArray(o.validations)) for (const v of o.validations.slice(0, 500)) { const c = V.clean(v, MAX_ROWS, MAX_COLS); if (c) sheet.validations.push(c); }
      return sheet;
    }
  }

  // ------------------------------------------------------------------ History (undo / redo)
  // A group is one user action: { cells: [{ sheet, r, c, before, after }], sizes: [{ sheet, axis, index, before, after }] }.
  class History {
    constructor(limit) { this.limit = limit || 500; this.undoStack = []; this.redoStack = []; }
    push(group) { if (!group || (!(group.cells && group.cells.length) && !(group.sizes && group.sizes.length) && !(group.axisStyles && group.axisStyles.length) && !(group.merges && group.merges.length) && !(group.freezes && group.freezes.length) && !(group.objects && group.objects.length) && !group.struct && !(group.hides && group.hides.length) && !(group.filters && group.filters.length) && !(group.validations && group.validations.length) && !(group.condFormats && group.condFormats.length) && !(group.pivots && group.pivots.length) && !(group.tables && group.tables.length) && !(group.sparklines && group.sparklines.length))) return; this.undoStack.push(group); if (this.undoStack.length > this.limit) this.undoStack.shift(); this.redoStack.length = 0; }
    canUndo() { return this.undoStack.length > 0; }
    canRedo() { return this.redoStack.length > 0; }
    undo() { const g = this.undoStack.pop(); if (g) this.redoStack.push(g); return g || null; }
    redo() { const g = this.redoStack.pop(); if (g) this.undoStack.push(g); return g || null; }
  }

  // ------------------------------------------------------------------ Workbook
  class Workbook {
    constructor(sheets, Engine, options) {
      this.sheets = sheets && sheets.length ? sheets : [new Sheet("Sheet1")]; this.history = new History();
      this.styles = [{}]; this._styleIds = new Map([["{}", 0]]); this.objRev = 0; this.dataRev = 0;
      for (const st of (options && options.styles) || []) this.styleId(st);
      this.engine = Engine ? new Engine(this, options) : null;
      if (this.engine) this.engine.rebuild();
    }
    // Engine (optional): the formula engine's class; with it, formulas are calculated and kept up to date
    // options: { locale } for the engine
    static fromJSON(o, Engine, options) {
      const styles = (o && o.styles) || [];
      const wb = new Workbook(((o && o.sheets) || []).map(s => Sheet.fromJSON(s)), null, { ...(options || {}), styles });
      // ids in the file stay valid: the table is rebuilt in the same order
      wb.styles = [{}]; wb._styleIds = new Map([["{}", 0]]);
      (styles.length ? styles : [{}]).forEach((st, i) => { if (i === 0) return; wb.styles.push(cleanStyle(st)); wb._styleIds.set(JSON.stringify(cleanStyle(st)), i); });
      if (Engine) { wb.engine = new Engine(wb, options); wb.engine.rebuild(); }
      wb.sheets.forEach((sh, i) => { if (sh.filter) wb.applyFilter(i); });
      return wb;
    }
    // the id of a style in this workbook's table (added when new)
    styleId(style) {
      const clean = cleanStyle(style), key = JSON.stringify(clean);
      let id = this._styleIds.get(key);
      if (id === undefined) { id = this.styles.length; this.styles.push(clean); this._styleIds.set(key, id); }
      return id;
    }
    style(id) { return this.styles[id || 0] || this.styles[0]; }
    // call after sheets are added, renamed or removed: formulas that name a sheet must be read again
    sheetsChanged() { if (this.engine) this.engine.rebuild(); }
    toJSON(options) { const o = { format: "hyadecalc", version: 1, sheets: this.sheets.map(s => s.toJSON(options)) };
      if (options && options.spills && this.engine) for (const sp of this.engine.spills.values()) { if (sp.blocked) continue; const key = formatRef(sp.r, sp.c), cells = o.sheets[sp.s].cells; if (cells[key]) cells[key] = { ...cells[key], spill: { rows: sp.rows, cols: sp.cols } }; }
       if (this.styles.length > 1) o.styles = this.styles; return o; }
    sheet(i) { return this.sheets[i]; }
    uniqueSheetName(base) {
      const taken = new Set(this.sheets.map(s => s.name.toLowerCase()));
      for (let i = this.sheets.length + 1; ; i++) { const n = `${base || "Sheet"}${i}`; if (!taken.has(n.toLowerCase())) return n; }
    }
    // Apply a user edit as one undoable action. edits: [{ r, c, cell }] on one sheet.
    edit(sheetIndex, edits, extra) {
      const sheet = this.sheets[sheetIndex], group = { cells: [], sizes: (extra && extra.sizes) || [], axisStyles: (extra && extra.axisStyles) || [], pivots: (extra && extra.pivots) || [] };
      for (const { r, c, cell } of edits) {
        const before = sheet.get(r, c);
        let after = cell || null;
        if (after && !before && after.s === undefined) { const d = sheet.defaultStyle(r, c); if (d) after = { ...after, s: d }; }
        if (sameCell(before, after)) continue;
        group.cells.push({ sheet: sheetIndex, r, c, before: before && { ...before }, after: after && { ...after } });
        sheet.set(r, c, after && { ...after });
      }
      this._growTables(sheetIndex, edits, group);
      this.history.push(group);
      this._recalc(group);
      return group;
    }
    // typing in the row right under a table (without a totals row) takes that row into the table
    _growTables(sheetIndex, edits, group) {
      const sheet = this.sheets[sheetIndex]; if (!sheet.tables.length) return;
      let before = null;
      for (const t of sheet.tables) {
        if (t.total) continue;
        const row = t.range.r2 + 1;
        if (row >= MAX_ROWS) continue;
        if (!edits.some(e => e.r === row && e.c >= t.range.c1 && e.c <= t.range.c2 && e.cell && (e.cell.v != null && e.cell.v !== "" || e.cell.f != null))) continue;
        if (sheet.tables.some(o => o !== t && row >= o.range.r1 && row <= o.range.r2 && t.range.c2 >= o.range.c1 && t.range.c1 <= o.range.c2)) continue;
        if (!before) before = sheet.tables.map(x => JSON.parse(JSON.stringify(x)));
        t.range = { ...t.range, r2: row };
      }
      if (before) { (group.tables = group.tables || []).push({ sheet: sheetIndex, before, after: JSON.parse(JSON.stringify(sheet.tables)) }); }
    }
    // only the cells whose content changed need the formulas calculated again (not a style change)
    _recalc(group) {
      this.dataRev++;
      if (!this.engine) return;
      if (group.tables && group.tables.length) { this.engine.rebuild(); return; }               // a table changed size: formulas that name it are read again
      const changed = group.cells.filter(ch => { const a = ch.before, b = ch.after; return !a || !b || a.f !== b.f || a.v !== b.v; });
      if (changed.length) this.engine.update(changed.map(ch => ({ sheet: ch.sheet, r: ch.r, c: ch.c })));
    }
    // ---- merging and freezing
    // mode: "merge" (one block), "across" (one block per row), "unmerge". The top-left cell keeps its content and style; the others are emptied.
    mergeCells(sheetIndex, range, mode) {
      const sheet = this.sheets[sheetIndex], before = sheet.merges.map(m => ({ ...m }));
      const hits = m => m.r1 <= range.r2 && m.r2 >= range.r1 && m.c1 <= range.c2 && m.c2 >= range.c1;
      const after = before.filter(m => !hits(m));
      const edits = [];
      if (mode !== "unmerge") {
        const blocks = mode === "across" ? Array.from({ length: range.r2 - range.r1 + 1 }, (_, i) => ({ r1: range.r1 + i, r2: range.r1 + i, c1: range.c1, c2: range.c2 })) : [{ ...range }];
        for (const b of blocks) {
          if (b.r1 === b.r2 && b.c1 === b.c2) continue;
          after.push(b);
          const top = sheet.get(b.r1, b.c1);
          for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
            if (r === b.r1 && c === b.c1) continue;
            if (sheet.get(r, c)) edits.push({ r, c, cell: top && top.s ? { s: top.s } : null });
          }
        }
      }
      if (JSON.stringify(before) === JSON.stringify(after)) return null;
      const group = this.edit(sheetIndex, edits);
      sheet.merges = after;
      group.merges = [{ sheet: sheetIndex, before, after: after.map(m => ({ ...m })) }];
      if (this.history.undoStack[this.history.undoStack.length - 1] !== group) this.history.push(group);      // edit() skips a group with no cell changes
      return group;
    }
    // ---- floating objects. Each change is one undoable step: the list of objects before and after.
    nextObjectId() { let n = 0; for (const sh of this.sheets) for (const o of sh.objects) n = Math.max(n, Number(String(o.id).slice(1)) || 0); return "o" + (n + 1); }
    _objects(sheetIndex, mutate) {
      const sheet = this.sheets[sheetIndex], before = sheet.objects.map(o => ({ ...o }));
      mutate(sheet.objects);
      return this.recordObjects(sheetIndex, before);
    }
    // for changes made live (dragging): pass the list as it was before
    recordObjects(sheetIndex, before) {
      const after = this.sheets[sheetIndex].objects.map(o => ({ ...o }));
      if (JSON.stringify(before) === JSON.stringify(after)) return null;
      const group = { cells: [], sizes: [], objects: [{ sheet: sheetIndex, before, after }] };
      this.history.push(group); this.objRev++; return group;
    }
    addObject(sheetIndex, obj) { const o = cleanObject({ ...obj, id: obj.id || this.nextObjectId() }); if (!o) return null; this._objects(sheetIndex, list => list.push(o)); return o; }
    updateObject(sheetIndex, id, patch) { return this._objects(sheetIndex, list => { const i = list.findIndex(o => o.id === id); if (i >= 0) list[i] = cleanObject({ ...list[i], ...patch }) || list[i]; }); }
    removeObject(sheetIndex, id) { return this._objects(sheetIndex, list => { const i = list.findIndex(o => o.id === id); if (i >= 0) list.splice(i, 1); }); }
    // z-order: "front" or "back"
    orderObject(sheetIndex, id, where) { return this._objects(sheetIndex, list => { const i = list.findIndex(o => o.id === id); if (i < 0) return; const [o] = list.splice(i, 1); if (where === "front") list.push(o); else list.unshift(o); }); }
    setFreeze(sheetIndex, rows, cols) {
      const sheet = this.sheets[sheetIndex], before = { ...sheet.freeze }, after = { rows: Math.max(0, rows | 0), cols: Math.max(0, cols | 0) };
      if (before.rows === after.rows && before.cols === after.cols) return null;
      sheet.freeze = after;
      const group = { cells: [], sizes: [], freezes: [{ sheet: sheetIndex, before, after: { ...after } }] };
      this.history.push(group); return group;
    }
    // ---- formatting
    // Apply a style patch to a range as one undoable action. Whole columns or rows set the default style of that
    // column or row (cells typed there later inherit it) as well as the cells that already exist.
    format(sheetIndex, range, patch) {
      const sheet = this.sheets[sheetIndex], edits = [], axisStyles = [];
      const apply = old => patch.__style !== undefined ? patch.__style : this.styleId(patch.__clear ? {} : mergeStyle(this.style(old), patch));
      const wholeCols = range.r1 === 0 && range.r2 === MAX_ROWS - 1, wholeRows = range.c1 === 0 && range.c2 === MAX_COLS - 1;
      if (wholeCols || wholeRows) {
        const kind = wholeRows && !(wholeCols && wholeRows) ? "row" : "col", map = kind === "row" ? sheet.rowStyles : sheet.colStyles;
        const from = kind === "row" ? range.r1 : range.c1, to = kind === "row" ? range.r2 : range.c2;
        for (let i = from; i <= to; i++) { const before = map.get(i) || 0, after = apply(before); if (after !== before) { axisStyles.push({ sheet: sheetIndex, kind, index: i, before, after }); if (after) map.set(i, after); else map.delete(i); } }
        for (const [k, cell] of sheet.cells) {
          const r = Math.floor(k / MAX_COLS), c = k % MAX_COLS;
          if (r >= range.r1 && r <= range.r2 && c >= range.c1 && c <= range.c2) { const s = apply(cell.s || 0); if (s !== (cell.s || 0)) edits.push({ r, c, cell: { ...cell, s: s || undefined } }); }
        }
      } else {
        const area = (range.r2 - range.r1 + 1) * (range.c2 - range.c1 + 1);
        if (area > 250000) return { tooBig: true };
        for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) {
          const cell = sheet.get(r, c), s = apply(cell ? cell.s || 0 : sheet.defaultStyle(r, c));
          if (s !== (cell ? cell.s || 0 : sheet.defaultStyle(r, c))) edits.push({ r, c, cell: cell ? { ...cell, s: s || undefined } : { s } });
        }
      }
      for (const e of edits) if (e.cell && e.cell.s === undefined) delete e.cell.s;
      return this.edit(sheetIndex, edits, { axisStyles });
    }
    // Borders on a range, as one undoable action. mode: all, outside, inside, top, bottom, left, right, none; border: [kind, colour] or null
    borders(sheetIndex, range, mode, border) {
      const sheet = this.sheets[sheetIndex], edits = [];
      if ((range.r2 - range.r1 + 1) * (range.c2 - range.c1 + 1) > 250000) return { tooBig: true };
      for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) {
        const top = r === range.r1, bottom = r === range.r2, left = c === range.c1, right = c === range.c2, sides = {};
        const set = side => { sides[side] = mode === "none" ? null : border; };
        if (mode === "all" || mode === "none") BORDER_SIDES.forEach(set);
        else if (mode === "outside") { if (top) set("t"); if (bottom) set("b"); if (left) set("l"); if (right) set("r"); }
        else if (mode === "inside") { if (!top) set("t"); if (!bottom) set("b"); if (!left) set("l"); if (!right) set("r"); }
        else if (mode === "top" && top) set("t"); else if (mode === "bottom" && bottom) set("b"); else if (mode === "left" && left) set("l"); else if (mode === "right" && right) set("r");
        if (!Object.keys(sides).length) continue;
        const cell = sheet.get(r, c), old = cell ? cell.s || 0 : sheet.defaultStyle(r, c), id = this.styleId(mergeStyle(this.style(old), { bd: sides }));
        if (id !== old) edits.push({ r, c, cell: cell ? { ...cell, s: id || undefined } : { s: id } });
      }
      for (const e of edits) if (e.cell && e.cell.s === undefined) delete e.cell.s;
      return this.edit(sheetIndex, edits);
    }
    resize(sheetIndex, axisName, index, size) {
      const axis = this.sheets[sheetIndex][axisName], before = axis.size(index);
      if (before === size) return null;
      axis.set(index, size);
      const group = { cells: [], sizes: [{ sheet: sheetIndex, axis: axisName, index, before, after: size }] };
      this.history.push(group);
      return group;
    }
    _apply(group, undo) {
      if (group.dropped) return group;                      // a structure change whose snapshot was let go
      let tableChanged = false;
      for (const ch of (undo ? [...group.cells].reverse() : group.cells)) this.sheets[ch.sheet].set(ch.r, ch.c, (undo ? ch.before : ch.after) && { ...(undo ? ch.before : ch.after) });
      for (const sz of group.sizes || []) this.sheets[sz.sheet][sz.axis].set(sz.index, undo ? sz.before : sz.after);
      for (const as of group.axisStyles || []) { const map = as.kind === "row" ? this.sheets[as.sheet].rowStyles : this.sheets[as.sheet].colStyles, id = undo ? as.before : as.after; if (id) map.set(as.index, id); else map.delete(as.index); }
      for (const mg of group.merges || []) this.sheets[mg.sheet].merges = (undo ? mg.before : mg.after).map(m => ({ ...m }));
      for (const og of group.objects || []) { this.sheets[og.sheet].objects = (undo ? og.before : og.after).map(o => ({ ...o })); this.objRev++; }
      for (const fz of group.freezes || []) this.sheets[fz.sheet].freeze = { ...(undo ? fz.before : fz.after) };
      for (const h of group.hides || []) this.sheets[h.sheet][h.axis].setHidden(h.index, undo ? h.before : h.after);
      if ((group.hides || []).length && this.engine && this.engine.volatile && this.engine.volatile.size) this.engine.update([]);
      for (const tg of group.tables || []) { this.sheets[tg.sheet].tables = JSON.parse(JSON.stringify(undo ? tg.before : tg.after)); this.dataRev++; tableChanged = true; }
      for (const sg of group.sparklines || []) this.sheets[sg.sheet].sparklines = JSON.parse(JSON.stringify(undo ? sg.before : sg.after));
      for (const pg of group.pivots || []) this.sheets[pg.sheet].pivots = JSON.parse(JSON.stringify(undo ? pg.before : pg.after));
      for (const cg of group.condFormats || []) { this.sheets[cg.sheet].condFormats = JSON.parse(JSON.stringify(undo ? cg.before : cg.after)); this.dataRev++; }
      for (const vg of group.validations || []) this.sheets[vg.sheet].validations = JSON.parse(JSON.stringify(undo ? vg.before : vg.after));
      for (const fg of group.filters || []) { const sh = this.sheets[fg.sheet], d = undo ? fg.before : fg.after; sh.filter = d ? JSON.parse(JSON.stringify(d)) : null; this.applyFilter(fg.sheet); }
      if (group.struct) { const snap = undo ? group.struct.before : group.struct.after; this._restoreStruct(snap); this._structDone(); return group; }
      this._recalc(group);
      if (tableChanged && this.engine) this.engine.rebuild();
      return group;
    }
    // ---- data validation rules of a sheet (a list of rules; the whole list is replaced and undone together)
    setValidations(sheetIndex, list) {
      const sheet = this.sheets[sheetIndex], V = (typeof globalThis !== "undefined" && globalThis.HyadeCalcValidation) || null;
      const after = (list || []).map(x => V ? V.clean(x, MAX_ROWS, MAX_COLS) : x).filter(Boolean), before = sheet.validations;
      if (JSON.stringify(before) === JSON.stringify(after)) return false;
      sheet.validations = JSON.parse(JSON.stringify(after));
      this.history.push({ cells: [], sizes: [], validations: [{ sheet: sheetIndex, before: JSON.parse(JSON.stringify(before)), after }] });
      return true;
    }
    // ---- conditional formatting rules of a sheet (the whole list is replaced and undone together)
    setCondFormats(sheetIndex, list) {
      const sheet = this.sheets[sheetIndex], CF = (typeof globalThis !== "undefined" && globalThis.HyadeCalcCondFmt) || null;
      const after = (list || []).map((x, i) => CF ? CF.clean({ ...x, id: x.id || "cf" + (i + 1) }, MAX_ROWS, MAX_COLS) : x).filter(Boolean), before = sheet.condFormats;
      if (JSON.stringify(before) === JSON.stringify(after)) return false;
      sheet.condFormats = JSON.parse(JSON.stringify(after)); this.dataRev++;
      this.history.push({ cells: [], sizes: [], condFormats: [{ sheet: sheetIndex, before: JSON.parse(JSON.stringify(before)), after }] });
      return true;
    }
    // ---- pivot tables: the definition lives on the sheet that holds the result; the result is ordinary cells
    // def: { id, name, source:{ sheet?, r1, c1, r2, c2 }, rows:[field], cols:[field], values:[{ c, agg }], totals, out? }; at: { r, c } where the top-left goes.
    // Returns { ok, def } or { ok:false, error: "source" | "overlap" | "values" | "space" }
    writePivot(sheetIndex, def, at, names) {
      const sheet = this.sheets[sheetIndex], P = (typeof globalThis !== "undefined" && globalThis.HyadeCalcPivot) || null;
      const clean = P && P.clean(def, MAX_ROWS, MAX_COLS); if (!clean) return { ok: false, error: "values" };
      const src = clean.source.sheet ? this.sheets.find(x => x.name.toLowerCase() === clean.source.sheet.toLowerCase()) : sheet; if (!src) return { ok: false, error: "source" };
      const table = []; for (let r = clean.source.r1; r <= clean.source.r2; r++) { const row = []; for (let c = clean.source.c1; c <= clean.source.c2; c++) { const x = src.get(r, c); row.push(x ? (x.v === undefined ? null : x.v) : null); } if (r === clean.source.r1 || row.some(v => v !== null && v !== "")) table.push(row); }
      const res = P.compute(table, clean, names); if (res.empty) return { ok: false, error: "values" };
      const old = sheet.pivots.find(x => x.id === clean.id), prevOut = old && old.out, r0 = at ? at.r : (prevOut ? prevOut.r1 : 0), c0 = at ? at.c : (prevOut ? prevOut.c1 : 0);
      if (r0 + res.rows > MAX_ROWS || c0 + res.cols > MAX_COLS) return { ok: false, error: "space" };
      if (src === sheet && !(c0 > clean.source.c2 || c0 + res.cols - 1 < clean.source.c1 || r0 > clean.source.r2 || r0 + res.rows - 1 < clean.source.r1)) return { ok: false, error: "overlap" };
      const head = this.styleId({ b: true, fl: "#dfe7f5", c: "#1f2a44" }), total = this.styleId({ b: true, fl: "#eef2fa" });
      const out = { r1: r0, c1: c0, r2: r0 + res.rows - 1, c2: c0 + res.cols - 1 }, edits = [], wrote = new Set();
      res.cells.forEach((row, i) => row.forEach((d, j) => {
        const style = d.kind === "head" ? head : d.kind === "total" ? total : 0, v = d.v === null || d.v === undefined || d.v === "" ? null : d.v;
        const cell = v === null && !style ? null : (v === null ? { s: style } : style ? { v, s: style } : { v });
        edits.push({ r: r0 + i, c: c0 + j, cell }); wrote.add((r0 + i) * MAX_COLS + c0 + j);
      }));
      if (prevOut) for (let r = prevOut.r1; r <= prevOut.r2; r++) for (let c = prevOut.c1; c <= prevOut.c2; c++) if (!wrote.has(r * MAX_COLS + c) && sheet.get(r, c)) edits.push({ r, c, cell: null });
      const before = sheet.pivots.map(x => JSON.parse(JSON.stringify(x))), def2 = { ...clean, out };
      const list = old ? sheet.pivots.map(x => x.id === clean.id ? def2 : x) : [...sheet.pivots, def2];
      sheet.pivots = JSON.parse(JSON.stringify(list));
      this.edit(sheetIndex, edits, { pivots: [{ sheet: sheetIndex, before, after: JSON.parse(JSON.stringify(list)) }] });
      return { ok: true, def: def2 };
    }
    removePivot(sheetIndex, id) {
      const sheet = this.sheets[sheetIndex], old = sheet.pivots.find(x => x.id === id); if (!old) return false;
      const edits = []; if (old.out) for (let r = old.out.r1; r <= old.out.r2; r++) for (let c = old.out.c1; c <= old.out.c2; c++) if (sheet.get(r, c)) edits.push({ r, c, cell: null });
      const before = sheet.pivots.map(x => JSON.parse(JSON.stringify(x))), list = before.filter(x => x.id !== id);
      sheet.pivots = JSON.parse(JSON.stringify(list));
      this.edit(sheetIndex, edits, { pivots: [{ sheet: sheetIndex, before, after: list }] });
      return true;
    }
    pivotAt(sheetIndex, r, c) { return this.sheets[sheetIndex].pivots.find(x => x.out && r >= x.out.r1 && r <= x.out.r2 && c >= x.out.c1 && c <= x.out.c2) || null; }
    nextPivotId() { let n = 0; for (const sh of this.sheets) for (const p of sh.pivots) n = Math.max(n, Number(String(p.id).replace(/\D/g, "")) || 0); return "p" + (n + 1); }
    // ---- tables
    allTables() { const out = []; this.sheets.forEach((sh, i) => { for (const t of sh.tables) out.push({ ...t, sheetIndex: i, sheet: sh.name }); }); return out; }
    tableAt(sheetIndex, r, c) { return this.sheets[sheetIndex].tables.find(t => r >= t.range.r1 && r <= t.range.r2 && c >= t.range.c1 && c <= t.range.c2) || null; }
    tableNameOk(name, exceptId) { return TABLE_NAME.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) && !this.allTables().some(t => t.id !== exceptId && t.name.toLowerCase() === String(name).toLowerCase()); }
    nextTableName() { let n = 1; while (!this.tableNameOk("Table" + n)) n++; return "Table" + n; }
    // def: { name, range, header, total, style, banded }. Without a header row, a row with Column1, Column2... is inserted above.
    createTable(sheetIndex, def) {
      const sheet = this.sheets[sheetIndex], g = { ...def.range };
      if (sheet.tables.some(t => g.r2 >= t.range.r1 && g.r1 <= t.range.r2 && g.c2 >= t.range.c1 && g.c1 <= t.range.c2)) return { ok: false, error: "overlap" };
      if (!this.tableNameOk(def.name)) return { ok: false, error: "name" };
      if (def.header === false) {
        if (!this.structure(sheetIndex, "rows", "insert", g.r1, 1)) return { ok: false, error: "space" };
        const heads = []; for (let c = g.c1; c <= g.c2; c++) heads.push({ r: g.r1, c, cell: { v: "Column" + (c - g.c1 + 1) } });
        this.edit(sheetIndex, heads); g.r2 += 1;
      } else {
        // header cells must be text and unique: make them so
        const seen = new Set(), heads = [];
        for (let c = g.c1; c <= g.c2; c++) {
          const x = sheet.get(g.r1, c); let name = x && x.v != null && x.v !== "" ? String(x.v) : "Column" + (c - g.c1 + 1); const base = name; let k = 2;
          while (seen.has(name.toLowerCase())) name = base + k++; seen.add(name.toLowerCase());
          if (!x || x.f != null || x.v !== name) { const cell = { ...(x || {}), v: name }; delete cell.f; delete cell.fn; heads.push({ r: g.r1, c, cell }); }
        }
        if (heads.length) this.edit(sheetIndex, heads);
      }
      const table = cleanTable({ id: this.nextTableId(), name: def.name, range: g, header: true, total: false, style: def.style, banded: def.banded });
      if (!table) return { ok: false, error: "range" };
      this._setTables(sheetIndex, [...sheet.tables, table]);
      return { ok: true, table };
    }
    nextTableId() { let n = 0; for (const t of this.allTables()) n = Math.max(n, Number(String(t.id).replace(/\D/g, "")) || 0); return "t" + (n + 1); }
    // change name, style, banding or the totals row of a table
    updateTable(sheetIndex, id, patch) {
      const sheet = this.sheets[sheetIndex], t = sheet.tables.find(x => x.id === id); if (!t) return false;
      if (patch.name !== undefined && patch.name !== t.name) { if (!this.tableNameOk(patch.name, id)) return false; this._renameInFormulas(t.name, patch.name); }
      const next = { ...t, ...("name" in patch ? { name: patch.name } : {}), ...("style" in patch ? { style: patch.style } : {}), ...("banded" in patch ? { banded: patch.banded } : {}) };
      const list = sheet.tables.map(x => x.id === id ? next : x);
      if (patch.total !== undefined && patch.total !== !!t.total) {
        this._setTables(sheetIndex, list);
        return patch.total ? this._addTotalRow(sheetIndex, id) : this._removeTotalRow(sheetIndex, id);
      }
      this._setTables(sheetIndex, list); return true;
    }
    _addTotalRow(sheetIndex, id) {
      const sheet = this.sheets[sheetIndex], t = sheet.tables.find(x => x.id === id), row = t.range.r2 + 1;
      if (!this.structure(sheetIndex, "rows", "insert", row, 1)) return false;
      const edits = [{ r: row, c: t.range.c1, cell: { v: "Total" } }];
      for (let c = t.range.c1 + 1; c <= t.range.c2; c++) { let numeric = false; for (let r = t.range.r1 + 1; r <= t.range.r2 && !numeric; r++) { const x = sheet.get(r, c); if (x && typeof x.v === "number") numeric = true; } if (numeric) edits.push({ r: row, c, cell: { f: `SUBTOTAL(109,${this.allTables().find(x => x.id === id).name}[${this._colName(sheetIndex, t, c)}])` } }); }
      this.edit(sheetIndex, edits);
      const next = sheet.tables.map(x => x.id === id ? { ...x, range: { ...x.range, r2: row }, total: true } : x); this._setTables(sheetIndex, next); return true;
    }
    _removeTotalRow(sheetIndex, id) {
      const sheet = this.sheets[sheetIndex], t = sheet.tables.find(x => x.id === id); if (!t.total) return true;
      const row = t.range.r2, next = sheet.tables.map(x => x.id === id ? { ...x, range: { ...x.range, r2: row - 1 }, total: false } : x);
      this._setTables(sheetIndex, next); this.structure(sheetIndex, "rows", "delete", row, 1); return true;
    }
    _colName(sheetIndex, t, c) { const x = this.sheets[sheetIndex].get(t.range.r1, c); return x && x.v != null ? String(x.v) : "Column" + (c - t.range.c1 + 1); }
    // "Convert to range": the table definition goes, the cells stay
    removeTable(sheetIndex, id) { const sheet = this.sheets[sheetIndex]; if (!sheet.tables.some(t => t.id === id)) return false; this._setTables(sheetIndex, sheet.tables.filter(t => t.id !== id)); return true; }
    _setTables(sheetIndex, list) {
      const sheet = this.sheets[sheetIndex], before = sheet.tables.map(x => JSON.parse(JSON.stringify(x))), after = list.map(x => JSON.parse(JSON.stringify(x)));
      sheet.tables = JSON.parse(JSON.stringify(after)); this.dataRev++;
      this.history.push({ cells: [], sizes: [], tables: [{ sheet: sheetIndex, before, after }] });
      if (this.engine) this.engine.rebuild();
    }
    // when a table is renamed, formulas that name it follow
    _renameInFormulas(from, to) {
      const R = (typeof globalThis !== "undefined" && globalThis.HyadeCalcEngine) || null; if (!R || !R.lex) return;
      const edits = [];
      this.sheets.forEach((sh, i) => { for (const [k, cell] of sh.cells) { if (cell.f == null || !cell.f.includes(from)) continue; let toks; try { toks = R.lex(String(cell.f)); } catch (e) { continue; } let out = "", pos = 0, changed = false; for (const t of toks) { if (t.type === "end") break; out += cell.f.slice(pos, t.pos); let piece = cell.f.slice(t.pos, t.end); if ((t.type === "structref" && piece.slice(0, piece.indexOf("[")).toLowerCase() === from.toLowerCase()) || (t.type === "name" && piece.toLowerCase() === from.toLowerCase())) { piece = to + piece.slice(from.length); changed = true; } out += piece; pos = t.end; } if (changed) edits.push({ sheet: i, r: Math.floor(k / MAX_COLS), c: k % MAX_COLS, f: out + cell.f.slice(pos) }); } });
      const by = new Map(); for (const e of edits) { if (!by.has(e.sheet)) by.set(e.sheet, []); by.get(e.sheet).push({ r: e.r, c: e.c, cell: { ...this.sheets[e.sheet].get(e.r, e.c), f: e.f } }); }
      for (const [si, list] of by) this.edit(si, list.map(x => { const c = { ...x.cell }; delete c.fn; return { ...x, cell: c }; }));
    }
    // ---- sparklines (the whole list of a sheet is replaced and undone together)
    setSparklines(sheetIndex, list) {
      const sheet = this.sheets[sheetIndex], SP = (typeof globalThis !== "undefined" && globalThis.HyadeCalcSparkline) || null;
      const after = (list || []).map((x, i) => SP ? SP.clean({ ...x, id: x.id || "sp" + (i + 1) }, MAX_ROWS, MAX_COLS) : x).filter(Boolean), before = sheet.sparklines;
      if (JSON.stringify(before) === JSON.stringify(after)) return false;
      sheet.sparklines = JSON.parse(JSON.stringify(after));
      this.history.push({ cells: [], sizes: [], sparklines: [{ sheet: sheetIndex, before: JSON.parse(JSON.stringify(before)), after }] });
      return true;
    }
    // ---- sorting: rows of a block are rearranged by one or more columns. keys: [{ c, desc }]. Formulas move with their row.
    // Returns { ok, error } where error is "merged" | "nothing" | "keys".
    sortRange(sheetIndex, range, keys, hasHeader) {
      const sheet = this.sheets[sheetIndex], R = (typeof globalThis !== "undefined" && globalThis.HyadeCalcEngine) || null;
      if (!keys || !keys.length) return { ok: false, error: "keys" };
      if (sheet.merges.some(m => m.r2 >= range.r1 && m.r1 <= range.r2 && m.c2 >= range.c1 && m.c1 <= range.c2)) return { ok: false, error: "merged" };
      const first = range.r1 + (hasHeader ? 1 : 0), last = range.r2;
      if (last <= first) return { ok: false, error: "nothing" };
      const rowsIdx = []; for (let r = first; r <= last; r++) rowsIdx.push(r);
      const val = (r, c) => { const x = sheet.get(r, c); return x ? x.v : null; };
      const order = rowsIdx.slice().sort((a, b) => { for (const k of keys) { const d = compareValues(val(a, k.c), val(b, k.c), k.desc); if (d) return d; } return a - b; });
      const edits = [];
      order.forEach((src, i) => {
        const dst = first + i; if (src === dst) return;
        for (let c = range.c1; c <= range.c2; c++) {
          const cell = sheet.get(src, c); let next = cell && { ...cell };
          if (next && next.f != null && R && R.shiftFormula) { next.f = R.shiftFormula(String(next.f), dst - src, 0); delete next.fn; }
          edits.push({ r: dst, c, cell: next });
        }
      });
      if (!edits.length) return { ok: true, changed: 0 };
      this.edit(sheetIndex, edits);
      return { ok: true, changed: edits.length };
    }
    // ---- AutoFilter
    // def: { r1, c1, r2, c2, cols: { [c]: { show: [keys] } } } or null. Rows that don't match are hidden (separately from hand-hidden rows).
    setFilter(sheetIndex, def) {
      const sheet = this.sheets[sheetIndex], before = sheet.filter ? JSON.parse(JSON.stringify(sheet.filter)) : null, after = cleanFilter(def);
      if (JSON.stringify(before) === JSON.stringify(after)) { this.applyFilter(sheetIndex); return false; }
      sheet.filter = after; this.applyFilter(sheetIndex);
      this.history.push({ cells: [], sizes: [], filters: [{ sheet: sheetIndex, before, after: after ? JSON.parse(JSON.stringify(after)) : null }] });
      return true;
    }
    // work out which rows the filter hides now (also after values changed)
    applyFilter(sheetIndex) {
      const sheet = this.sheets[sheetIndex], f = sheet.filter, fil = sheet.rows.fil;
      fil.clear(); sheet.rows._dirty = true;
      const active = f ? Object.entries(f.cols).map(([c, v]) => [Number(c), new Set(v.show)]) : [];
      if (active.length) for (let r = f.r1 + 1; r <= f.r2; r++) for (const [c, show] of active) { const x = sheet.get(r, c); if (!show.has(filterKey(x ? x.v : null))) { fil.add(r); break; } }
      sheet.rows._dirty = true; this.dataRev++;
      if (this.engine && this.engine.volatile && this.engine.volatile.size) this.engine.update([]);          // SUBTOTAL and friends look at which rows are hidden
      return fil.size;
    }
    // the values of a column under a filter, with how many rows have each: [{ key, count }] in sort order
    filterValues(sheetIndex, c) {
      const sheet = this.sheets[sheetIndex], f = sheet.filter; if (!f) return [];
      const counts = new Map(), raw = new Map();
      for (let r = f.r1 + 1; r <= f.r2; r++) { const x = sheet.get(r, c), v = x ? x.v : null, k = filterKey(v); counts.set(k, (counts.get(k) || 0) + 1); if (!raw.has(k)) raw.set(k, v); }
      return [...counts.keys()].sort((a, b) => compareValues(raw.get(a), raw.get(b), false)).map(key => ({ key, count: counts.get(key) }));
    }
    // ---- inserting, deleting and hiding rows and columns
    // axis: "rows" | "cols"; kind: "insert" | "delete"; index: first row/column; count: how many. Returns false when it can't be done.
    structure(sheetIndex, axisName, kind, index, count) {
      const sheet = this.sheets[sheetIndex], rows = axisName === "rows", limit = rows ? MAX_ROWS : MAX_COLS;
      count = Math.max(1, count | 0); index = Math.max(0, index | 0);
      if (!sheet || index >= limit) return false;
      if (kind === "delete") count = Math.min(count, limit - index);
      if (kind === "insert") { const used = sheet.usedRange(); if (used && (rows ? used.r2 : used.c2) + count >= limit) return false; }
      const before = this._snapStruct(sheetIndex);
      const res = this._changeStruct(sheetIndex, axisName, kind, index, count);
      before.ext = res.ext;
      const after = this._snapStruct(sheetIndex); after.ext = res.newExt;
      this.history.push({ cells: [], sizes: [], struct: { before, after } });
      this._boundStructHistory();
      this._structDone();
      return true;
    }
    // hide / show rows or columns (indices: array of numbers)
    setHidden(sheetIndex, axisName, indices, hidden) {
      const axis = this.sheets[sheetIndex][axisName], hides = [];
      for (const i of indices) if (axis.isHidden(i) !== hidden) hides.push({ sheet: sheetIndex, axis: axisName, index: i, before: !hidden, after: hidden });
      if (!hides.length) return false;
      for (const h of hides) axis.setHidden(h.index, h.after);
      this.history.push({ cells: [], sizes: [], hides });
      if (this.engine && this.engine.volatile && this.engine.volatile.size) this.engine.update([]);
      return true;
    }
    _snapStruct(si) {
      const sh = this.sheets[si];
      return {
        sheet: si, cells: new Map(sh.cells), rows: sh.rows.snapshot(), cols: sh.cols.snapshot(), colStyles: new Map(sh.colStyles), rowStyles: new Map(sh.rowStyles),
        merges: sh.merges.map(m => ({ ...m })), freeze: { ...sh.freeze }, page: sh.page ? JSON.parse(JSON.stringify(sh.page)) : null, filter: sh.filter ? JSON.parse(JSON.stringify(sh.filter)) : null, validations: JSON.parse(JSON.stringify(sh.validations)), condFormats: JSON.parse(JSON.stringify(sh.condFormats)), pivots: JSON.parse(JSON.stringify(sh.pivots)), tables: JSON.parse(JSON.stringify(sh.tables)), sparklines: JSON.parse(JSON.stringify(sh.sparklines)),
        objects: this.sheets.map(x => x.objects.map(o => cloneObject(o))), ext: []
      };
    }
    _restoreStruct(snap) {
      const others = snap.ext;
      const sh = this.sheets[snap.sheet];
      sh.cells = new Map(snap.cells); sh.rows.restore(snap.rows); sh.cols.restore(snap.cols); sh.colStyles = new Map(snap.colStyles); sh.rowStyles = new Map(snap.rowStyles);
      sh.merges = snap.merges.map(m => ({ ...m })); sh.freeze = { ...snap.freeze }; sh.page = snap.page ? JSON.parse(JSON.stringify(snap.page)) : null; sh.filter = snap.filter ? JSON.parse(JSON.stringify(snap.filter)) : null; sh.validations = JSON.parse(JSON.stringify(snap.validations || [])); sh.condFormats = JSON.parse(JSON.stringify(snap.condFormats || [])); sh.pivots = JSON.parse(JSON.stringify(snap.pivots || [])); sh.tables = JSON.parse(JSON.stringify(snap.tables || [])); sh.sparklines = JSON.parse(JSON.stringify(snap.sparklines || []));
      snap.objects.forEach((list, i) => { this.sheets[i].objects = list.map(o => cloneObject(o)); }); this.objRev++;
      for (const [j, key, cell] of others) this.sheets[j].cells.set(key, cell);
    }
    _structDone() { this.objRev++; this.dataRev++; if (this.engine) this.engine.rebuild(); this.sheets.forEach((sh, i) => { if (sh.filter || sh.rows.fil.size) this.applyFilter(i); }); }
    _boundStructHistory() {
      // snapshots of big sheets are heavy: keep only the latest few
      let kept = 0;
      for (let i = this.history.undoStack.length - 1; i >= 0; i--) { const g = this.history.undoStack[i]; if (g.struct && ++kept > 12) { g.struct = null; g.dropped = true; } }
    }
    _changeStruct(si, axisName, kind, index, count) {
      const sh = this.sheets[si], rows = axisName === "rows";
      const R = (typeof globalThis !== "undefined" && globalThis.HyadeCalcEngine) || null;
      const ext = [];                                            // formulas changed on the other sheets: [sheet, key, before], and after in snap.extAfter
      const newExt = [];
      const del = kind === "delete", end = index + count - 1;
      const mapIdx = p => del ? (p < index ? p : p > end ? p - count : -1) : (p >= index ? p + count : p);
      const rewrite = (cell, ownName) => {
        if (cell.f == null || !R || !R.restructure) return cell;
        const nf = R.restructure(String(cell.f), ownName, sh.name, axisName, kind, index, count);
        if (nf === cell.f) return cell;
        const c = { ...cell, f: nf }; delete c.fn; return c;
      };
      // formulas on the other sheets
      this.sheets.forEach((other, j) => {
        if (j === si) return;
        for (const [key, cell] of other.cells) { if (cell.f == null) continue; const c = rewrite(cell, other.name); if (c !== cell) { ext.push([j, key, cell]); newExt.push([j, key, c]); } }
      });
      for (const [j, key, c] of newExt) this.sheets[j].cells.set(key, c);
      // the cells of this sheet move
      const moved = new Map();
      for (const [key, cell] of sh.cells) {
        const r = Math.floor(key / MAX_COLS), c = key % MAX_COLS, p = rows ? r : c, np = mapIdx(p);
        if (np < 0) continue;
        const nc = rewrite(cell, sh.name);
        moved.set(rows ? np * MAX_COLS + c : r * MAX_COLS + np, nc);
      }
      sh.cells = moved;
      // sizes, hidden flags and whole-row / whole-column styles
      const axis = sh[axisName], over = new Map(), hid = new Set();
      for (const [k, v] of axis.over) { const n = mapIdx(k); if (n >= 0) over.set(n, v); }
      for (const k of axis.hid) { const n = mapIdx(k); if (n >= 0) hid.add(n); }
      axis.over = over; axis.hid = hid; axis._dirty = true;
      const styles = rows ? sh.rowStyles : sh.colStyles, ns = new Map();
      for (const [k, v] of styles) { const n = mapIdx(k); if (n >= 0) ns.set(n, v); }
      if (rows) sh.rowStyles = ns; else sh.colStyles = ns;
      // merged blocks
      const merges = [];
      for (const m of sh.merges) {
        const lo = rows ? m.r1 : m.c1, hi = rows ? m.r2 : m.c2;
        const a = del ? (lo < index ? lo : lo > end ? lo - count : index) : (lo >= index ? lo + count : lo), b = del ? (hi < index ? hi : hi > end ? hi - count : index - 1) : (hi >= index ? hi + count : hi);
        if (b < a) continue;
        const nm = rows ? { r1: a, r2: b, c1: m.c1, c2: m.c2 } : { c1: a, c2: b, r1: m.r1, r2: m.r2 };
        if (nm.r1 === nm.r2 && nm.c1 === nm.c2) continue;
        merges.push(nm);
      }
      sh.merges = merges;
      // frozen panes
      const fkey = rows ? "rows" : "cols";
      if (sh.freeze[fkey]) { const f = sh.freeze[fkey]; sh.freeze[fkey] = del ? Math.max(0, f - Math.max(0, Math.min(f, end + 1) - index)) : (index < f ? f + count : f); }
      // sparklines: the cell they sit in and the data they read
      this.sheets.forEach((other, j) => {
        if (!other.sparklines.length || !R || !R.restructureRange) return;
        other.sparklines = other.sparklines.map(sp => {
          let cellAt = sp.cell, range = sp.range;
          if (other === sh) { const one = R.restructureRange({ r1: cellAt.r, c1: cellAt.c, r2: cellAt.r, c2: cellAt.c }, axisName, kind, index, count); cellAt = one ? { r: one.r1, c: one.c1 } : null; }
          if (range.sheet ? range.sheet.toLowerCase() === sh.name.toLowerCase() : other === sh) range = R.restructureRange(range, axisName, kind, index, count);
          return cellAt && range ? { ...sp, cell: cellAt, range } : null;
        }).filter(Boolean);
      });
      // tables follow their cells (inserting inside one grows it, deleting its header removes it)
      if (sh.tables.length && R && R.restructureRange) sh.tables = sh.tables.map(tb => { const nr = R.restructureRange(tb.range, axisName, kind, index, count); if (!nr) return null; const need = (tb.header ? 1 : 0) + (tb.total ? 1 : 0); if (nr.r2 - nr.r1 < need) return null; if (tb.header && axisName === "rows" && kind === "delete" && index <= tb.range.r1 && index + count > tb.range.r1) return null; return { ...tb, range: nr }; }).filter(Boolean);
      // pivot tables: their result block and the data they read
      this.sheets.forEach(other => {
        if (!other.pivots.length || !R || !R.restructureRange) return;
        other.pivots = other.pivots.map(pv => {
          let out = pv.out, source = pv.source;
          if (other === sh && out) out = R.restructureRange(out, axisName, kind, index, count);
          if ((source.sheet ? source.sheet.toLowerCase() === sh.name.toLowerCase() : other === sh)) source = R.restructureRange(source, axisName, kind, index, count);
          return out === null || source === null ? null : { ...pv, out: out || undefined, source };
        }).filter(Boolean);
      });
      // conditional formats follow their cells
      if (sh.condFormats.length && R && R.restructureRange) sh.condFormats = sh.condFormats.map(cf => { const ranges = cf.ranges.map(g => R.restructureRange(g, axisName, kind, index, count)).filter(Boolean); return ranges.length ? { ...cf, ranges } : null; }).filter(Boolean);
      // validation rules follow their cells
      if (sh.validations.length && R && R.restructureRange) sh.validations = sh.validations.map(v => { const nr = R.restructureRange(v.range, axisName, kind, index, count); return nr ? { ...v, range: nr } : null; }).filter(Boolean);
      // the AutoFilter's block
      if (sh.filter && R && R.restructureRange) {
        const f = sh.filter, nr = R.restructureRange({ r1: f.r1, c1: f.c1, r2: f.r2, c2: f.c2 }, axisName, kind, index, count);
        if (!nr || nr.r2 <= nr.r1) sh.filter = null;
        else { const cols = {}; for (const [k, v] of Object.entries(f.cols)) { const c = rows ? Number(k) : mapIdx(Number(k)); if (c >= nr.c1 && c <= nr.c2) cols[c] = v; } sh.filter = { r1: nr.r1, c1: nr.c1, r2: nr.r2, c2: nr.c2, cols }; }
      }
      // print setup
      if (sh.page) {
        if (sh.page.area && R && R.restructureRange) { const a = R.restructureRange(sh.page.area, axisName, kind, index, count); if (a) sh.page.area = a; else delete sh.page.area; }
        if (rows && sh.page.repeatRows) { const f = sh.page.repeatRows; sh.page.repeatRows = del ? Math.max(0, f - Math.max(0, Math.min(f, end + 1) - index)) : (index < f ? f + count : f); if (!sh.page.repeatRows) delete sh.page.repeatRows; }
      }
      // pictures and charts: where they sit, and the ranges charts read
      this.sheets.forEach((other, j) => {
        for (const o of other.objects) {
          if (j === si) {
            const p = rows ? o.r : o.c;
            if (del && p >= index && p <= end) { if (rows) { o.r = Math.min(index, MAX_ROWS - 1); o.dy = 0; } else { o.c = Math.min(index, MAX_COLS - 1); o.dx = 0; } }
            else { const n = del ? (p > end ? p - count : p) : (p >= index ? p + count : p); if (rows) o.r = n; else o.c = n; }
          }
          if (o.type === "chart" && R && R.restructureRange) {
            const fix = rg => { if (!rg) return rg; const nm = rg.sheet || other.name; if (String(nm).toLowerCase() !== sh.name.toLowerCase()) return rg; return R.restructureRange(rg, axisName, kind, index, count) || rg; };
            if (o.range) o.range = fix(o.range);
            if (o.sources) { if (o.sources.cat) o.sources.cat = fix(o.sources.cat); for (const s of o.sources.series || []) { if (s.val) s.val = fix(s.val); if (s.x) s.x = fix(s.x); if (s.name && typeof s.name === "object") s.name = fix(s.name); } }
          }
        }
      });
      return { ext, newExt };
    }
    undo() { const g = this.history.undo(); return g ? this._apply(g, true) : null; }
    redo() { const g = this.history.redo(); return g ? this._apply(g, false) : null; }
  }

  return { cleanTable, TABLE_STYLES, cleanFilter, filterKey, compareValues, regionAround, cleanPage, MAX_ROWS, MAX_COLS, sameCell, cleanStyle, mergeStyle, cleanObject, colName, colIndex, parseRef, formatRef, parseRange, formatRange, key, unkey, Axis, Sheet, Workbook, History, parseInput, editText, display };
});

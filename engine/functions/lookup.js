// Lookup and reference: VLOOKUP, XLOOKUP, MATCH, INDEX, OFFSET, INDIRECT...
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, toBool, compare, RangeVal, Arr, MISSING, MAX_ROWS, MAX_COLS } = E;
  const define = E.define;
  const given = v => v !== undefined && v !== MISSING;
  const lit = (text, insensitive) => new RegExp("^" + text.replace(/~([*?~])|[.+^${}()|[\]\\]|\*|\?/g, (m, l) => l ? "\\" + l : m === "*" ? ".*" : m === "?" ? "." : "\\" + m) + "$", "is");

  // equality as lookups see it: same kind of value, text without case; wildcards when asked
  function matcher(x, wild) {
    if (typeof x === "string") { const re = wild && /[*?~]/.test(x) ? lit(x) : null; const low = x.toLowerCase(); return v => typeof v === "string" && (re ? re.test(v) : v.toLowerCase() === low); }
    if (x == null) return () => false;
    return v => typeof x === typeof v && x === v;
  }
  // a 1-D view of a range or an array: { n, at(i) } (i from 0) or null
  function vector(v, ctx) {
    if (v instanceof RangeVal) {
      if (v.rows !== 1 && v.cols !== 1) return null;
      const horiz = v.rows === 1, n = horiz ? v.cols : v.rows;
      return { n, range: v, horiz, at: i => ctx.env.getValue(v.sheet, horiz ? v.r1 : v.r1 + i, horiz ? v.c1 + i : v.c1) };
    }
    if (v instanceof Arr) { if (v.rows !== 1 && v.cols !== 1) return null; const flat = v.data.flat(); return { n: flat.length, horiz: v.rows === 1, at: i => flat[i] }; }
    return { n: 1, at: () => v };
  }
  // the first (or last) position whose value satisfies pred
  function findFirst(vec, ctx, pred, fromEnd) {
    if (vec.range && !fromEnd) {                                    // only the cells that exist: fast on whole columns
      let best = -1; const g = vec.range;
      ctx.env.forEachCell(g.sheet, g.r1, g.c1, g.r2, g.c2, (r, c, v) => { const i = vec.horiz ? c - g.c1 : r - g.r1; if ((best < 0 || i < best) && pred(v)) best = i; });
      return best;
    }
    if (fromEnd) { for (let i = vec.n - 1; i >= 0; i--) if (pred(vec.at(i))) return i; return -1; }
    for (let i = 0; i < vec.n; i++) if (pred(vec.at(i))) return i;
    return -1;
  }
  // approximate match: the last position whose value is <= x in a column sorted up (dir 1), or >= x sorted down (dir -1); binary search as Excel does
  function approx(vec, x, dir) {
    let lo = 0, hi = vec.n - 1, found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, v = vec.at(mid);
      if (v == null) { // an empty cell: look for the nearest filled one on the left
        let k = mid - 1; while (k >= lo && vec.at(k) == null) k--;
        if (k < lo) { lo = mid + 1; continue; }
        const c = compare(vec.at(k), x) * dir; if (c <= 0) { found = k; lo = mid + 1; } else hi = k - 1; continue;
      }
      const c = compare(v, x) * dir;
      if (c <= 0) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return found;
  }

  define("MATCH", { min: 2, max: 3, fn: (a, ctx) => {
    const x = E.one(a[0], ctx), type = given(a[2]) ? toNum(E.one(a[2], ctx)) : 1; if (isErr(type)) return type;
    const vec = vector(a[1], ctx); if (!vec) return ERR.NA;
    if (type === 0) { const i = findFirst(vec, ctx, matcher(x, true)); return i < 0 ? ERR.NA : i + 1; }
    const i = approx(vec, x, type > 0 ? 1 : -1); return i < 0 ? ERR.NA : i + 1;
  } });
  define("LOOKUP", { min: 2, max: 3, fn: (a, ctx) => {
    const x = E.one(a[0], ctx), vec = vector(a[1], ctx); if (!vec) return ERR.NA;
    const i = approx(vec, x, 1); if (i < 0) return ERR.NA;
    if (!given(a[2])) return vec.at(i);
    const res = vector(a[2], ctx); return res && i < res.n ? res.at(i) : ERR.REF;
  } });
  define("XMATCH", { min: 2, max: 4, fn: (a, ctx) => { const i = xfind(a[0], a[1], a[2], a[3], ctx); return typeof i === "number" ? i + 1 : i; } });
  // shared by XLOOKUP and XMATCH: the 0-based position, or #N/A
  function xfind(look, arr, matchMode, searchMode, ctx) {
    const x = E.one(look, ctx), mode = given(matchMode) ? toNum(E.one(matchMode, ctx)) : 0, dir = given(searchMode) ? toNum(E.one(searchMode, ctx)) : 1;
    if (isErr(mode)) return mode; if (isErr(dir)) return dir;
    const vec = vector(arr, ctx); if (!vec) return ERR.VALUE;
    const back = dir < 0;
    let i = findFirst(vec, ctx, matcher(x, mode === 2), back);
    if (i >= 0 || mode === 0 || mode === 2) return i < 0 ? ERR.NA : i;
    // the next smaller (-1) or next larger (1) value, anywhere in the list
    let best = -1;
    for (let k = 0; k < vec.n; k++) { const v = vec.at(k); if (v == null || typeof v !== typeof x) continue; const c = compare(v, x); if (mode < 0 ? c < 0 : c > 0) { if (best < 0 || (mode < 0 ? compare(v, vec.at(best)) > 0 : compare(v, vec.at(best)) < 0)) best = k; } }
    return best < 0 ? ERR.NA : best;
  }
  define("XLOOKUP", { min: 3, max: 6, errors: true, fn: (a, ctx) => {
    const look = E.one(a[0], ctx); if (isErr(look)) return look;
    const i = xfind(a[0], a[1], a[4], a[5], ctx);
    if (isErr(i)) return i.err === "#N/A" && given(a[3]) ? a[3] : i;
    const ret = a[2], lv = vector(a[1], ctx);
    if (ret instanceof RangeVal) {
      if (lv.horiz) { if (ret.cols !== lv.n) return ERR.VALUE; return new RangeVal(ret.sheet, ret.r1, ret.c1 + i, ret.r1, ret.c1 + i); }
      if (ret.rows !== lv.n) return ERR.VALUE; return new RangeVal(ret.sheet, ret.r1 + i, ret.c1, ret.r1 + i, ret.c1);
    }
    const rv = vector(ret, ctx); return rv && i < rv.n ? rv.at(i) : ERR.VALUE;
  } });

  // VLOOKUP / HLOOKUP: the first column (row) of a table is searched, another column (row) is read
  const table = (name, byRow) => define(name, { min: 3, max: 4, fn: (a, ctx) => {
    const x = E.one(a[0], ctx), t = a[1], idx = toNum(E.one(a[2], ctx)); if (isErr(idx)) return idx;
    const exact = given(a[3]) && !toBool(E.one(a[3], ctx));
    const rows = t instanceof RangeVal ? t.rows : t instanceof Arr ? t.rows : 1, cols = t instanceof RangeVal ? t.cols : t instanceof Arr ? t.cols : 1;
    const k = Math.floor(idx); if (k < 1) return ERR.VALUE; if (k > (byRow ? rows : cols)) return ERR.REF;
    const get = (r, c) => t instanceof RangeVal ? ctx.env.getValue(t.sheet, t.r1 + r, t.c1 + c) : t instanceof Arr ? t.data[r][c] : t;
    const key = { n: byRow ? cols : rows, at: i => byRow ? get(0, i) : get(i, 0) };
    if (t instanceof RangeVal) { key.range = new RangeVal(t.sheet, t.r1, t.c1, byRow ? t.r1 : t.r2, byRow ? t.c2 : t.c1); key.horiz = byRow; }
    const i = exact ? findFirst(key, ctx, matcher(x, true)) : approx(key, x, 1);
    if (i < 0) return ERR.NA;
    const v = byRow ? get(k - 1, i) : get(i, k - 1);
    return v == null ? 0 : v;
  } });
  table("VLOOKUP", false); table("HLOOKUP", true);

  // INDEX returns a reference, so SUM(INDEX(A1:C3,0,2)) sums a column
  define("INDEX", { min: 2, max: 4, fn: (a, ctx) => {
    const arr = a[0], rowN = toNum(E.one(a[1], ctx)), colN = given(a[2]) ? toNum(E.one(a[2], ctx)) : undefined;
    if (isErr(rowN)) return rowN; if (isErr(colN)) return colN;
    const isRange = arr instanceof RangeVal, rows = isRange ? arr.rows : arr instanceof Arr ? arr.rows : 1, cols = isRange ? arr.cols : arr instanceof Arr ? arr.cols : 1;
    let r = Math.trunc(rowN), c = colN === undefined ? null : Math.trunc(colN);
    if (c === null) { if (rows === 1 && cols > 1) { c = r; r = 1; } else c = cols === 1 ? 1 : 0; }
    if (r < 0 || c < 0 || r > rows || c > cols) return ERR.REF;
    if (isRange) {
      const r1 = r ? arr.r1 + r - 1 : arr.r1, r2 = r ? r1 : arr.r2, c1 = c ? arr.c1 + c - 1 : arr.c1, c2 = c ? c1 : arr.c2;
      return new RangeVal(arr.sheet, r1, c1, r2, c2);
    }
    if (!(arr instanceof Arr)) return arr;
    const slice = arr.data.slice(r ? r - 1 : 0, r ? r : rows).map(row => row.slice(c ? c - 1 : 0, c ? c : cols));
    return slice.length === 1 && slice[0].length === 1 ? slice[0][0] : new Arr(slice);
  } });
  define("OFFSET", { min: 3, max: 5, volatile: true, fn: (a, ctx) => {
    const ref = a[0]; if (!(ref instanceof RangeVal)) return ERR.VALUE;
    const dr = toNum(E.one(a[1], ctx)), dc = toNum(E.one(a[2], ctx)), h = given(a[3]) ? toNum(E.one(a[3], ctx)) : ref.rows, w = given(a[4]) ? toNum(E.one(a[4], ctx)) : ref.cols;
    for (const n of [dr, dc, h, w]) if (isErr(n)) return n;
    const r1 = ref.r1 + Math.trunc(dr), c1 = ref.c1 + Math.trunc(dc), r2 = r1 + Math.trunc(h) - 1, c2 = c1 + Math.trunc(w) - 1;
    if (h < 1 || w < 1 || r1 < 0 || c1 < 0 || r2 >= MAX_ROWS || c2 >= MAX_COLS) return ERR.REF;
    return new RangeVal(ref.sheet, r1, c1, r2, c2);
  } });
  define("INDIRECT", { min: 1, max: 2, volatile: true, fn: (a, ctx) => {
    const text = toStr(E.one(a[0], ctx)); if (isErr(text)) return text;
    let node; try { node = E.parse(text.trim()); } catch (e) { return ERR.REF; }
    if (node.t !== "ref" && node.t !== "range") return ERR.REF;
    const s = node.sheet == null ? ctx.sheet : ctx.env.sheetIndex(node.sheet); if (s < 0) return ERR.REF;
    return node.t === "ref" ? new RangeVal(s, node.r, node.c, node.r, node.c) : new RangeVal(s, node.r1, node.c1, node.r2, node.c2);
  } });
  define("ROW", { min: 0, max: 1, fn: (a, ctx) => a.length && a[0] instanceof RangeVal ? a[0].r1 + 1 : a.length && a[0] !== MISSING ? ERR.VALUE : ctx.row + 1 });
  define("COLUMN", { min: 0, max: 1, fn: (a, ctx) => a.length && a[0] instanceof RangeVal ? a[0].c1 + 1 : a.length && a[0] !== MISSING ? ERR.VALUE : ctx.col + 1 });
  define("ROWS", { min: 1, max: 1, fn: ([v]) => v instanceof RangeVal || v instanceof Arr ? v.rows : 1 });
  define("COLUMNS", { min: 1, max: 1, fn: ([v]) => v instanceof RangeVal || v instanceof Arr ? v.cols : 1 });
  define("TRANSPOSE", { min: 1, max: 1, fn: ([v], ctx) => { const m = E.matrix(v, ctx); if (!m) return ERR.VALUE; return new Arr(m[0].map((_, j) => m.map(row => row[j]))); } });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

// The engine's values and the coercions of Excel. Pure, no DOM.
// A value is: a number, a string, a boolean, null (an empty cell), an XlError, or (for ranges
// and arrays) a RangeVal / Arr. MISSING marks an argument left out: IF(A1,,2).
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const MAX_ROWS = 1048576, MAX_COLS = 16384;

  class XlError { constructor(err) { this.err = err; } toString() { return this.err; } }
  const CODES = ["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#CIRC!", "#SPILL!", "#CALC!"];
  const cache = new Map();
  const err = code => { let e = cache.get(code); if (!e) { e = new XlError(code); cache.set(code, e); } return e; };
  const ERR = { NULL: err("#NULL!"), DIV0: err("#DIV/0!"), VALUE: err("#VALUE!"), REF: err("#REF!"), NAME: err("#NAME?"), NUM: err("#NUM!"), NA: err("#N/A"), CIRC: err("#CIRC!"), SPILL: err("#SPILL!") };
  const isErr = v => v instanceof XlError;
  const MISSING = Symbol("missing");

  // A reference to a block of cells: read lazily, so SUM(A:A) never builds a million-cell array.
  class RangeVal { constructor(sheet, r1, c1, r2, c2) { this.sheet = sheet; this.r1 = r1; this.c1 = c1; this.r2 = r2; this.c2 = c2; } get rows() { return this.r2 - this.r1 + 1; } get cols() { return this.c2 - this.c1 + 1; } }
  // A block of values (from {1,2;3,4} or from arithmetic on ranges): data[row][col].
  class Arr { constructor(data) { this.data = data; } get rows() { return this.data.length; } get cols() { return this.data[0].length; } }

  const colName = i => { let n = i + 1, s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const colIndex = name => { let n = 0; for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

  // ------------------------------------------------------------------ number <-> text
  const NUM_RE = /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*%?\s*$/i;
  function numToStr(n) {
    if (!Number.isFinite(n)) return "#NUM!";
    if (n === 0) return "0";
    const abs = Math.abs(n);
    if (abs >= 1e15 || abs < 1e-9) return Number(n.toPrecision(15)).toExponential().replace("e", "E").replace("E+", "E+").replace(/E-(\d)$/, "E-0$1").replace(/E\+(\d)$/, "E+0$1");
    return String(Number(n.toPrecision(15)));
  }
  function parseNumber(s) {
    if (typeof s !== "string" || !NUM_RE.test(s)) return null;
    const t = s.trim();
    return t.endsWith("%") ? Number(t.slice(0, -1)) / 100 : Number(t);
  }

  // ------------------------------------------------------------------ coercion to number, text, boolean
  function toNum(v) {
    if (typeof v === "number") return v;
    if (v == null || v === MISSING) return 0;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string") { const n = parseNumber(v); return n == null ? ERR.VALUE : n; }
    if (isErr(v)) return v;
    return ERR.VALUE;
  }
  function toStr(v) {
    if (typeof v === "string") return v;
    if (v == null || v === MISSING) return "";
    if (typeof v === "number") return numToStr(v);
    if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
    if (isErr(v)) return v;
    return ERR.VALUE;
  }
  function toBool(v) {
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v !== 0;
    if (v == null || v === MISSING) return false;
    if (typeof v === "string") { const u = v.trim().toUpperCase(); return u === "TRUE" ? true : u === "FALSE" ? false : ERR.VALUE; }
    if (isErr(v)) return v;
    return ERR.VALUE;
  }

  // ------------------------------------------------------------------ comparison (as the operators = < > do)
  // Order: numbers < text < booleans. Text compares without case. An empty cell equals 0, "" or FALSE.
  const rank = v => typeof v === "number" ? 1 : typeof v === "string" ? 2 : 3;
  function compare(a, b) {
    if (a == null && b == null) return 0;
    if (a == null) a = typeof b === "string" ? "" : typeof b === "boolean" ? false : 0;
    if (b == null) b = typeof a === "string" ? "" : typeof a === "boolean" ? false : 0;
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra < rb ? -1 : 1;
    if (ra === 2) { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
    if (ra === 3) return a === b ? 0 : a ? 1 : -1;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  Object.assign(E, { MAX_ROWS, MAX_COLS, XlError, CODES, err, ERR, isErr, MISSING, RangeVal, Arr, colName, colIndex, numToStr, parseNumber, toNum, toStr, toBool, compare });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

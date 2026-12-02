// Information: ISNUMBER, ISBLANK, TYPE...
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, RangeVal, Arr, MISSING } = E;
  const S = E.defineScalar;
  const is = (name, test) => S(name, { min: 1, max: 1, errors: true, fn: v => test(v === MISSING ? null : v) });
  is("ISNUMBER", v => typeof v === "number"); is("ISTEXT", v => typeof v === "string"); is("ISNONTEXT", v => typeof v !== "string");
  is("ISBLANK", v => v == null); is("ISLOGICAL", v => typeof v === "boolean");
  is("ISERROR", v => isErr(v)); is("ISERR", v => isErr(v) && v.err !== "#N/A"); is("ISNA", v => isErr(v) && v.err === "#N/A");
  S("ISEVEN", { min: 1, max: 1, fn: v => { const n = toNum(v); return isErr(n) ? n : Math.trunc(Math.abs(n)) % 2 === 0; } });
  S("ISODD", { min: 1, max: 1, fn: v => { const n = toNum(v); return isErr(n) ? n : Math.trunc(Math.abs(n)) % 2 === 1; } });
  E.define("ISREF", { min: 1, max: 1, errors: true, fn: ([v]) => v instanceof RangeVal });
  S("N", { min: 1, max: 1, errors: true, fn: v => typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : isErr(v) ? v : 0 });
  E.define("NA", { min: 0, max: 0, fn: () => ERR.NA });
  E.define("TYPE", { min: 1, max: 1, errors: true, fn: ([v], ctx) => { if (v instanceof Arr || (v instanceof RangeVal && (v.rows > 1 || v.cols > 1))) return 64; const x = E.one(v, ctx); return typeof x === "number" || x == null ? 1 : typeof x === "string" ? 2 : typeof x === "boolean" ? 4 : 16; } });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

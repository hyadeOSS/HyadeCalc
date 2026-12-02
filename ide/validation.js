// Data validation: rules for what a cell may hold, and checking a typed value against them. Pure.
//   rule: { range:{r1,c1,r2,c2}, type:"list"|"whole"|"decimal"|"date"|"textLength"|"custom", op, v1, v2, list:[...]|null, source:"A1:A5"|null,
//           blank:true, dropdown:true, alert:{ style:"stop"|"warning"|"information", title, msg }|null, input:{ title, msg }|null }
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); globalThis.HyadeCalcValidation = module.exports; }
  else root.HyadeCalcValidation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const TYPES = ["list", "whole", "decimal", "date", "textLength", "custom"];
  const OPS = ["between", "notBetween", "equal", "notEqual", "gt", "lt", "gte", "lte"];
  const STYLES = ["stop", "warning", "information"];

  function clean(rule, maxRows, maxCols) {
    if (!rule || typeof rule !== "object" || !TYPES.includes(rule.type)) return null;
    const g = rule.range;
    if (!g || ![g.r1, g.c1, g.r2, g.c2].every(Number.isInteger) || g.r1 < 0 || g.c1 < 0 || g.r2 < g.r1 || g.c2 < g.c1 || g.r2 >= maxRows || g.c2 >= maxCols) return null;
    const out = { range: { r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2 }, type: rule.type, blank: rule.blank !== false, dropdown: rule.dropdown !== false };
    const val = v => typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" ? v.slice(0, 500) : undefined;
    if (rule.type === "list") {
      if (Array.isArray(rule.list)) out.list = rule.list.filter(x => typeof x === "string" || typeof x === "number").map(String).slice(0, 1000);
      else if (typeof rule.source === "string" && rule.source) out.source = rule.source.slice(0, 200);
      else return null;
    } else {
      out.op = OPS.includes(rule.op) ? rule.op : "between";
      if (val(rule.v1) !== undefined) out.v1 = val(rule.v1); else return null;
      if (rule.type !== "custom" && (out.op === "between" || out.op === "notBetween")) { if (val(rule.v2) !== undefined) out.v2 = val(rule.v2); else return null; }
      if (rule.type === "custom") delete out.op;
    }
    const a = rule.alert; if (a && typeof a === "object") out.alert = { style: STYLES.includes(a.style) ? a.style : "stop", title: String(a.title || "").slice(0, 32), msg: String(a.msg || "").slice(0, 255) };
    const i = rule.input; if (i && typeof i === "object" && (i.title || i.msg)) out.input = { title: String(i.title || "").slice(0, 32), msg: String(i.msg || "").slice(0, 255) };
    return out;
  }
  const contains = (g, r, c) => r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2;
  // the rule that applies to a cell (the first one that covers it)
  const ruleAt = (rules, r, c) => { for (const x of rules || []) if (contains(x.range, r, c)) return x; return null; };

  // ctx: { listValues(rule) -> [string], evalFormula(text) -> value, number(v) -> number|null }
  function check(rule, input, ctx) {
    const blank = input === null || input === undefined || input === "";
    if (blank) return { ok: rule.blank !== false };
    if (rule.type === "list") { const items = ctx.listValues(rule).map(x => String(x).trim().toLowerCase()); return { ok: items.includes(String(input).trim().toLowerCase()) }; }
    if (rule.type === "custom") { const v = ctx.evalFormula(String(rule.v1).replace(/^=/, "")); return { ok: v === true || (typeof v === "number" && v !== 0) }; }
    let x;
    if (rule.type === "textLength") x = String(input).length;
    else if (typeof input === "number") x = input;
    else return { ok: false };
    if (rule.type === "whole" && !Number.isInteger(x)) return { ok: false };
    const bound = v => { if (typeof v === "string" && v.startsWith("=")) { const r = ctx.evalFormula(v.slice(1)); return typeof r === "number" ? r : null; } return typeof v === "number" ? v : ctx.number(v); };
    const a = bound(rule.v1), b = rule.v2 === undefined ? null : bound(rule.v2);
    if (a === null) return { ok: true };                                   // a bound that can't be worked out doesn't block anything
    switch (rule.op) {
      case "between": return { ok: b === null || (x >= Math.min(a, b) && x <= Math.max(a, b)) };
      case "notBetween": return { ok: b === null || x < Math.min(a, b) || x > Math.max(a, b) };
      case "equal": return { ok: x === a }; case "notEqual": return { ok: x !== a };
      case "gt": return { ok: x > a }; case "lt": return { ok: x < a }; case "gte": return { ok: x >= a }; case "lte": return { ok: x <= a };
    }
    return { ok: true };
  }
  // the items offered by a list rule: its own list, or the cells of its source range (ctx.rangeValues(text))
  const items = (rule, ctx) => rule.list ? rule.list : ctx.rangeValues(rule.source);
  return { TYPES, OPS, STYLES, clean, contains, ruleAt, check, items };
});

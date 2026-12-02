// Conditional formatting: rules that style cells by their values. Pure; the grid asks a "resolver" what to paint for each cell.
//   rule: { id, ranges:[{r1,c1,r2,c2}], type, stop, style:{fl,c,b,i,u,st}, ...type fields }
//   types: cell (op,v1,v2), text (op:"contains"|"notContains"|"begins"|"ends", text), blank, notBlank, error, noError,
//          top / bottom (n, percent), average (op:"above"|"below"|"aboveEq"|"belowEq"), duplicate, unique, formula (f),
//          scale (points:[{type,val,color}] x2|3), bar (color, min/max points), icons (set, points, reverse, hideValue)
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); globalThis.HyadeCalcCondFmt = module.exports; }
  else root.HyadeCalcCondFmt = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const TYPES = ["cell", "text", "blank", "notBlank", "error", "noError", "top", "bottom", "average", "duplicate", "unique", "formula", "scale", "bar", "icons"];
  const OPS = ["gt", "lt", "gte", "lte", "equal", "notEqual", "between", "notBetween"];
  const POINT_TYPES = ["min", "max", "num", "percent", "percentile"];
  const ICON_SETS = { "3arrows": 3, "3traffic": 3, "3symbols": 3, "4arrows": 4, "4traffic": 4, "5arrows": 5, "5rating": 5 };
  const STYLE_KEYS = ["fl", "c", "b", "i", "u", "st"];

  const isColor = c => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c);
  function cleanStyle(s) {
    const out = {}; if (!s || typeof s !== "object") return out;
    if (isColor(s.fl)) out.fl = s.fl.toLowerCase(); if (isColor(s.c)) out.c = s.c.toLowerCase();
    for (const k of ["b", "i", "u", "st"]) if (s[k] === true) out[k] = true;
    return out;
  }
  const cleanPoint = p => { if (!p || !POINT_TYPES.includes(p.type)) return null; const o = { type: p.type }; if (p.type === "num" || p.type === "percent" || p.type === "percentile") { if (!Number.isFinite(p.val)) return null; o.val = p.val; } if (p.color !== undefined) { if (!isColor(p.color)) return null; o.color = p.color.toLowerCase(); } return o; };
  function clean(rule, maxRows, maxCols) {
    if (!rule || typeof rule !== "object" || !TYPES.includes(rule.type) || !Array.isArray(rule.ranges)) return null;
    const ranges = rule.ranges.filter(g => g && [g.r1, g.c1, g.r2, g.c2].every(Number.isInteger) && g.r1 >= 0 && g.c1 >= 0 && g.r2 >= g.r1 && g.c2 >= g.c1 && g.r2 < maxRows && g.c2 < maxCols).map(g => ({ r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2 })).slice(0, 50);
    if (!ranges.length) return null;
    const out = { id: String(rule.id || ""), ranges, type: rule.type }; if (rule.stop === true) out.stop = true;
    const val = v => typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" ? v.slice(0, 300) : undefined;
    switch (rule.type) {
      case "cell": out.op = OPS.includes(rule.op) ? rule.op : "gt"; if (val(rule.v1) === undefined) return null; out.v1 = val(rule.v1); if (out.op === "between" || out.op === "notBetween") { if (val(rule.v2) === undefined) return null; out.v2 = val(rule.v2); } break;
      case "text": if (!["contains", "notContains", "begins", "ends"].includes(rule.op) || typeof rule.text !== "string" || !rule.text) return null; out.op = rule.op; out.text = rule.text.slice(0, 200); break;
      case "top": case "bottom": out.n = Math.max(1, Math.min(1000, Math.round(Number(rule.n) || 10))); if (rule.percent === true) out.percent = true; break;
      case "average": out.op = ["above", "below", "aboveEq", "belowEq"].includes(rule.op) ? rule.op : "above"; break;
      case "formula": if (typeof rule.f !== "string" || !rule.f.trim()) return null; out.f = rule.f.replace(/^=/, "").slice(0, 500); break;
      case "scale": { const pts = (rule.points || []).map(cleanPoint); if (![2, 3].includes(pts.length) || pts.some(p => !p || !p.color)) return null; out.points = pts; break; }
      case "bar": { if (!isColor(rule.color)) return null; out.color = rule.color.toLowerCase(); out.points = [cleanPoint(rule.points && rule.points[0]) || { type: "min" }, cleanPoint(rule.points && rule.points[1]) || { type: "max" }]; if (rule.gradient === false) out.gradient = false; break; }
      case "icons": {
        if (!ICON_SETS[rule.set]) return null; out.set = rule.set; const n = ICON_SETS[rule.set];
        const dflt = Array.from({ length: n - 1 }, (_, i) => ({ type: "percent", val: Math.round(((i + 1) * 100) / n) }));
        const pts = Array.isArray(rule.points) && rule.points.length === n - 1 ? rule.points.map(cleanPoint) : dflt;
        out.points = pts.every(Boolean) ? pts : dflt; if (rule.reverse === true) out.reverse = true; if (rule.hideValue === true) out.hideValue = true; break;
      }
    }
    if (["cell", "text", "blank", "notBlank", "error", "noError", "top", "bottom", "average", "duplicate", "unique", "formula"].includes(rule.type)) out.style = cleanStyle(rule.style);
    return out;
  }
  const inRange = (g, r, c) => r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2;
  const covers = (rule, r, c) => rule.ranges.some(g => inRange(g, r, c));

  // ---------------------------------------------------------------- numbers and colours
  const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const mixColor = (a, b, f) => { const x = hex(a), y = hex(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * f).toString(16).padStart(2, "0")).join(""); };
  function percentile(sorted, p) { if (!sorted.length) return 0; const k = (sorted.length - 1) * p / 100, lo = Math.floor(k), hi = Math.ceil(k); return sorted[lo] + (sorted[hi] - sorted[lo]) * (k - lo); }
  const isNum = v => typeof v === "number" && Number.isFinite(v);
  const isErr = v => v && typeof v === "object" && typeof v.err === "string";
  const keyOf = v => typeof v === "number" ? "n" + v : typeof v === "boolean" ? "b" + v : "s" + String(v).toLowerCase();
  function compare(a, b) {                                      // numbers before text; text without case
    const ta = isNum(a) ? 0 : 1, tb = isNum(b) ? 0 : 1; if (ta !== tb) return ta - tb;
    if (ta === 0) return a - b; const x = String(a).toLowerCase(), y = String(b).toLowerCase(); return x < y ? -1 : x > y ? 1 : 0;
  }

  // ctx: { eachValue(range, fn(v, r, c)), evalFormula(text, r, c) -> value, shift(text, dr, dc) -> text }
  // Returns resolve(r, c, v) -> { style?, fill?, bar?, icon?, hideValue? } or null
  function makeResolver(rules, ctx) {
    const prepared = new Map();
    const numbers = rule => { const out = []; for (const g of rule.ranges) ctx.eachValue(g, v => { if (isNum(v)) out.push(v); }); return out; };
    const pointValue = (p, nums, sorted) => p.type === "min" ? sorted[0] : p.type === "max" ? sorted[sorted.length - 1] : p.type === "num" ? p.val : p.type === "percent" ? sorted[0] + (sorted[sorted.length - 1] - sorted[0]) * p.val / 100 : percentile(sorted, p.val);
    const boundOf = (rule, v) => { if (typeof v === "string" && v.startsWith("=")) { const r0 = rule.ranges[0]; return ctx.evalFormula(v.slice(1), r0.r1, r0.c1); } if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v); return v; };
    function prep(rule) {
      let p = prepared.get(rule); if (p) return p; p = {};
      if (rule.type === "scale" || rule.type === "bar" || rule.type === "icons") { const nums = numbers(rule).sort((a, b) => a - b); p.sorted = nums; if (nums.length) p.points = rule.points.map(pt => pointValue(pt, nums, nums)); }
      else if (rule.type === "top" || rule.type === "bottom") { const nums = numbers(rule).sort((a, b) => a - b), n = rule.percent ? Math.max(1, Math.ceil(nums.length * rule.n / 100)) : rule.n; p.threshold = nums.length ? (rule.type === "top" ? nums[Math.max(0, nums.length - n)] : nums[Math.min(nums.length - 1, n - 1)]) : null; }
      else if (rule.type === "average") { const nums = numbers(rule); p.avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null; }
      else if (rule.type === "duplicate" || rule.type === "unique") { p.counts = new Map(); for (const g of rule.ranges) ctx.eachValue(g, v => { if (v === null || v === undefined || v === "" || isErr(v)) return; const k = keyOf(v); p.counts.set(k, (p.counts.get(k) || 0) + 1); }); }
      else if (rule.type === "cell") { p.a = boundOf(rule, rule.v1); p.b = rule.v2 === undefined ? undefined : boundOf(rule, rule.v2); }
      prepared.set(rule, p); return p;
    }
    function matches(rule, p, r, c, v) {
      const blank = v === null || v === undefined || v === "";
      switch (rule.type) {
        case "cell": {
          if (blank || isErr(v)) return false; const a = p.a, b = p.b; if (a === null || a === undefined || isErr(a)) return false;
          const k = compare(v, a);
          switch (rule.op) { case "gt": return k > 0; case "lt": return k < 0; case "gte": return k >= 0; case "lte": return k <= 0; case "equal": return k === 0; case "notEqual": return k !== 0;
            case "between": return compare(v, Math.min(a, b)) >= 0 && compare(v, Math.max(a, b)) <= 0; case "notBetween": return compare(v, Math.min(a, b)) < 0 || compare(v, Math.max(a, b)) > 0; }
          return false;
        }
        case "text": { if (blank) return rule.op === "notContains"; const s = (isErr(v) ? v.err : String(v)).toLowerCase(), t = rule.text.toLowerCase(); return rule.op === "contains" ? s.includes(t) : rule.op === "notContains" ? !s.includes(t) : rule.op === "begins" ? s.startsWith(t) : s.endsWith(t); }
        case "blank": return blank; case "notBlank": return !blank; case "error": return isErr(v); case "noError": return !isErr(v);
        case "top": return isNum(v) && p.threshold !== null && v >= p.threshold; case "bottom": return isNum(v) && p.threshold !== null && v <= p.threshold;
        case "average": if (!isNum(v) || p.avg === null) return false; return rule.op === "above" ? v > p.avg : rule.op === "below" ? v < p.avg : rule.op === "aboveEq" ? v >= p.avg : v <= p.avg;
        case "duplicate": return !blank && !isErr(v) && (p.counts.get(keyOf(v)) || 0) > 1;
        case "unique": return !blank && !isErr(v) && (p.counts.get(keyOf(v)) || 0) === 1;
        case "formula": { const r0 = rule.ranges[0], f = ctx.shift(rule.f, r - r0.r1, c - r0.c1), x = ctx.evalFormula(f, r, c); return x === true || (isNum(x) && x !== 0); }
      }
      return false;
    }
    return function resolve(r, c, v) {
      let out = null;
      for (const rule of rules) {
        if (!covers(rule, r, c)) continue;
        const p = prep(rule);
        if (rule.type === "scale") {
          if (out && out.fill) continue; if (!isNum(v) || !p.points) continue;
          const pts = p.points, cols = rule.points.map(x => x.color);
          let color;
          if (cols.length === 2) { const span = pts[1] - pts[0], f = span === 0 ? 0 : Math.max(0, Math.min(1, (v - pts[0]) / span)); color = mixColor(cols[0], cols[1], f); }
          else if (v <= pts[1]) { const span = pts[1] - pts[0], f = span <= 0 ? 1 : Math.max(0, Math.min(1, (v - pts[0]) / span)); color = mixColor(cols[0], cols[1], f); }
          else { const span = pts[2] - pts[1], f = span <= 0 ? 1 : Math.max(0, Math.min(1, (v - pts[1]) / span)); color = mixColor(cols[1], cols[2], f); }
          (out = out || {}).fill = color;
        } else if (rule.type === "bar") {
          if (out && out.bar) continue; if (!isNum(v) || !p.points) continue;
          const lo = p.points[0], hi = p.points[1], f = hi === lo ? 1 : Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
          (out = out || {}).bar = { color: rule.color, frac: 0.1 + 0.8 * f, gradient: rule.gradient !== false };
        } else if (rule.type === "icons") {
          if (out && out.icon) continue; if (!isNum(v) || !p.points) continue;
          let idx = 0; for (const t of p.points) if (v >= t) idx++;
          if (rule.reverse) idx = rule.points.length - idx;
          (out = out || {}).icon = { set: rule.set, index: idx, count: rule.points.length + 1 }; if (rule.hideValue) out.hideValue = true;
        } else if (matches(rule, p, r, c, v)) {
          out = out || {}; const st = out.style || (out.style = {});
          for (const k of STYLE_KEYS) if (rule.style && rule.style[k] !== undefined && st[k] === undefined) st[k] = rule.style[k];
          if (rule.stop) break;
        }
      }
      return out;
    };
  }
  const PRESETS = {
    redFill: { fl: "#ffc7ce", c: "#9c0006" }, yellowFill: { fl: "#ffeb9c", c: "#9c5700" }, greenFill: { fl: "#c6efce", c: "#006100" },
    redText: { c: "#9c0006" }, bold: { b: true }
  };
  const SCALES = {
    "green-yellow-red": ["#63be7b", "#ffeb84", "#f8696b"], "red-yellow-green": ["#f8696b", "#ffeb84", "#63be7b"], "white-green": ["#ffffff", "#63be7b"], "white-red": ["#ffffff", "#f8696b"], "blue-white-red": ["#5a8ac6", "#fcfcff", "#f8696b"]
  };
  return { TYPES, OPS, ICON_SETS, PRESETS, SCALES, clean, covers, makeResolver, mixColor, cleanStyle };
});

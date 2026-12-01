// Statistics, and the "IF" family (SUMIF, COUNTIF, ...) with Excel's criteria.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, parseNumber, compare, RangeVal, Arr, MISSING } = E;
  const define = E.define, S = E.defineScalar;

  // ------------------------------------------------------------------ criteria: 5, ">5", "<>x", "a*", "=", "<>"
  const wildcard = text => new RegExp("^" + text.replace(/~([*?~])|[.+^${}()|[\]\\]|\*|\?/g, (m, lit) => lit ? lit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : m === "*" ? ".*" : m === "?" ? "." : "\\" + m) + "$", "is");
  function criteria(crit) {
    if (typeof crit === "number") return v => (typeof v === "number" && v === crit) || (typeof v === "string" && parseNumber(v) === crit);
    if (typeof crit === "boolean") return v => v === crit;
    if (isErr(crit)) return v => isErr(v) && v.err === crit.err;
    if (crit == null || crit === MISSING) return v => v == null || v === "";
    const m = /^(<=|>=|<>|=|<|>)?([\s\S]*)$/.exec(String(crit)), op = m[1] || "=", rest = m[2];
    if (rest === "") return op === "<>" ? v => v != null && v !== "" : op === "=" ? v => v == null || v === "" : () => false;
    const n = parseNumber(rest);
    if (n !== null) {
      const eq = v => (typeof v === "number" && v === n) || (typeof v === "string" && parseNumber(v) === n);
      switch (op) { case "=": return eq; case "<>": return v => !eq(v);
        case "<": return v => typeof v === "number" && v < n; case ">": return v => typeof v === "number" && v > n;
        case "<=": return v => typeof v === "number" && v <= n; default: return v => typeof v === "number" && v >= n; }
    }
    const up = rest.toUpperCase();
    if (up === "TRUE" || up === "FALSE") { const b = up === "TRUE"; return op === "<>" ? v => v !== b : v => v === b; }
    if (op === "=" || op === "<>") { const re = wildcard(rest); return op === "=" ? v => typeof v === "string" && re.test(v) : v => !(typeof v === "string" && re.test(v)); }
    switch (op) { case "<": return v => typeof v === "string" && compare(v, rest) < 0; case ">": return v => typeof v === "string" && compare(v, rest) > 0;
      case "<=": return v => typeof v === "string" && compare(v, rest) <= 0; default: return v => typeof v === "string" && compare(v, rest) >= 0; }
  }
  E.criteria = criteria;

  // Walk the positions where every (range, criteria) pair matches; onMatch(dr, dc) gets the offset inside the ranges.
  // Only the existing cells of the first range are visited when its criteria can't match an empty cell.
  function eachMatch(pairs, ctx, onMatch) {
    const first = pairs[0].range, h = first.rows, w = first.cols;
    for (const p of pairs) if (!(p.range instanceof RangeVal) || p.range.rows !== h || p.range.cols !== w) return ERR.VALUE;
    const test = (dr, dc) => { for (const p of pairs) { const g = p.range, v = ctx.env.getValue(g.sheet, g.r1 + dr, g.c1 + dc); if (!p.pred(v)) return false; } return true; };
    if (!pairs[0].pred(null)) {
      ctx.env.forEachCell(first.sheet, first.r1, first.c1, first.r2, first.c2, (r, c) => { const dr = r - first.r1, dc = c - first.c1; if (test(dr, dc)) onMatch(dr, dc); });
    } else {
      if (h * w > 4000000) return ERR.VALUE;
      for (let dr = 0; dr < h; dr++) for (let dc = 0; dc < w; dc++) if (test(dr, dc)) onMatch(dr, dc);
    }
    return null;
  }
  const rangeArg = v => v instanceof RangeVal ? v : null;
  const pairsFrom = (a, from, ctx) => {
    const pairs = [];
    for (let i = from; i < a.length; i += 2) { const range = rangeArg(a[i]); if (!range) return null; const c = E.one(a[i + 1], ctx); if (isErr(c)) return c; pairs.push({ range, pred: criteria(c) }); }
    return pairs;
  };
  const valueAt = (target, ctx, dr, dc) => ctx.env.getValue(target.sheet, target.r1 + dr, target.c1 + dc);

  define("COUNTIF", { min: 2, max: 2, fn: (a, ctx) => {
    const range = rangeArg(a[0]); if (!range) return ERR.VALUE;
    const c = E.one(a[1], ctx); if (isErr(c)) return c;
    const pred = criteria(c); let n = 0, filled = 0;
    ctx.env.forEachCell(range.sheet, range.r1, range.c1, range.r2, range.c2, (r, cc, v) => { filled++; if (pred(v)) n++; });
    if (pred(null)) n += range.rows * range.cols - filled;                       // the empty cells count when the criteria match an empty one
    return n;
  } });
  define("COUNTIFS", { min: 2, max: 254, fn: (a, ctx) => {
    if (a.length % 2) return ERR.VALUE; const pairs = pairsFrom(a, 0, ctx); if (!pairs || isErr(pairs)) return pairs || ERR.VALUE;
    let n = 0; const bad = eachMatch(pairs, ctx, () => n++); return bad || n;
  } });
  const sumMatches = (a, ctx, sumIdx, firstPair, wantCount) => {
    const target = rangeArg(a[sumIdx]); if (!target) return { error: ERR.VALUE };
    const pairs = pairsFrom(a, firstPair, ctx); if (!pairs) return { error: ERR.VALUE }; if (isErr(pairs)) return { error: pairs };
    let sum = 0, count = 0, error = null;
    const bad = eachMatch(pairs, ctx, (dr, dc) => { const v = valueAt(target, ctx, dr, dc); if (isErr(v)) { error = error || v; return; } if (typeof v === "number") { sum += v; count++; } });
    return bad ? { error: bad } : error ? { error } : { sum, count };
  };
  define("SUMIF", { min: 2, max: 3, fn: (a, ctx) => {
    const range = rangeArg(a[0]); if (!range) return ERR.VALUE;
    const args = [a[2] === undefined || a[2] === MISSING ? range : a[2], range, a[1]];
    const r = sumMatches(args, ctx, 0, 1); return r.error || r.sum;
  } });
  define("SUMIFS", { min: 3, max: 255, fn: (a, ctx) => { if (a.length % 2 === 0) return ERR.VALUE; const r = sumMatches(a, ctx, 0, 1); return r.error || r.sum; } });
  define("AVERAGEIF", { min: 2, max: 3, fn: (a, ctx) => {
    const range = rangeArg(a[0]); if (!range) return ERR.VALUE;
    const r = sumMatches([a[2] === undefined || a[2] === MISSING ? range : a[2], range, a[1]], ctx, 0, 1); return r.error || (r.count ? r.sum / r.count : ERR.DIV0);
  } });
  define("AVERAGEIFS", { min: 3, max: 255, fn: (a, ctx) => { if (a.length % 2 === 0) return ERR.VALUE; const r = sumMatches(a, ctx, 0, 1); return r.error || (r.count ? r.sum / r.count : ERR.DIV0); } });
  const extreme = (name, pick, empty) => define(name, { min: 3, max: 255, fn: (a, ctx) => {
    if (a.length % 2 === 0) return ERR.VALUE;
    const target = rangeArg(a[0]); if (!target) return ERR.VALUE; const pairs = pairsFrom(a, 1, ctx); if (!pairs) return ERR.VALUE; if (isErr(pairs)) return pairs;
    let best = null, error = null;
    const bad = eachMatch(pairs, ctx, (dr, dc) => { const v = valueAt(target, ctx, dr, dc); if (isErr(v)) { error = error || v; return; } if (typeof v === "number") best = best === null ? v : pick(best, v); });
    return bad || error || (best === null ? empty : best);
  } });
  extreme("MAXIFS", Math.max, 0); extreme("MINIFS", Math.min, 0);

  define("COUNTBLANK", { min: 1, max: 1, fn: (a, ctx) => {
    const range = a[0]; if (!(range instanceof RangeVal)) return range instanceof Arr ? range.data.flat().filter(v => v == null || v === "").length : (range == null || range === "" ? 1 : 0);
    let filled = 0; ctx.env.forEachCell(range.sheet, range.r1, range.c1, range.r2, range.c2, (r, c, v) => { if (v !== "") filled++; });
    return range.rows * range.cols - filled;
  } });

  // ------------------------------------------------------------------ order statistics and spread
  const sorted = (a, ctx) => { const r = E.numbers(a, ctx); return r.error ? r : { nums: r.nums.sort((x, y) => x - y) }; };
  define("MEDIAN", { min: 1, max: 255, fn: (a, ctx) => { const r = sorted(a, ctx); if (r.error) return r.error; const n = r.nums.length; if (!n) return ERR.NUM; return n % 2 ? r.nums[(n - 1) / 2] : (r.nums[n / 2 - 1] + r.nums[n / 2]) / 2; } });
  const mode = { min: 1, max: 255, fn: (a, ctx) => {
    const r = E.numbers(a, ctx); if (r.error) return r.error;
    const count = new Map(); let best = null, bestN = 1;
    for (const n of r.nums) count.set(n, (count.get(n) || 0) + 1);
    for (const n of r.nums) { const c = count.get(n); if (c > bestN) { best = n; bestN = c; } }
    return best === null ? ERR.NA : best;
  } };
  define("MODE", mode); define("MODE.SNGL", mode);
  const nth = (name, pickFrom) => S(name, { min: 2, max: 2, errors: false, fn: () => ERR.VALUE });
  const kth = (name, desc) => define(name, { min: 2, max: 2, fn: (a, ctx) => {
    const r = sorted([a[0]], ctx); if (r.error) return r.error;
    const k = Math.ceil(toNum(E.one(a[1], ctx))); if (isErr(k)) return k;
    if (!(k >= 1 && k <= r.nums.length)) return ERR.NUM;
    return desc ? r.nums[r.nums.length - k] : r.nums[k - 1];
  } });
  kth("LARGE", true); kth("SMALL", false); void nth;
  const rank = { min: 2, max: 3, fn: (a, ctx) => {
    const x = toNum(E.one(a[0], ctx)); if (isErr(x)) return x;
    const r = E.numbers([a[1]], ctx); if (r.error) return r.error;
    const asc = a.length > 2 && a[2] !== MISSING && toNum(E.one(a[2], ctx)) !== 0;
    if (!r.nums.includes(x)) return ERR.NA;
    return 1 + r.nums.filter(n => asc ? n < x : n > x).length;
  } };
  define("RANK", rank); define("RANK.EQ", rank);
  const variance = (name, sample, root) => define(name, { min: 1, max: 255, fn: (a, ctx) => {
    const r = E.numbers(a, ctx); if (r.error) return r.error;
    const n = r.nums.length; if (n < (sample ? 2 : 1)) return ERR.DIV0;
    const mean = r.nums.reduce((s, v) => s + v, 0) / n, ss = r.nums.reduce((s, v) => s + (v - mean) * (v - mean), 0), v = ss / (sample ? n - 1 : n);
    return root ? Math.sqrt(v) : v;
  } });
  variance("VAR", true, false); variance("VAR.S", true, false); variance("VAR.P", false, false); variance("VARP", false, false);
  variance("STDEV", true, true); variance("STDEV.S", true, true); variance("STDEV.P", false, true); variance("STDEVP", false, true);
  const percentile = (sorted, k) => { const pos = k * (sorted.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos); return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo); };
  const pct = { min: 2, max: 2, fn: (a, ctx) => { const r = sorted([a[0]], ctx); if (r.error) return r.error; const k = toNum(E.one(a[1], ctx)); if (isErr(k)) return k; if (!r.nums.length || k < 0 || k > 1) return ERR.NUM; return percentile(r.nums, k); } };
  define("PERCENTILE", pct); define("PERCENTILE.INC", pct);
  const quart = { min: 2, max: 2, fn: (a, ctx) => { const r = sorted([a[0]], ctx); if (r.error) return r.error; const q = Math.trunc(toNum(E.one(a[1], ctx))); if (isErr(q)) return q; if (!r.nums.length || q < 0 || q > 4) return ERR.NUM; return percentile(r.nums, q / 4); } };
  define("QUARTILE", quart); define("QUARTILE.INC", quart);
  define("CORREL", { min: 2, max: 2, fn: (a, ctx) => {
    const A = E.matrix(a[0], ctx), B = E.matrix(a[1], ctx); if (!A || !B) return ERR.VALUE;
    const x = A.flat(), y = B.flat(); if (x.length !== y.length) return ERR.NA;
    const px = [], py = []; for (let i = 0; i < x.length; i++) if (typeof x[i] === "number" && typeof y[i] === "number") { px.push(x[i]); py.push(y[i]); }
    const n = px.length; if (n < 2) return ERR.DIV0;
    const mx = px.reduce((s, v) => s + v, 0) / n, my = py.reduce((s, v) => s + v, 0) / n;
    let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (px[i] - mx) * (py[i] - my); sxx += (px[i] - mx) ** 2; syy += (py[i] - my) ** 2; }
    return sxx === 0 || syy === 0 ? ERR.DIV0 : sxy / Math.sqrt(sxx * syy);
  } });
  void toStr;
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

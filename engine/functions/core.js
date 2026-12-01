// The functions every formula leans on. More families arrive in engine/functions/*.js.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, toBool, RangeVal, Arr, MISSING } = E;
  E.functions = E.functions || {};
  // define("SUM", { min, max, fn(values, ctx), lazy, errors, volatile })
  E.define = (name, def) => { E.functions[name] = def; };
  const define = E.define;

  // Visit every value an argument holds: a block gives its cells (the existing ones for a range), a scalar itself.
  function each(arg, ctx, fn) {
    if (arg instanceof RangeVal) {
      let error = null;
      ctx.env.forEachCell(arg.sheet, arg.r1, arg.c1, arg.r2, arg.c2, (r, c, v) => { if (error == null && fn(v, true) === false) error = false; });
      return;
    }
    if (arg instanceof Arr) { for (const row of arg.data) for (const v of row) fn(v, true); return; }
    fn(arg, false);
  }
  // Numbers for SUM, MIN... : in a block only real numbers count (text and TRUE/FALSE are skipped);
  // an argument typed directly is converted ("3" is 3, TRUE is 1); errors win.
  function numbers(args, ctx) {
    const out = [];
    for (const arg of args) {
      if (arg === MISSING) { out.push(0); continue; }
      let error = null;
      each(arg, ctx, (v, inBlock) => {
        if (error) return;
        if (isErr(v)) { error = v; return; }
        if (inBlock) { if (typeof v === "number") out.push(v); return; }
        if (v == null) return;
        const n = toNum(v);
        if (isErr(n)) { error = n; return; }
        out.push(n);
      });
      if (error) return { error };
    }
    return { nums: out };
  }
  E.numbers = numbers; E.each = each;

  // The total and the count of numbers, for SUM, AVERAGE: big ranges come from the engine's column totals.
  function accumulate(args, ctx) {
    let sum = 0, count = 0;
    for (const arg of args) {
      if (arg instanceof RangeVal && ctx.env.aggregate) {
        const agg = ctx.env.aggregate(arg.sheet, arg.r1, arg.c1, arg.r2, arg.c2);
        if (agg) { if (agg.error) return { error: agg.error }; sum += agg.sum; count += agg.count; continue; }
      }
      const r = numbers([arg], ctx);
      if (r.error) return { error: r.error };
      for (const n of r.nums) { sum += n; count++; }
    }
    return { sum, count };
  }
  E.accumulate = accumulate;

  define("SUM", { min: 1, max: 255, fn: (a, ctx) => { const r = accumulate(a, ctx); return r.error || r.sum; } });
  define("AVERAGE", { min: 1, max: 255, fn: (a, ctx) => { const r = accumulate(a, ctx); if (r.error) return r.error; return r.count ? r.sum / r.count : ERR.DIV0; } });
  define("MIN", { min: 1, max: 255, fn: (a, ctx) => { const r = numbers(a, ctx); if (r.error) return r.error; let m = Infinity; for (const n of r.nums) if (n < m) m = n; return r.nums.length ? m : 0; } });
  define("MAX", { min: 1, max: 255, fn: (a, ctx) => { const r = numbers(a, ctx); if (r.error) return r.error; let m = -Infinity; for (const n of r.nums) if (n > m) m = n; return r.nums.length ? m : 0; } });
  define("COUNT", { min: 1, max: 255, errors: true, fn: (a, ctx) => {
    let n = 0;
    for (const arg of a) each(arg, ctx, (v, inBlock) => { if (typeof v === "number") n++; else if (!inBlock && v !== MISSING && v != null && !isErr(v) && !isNaN(parseFloat(v)) && !isErr(toNum(v))) n++; else if (!inBlock && typeof v === "boolean") n++; });
    return n;
  } });
  define("COUNTA", { min: 1, max: 255, errors: true, fn: (a, ctx) => { let n = 0; for (const arg of a) each(arg, ctx, v => { if (v != null && v !== MISSING) n++; }); return n; } });

  // lazy: IF only evaluates the branch it needs
  define("IF", { min: 2, max: 3, lazy: true, fn: (args, ctx) => {
    const c = args[0](ctx);
    if (isErr(c)) return c;
    const b = toBool(E.finalizeArg(c, ctx));
    if (isErr(b)) return b;
    if (b) { const v = args[1](ctx); return v === MISSING ? 0 : v; }
    if (args.length < 3) return false;
    const v = args[2](ctx); return v === MISSING ? 0 : v;
  } });
  define("IFERROR", { min: 2, max: 2, lazy: true, fn: (args, ctx) => { const v = E.finalizeArg(args[0](ctx), ctx); return isErr(v) ? args[1](ctx) : v; } });
  const truth = (a, ctx, combine, start) => {
    let acc = start, seen = false, error = null;
    for (const arg of a) each(arg, ctx, (v, inBlock) => {
      if (error) return;
      if (isErr(v)) { error = v; return; }
      if (inBlock && (typeof v === "string" || v == null)) return;     // text and blanks inside a range are ignored
      const b = toBool(v); if (isErr(b)) { error = b; return; }
      seen = true; acc = combine(acc, b);
    });
    return error || (seen ? acc : ERR.VALUE);
  };
  define("AND", { min: 1, max: 255, fn: (a, ctx) => truth(a, ctx, (x, y) => x && y, true) });
  define("OR", { min: 1, max: 255, fn: (a, ctx) => truth(a, ctx, (x, y) => x || y, false) });
  define("NOT", { min: 1, max: 1, fn: ([v], ctx) => { const b = toBool(E.finalizeArg(v, ctx)); return isErr(b) ? b : !b; } });

  define("ABS", { min: 1, max: 1, fn: ([v], ctx) => { const n = toNum(E.finalizeArg(v, ctx)); return isErr(n) ? n : Math.abs(n); } });
  define("ROUND", { min: 2, max: 2, fn: ([v, d], ctx) => {
    const x = toNum(E.finalizeArg(v, ctx)), k = toNum(E.finalizeArg(d, ctx));
    if (isErr(x)) return x; if (isErr(k)) return k;
    const f = Math.pow(10, Math.trunc(k)), y = Math.abs(x) * f;
    const r = Math.round(Number((y).toPrecision(15)));          // half away from zero, without 1.005*100 noise
    return Math.sign(x) * r / f;
  } });
  define("LEN", { min: 1, max: 1, fn: ([v], ctx) => { const s = toStr(E.finalizeArg(v, ctx)); return isErr(s) ? s : s.length; } });
  define("CONCAT", { min: 1, max: 255, fn: (a, ctx) => { let out = ""; let error = null; for (const arg of a) each(arg, ctx, v => { if (error) return; const s = toStr(v); if (isErr(s)) error = s; else out += s; }); return error || out; } });

  // A scalar parameter given a range or an array: the cell of the formula's own row/column, or the first value.
  E.finalizeArg = (v, ctx) => v instanceof RangeVal || v instanceof Arr ? E.scalar(v, ctx) : v;
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

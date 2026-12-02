// The functions every formula leans on. More families arrive in engine/functions/*.js.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, toBool, RangeVal, Arr, MISSING } = E;
  E.functions = E.functions || {};
  // define("SUM", { min, max, fn(values, ctx), lazy, errors, volatile })
  E.define = (name, def) => { E.functions[name] = def; };
  const define = E.define;

  // ---------------------------------------------------------------- helpers shared by the families
  const isMulti = v => v instanceof Arr || (v instanceof RangeVal && (v.rows > 1 || v.cols > 1));
  const one = (v, ctx) => v instanceof RangeVal || v instanceof Arr ? E.scalar(v, ctx) : v;
  const num1 = (v, ctx) => { const x = toNum(one(v, ctx)); return x; };
  const str1 = (v, ctx) => toStr(one(v, ctx));
  E.isMulti = isMulti; E.one = one; E.num1 = num1; E.str1 = str1;
  // defineScalar("LEFT", { min, max, fn(scalar, scalar, ...) }): for functions that take single values. Given a
  // range or an array they work on each element (so SUMPRODUCT(ABS(A1:A3)) works), as Excel does.
  E.defineScalar = (name, def) => {
    const { fn, ...rest } = def;
    E.functions[name] = { ...rest, fn: (values, ctx) => {
      // optional parameters left out arrive as undefined, and ctx is always the argument after the last parameter
      const pad = scalars => { while (scalars.length < Math.min(rest.max, 8)) scalars.push(undefined); return scalars; };
      if (!values.some(isMulti)) { const scalars = values.map(v => v === MISSING ? v : one(v, ctx)); for (const v of scalars) if (isErr(v) && !rest.errors) return v; return fn(...pad(scalars), ctx); }
      const mats = values.map(v => isMulti(v) ? E.matrix(v, ctx) : null);
      if (mats.some((m, i) => isMulti(values[i]) && !m)) return ERR.VALUE;
      const rows = Math.max(...mats.map(m => m ? m.length : 1)), cols = Math.max(...mats.map(m => m ? m[0].length : 1)), out = [];
      for (let i = 0; i < rows; i++) {
        const row = [];
        for (let j = 0; j < cols; j++) {
          let bad = null;
          const args = values.map((v, k) => { const m = mats[k]; if (!m) return v === MISSING ? v : one(v, ctx); const ii = m.length === 1 ? 0 : i, jj = m[0].length === 1 ? 0 : j; if (ii >= m.length || jj >= m[0].length) bad = ERR.NA; else return m[ii][jj]; });
          row.push(bad || args.find(isErr) || fn(...pad(args), ctx));
        }
        out.push(row);
      }
      return new Arr(out);
    } };
  };
  // number(s) from an argument that must be one value; null for "left out"
  E.optionalNum = (v, ctx, fallback) => v === undefined || v === MISSING ? fallback : toNum(one(v, ctx));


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
  E.defineScalar("NOT", { min: 1, max: 1, fn: v => { const b = toBool(v); return isErr(b) ? b : !b; } });
  E.defineScalar("ABS", { min: 1, max: 1, fn: v => { const n = toNum(v); return isErr(n) ? n : Math.abs(n); } });
  E.defineScalar("ROUND", { min: 2, max: 2, fn: (v, d) => {
    const x = toNum(v), k = toNum(d);
    if (isErr(x)) return x; if (isErr(k)) return k;
    const f = Math.pow(10, Math.trunc(k)), y = Math.abs(x) * f;
    const r = Math.round(Number((y).toPrecision(15)));          // half away from zero, without 1.005*100 noise
    return Math.sign(x) * r / f;
  } });
  E.defineScalar("LEN", { min: 1, max: 1, fn: v => { const s = toStr(v); return isErr(s) ? s : s.length; } });
  define("CONCAT", { min: 1, max: 255, fn: (a, ctx) => { let out = ""; let error = null; for (const arg of a) each(arg, ctx, v => { if (error) return; const s = toStr(v); if (isErr(s)) error = s; else out += s; }); return error || out; } });

  // A scalar parameter given a range or an array: the cell of the formula's own row/column, or the first value.
  E.finalizeArg = one;
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

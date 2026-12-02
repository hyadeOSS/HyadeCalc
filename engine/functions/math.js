// Math and trigonometry.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, RangeVal, Arr, MISSING } = E;
  const S = E.defineScalar;
  const num = (...xs) => xs.find(isErr) || null;                          // the first error among converted numbers
  const fin = r => Number.isFinite(r) ? r : ERR.NUM;
  // a unary function of one number
  const unary = (name, f, extra) => S(name, { min: 1, max: 1, ...extra, fn: v => { const x = toNum(v); if (isErr(x)) return x; const r = f(x); return typeof r === "number" ? fin(r) : r; } });
  const clean = x => Number(x.toPrecision(15));                           // 2.675*100 = 267.49999999999994 -> 267.5

  unary("SQRT", x => x < 0 ? ERR.NUM : Math.sqrt(x));
  unary("EXP", Math.exp);
  unary("LN", x => x <= 0 ? ERR.NUM : Math.log(x));
  unary("LOG10", x => x <= 0 ? ERR.NUM : Math.log10(x));
  unary("SIGN", Math.sign);
  unary("INT", Math.floor);
  unary("SIN", Math.sin); unary("COS", Math.cos); unary("TAN", Math.tan);
  unary("ASIN", x => Math.abs(x) > 1 ? ERR.NUM : Math.asin(x)); unary("ACOS", x => Math.abs(x) > 1 ? ERR.NUM : Math.acos(x)); unary("ATAN", Math.atan);
  unary("SINH", Math.sinh); unary("COSH", Math.cosh); unary("TANH", Math.tanh);
  unary("DEGREES", x => x * 180 / Math.PI); unary("RADIANS", x => x * Math.PI / 180);
  unary("FACT", x => { x = Math.trunc(x); if (x < 0 || x > 170) return ERR.NUM; let f = 1; for (let i = 2; i <= x; i++) f *= i; return f; });
  unary("EVEN", x => { const a = Math.ceil(Math.abs(x) / 2) * 2; return x < 0 ? -a : a; });
  unary("ODD", x => { let a = Math.ceil(Math.abs(x)); if (a % 2 === 0) a += 1; return x < 0 ? -a : a; });
  E.define("PI", { min: 0, max: 0, fn: () => Math.PI });

  S("ATAN2", { min: 2, max: 2, fn: (x, y) => { x = toNum(x); y = toNum(y); return num(x, y) || (x === 0 && y === 0 ? ERR.DIV0 : Math.atan2(y, x)); } });
  S("POWER", { min: 2, max: 2, fn: (a, b) => { a = toNum(a); b = toNum(b); return num(a, b) || E.scalarOp("^", a, b); } });
  S("MOD", { min: 2, max: 2, fn: (a, b) => { a = toNum(a); b = toNum(b); if (num(a, b)) return num(a, b); if (b === 0) return ERR.DIV0; return fin(a - b * Math.floor(clean(a / b))); } });
  S("QUOTIENT", { min: 2, max: 2, fn: (a, b) => { a = toNum(a); b = toNum(b); if (num(a, b)) return num(a, b); return b === 0 ? ERR.DIV0 : Math.trunc(a / b); } });
  S("LOG", { min: 1, max: 2, fn: (x, b) => { x = toNum(x); b = b === MISSING || b === undefined ? 10 : toNum(b); if (num(x, b)) return num(x, b); return x <= 0 || b <= 0 || b === 1 ? ERR.NUM : fin(Math.log(x) / Math.log(b)); } });

  // ROUND family: digits may be negative (ROUND(1234,-2) = 1200)
  const roundWith = (name, how) => S(name, { min: 2, max: 2, fn: (v, d) => {
    const x = toNum(v), k = toNum(d); if (num(x, k)) return num(x, k);
    const f = Math.pow(10, Math.trunc(k)), y = clean(Math.abs(x) * f);
    return Math.sign(x) * how(y) / f;
  } });
  roundWith("ROUNDUP", Math.ceil); roundWith("ROUNDDOWN", Math.floor);
  S("TRUNC", { min: 1, max: 2, fn: (v, d) => { const x = toNum(v), k = d === MISSING || d === undefined ? 0 : toNum(d); if (num(x, k)) return num(x, k); const f = Math.pow(10, Math.trunc(k)); return Math.trunc(clean(x * f)) / f; } });
  const multiple = (name, how) => S(name, { min: 1, max: 2, fn: (v, sg) => {
    const x = toNum(v); let sig = sg === MISSING || sg === undefined ? (x >= 0 ? 1 : -1) : toNum(sg);
    if (num(x, sig)) return num(x, sig);
    if (sig === 0) return 0;
    if (x > 0 && sig < 0) return ERR.NUM;
    return fin(how(clean(x / sig)) * sig);
  } });
  multiple("CEILING", Math.ceil); multiple("FLOOR", Math.floor);
  S("MROUND", { min: 2, max: 2, fn: (v, m) => { const x = toNum(v), k = toNum(m); if (num(x, k)) return num(x, k); if (k === 0) return 0; if (x * k < 0) return ERR.NUM; return Math.sign(x) * Math.round(clean(Math.abs(x) / Math.abs(k))) * Math.abs(k); } });

  const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  const intsOf = (args, ctx) => { const r = E.numbers(args, ctx); if (r.error) return r; if (r.nums.some(n => n < 0)) return { error: ERR.NUM }; return { nums: r.nums.map(Math.trunc) }; };
  E.define("GCD", { min: 1, max: 255, fn: (a, ctx) => { const r = intsOf(a, ctx); return r.error || r.nums.reduce(gcd, 0); } });
  E.define("LCM", { min: 1, max: 255, fn: (a, ctx) => { const r = intsOf(a, ctx); if (r.error) return r.error; let l = 1; for (const n of r.nums) { if (n === 0) return 0; l = l / gcd(l, n) * n; } return fin(l); } });
  S("COMBIN", { min: 2, max: 2, fn: (n, k) => { n = Math.trunc(toNum(n)); k = Math.trunc(toNum(k)); if (num(n, k)) return num(n, k); if (n < 0 || k < 0 || k > n) return ERR.NUM; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); } });

  E.define("PRODUCT", { min: 1, max: 255, fn: (a, ctx) => { const r = E.numbers(a, ctx); if (r.error) return r.error; if (!r.nums.length) return 0; let p = 1; for (const n of r.nums) p *= n; return fin(p); } });
  E.define("SUMSQ", { min: 1, max: 255, fn: (a, ctx) => { const r = E.numbers(a, ctx); if (r.error) return r.error; let s = 0; for (const n of r.nums) s += n * n; return s; } });
  E.define("SUMPRODUCT", { min: 1, max: 255, fn: (a, ctx) => {
    const mats = a.map(v => E.matrix(v instanceof RangeVal || v instanceof Arr ? v : v === MISSING ? null : v, ctx));
    if (mats.some(m => !m)) return ERR.VALUE;
    const h = mats[0].length, w = mats[0][0].length;
    if (mats.some(m => m.length !== h || m[0].length !== w)) return ERR.VALUE;
    let sum = 0;
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { let p = 1; for (const m of mats) { const v = m[i][j]; if (isErr(v)) return v; p *= typeof v === "number" ? v : 0; } sum += p; }
    return sum;
  } });

  // SUBTOTAL(function, ranges...): 1-11 skip rows hidden by a filter, 101-111 also skip rows hidden by hand
  E.define("SUBTOTAL", { min: 2, max: 255, volatile: true, fn: (a, ctx) => {
    const f0 = E.scalar ? E.scalar(a[0], ctx) : a[0], fnum = toNum(f0); if (isErr(fnum)) return fnum;
    const code = Math.trunc(fnum), base = code % 100, manual = code >= 101;
    if (!(code >= 1 && code <= 11) && !(code >= 101 && code <= 111)) return ERR.VALUE;
    const nums = []; let counta = 0;
    for (const arg of a.slice(1)) {
      if (arg instanceof RangeVal) {
        let bad = null;
        ctx.env.forEachCell(arg.sheet, arg.r1, arg.c1, arg.r2, arg.c2, (r, c, v) => { if (ctx.env.rowHidden && ctx.env.rowHidden(arg.sheet, r, manual)) return; if (isErr(v)) { bad = bad || v; return; } counta++; if (typeof v === "number") nums.push(v); });
        if (bad) return bad;
      } else { const v = E.scalar ? E.scalar(arg, ctx) : arg; if (isErr(v)) return v; if (v !== null && v !== undefined && v !== MISSING) { counta++; const n = typeof v === "number" ? v : null; if (n !== null) nums.push(n); } }
    }
    const sum = nums.reduce((x, y) => x + y, 0), n = nums.length, mean = n ? sum / n : 0, ss = nums.reduce((x, y) => x + (y - mean) * (y - mean), 0);
    switch (base) {
      case 1: return n ? sum / n : ERR.DIV0; case 2: return n; case 3: return counta; case 4: return n ? Math.max(...nums) : 0; case 5: return n ? Math.min(...nums) : 0;
      case 6: return n ? nums.reduce((x, y) => x * y, 1) : 0; case 7: return n > 1 ? Math.sqrt(ss / (n - 1)) : ERR.DIV0; case 8: return n ? Math.sqrt(ss / n) : ERR.DIV0;
      case 9: return sum; case 10: return n > 1 ? ss / (n - 1) : ERR.DIV0; case 11: return n ? ss / n : ERR.DIV0;
    }
    return ERR.VALUE;
  } });

  E.define("RAND", { min: 0, max: 0, volatile: true, fn: (a, ctx) => ctx.env.random() });
  S("RANDBETWEEN", { min: 2, max: 2, volatile: true, fn: (lo, hi, ctx) => { lo = Math.ceil(toNum(lo)); hi = Math.floor(toNum(hi)); if (num(lo, hi)) return num(lo, hi); return lo > hi ? ERR.NUM : lo + Math.floor(ctx.env.random() * (hi - lo + 1)); } });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

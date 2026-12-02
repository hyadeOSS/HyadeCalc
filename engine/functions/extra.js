// Financial, more statistics, matrices, and a few text / date / number-base functions.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, MISSING, RangeVal, Arr } = E;
  const define = E.define, S = E.defineScalar;
  const fin = r => Number.isFinite(r) ? r : ERR.NUM;
  const bad = (...xs) => xs.find(isErr) || null;
  const opt = (v, d) => v === undefined || v === MISSING || v === null ? d : toNum(v);

  // a flat list of the numbers an argument holds (blocks: real numbers only), or { error }
  const flat = (arg, ctx) => { const r = E.numbers([arg], ctx); return r.error ? { error: r.error } : { nums: r.nums }; };
  // the values of a block as rows, or null
  const mat = (v, ctx) => E.matrix(v, ctx);
  const pairs = (a, b, ctx) => {                                   // x/y pairs where both are numbers
    const A = mat(a, ctx), B = mat(b, ctx); if (!A || !B) return { error: ERR.VALUE };
    const xs = [].concat(...A), ys = [].concat(...B); if (xs.length !== ys.length) return { error: ERR.NA };
    const px = [], py = []; for (let i = 0; i < xs.length; i++) { if (isErr(xs[i])) return { error: xs[i] }; if (isErr(ys[i])) return { error: ys[i] }; if (typeof xs[i] === "number" && typeof ys[i] === "number") { px.push(xs[i]); py.push(ys[i]); } }
    return { xs: px, ys: py };
  };

  // ------------------------------------------------------------------ loans and savings
  const pmtOf = (r, n, pv, fv, type) => r === 0 ? -(pv + fv) / n : -(r * (fv + pv * Math.pow(1 + r, n))) / ((1 + r * type) * (Math.pow(1 + r, n) - 1));
  const fvOf = (r, n, pmt, pv, type) => r === 0 ? -(pv + pmt * n) : -(pv * Math.pow(1 + r, n) + pmt * (1 + r * type) * (Math.pow(1 + r, n) - 1) / r);
  const pvOf = (r, n, pmt, fv, type) => r === 0 ? -(fv + pmt * n) : -(fv + pmt * (1 + r * type) * (Math.pow(1 + r, n) - 1) / r) / Math.pow(1 + r, n);
  const ipmtOf = (r, per, n, pv, fv, type) => {
    const pmt = pmtOf(r, n, pv, fv, type);
    if (type === 1) { if (per === 1) return 0; return (fvOf(r, per - 2, pmt, pv, 1) - pmt) * r; }
    return fvOf(r, per - 1, pmt, pv, 0) * r;
  };
  S("PMT", { min: 3, max: 5, fn: (r, n, pv, fv, t) => { r = toNum(r); n = toNum(n); pv = toNum(pv); fv = opt(fv, 0); t = opt(t, 0); const e = bad(r, n, pv, fv, t); if (e) return e; return n === 0 ? ERR.NUM : fin(pmtOf(r, n, pv, fv, t ? 1 : 0)); } });
  S("FV", { min: 3, max: 5, fn: (r, n, pmt, pv, t) => { r = toNum(r); n = toNum(n); pmt = toNum(pmt); pv = opt(pv, 0); t = opt(t, 0); const e = bad(r, n, pmt, pv, t); return e || fin(fvOf(r, n, pmt, pv, t ? 1 : 0)); } });
  S("PV", { min: 3, max: 5, fn: (r, n, pmt, fv, t) => { r = toNum(r); n = toNum(n); pmt = toNum(pmt); fv = opt(fv, 0); t = opt(t, 0); const e = bad(r, n, pmt, fv, t); return e || fin(pvOf(r, n, pmt, fv, t ? 1 : 0)); } });
  S("NPER", { min: 3, max: 5, fn: (r, pmt, pv, fv, t) => {
    r = toNum(r); pmt = toNum(pmt); pv = toNum(pv); fv = opt(fv, 0); t = opt(t, 0) ? 1 : 0; const e = bad(r, pmt, pv, fv, t); if (e) return e;
    if (r === 0) return pmt === 0 ? ERR.NUM : fin(-(pv + fv) / pmt);
    const a = pmt * (1 + r * t) - fv * r, b = pmt * (1 + r * t) + pv * r; if (a / b <= 0) return ERR.NUM; return fin(Math.log(a / b) / Math.log(1 + r));
  } });
  S("RATE", { min: 3, max: 6, fn: (n, pmt, pv, fv, t, guess) => {
    n = toNum(n); pmt = toNum(pmt); pv = toNum(pv); fv = opt(fv, 0); t = opt(t, 0) ? 1 : 0; let r = opt(guess, 0.1); const e = bad(n, pmt, pv, fv, r); if (e) return e;
    const f = x => x === 0 ? pv + pmt * n + fv : pv * Math.pow(1 + x, n) + pmt * (1 + x * t) * (Math.pow(1 + x, n) - 1) / x + fv;
    for (let i = 0; i < 100; i++) { const y = f(r), h = 1e-7, d = (f(r + h) - y) / h; if (!Number.isFinite(d) || d === 0) return ERR.NUM; const next = r - y / d; if (Math.abs(next - r) < 1e-12) return fin(next); r = next; }
    return ERR.NUM;
  } });
  S("IPMT", { min: 4, max: 6, fn: (r, per, n, pv, fv, t) => { r = toNum(r); per = toNum(per); n = toNum(n); pv = toNum(pv); fv = opt(fv, 0); t = opt(t, 0) ? 1 : 0; const e = bad(r, per, n, pv, fv); if (e) return e; if (per < 1 || per > n) return ERR.NUM; return fin(ipmtOf(r, per, n, pv, fv, t)); } });
  S("PPMT", { min: 4, max: 6, fn: (r, per, n, pv, fv, t) => { r = toNum(r); per = toNum(per); n = toNum(n); pv = toNum(pv); fv = opt(fv, 0); t = opt(t, 0) ? 1 : 0; const e = bad(r, per, n, pv, fv); if (e) return e; if (per < 1 || per > n) return ERR.NUM; return fin(pmtOf(r, n, pv, fv, t) - ipmtOf(r, per, n, pv, fv, t)); } });
  const cum = (name, f) => S(name, { min: 6, max: 6, fn: (r, n, pv, a, b, t) => { r = toNum(r); n = toNum(n); pv = toNum(pv); a = toNum(a); b = toNum(b); t = toNum(t); const e = bad(r, n, pv, a, b, t); if (e) return e; if (r <= 0 || n <= 0 || pv <= 0 || a < 1 || b < a || b > n || (t !== 0 && t !== 1)) return ERR.NUM; let s = 0; for (let p = Math.ceil(a); p <= Math.floor(b); p++) s += f(r, p, n, pv, t); return fin(s); } });
  cum("CUMIPMT", (r, p, n, pv, t) => ipmtOf(r, p, n, pv, 0, t)); cum("CUMPRINC", (r, p, n, pv, t) => pmtOf(r, n, pv, 0, t) - ipmtOf(r, p, n, pv, 0, t));
  S("EFFECT", { min: 2, max: 2, fn: (nom, m) => { nom = toNum(nom); m = Math.trunc(toNum(m)); const e = bad(nom, m); if (e) return e; return nom <= 0 || m < 1 ? ERR.NUM : Math.pow(1 + nom / m, m) - 1; } });
  S("NOMINAL", { min: 2, max: 2, fn: (eff, m) => { eff = toNum(eff); m = Math.trunc(toNum(m)); const e = bad(eff, m); if (e) return e; return eff <= 0 || m < 1 ? ERR.NUM : m * (Math.pow(1 + eff, 1 / m) - 1); } });
  S("SLN", { min: 3, max: 3, fn: (c, s, l) => { c = toNum(c); s = toNum(s); l = toNum(l); const e = bad(c, s, l); return e || (l === 0 ? ERR.DIV0 : (c - s) / l); } });
  S("DDB", { min: 4, max: 5, fn: (cost, salvage, life, period, factor) => {
    cost = toNum(cost); salvage = toNum(salvage); life = toNum(life); period = toNum(period); factor = opt(factor, 2); const e = bad(cost, salvage, life, period, factor); if (e) return e;
    if (cost < 0 || salvage < 0 || life <= 0 || period < 1 || period > life || factor <= 0) return ERR.NUM;
    let book = cost, dep = 0; for (let p = 1; p <= Math.ceil(period); p++) { dep = Math.min(book * factor / life, Math.max(0, book - salvage)); book -= dep; } return dep;
  } });
  S("DB", { min: 4, max: 5, fn: (cost, salvage, life, period, month) => {
    cost = toNum(cost); salvage = toNum(salvage); life = toNum(life); period = toNum(period); month = opt(month, 12); const e = bad(cost, salvage, life, period, month); if (e) return e;
    if (cost < 0 || salvage < 0 || life <= 0 || period < 1 || month < 1 || month > 12 || period > life + (month < 12 ? 1 : 0)) return ERR.NUM;
    const rate = Math.round((1 - Math.pow(salvage / cost, 1 / life)) * 1000) / 1000; let total = 0, dep = 0;
    for (let p = 1; p <= Math.ceil(period); p++) { dep = p === 1 ? cost * rate * month / 12 : p === Math.floor(life) + 1 ? (cost - total) * rate * (12 - month) / 12 : (cost - total) * rate; total += dep; } return dep;
  } });
  // cash-flow functions
  define("NPV", { min: 2, max: 255, fn: (a, ctx) => { const r = toNum(E.one(a[0], ctx)); if (isErr(r)) return r; const nums = []; for (const v of a.slice(1)) { const f = flat(v, ctx); if (f.error) return f.error; nums.push(...f.nums); } return fin(nums.reduce((s2, v, i) => s2 + v / Math.pow(1 + r, i + 1), 0)); } });
  const irrOf = (vals, guess) => {
    const f = r => vals.reduce((s, v, i) => s + v / Math.pow(1 + r, i), 0), d = r => vals.reduce((s, v, i) => s - i * v / Math.pow(1 + r, i + 1), 0);
    let r = guess; for (let i = 0; i < 100; i++) { const y = f(r), dy = d(r); if (!Number.isFinite(y) || !Number.isFinite(dy) || dy === 0) break; const next = r - y / dy; if (next <= -1) break; if (Math.abs(next - r) < 1e-12) return next; r = next; }
    let lo = -0.999999, hi = 10, flo = f(lo), fhi = f(hi); if (flo * fhi > 0) return null;
    for (let i = 0; i < 300; i++) { const mid = (lo + hi) / 2, fm = f(mid); if (Math.abs(fm) < 1e-10) return mid; if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } } return (lo + hi) / 2;
  };
  define("IRR", { min: 1, max: 2, fn: ([v, g], ctx) => { const f = flat(v, ctx); if (f.error) return f.error; if (!f.nums.some(x => x > 0) || !f.nums.some(x => x < 0)) return ERR.NUM; const r = irrOf(f.nums, opt(g === undefined ? undefined : E.one(g, ctx), 0.1)); return r === null ? ERR.NUM : fin(r); } });
  const dated = (vals, dates, ctx) => { const A = mat(vals, ctx), B = mat(dates, ctx); if (!A || !B) return { error: ERR.VALUE }; const v = [].concat(...A), d = [].concat(...B); if (v.length !== d.length) return { error: ERR.NUM }; for (const x of v.concat(d)) { if (isErr(x)) return { error: x }; if (typeof x !== "number") return { error: ERR.VALUE }; } if (d.some(x => x < d[0])) return { error: ERR.NUM }; return { v, d }; };
  define("XNPV", { min: 3, max: 3, fn: ([r, vals, dates], ctx) => { r = toNum(E.one(r, ctx)); if (isErr(r)) return r; const x = dated(vals, dates, ctx); if (x.error) return x.error; if (r <= -1) return ERR.NUM; return fin(x.v.reduce((s, v, i) => s + v / Math.pow(1 + r, (x.d[i] - x.d[0]) / 365), 0)); } });
  define("XIRR", { min: 2, max: 3, fn: ([vals, dates, g], ctx) => {
    const x = dated(vals, dates, ctx); if (x.error) return x.error; if (!x.v.some(a => a > 0) || !x.v.some(a => a < 0)) return ERR.NUM;
    const f = r => x.v.reduce((s, v, i) => s + v / Math.pow(1 + r, (x.d[i] - x.d[0]) / 365), 0);
    let r = opt(g === undefined ? undefined : E.one(g, ctx), 0.1);
    for (let i = 0; i < 200; i++) { const y = f(r), h = 1e-7, dy = (f(r + h) - y) / h; if (!Number.isFinite(dy) || dy === 0) break; const next = r - y / dy; if (next <= -1) break; if (Math.abs(next - r) < 1e-12) return fin(next); r = next; }
    let lo = -0.9999, hi = 10, flo = f(lo); for (let i = 0; i < 300; i++) { const mid = (lo + hi) / 2, fm = f(mid); if (Math.abs(fm) < 1e-9) return mid; if (flo * fm < 0) hi = mid; else { lo = mid; flo = fm; } } return ERR.NUM;
  } });

  // ------------------------------------------------------------------ regression and distributions
  const linreg = (xs, ys) => { const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } return { n, mx, my, sxy, sxx, syy }; };
  const reg = (name, f) => define(name, { min: 2, max: 2, fn: ([ys, xs], ctx) => { const p = pairs(xs, ys, ctx); if (p.error) return p.error; if (p.xs.length < 2) return ERR.DIV0; const L = linreg(p.xs, p.ys); if (L.sxx === 0) return ERR.DIV0; return fin(f(L)); } });
  reg("SLOPE", L => L.sxy / L.sxx); reg("INTERCEPT", L => L.my - (L.sxy / L.sxx) * L.mx); reg("RSQ", L => L.syy === 0 ? NaN : (L.sxy * L.sxy) / (L.sxx * L.syy));
  reg("STEYX", L => L.n < 3 ? NaN : Math.sqrt((L.syy - L.sxy * L.sxy / L.sxx) / (L.n - 2)));
  const forecast = ([x, ys, xs], ctx) => { x = toNum(E.one(x, ctx)); if (isErr(x)) return x; const p = pairs(xs, ys, ctx); if (p.error) return p.error; if (p.xs.length < 2) return ERR.DIV0; const L = linreg(p.xs, p.ys); if (L.sxx === 0) return ERR.DIV0; return fin(L.my + (L.sxy / L.sxx) * (x - L.mx)); };
  define("FORECAST", { min: 3, max: 3, fn: forecast }); define("FORECAST.LINEAR", { min: 3, max: 3, fn: forecast });
  const cov = (name, sample) => define(name, { min: 2, max: 2, fn: ([a, b], ctx) => { const p = pairs(a, b, ctx); if (p.error) return p.error; const n = p.xs.length; if (n < (sample ? 2 : 1)) return ERR.DIV0; const L = linreg(p.xs, p.ys); return L.sxy / (sample ? n - 1 : n); } });
  cov("COVARIANCE.S", true); cov("COVARIANCE.P", false); cov("COVAR", false);
  const sumOf = (name, f) => define(name, { min: 2, max: 2, fn: ([a, b], ctx) => { const p = pairs(a, b, ctx); if (p.error) return p.error; let s = 0; for (let i = 0; i < p.xs.length; i++) s += f(p.xs[i], p.ys[i]); return s; } });
  sumOf("SUMX2MY2", (x, y) => x * x - y * y); sumOf("SUMX2PY2", (x, y) => x * x + y * y); sumOf("SUMXMY2", (x, y) => (x - y) ** 2);
  const one = (name, f) => define(name, { min: 1, max: 255, fn: (a, ctx) => { const r = E.numbers(a, ctx); if (r.error) return r.error; return r.nums.length ? fin(f(r.nums)) : ERR.NUM; } });
  one("GEOMEAN", n => n.some(x => x <= 0) ? NaN : Math.exp(n.reduce((s, x) => s + Math.log(x), 0) / n.length));
  one("HARMEAN", n => n.some(x => x <= 0) ? NaN : n.length / n.reduce((s, x) => s + 1 / x, 0));
  one("AVEDEV", n => { const m = n.reduce((a, b) => a + b, 0) / n.length; return n.reduce((s, x) => s + Math.abs(x - m), 0) / n.length; });
  one("DEVSQ", n => { const m = n.reduce((a, b) => a + b, 0) / n.length; return n.reduce((s, x) => s + (x - m) ** 2, 0) / 1; });
  one("SKEW", n => { if (n.length < 3) return NaN; const m = n.reduce((a, b) => a + b, 0) / n.length, sd = Math.sqrt(n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - 1)); if (sd === 0) return NaN; const k = n.length / ((n.length - 1) * (n.length - 2)); return k * n.reduce((s, x) => s + ((x - m) / sd) ** 3, 0); });
  // the standard normal distribution, to double precision (West 2005, after Hart 1968)
  function cnd(x) {
    const X = Math.abs(x); let cn;
    if (X > 37) cn = 0;
    else {
      const e = Math.exp(-X * X / 2);
      if (X < 7.07106781186547) {
        let b = 0.0352624965998911 * X + 0.700383064443688; b = b * X + 6.37396220353165; b = b * X + 33.912866078383; b = b * X + 112.079291497871; b = b * X + 221.213596169931; b = b * X + 220.206867912376;
        let d = 0.0883883476483184 * X + 1.75566716318264; d = d * X + 16.064177579207; d = d * X + 86.7807322029461; d = d * X + 296.564248779674; d = d * X + 637.333633378831; d = d * X + 793.826512519948; d = d * X + 440.413735824752;
        cn = e * b / d;
      } else { let b = X + 0.65; b = X + 4 / b; b = X + 3 / b; b = X + 2 / b; b = X + 1 / b; cn = e / b / 2.506628274631; }
    }
    return x > 0 ? 1 - cn : cn;
  }
  function inv(p) {                                                  // Acklam's approximation, refined once
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00], b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01],
      c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00], d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    let x; const lo = 0.02425;
    if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p <= 1 - lo) { const q = p - 0.5, r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    else { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    for (let i = 0; i < 2; i++) { const e = cnd(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2); x = x - u / (1 + x * u / 2); }
    return x;
  }
  E.normCdf = cnd; E.normInv = inv;
  S("NORM.S.DIST", { min: 1, max: 2, fn: (z, cumulative) => { z = toNum(z); const c = cumulative === undefined || cumulative === MISSING ? true : E.toBool(cumulative); if (isErr(z)) return z; return c ? cnd(z) : Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI); } });
  S("NORMSDIST", { min: 1, max: 1, fn: z => { z = toNum(z); return isErr(z) ? z : cnd(z); } });
  S("NORM.DIST", { min: 4, max: 4, fn: (x, m, sd, cumulative) => { x = toNum(x); m = toNum(m); sd = toNum(sd); const e = bad(x, m, sd); if (e) return e; if (sd <= 0) return ERR.NUM; const z = (x - m) / sd; return E.toBool(cumulative) ? cnd(z) : Math.exp(-z * z / 2) / (sd * Math.sqrt(2 * Math.PI)); } });
  S("NORMDIST", { min: 4, max: 4, fn: (x, m, sd, cumulative) => E.functions["NORM.DIST"].fn([x, m, sd, cumulative], {}) });
  S("NORM.S.INV", { min: 1, max: 1, fn: p => { p = toNum(p); if (isErr(p)) return p; return p <= 0 || p >= 1 ? ERR.NUM : inv(p); } });
  S("NORMSINV", { min: 1, max: 1, fn: p => { p = toNum(p); if (isErr(p)) return p; return p <= 0 || p >= 1 ? ERR.NUM : inv(p); } });
  S("NORM.INV", { min: 3, max: 3, fn: (p, m, sd) => { p = toNum(p); m = toNum(m); sd = toNum(sd); const e = bad(p, m, sd); if (e) return e; return p <= 0 || p >= 1 || sd <= 0 ? ERR.NUM : m + sd * inv(p); } });
  S("CONFIDENCE.NORM", { min: 3, max: 3, fn: (alpha, sd, n) => { alpha = toNum(alpha); sd = toNum(sd); n = Math.trunc(toNum(n)); const e = bad(alpha, sd, n); if (e) return e; return alpha <= 0 || alpha >= 1 || sd <= 0 || n < 1 ? ERR.NUM : -inv(alpha / 2) * sd / Math.sqrt(n); } });
  define("PERCENTRANK", { min: 2, max: 3, fn: ([arr, x, sig], ctx) => {
    const f = flat(arr, ctx); if (f.error) return f.error; x = toNum(E.one(x, ctx)); if (isErr(x)) return x; const n = f.nums.slice().sort((a, b) => a - b), digits = opt(sig === undefined ? undefined : E.one(sig, ctx), 3);
    if (!n.length || x < n[0] || x > n[n.length - 1]) return ERR.NA; if (n.length === 1) return 1;
    let i = 0; while (i < n.length - 1 && n[i + 1] <= x) i++; let rank = i / (n.length - 1);
    if (n[i] !== x) rank = (i + (x - n[i]) / (n[i + 1] - n[i])) / (n.length - 1);
    const p = Math.pow(10, digits); return Math.floor(rank * p) / p;
  } });
  E.functions["PERCENTRANK.INC"] = E.functions.PERCENTRANK;
  define("FREQUENCY", { min: 2, max: 2, fn: ([data, bins], ctx) => {
    const d = flat(data, ctx), b = flat(bins, ctx); if (d.error) return d.error; if (b.error) return b.error;
    const edges = b.nums.slice().sort((x, y) => x - y), counts = new Array(edges.length + 1).fill(0);
    for (const v of d.nums) { let k = 0; while (k < edges.length && v > edges[k]) k++; counts[k]++; } return new Arr(counts.map(c => [c]));
  } });

  // ------------------------------------------------------------------ matrices
  const numMat = (v, ctx) => { const m = mat(v, ctx); if (!m) return null; for (const r of m) for (const x of r) if (isErr(x)) return x; return m.map(r => r.map(x => typeof x === "number" ? x : (x === null ? 0 : NaN))); };
  define("MMULT", { min: 2, max: 2, fn: ([a, b], ctx) => { const A = numMat(a, ctx), B = numMat(b, ctx); if (isErr(A)) return A; if (isErr(B)) return B; if (!A || !B || A[0].length !== B.length) return ERR.VALUE; if (A.some(r => r.some(Number.isNaN)) || B.some(r => r.some(Number.isNaN))) return ERR.VALUE; return new Arr(A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)))); } });
  function lu(M) {                                                   // determinant and inverse by Gauss-Jordan
    const n = M.length, a = M.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => i === j ? 1 : 0))); let det = 1;
    for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r; if (Math.abs(a[p][c]) < 1e-14) return { det: 0, inv: null }; if (p !== c) { [a[p], a[c]] = [a[c], a[p]]; det = -det; } det *= a[c][c]; const d = a[c][c]; for (let j = 0; j < 2 * n; j++) a[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = a[r][c]; if (f) for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j]; } }
    return { det, inv: a.map(r => r.slice(n)) };
  }
  define("MDETERM", { min: 1, max: 1, fn: ([a], ctx) => { const A = numMat(a, ctx); if (isErr(A)) return A; if (!A || A.length !== A[0].length || A.some(r => r.some(Number.isNaN))) return ERR.VALUE; return fin(lu(A).det); } });
  define("MINVERSE", { min: 1, max: 1, fn: ([a], ctx) => { const A = numMat(a, ctx); if (isErr(A)) return A; if (!A || A.length !== A[0].length || A.some(r => r.some(Number.isNaN))) return ERR.VALUE; const r = lu(A); return r.inv ? new Arr(r.inv) : ERR.NUM; } });

  // ------------------------------------------------------------------ text, numbers in other bases
  const dflt = (v, d) => v === undefined || v === MISSING ? d : v;
  S("UNICODE", { min: 1, max: 1, fn: t => { t = toStr(t); return t === "" ? ERR.VALUE : t.codePointAt(0); } });
  S("UNICHAR", { min: 1, max: 1, fn: n => { n = Math.trunc(toNum(n)); if (isErr(n)) return n; return n < 1 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) ? ERR.VALUE : String.fromCodePoint(n); } });
  S("NUMBERVALUE", { min: 1, max: 3, fn: (t, dec, grp) => { t = toStr(t); dec = dflt(dec, "."); grp = dflt(grp, ","); let s = t.replace(/\s/g, ""); if (grp) s = s.split(String(grp)).join(""); if (dec !== ".") s = s.split(String(dec)).join("."); let pct = 0; while (s.endsWith("%")) { s = s.slice(0, -1); pct++; } if (s === "") return 0; if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return ERR.VALUE; return Number(s) / Math.pow(100, pct); } });
  const group = (n, dec, commas) => { const neg = n < 0, a = Math.abs(n), d = Math.max(0, Math.min(30, dec)), s = dec < 0 ? String(Math.round(a / Math.pow(10, -dec)) * Math.pow(10, -dec)) : (Math.round(a * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); const [i, f] = s.split("."); return { neg, text: (commas ? i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : i) + (f ? "." + f : "") }; };
  S("FIXED", { min: 1, max: 3, fn: (n, dec, noCommas) => { n = toNum(n); dec = opt(dec, 2); if (bad(n, dec)) return bad(n, dec); const g = group(n, dec, !(noCommas !== undefined && noCommas !== MISSING && E.toBool(noCommas))); return (g.neg && Number(g.text.replace(/,/g, "")) !== 0 ? "-" : "") + g.text; } });
  S("DOLLAR", { min: 1, max: 2, fn: (n, dec) => { n = toNum(n); dec = opt(dec, 2); if (bad(n, dec)) return bad(n, dec); const g = group(n, dec, true); return g.neg && Number(g.text.replace(/,/g, "")) !== 0 ? "($" + g.text + ")" : "$" + g.text; } });
  const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  S("ROMAN", { min: 1, max: 2, fn: n => { n = Math.trunc(toNum(n)); if (isErr(n)) return n; if (n < 0 || n > 3999) return ERR.VALUE; if (n === 0) return ""; let s = ""; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return s; } });
  S("ARABIC", { min: 1, max: 1, fn: t => { t = toStr(t).trim().toUpperCase(); if (t === "") return 0; let neg = false; if (t[0] === "-") { neg = true; t = t.slice(1); } if (!/^[MDCLXVI]+$/.test(t)) return ERR.VALUE; const val = { M: 1000, D: 500, C: 100, L: 50, X: 10, V: 5, I: 1 }; let s = 0; for (let i = 0; i < t.length; i++) { const a = val[t[i]], b = val[t[i + 1]] || 0; s += a < b ? -a : a; } return neg ? -s : s; } });
  S("BASE", { min: 2, max: 3, fn: (n, radix, minLen) => { n = Math.trunc(toNum(n)); radix = Math.trunc(toNum(radix)); minLen = Math.trunc(opt(minLen, 0)); const e = bad(n, radix, minLen); if (e) return e; if (n < 0 || radix < 2 || radix > 36 || minLen < 0 || minLen > 255) return ERR.NUM; return n.toString(radix).toUpperCase().padStart(minLen, "0"); } });
  S("DECIMAL", { min: 2, max: 2, fn: (t, radix) => { t = toStr(t).trim(); radix = Math.trunc(toNum(radix)); if (isErr(radix)) return radix; if (radix < 2 || radix > 36) return ERR.NUM; const digits = "0123456789abcdefghijklmnopqrstuvwxyz".slice(0, radix); if (t === "") return 0; let n = 0; for (const ch of t.toLowerCase()) { const k = digits.indexOf(ch); if (k < 0) return ERR.NUM; n = n * radix + k; } return n; } });
  const toBase = (name, radix, bits) => S(name, { min: 1, max: 2, fn: (n, places) => {
    n = Math.trunc(toNum(n)); places = places === undefined || places === MISSING ? null : Math.trunc(toNum(places)); const e = bad(n, places); if (e) return e;
    const lim = Math.pow(2, bits - 1); if (n < -lim || n >= lim) return ERR.NUM;
    let s = (n < 0 ? n + Math.pow(2, bits) : n).toString(radix).toUpperCase();
    if (places !== null) { if (places < 1 || places > 10 || (n >= 0 && s.length > places)) return ERR.NUM; if (n >= 0) s = s.padStart(places, "0"); }
    return s;
  } });
  toBase("DEC2BIN", 2, 10); toBase("DEC2OCT", 8, 30); toBase("DEC2HEX", 16, 40);
  const fromBase = (name, radix, bits) => S(name, { min: 1, max: 1, fn: t => {
    t = (typeof t === "number" ? String(t) : toStr(t)).trim(); if (isErr(t)) return t; if (t.length > (bits === 10 ? 10 : bits === 30 ? 10 : 10) || t === "") return t === "" ? 0 : ERR.NUM;
    const digits = "0123456789abcdef".slice(0, radix); let n = 0; for (const ch of t.toLowerCase()) { const k = digits.indexOf(ch); if (k < 0) return ERR.NUM; n = n * radix + k; }
    return n >= Math.pow(2, bits - 1) ? n - Math.pow(2, bits) : n;
  } });
  fromBase("BIN2DEC", 2, 10); fromBase("OCT2DEC", 8, 30); fromBase("HEX2DEC", 16, 40);
  // TEXTSPLIT / TEXTBEFORE / TEXTAFTER
  const delims = (v, ctx) => { if (v === undefined || v === MISSING) return []; const m = v instanceof RangeVal || v instanceof Arr ? [].concat(...mat(v, ctx)) : [v]; return m.map(x => toStr(x)).filter(x => x !== ""); };
  const splitBy = (text, ds, ci) => { if (!ds.length) return [text]; const re = new RegExp(ds.map(d => d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), ci ? "gi" : "g"); return text.split(re); };
  define("TEXTSPLIT", { min: 2, max: 6, fn: ([text, colD, rowD, ignore, mode, pad], ctx) => {
    text = toStr(E.one(text, ctx)); if (isErr(text)) return text;
    const cd = delims(colD, ctx), rd = delims(rowD, ctx), ign = ignore !== undefined && ignore !== MISSING && E.toBool(E.one(ignore, ctx)), ci = mode !== undefined && mode !== MISSING && toNum(E.one(mode, ctx)) === 1;
    if (!cd.length && !rd.length) return ERR.VALUE;
    let rows = rd.length ? splitBy(text, rd, ci) : [text]; rows = rows.map(r => splitBy(r, cd, ci)); if (ign) { rows = rows.map(r => r.filter(x => x !== "")).filter(r => r.length); if (!rows.length) rows = [[""]]; }
    const w = Math.max(...rows.map(r => r.length)), fill = pad === undefined || pad === MISSING ? ERR.NA : E.one(pad, ctx);
    return rows.length === 1 && w === 1 ? rows[0][0] : new Arr(rows.map(r => Array.from({ length: w }, (_, i) => i < r.length ? r[i] : fill)));
  } });
  const around = (after) => ([text, delim, inst, mode, matchEnd, notFound], ctx) => {
    text = toStr(E.one(text, ctx)); const ds = delims(delim, ctx); if (isErr(text)) return text; const k = inst === undefined || inst === MISSING ? 1 : Math.trunc(toNum(E.one(inst, ctx))), ci = mode !== undefined && mode !== MISSING && toNum(E.one(mode, ctx)) === 1, end = matchEnd !== undefined && matchEnd !== MISSING && toNum(E.one(matchEnd, ctx)) === 1;
    if (isErr(k) || k === 0 || Math.abs(k) > text.length + 1 || !ds.length) return ds.length ? ERR.VALUE : (after ? text : "");
    const hay = ci ? text.toLowerCase() : text, d = ci ? ds[0].toLowerCase() : ds[0], hits = [];
    for (let i = 0; i <= hay.length - d.length;) { const j = hay.indexOf(d, i); if (j < 0) break; hits.push(j); i = j + d.length; }
    const miss = notFound === undefined || notFound === MISSING ? ERR.NA : E.one(notFound, ctx);
    let at = k > 0 ? hits[k - 1] : hits[hits.length + k];
    if (at === undefined) { if (end && Math.abs(k) === hits.length + 1) at = k > 0 ? text.length : -1; else return miss; }
    if (at === -1) return after ? text : "";
    return after ? text.slice(at + (at === text.length && end ? 0 : d.length)) : text.slice(0, at);
  };
  define("TEXTBEFORE", { min: 2, max: 6, fn: around(false) }); define("TEXTAFTER", { min: 2, max: 6, fn: around(true) });

  // ------------------------------------------------------------------ dates
  const serial = v => { v = toNum(v); return isErr(v) ? v : Math.floor(v); };
  const wk = d => { const dt = E.dateOf(d), js = new Date(Date.UTC(dt.y, dt.m - 1, dt.d)); return js.getUTCDay(); };   // 0 = Sunday
  const holidaySet = (h, ctx) => { const s = new Set(); if (h === undefined || h === MISSING) return s; const m = h instanceof RangeVal || h instanceof Arr ? [].concat(...mat(h, ctx)) : [h]; for (const x of m) { if (isErr(x)) return x; if (typeof x === "number") s.add(Math.floor(x)); } return s; };
  const weekendMask = w => {                                         // true = a day off, index 0 = Sunday
    if (w === undefined || w === MISSING) return [true, false, false, false, false, false, true];
    if (typeof w === "string" && /^[01]{7}$/.test(w)) { const m = Array(7).fill(false); for (let i = 0; i < 7; i++) m[(i + 1) % 7] = w[i] === "1"; return m; }
    const n = toNum(w); if (isErr(n)) return null; const m = Array(7).fill(false);
    if (n >= 1 && n <= 7) { const a = (n % 7) , b = (n % 7) === 0 ? 6 : 0; void b; const pair = [[6, 0], [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]][n - 1]; m[pair[0]] = m[pair[1]] = true; return m; }
    if (n >= 11 && n <= 17) { m[(n - 11 + 1) % 7] = true; return m; }
    return null;
  };
  define("NETWORKDAYS.INTL", { min: 2, max: 4, fn: ([a, b, w, h], ctx) => {
    a = serial(E.one(a, ctx)); b = serial(E.one(b, ctx)); const e = bad(a, b); if (e) return e; const mask = weekendMask(w === undefined || w === MISSING ? w : E.one(w, ctx)); if (!mask) return ERR.NUM; const hol = holidaySet(h, ctx); if (isErr(hol)) return hol;
    const sign = b >= a ? 1 : -1, lo = Math.min(a, b), hi = Math.max(a, b); let n = 0; for (let d = lo; d <= hi; d++) if (!mask[wk(d)] && !hol.has(d)) n++; return sign * n;
  } });
  define("WORKDAY", { min: 2, max: 3, fn: ([a, n, h], ctx) => {
    a = serial(E.one(a, ctx)); n = Math.trunc(toNum(E.one(n, ctx))); const e = bad(a, n); if (e) return e; const hol = holidaySet(h, ctx); if (isErr(hol)) return hol, hol;
    const step = n >= 0 ? 1 : -1; let d = a, left = Math.abs(n); while (left > 0) { d += step; const w = wk(d); if (w !== 0 && w !== 6 && !hol.has(d)) left--; } return d;
  } });
  define("WORKDAY.INTL", { min: 2, max: 4, fn: ([a, n, w, h], ctx) => {
    a = serial(E.one(a, ctx)); n = Math.trunc(toNum(E.one(n, ctx))); const e = bad(a, n); if (e) return e; const mask = weekendMask(w === undefined || w === MISSING ? w : E.one(w, ctx)); if (!mask) return ERR.NUM; const hol = holidaySet(h, ctx); if (isErr(hol)) return hol;
    const step = n >= 0 ? 1 : -1; let d = a, left = Math.abs(n); while (left > 0) { d += step; if (!mask[wk(d)] && !hol.has(d)) left--; } return d;
  } });
  S("YEARFRAC", { min: 2, max: 3, fn: (a, b, basis) => {
    a = serial(a); b = serial(b); basis = Math.trunc(opt(basis, 0)); const e = bad(a, b, basis); if (e) return e; if (basis < 0 || basis > 4) return ERR.NUM; if (a > b) [a, b] = [b, a];
    const A = E.dateOf(a), B = E.dateOf(b), days = b - a;
    const lastFeb = (d, y) => d.m === 2 && d.d === new Date(Date.UTC(y, 2, 0)).getUTCDate();
    if (basis === 0 || basis === 4) {
      let d1 = A.d, d2 = B.d;
      if (basis === 0) { if (lastFeb(A, A.y) && lastFeb(B, B.y)) d2 = 30; if (lastFeb(A, A.y)) d1 = 30; if (d2 === 31 && d1 >= 30) d2 = 30; if (d1 === 31) d1 = 30; } else { if (d1 === 31) d1 = 30; if (d2 === 31) d2 = 30; }
      return ((B.y - A.y) * 360 + (B.m - A.m) * 30 + (d2 - d1)) / 360;
    }
    if (basis === 2) return days / 360;
    if (basis === 3) return days / 365;
    const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    if (A.y === B.y) return days / (leap(A.y) ? 366 : 365);
    let total = 0, years = B.y - A.y + 1; for (let y = A.y; y <= B.y; y++) total += leap(y) ? 366 : 365; return days / (total / years);
  } });
  S("ISOWEEKNUM", { min: 1, max: 1, fn: d => { d = serial(d); if (isErr(d)) return d; const x = E.dateOf(d), t = new Date(Date.UTC(x.y, x.m - 1, x.d)), day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 86400000 + 1) / 7); } });
  S("WEEKNUM", { min: 1, max: 2, fn: (d, type) => {
    d = serial(d); type = Math.trunc(opt(type, 1)); if (isErr(d)) return d; if (isErr(type)) return type; if (type === 21) return E.functions.ISOWEEKNUM.fn([d], {});
    const start = { 1: 0, 2: 1, 11: 1, 12: 2, 13: 3, 14: 4, 15: 5, 16: 6, 17: 0 }[type]; if (start === undefined) return ERR.NUM;
    const x = E.dateOf(d), jan1 = E.serialOf(x.y, 1, 1), off = (wk(jan1) - start + 7) % 7; return Math.floor((d - jan1 + off) / 7) + 1;
  } });
  // AGGREGATE(function, options, values...): the common functions, optionally skipping errors and hidden rows
  define("AGGREGATE", { min: 3, max: 255, fn: (a, ctx) => {
    const fn = Math.trunc(toNum(a[0])), optn = Math.trunc(toNum(a[1])); const e = bad(fn, optn); if (e) return e; if (fn < 1 || fn > 19 || optn < 0 || optn > 7) return ERR.VALUE;
    const skipErr = [2, 3, 6, 7].includes(optn), skipHidden = [1, 3, 5, 7].includes(optn), nums = []; let k;
    const vals = a.slice(2); if (fn >= 14) { k = toNum(E.one(vals.pop(), ctx)); if (isErr(k)) return k; }
    for (const v of vals) {
      if (v instanceof RangeVal) { let err = null; ctx.env.forEachCell(v.sheet, v.r1, v.c1, v.r2, v.c2, (r, c, x) => { if (skipHidden && ctx.env.rowHidden && ctx.env.rowHidden(v.sheet, r, true)) return; if (isErr(x)) { if (!skipErr) err = err || x; return; } if (typeof x === "number") nums.push(x); }); if (err) return err; }
      else if (v instanceof Arr) { for (const row of v.data) for (const x of row) { if (isErr(x)) { if (!skipErr) return x; continue; } if (typeof x === "number") nums.push(x); } }
      else { const f = flat(v, ctx); if (f.error) { if (!skipErr) return f.error; } else nums.push(...f.nums); }
    }
    const n = nums.length, sum = nums.reduce((x, y) => x + y, 0), mean = n ? sum / n : 0, sorted = nums.slice().sort((x, y) => x - y), ss = nums.reduce((x, y) => x + (y - mean) ** 2, 0);
    switch (fn) {
      case 1: return n ? mean : ERR.DIV0; case 2: return n; case 3: return n; case 4: return n ? sorted[n - 1] : 0; case 5: return n ? sorted[0] : 0; case 6: return nums.reduce((x, y) => x * y, 1);
      case 7: return n > 1 ? Math.sqrt(ss / (n - 1)) : ERR.DIV0; case 8: return n ? Math.sqrt(ss / n) : ERR.DIV0; case 9: return sum;
      case 10: return n > 1 ? ss / (n - 1) : ERR.DIV0; case 11: return n ? ss / n : ERR.DIV0;
      case 12: return n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : ERR.NUM;
      case 14: return k >= 1 && k <= n ? sorted[n - Math.trunc(k)] : ERR.NUM; case 15: return k >= 1 && k <= n ? sorted[Math.trunc(k) - 1] : ERR.NUM;
    }
    return ERR.VALUE;
  } });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

// Dynamic arrays, LET and LAMBDA with the functions that take a LAMBDA.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, toBool, MISSING, RangeVal, Arr, compare, Lambda, applyLambda } = E;
  const define = E.define;
  const isBlock = v => v instanceof RangeVal || v instanceof Arr;
  const matrix = (v, ctx) => isBlock(v) ? E.matrix(v, ctx) : [[v === MISSING ? null : v]];
  const out = rows => rows.length === 1 && rows[0].length === 1 ? rows[0][0] : new Arr(rows);
  const opt = (v, d) => v === undefined || v === MISSING ? d : v;
  const int = (v, ctx) => { const n = toNum(E.one(v, ctx)); return isErr(n) ? n : Math.trunc(n); };
  const rect = (m, w) => m.map(r => r.slice(0, w));
  const MAXCELLS = 2000000;

  // ------------------------------------------------------------------ LET and LAMBDA
  define("LET", { min: 3, max: 253, compile: (node, refs, cn) => {
    const a = node.args; if (a.length % 2 === 0) return () => ERR.VALUE;
    const names = [], vals = [];
    for (let i = 0; i < a.length - 1; i += 2) { if (a[i].t !== "name") return () => ERR.VALUE; names.push(a[i].name.toUpperCase()); vals.push(cn(a[i + 1], refs)); }
    const body = cn(a[a.length - 1], refs);
    return ctx => {
      const old = ctx.scope, sc = new Map(old || []); ctx.scope = sc;
      try { for (let i = 0; i < names.length; i++) { const v = vals[i](ctx); sc.set(names[i], v); } return body(ctx); } finally { ctx.scope = old; }
    };
  } });
  define("LAMBDA", { min: 1, max: 254, compile: (node, refs, cn) => {
    const a = node.args, params = a.slice(0, -1).map(n => n.t === "name" ? n.name.toUpperCase() : null);
    if (params.some(p => p === null)) return () => ERR.VALUE;
    const body = cn(a[a.length - 1], refs);
    return ctx => new Lambda(params, body, ctx.scope ? new Map(ctx.scope) : null);
  } });
  const lam = (v, n) => v instanceof Lambda && v.params.length === n ? v : null;
  const scalarOf = (v, ctx) => isBlock(v) ? (E.matrix(v, ctx) || [[ERR.VALUE]])[0][0] : v;
  define("MAP", { min: 2, max: 254, errors: true, fn: (a, ctx) => {
    const f = a[a.length - 1], arrays = a.slice(0, -1); if (!lam(f, arrays.length)) return ERR.VALUE;
    const mats = arrays.map(x => matrix(x, ctx)), h = mats[0].length, w = mats[0][0].length;
    if (mats.some(m => m.length !== h || m[0].length !== w)) return ERR.VALUE;
    const res = []; for (let i = 0; i < h; i++) { const row = []; for (let j = 0; j < w; j++) row.push(scalarOf(applyLambda(f, mats.map(m => m[i][j]), ctx), ctx)); res.push(row); } return out(res);
  } });
  define("REDUCE", { min: 3, max: 3, errors: true, fn: ([init, arr, f], ctx) => { if (!lam(f, 2)) return ERR.VALUE; let acc = init === MISSING ? null : init; for (const row of matrix(arr, ctx)) for (const x of row) { acc = applyLambda(f, [acc, x], ctx); if (isErr(acc)) return acc; } return isBlock(acc) ? scalarOf(acc, ctx) : acc; } });
  define("SCAN", { min: 3, max: 3, errors: true, fn: ([init, arr, f], ctx) => { if (!lam(f, 2)) return ERR.VALUE; const m = matrix(arr, ctx); let acc = init === MISSING ? null : init; const res = m.map(row => row.map(x => { acc = scalarOf(applyLambda(f, [acc, x], ctx), ctx); return acc; })); return out(res); } });
  define("BYROW", { min: 2, max: 2, errors: true, fn: ([arr, f], ctx) => { if (!lam(f, 1)) return ERR.VALUE; return out(matrix(arr, ctx).map(row => [scalarOf(applyLambda(f, [new Arr([row])], ctx), ctx)])); } });
  define("BYCOL", { min: 2, max: 2, errors: true, fn: ([arr, f], ctx) => { if (!lam(f, 1)) return ERR.VALUE; const m = matrix(arr, ctx); return out([m[0].map((_, j) => scalarOf(applyLambda(f, [new Arr(m.map(r => [r[j]]))], ctx), ctx))]); } });
  define("MAKEARRAY", { min: 3, max: 3, errors: true, fn: ([r, c, f], ctx) => { r = int(r, ctx); c = int(c, ctx); if (isErr(r)) return r; if (isErr(c)) return c; if (r < 1 || c < 1 || r * c > MAXCELLS || !lam(f, 2)) return ERR.VALUE; const res = []; for (let i = 1; i <= r; i++) { const row = []; for (let j = 1; j <= c; j++) row.push(scalarOf(applyLambda(f, [i, j], ctx), ctx)); res.push(row); } return out(res); } });

  // ------------------------------------------------------------------ building and reshaping arrays
  define("SEQUENCE", { min: 1, max: 4, fn: (a, ctx) => {
    const r = int(a[0], ctx), c = int(opt(a[1], 1), ctx), start = toNum(E.one(opt(a[2], 1), ctx)), step = toNum(E.one(opt(a[3], 1), ctx));
    for (const x of [r, c, start, step]) if (isErr(x)) return x; if (r < 1 || c < 1) return ERR.VALUE; if (r * c > MAXCELLS) return ERR.NUM;
    const res = []; let v = start; for (let i = 0; i < r; i++) { const row = []; for (let j = 0; j < c; j++) { row.push(v); v += step; } res.push(row); } return out(res);
  } });
  define("RANDARRAY", { min: 0, max: 5, volatile: true, fn: (a, ctx) => {
    const r = int(opt(a[0], 1), ctx), c = int(opt(a[1], 1), ctx), lo = toNum(E.one(opt(a[2], 0), ctx)), hi = toNum(E.one(opt(a[3], 1), ctx)), whole = a[4] !== undefined && a[4] !== MISSING && toBool(E.one(a[4], ctx));
    for (const x of [r, c, lo, hi]) if (isErr(x)) return x; if (r < 1 || c < 1 || lo > hi) return ERR.VALUE; if (r * c > MAXCELLS) return ERR.NUM;
    const res = []; for (let i = 0; i < r; i++) { const row = []; for (let j = 0; j < c; j++) row.push(whole ? lo + Math.floor(ctx.env.random() * (Math.floor(hi) - Math.ceil(lo) + 1)) : lo + ctx.env.random() * (hi - lo)); res.push(row); } return out(res);
  } });
  define("FILTER", { min: 2, max: 3, fn: ([arr, inc, ifEmpty], ctx) => {
    const m = matrix(arr, ctx), g = matrix(inc, ctx), byRow = g.length === m.length && g[0].length === 1, byCol = g.length === 1 && g[0].length === m[0].length;
    if (!byRow && !byCol) return ERR.VALUE;
    const keep = (byRow ? g.map(r => r[0]) : g[0]).map(v => { if (isErr(v)) return v; return typeof v === "number" ? v !== 0 : typeof v === "boolean" ? v : null; });
    const bad = keep.find(isErr); if (bad) return bad; if (keep.some(v => v === null)) return ERR.VALUE;
    const res = byRow ? m.filter((_, i) => keep[i]) : m.map(r => r.filter((_, j) => keep[j]));
    if (!res.length || !res[0].length) return ifEmpty === undefined || ifEmpty === MISSING ? ERR.CALC || E.err("#CALC!") : ifEmpty;
    return out(res);
  } });
  const cmpv = (a, b) => compare(a, b);
  define("SORT", { min: 1, max: 4, fn: ([arr, idx, ord, byCol], ctx) => {
    let m = matrix(arr, ctx); const col = byCol !== undefined && byCol !== MISSING && toBool(E.one(byCol, ctx)); const k = int(opt(idx, 1), ctx), o = int(opt(ord, 1), ctx); if (isErr(k)) return k; if (isErr(o)) return o;
    if (col) m = m[0].map((_, j) => m.map(r => r[j]));
    if (k < 1 || k > m[0].length || (o !== 1 && o !== -1)) return ERR.VALUE;
    const sorted = m.map((r, i) => [r, i]).sort((x, y) => { const a = x[0][k - 1], b = y[0][k - 1], ea = a == null || a === "", eb = b == null || b === ""; if (ea !== eb) return ea ? 1 : -1; return (cmpv(a, b) * o) || x[1] - y[1]; }).map(x => x[0]);
    return out(col ? sorted[0].map((_, j) => sorted.map(r => r[j])) : sorted);
  } });
  define("SORTBY", { min: 2, max: 255, fn: (a, ctx) => {
    const m = matrix(a[0], ctx), keys = []; for (let i = 1; i < a.length; i += 2) { const kv = matrix(a[i], ctx), ord = i + 1 < a.length ? int(a[i + 1], ctx) : 1; if (isErr(ord)) return ord; if (kv.length !== m.length || kv[0].length !== 1 || (ord !== 1 && ord !== -1)) return ERR.VALUE; keys.push([kv.map(r => r[0]), ord]); }
    const idx = m.map((_, i) => i).sort((x, y) => { for (const [col, o] of keys) { const a1 = col[x], b1 = col[y]; const ea = a1 == null || a1 === "", eb = b1 == null || b1 === ""; if (ea !== eb) return ea ? 1 : -1; const d = cmpv(a1, b1) * o; if (d) return d; } return x - y; });
    return out(idx.map(i => m[i]));
  } });
  define("UNIQUE", { min: 1, max: 3, fn: ([arr, byCol, once], ctx) => {
    let m = matrix(arr, ctx); const col = byCol !== undefined && byCol !== MISSING && toBool(E.one(byCol, ctx)), exactly = once !== undefined && once !== MISSING && toBool(E.one(once, ctx));
    if (col) m = m[0].map((_, j) => m.map(r => r[j]));
    const key = r => r.map(v => v == null ? "\u0000" : typeof v === "string" ? "s" + v.toLowerCase() : typeof v + String(isErr(v) ? v.err : v)).join("\u0001"), counts = new Map(), first = [];
    m.forEach(r => { const k = key(r); counts.set(k, (counts.get(k) || 0) + 1); if (counts.get(k) === 1) first.push([k, r]); });
    const res = first.filter(([k]) => !exactly || counts.get(k) === 1).map(([, r]) => r); if (!res.length) return E.err("#CALC!");
    return out(col ? res[0].map((_, j) => res.map(r => r[j])) : res);
  } });
  const slice = (name, fn) => define(name, { min: 2, max: 3, fn: ([arr, a, b], ctx) => { const m = matrix(arr, ctx), n = int(a, ctx); const k = b === undefined || b === MISSING ? null : int(b, ctx); if (isErr(n)) return n; if (isErr(k)) return k; return fn(m, n, k); } });
  const done = rows => !rows.length || !rows[0].length ? E.err("#CALC!") : out(rows);
  slice("TAKE", (m, n, k) => { let r = n >= 0 ? m.slice(0, n) : m.slice(n); if (k !== null) r = r.map(row => k >= 0 ? row.slice(0, k) : row.slice(k)); return done(r); });
  slice("DROP", (m, n, k) => { let r = n >= 0 ? m.slice(n) : m.slice(0, n); if (k !== null) r = r.map(row => k >= 0 ? row.slice(k) : row.slice(0, k)); return done(r); });
  define("VSTACK", { min: 1, max: 254, fn: (a, ctx) => { const ms = a.map(v => matrix(v, ctx)), w = Math.max(...ms.map(m => m[0].length)); return out([].concat(...ms.map(m => m.map(r => Array.from({ length: w }, (_, j) => j < r.length ? r[j] : ERR.NA))))); } });
  define("HSTACK", { min: 1, max: 254, fn: (a, ctx) => { const ms = a.map(v => matrix(v, ctx)), h = Math.max(...ms.map(m => m.length)); return out(Array.from({ length: h }, (_, i) => [].concat(...ms.map(m => i < m.length ? m[i] : Array.from({ length: m[0].length }, () => ERR.NA))))); } });
  const pick = (name, byRow) => define(name, { min: 2, max: 254, fn: (a, ctx) => {
    const m = matrix(a[0], ctx), n = byRow ? m.length : m[0].length, ids = []; for (const v of a.slice(1)) { for (const row of matrix(v, ctx)) for (const x of row) { const i = toNum(x); if (isErr(i)) return i; const k = Math.trunc(i); if (k === 0 || Math.abs(k) > n) return ERR.VALUE; ids.push(k > 0 ? k - 1 : n + k); } }
    return out(byRow ? ids.map(i => m[i]) : m.map(r => ids.map(i => r[i])));
  } });
  pick("CHOOSEROWS", true); pick("CHOOSECOLS", false);
  const flatten = (name, byRow) => define(name, { min: 1, max: 3, fn: ([arr, ignore, scanCol], ctx) => {
    const m = matrix(arr, ctx), skip = int(opt(ignore, 0), ctx), cols = scanCol !== undefined && scanCol !== MISSING && toBool(E.one(scanCol, ctx)); if (isErr(skip)) return skip;
    let v = []; if (cols) { for (let j = 0; j < m[0].length; j++) for (let i = 0; i < m.length; i++) v.push(m[i][j]); } else for (const r of m) v.push(...r);
    v = v.filter(x => !((skip === 1 || skip === 3) && (x == null || x === "")) && !((skip === 2 || skip === 3) && isErr(x))); if (!v.length) return E.err("#CALC!");
    return out(byRow ? [v] : v.map(x => [x]));
  } });
  flatten("TOCOL", false); flatten("TOROW", true);
  define("EXPAND", { min: 2, max: 4, fn: ([arr, r, c, pad], ctx) => { const m = matrix(arr, ctx), rr = int(r, ctx), cc = c === undefined || c === MISSING ? m[0].length : int(c, ctx); if (isErr(rr)) return rr; if (isErr(cc)) return cc; if (rr < m.length || cc < m[0].length || rr * cc > MAXCELLS) return ERR.VALUE; const fill = pad === undefined || pad === MISSING ? ERR.NA : pad; return out(Array.from({ length: rr }, (_, i) => Array.from({ length: cc }, (_, j) => i < m.length && j < m[0].length ? m[i][j] : fill))); } });
  void toStr; void rect;
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

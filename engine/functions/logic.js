// Logic: the lazy functions (they only evaluate the branch they need) and a few friends.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toBool, compare, MISSING } = E;
  const define = E.define;
  const val = (f, ctx) => { const v = f(ctx); return v === MISSING ? 0 : v; };

  define("IFNA", { min: 2, max: 2, lazy: true, fn: (a, ctx) => { const v = E.one(a[0](ctx), ctx); return isErr(v) && v.err === "#N/A" ? a[1](ctx) : v; } });
  define("IFS", { min: 2, max: 254, lazy: true, fn: (a, ctx) => {
    if (a.length % 2) return ERR.NA;
    for (let i = 0; i < a.length; i += 2) { const c = E.one(a[i](ctx), ctx); if (isErr(c)) return c; const b = toBool(c); if (isErr(b)) return b; if (b) return val(a[i + 1], ctx); }
    return ERR.NA;
  } });
  define("SWITCH", { min: 3, max: 255, lazy: true, fn: (a, ctx) => {
    const x = E.one(a[0](ctx), ctx); if (isErr(x)) return x;
    const pairs = (a.length - 1) >> 1, hasDefault = (a.length - 1) % 2 === 1;
    for (let i = 0; i < pairs; i++) { const c = E.one(a[1 + 2 * i](ctx), ctx); if (isErr(c)) return c; if (typeof c === typeof x && compare(c, x) === 0 || (c == null && x == null)) return val(a[2 + 2 * i], ctx); }
    return hasDefault ? val(a[a.length - 1], ctx) : ERR.NA;
  } });
  define("CHOOSE", { min: 2, max: 255, lazy: true, fn: (a, ctx) => {
    const i = E.num1(a[0](ctx), ctx); if (isErr(i)) return i;
    const k = Math.floor(i); return k < 1 || k >= a.length ? ERR.VALUE : val(a[k], ctx);
  } });
  define("XOR", { min: 1, max: 255, fn: (a, ctx) => { let t = 0, seen = false, error = null; for (const arg of a) E.each(arg, ctx, (v, inBlock) => { if (error) return; if (isErr(v)) { error = v; return; } if (inBlock && (typeof v === "string" || v == null)) return; const b = toBool(v); if (isErr(b)) { error = b; return; } seen = true; if (b) t++; }); return error || (seen ? t % 2 === 1 : ERR.VALUE); } });
  define("TRUE", { min: 0, max: 0, fn: () => true });
  define("FALSE", { min: 0, max: 0, fn: () => false });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

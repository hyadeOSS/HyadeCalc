// AST -> a function. A formula is compiled once into closures and run against a "context":
//   ctx = { env, sheet, row, col }
// env is the workbook as the engine sees it (see test/engine.test.js for a small one):
//   env.sheetIndex(name) -> index or -1      env.getValue(sheet, r, c) -> value, null when empty
//   env.forEachCell(sheet, r1, c1, r2, c2, fn(r, c, value))  -> only the cells that exist
//   env.getName(name) -> value or undefined  env.now() -> Date   env.random() -> [0, 1)
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, compare, RangeVal, Arr, MISSING } = E;
  const VOLATILE = new Set(["TODAY", "NOW", "RAND", "RANDBETWEEN", "OFFSET", "INDIRECT"]);
  const MAX_MATERIALIZE = 2000000;

  // ------------------------------------------------------------------ arrays
  // The values of a range or array as rows of values (null for an empty cell); null if it is too big.
  function matrix(v, ctx) {
    if (v instanceof Arr) return v.data;
    if (v instanceof RangeVal) {
      if (v.rows * v.cols > MAX_MATERIALIZE) return null;
      const out = [];
      for (let r = v.r1; r <= v.r2; r++) { const row = []; for (let c = v.c1; c <= v.c2; c++) row.push(ctx.env.getValue(v.sheet, r, c)); out.push(row); }
      return out;
    }
    return [[v]];
  }
  const isBlock = v => v instanceof RangeVal || v instanceof Arr;
  // element-wise operation with broadcasting of 1-row / 1-column blocks, as Excel does
  function lift(a, b, ctx, f) {
    const A = matrix(a, ctx), B = matrix(b, ctx);
    if (!A || !B) return ERR.VALUE;
    const rows = Math.max(A.length, B.length), cols = Math.max(A[0].length, B[0].length), out = [];
    for (let i = 0; i < rows; i++) {
      const row = [];
      for (let j = 0; j < cols; j++) {
        const ai = A.length === 1 ? 0 : i, aj = A[0].length === 1 ? 0 : j, bi = B.length === 1 ? 0 : i, bj = B[0].length === 1 ? 0 : j;
        row.push(ai >= A.length || aj >= A[0].length || bi >= B.length || bj >= B[0].length ? ERR.NA : f(A[ai][aj], B[bi][bj]));
      }
      out.push(row);
    }
    return new Arr(out);
  }
  function liftUnary(a, ctx, f) { const A = matrix(a, ctx); return A ? new Arr(A.map(row => row.map(f))) : ERR.VALUE; }

  // ------------------------------------------------------------------ operators on scalars
  function arith(op, a, b) {
    const x = toNum(a); if (isErr(x)) return x;
    const y = toNum(b); if (isErr(y)) return y;
    let r;
    switch (op) {
      case "+": r = x + y; break;
      case "-": r = x - y; break;
      case "*": r = x * y; break;
      case "/": if (y === 0) return ERR.DIV0; r = x / y; break;
      default: // ^
        if (x === 0 && y === 0) return ERR.NUM;
        if (x === 0 && y < 0) return ERR.DIV0;
        r = Math.pow(x, y);
    }
    return Number.isFinite(r) ? r : ERR.NUM;
  }
  function scalarOp(op, a, b) {
    if (isErr(a)) return a;
    if (isErr(b)) return b;
    if (a === MISSING) a = null;
    if (b === MISSING) b = null;
    switch (op) {
      case "+": case "-": case "*": case "/": case "^": return arith(op, a, b);
      case "&": return toStr(a) + toStr(b);
      case "=": return compare(a, b) === 0;
      case "<>": return compare(a, b) !== 0;
      case "<": return compare(a, b) < 0;
      case ">": return compare(a, b) > 0;
      case "<=": return compare(a, b) <= 0;
      default: return compare(a, b) >= 0;     // >=
    }
  }
  const binary = (op, a, b, ctx) => isBlock(a) || isBlock(b) ? lift(a, b, ctx, (x, y) => scalarOp(op, x, y)) : scalarOp(op, a, b);

  // ------------------------------------------------------------------ the end of a formula: one value
  // A range becomes the cell on the formula's own row or column (implicit intersection); an array, its first value.
  // one value, an empty cell staying null (for functions: LEN of an empty cell is 0, ISBLANK is TRUE)
  function scalar(v, ctx) {
    if (v instanceof RangeVal) {
      if (v.rows === 1 && v.cols === 1) v = ctx.env.getValue(v.sheet, v.r1, v.c1);
      else if (v.cols === 1 && ctx.row >= v.r1 && ctx.row <= v.r2) v = ctx.env.getValue(v.sheet, ctx.row, v.c1);
      else if (v.rows === 1 && ctx.col >= v.c1 && ctx.col <= v.c2) v = ctx.env.getValue(v.sheet, v.r1, ctx.col);
      else return ERR.VALUE;
    } else if (v instanceof Arr) v = v.data[0][0];
    return v;
  }
  // what a cell shows: an empty result is 0
  function finalize(v, ctx) { v = scalar(v, ctx); return v == null || v === MISSING ? 0 : v; }

  // ------------------------------------------------------------------ compile
  function compileNode(node, refs) {
    switch (node.t) {
      case "num": case "str": case "bool": { const v = node.v; return () => v; }
      case "err": { const e = E.err(node.v); return () => e; }
      case "empty": return () => MISSING;
      case "ref": {
        refs.push({ sheet: node.sheet, r1: node.r, c1: node.c, r2: node.r, c2: node.c });
        const { sheet, r, c } = node;
        return ctx => { const si = sheet == null ? ctx.sheet : ctx.env.sheetIndex(sheet); return si < 0 ? ERR.REF : ctx.env.getValue(si, r, c); };
      }
      case "range": {
        refs.push({ sheet: node.sheet, r1: node.r1, c1: node.c1, r2: node.r2, c2: node.c2 });
        const { sheet, r1, c1, r2, c2 } = node;
        return ctx => { const si = sheet == null ? ctx.sheet : ctx.env.sheetIndex(sheet); return si < 0 ? ERR.REF : new RangeVal(si, r1, c1, r2, c2); };
      }
      case "name": { refs.push({ name: node.name }); const name = node.name, up = name.toUpperCase(); return ctx => { if (ctx.scope && ctx.scope.has(up)) return ctx.scope.get(up); const v = ctx.env.getName ? ctx.env.getName(name) : undefined; return v === undefined ? ERR.NAME : v; }; }
      case "spill": {
        refs.push({ sheet: node.sheet, r1: node.r, c1: node.c, r2: node.r, c2: node.c, spill: true });                     // the anchor; the engine knows how far the area reaches
        const { sheet, r, c } = node;
        return ctx => { const si = sheet == null ? ctx.sheet : ctx.env.sheetIndex(sheet); if (si < 0) return ERR.REF; const a = ctx.env.spillRange ? ctx.env.spillRange(si, r, c) : null; return a ? new RangeVal(si, a.r1, a.c1, a.r2, a.c2) : ERR.REF; };
      }
      case "un": {
        const a = compileNode(node.a, refs);
        if (node.op === "+") return ctx => a(ctx);
        return ctx => { const v = a(ctx); return isBlock(v) ? liftUnary(v, ctx, x => { const n = toNum(x); return isErr(n) ? n : -n; }) : (() => { const n = toNum(v); return isErr(n) ? n : -n; })(); };
      }
      case "pct": {
        const a = compileNode(node.a, refs);
        const f = x => { const n = toNum(x); return isErr(n) ? n : n / 100; };
        return ctx => { const v = a(ctx); return isBlock(v) ? liftUnary(v, ctx, f) : f(v); };
      }
      case "bin": {
        const a = compileNode(node.a, refs), b = compileNode(node.b, refs), op = node.op;
        return ctx => binary(op, a(ctx), b(ctx), ctx);
      }
      case "arr": {
        const rows = node.rows.map(row => row.map(n => compileNode(n, refs)()));
        return () => new Arr(rows.map(r => r.slice()));
      }
      case "call": return compileCall(node, refs);
    }
    throw new Error("Unknown node " + node.t);
  }

  // a LAMBDA value, and calling it
  class Lambda { constructor(params, body, scope) { this.params = params; this.body = body; this.scope = scope; } }
  function applyLambda(f, args, ctx) {
    if (!(f instanceof Lambda) || args.length !== f.params.length) return ERR.VALUE;
    const sc = new Map(f.scope || []); f.params.forEach((p, i) => sc.set(p, args[i]));
    const old = ctx.scope; ctx.scope = sc;
    try { return f.body(ctx); } finally { ctx.scope = old; }
  }
  function compileCall(node, refs) {
    const def = E.functions[node.name];
    if (def && def.compile) return def.compile(node, refs, compileNode);               // LET, LAMBDA: they read their arguments as written
    if (!def) {                                                                           // f(3) where f is a LAMBDA held in a name
      const args0 = node.args.map(n => compileNode(n, refs)), up = node.name.toUpperCase();
      return ctx => { const f = ctx.scope && ctx.scope.get(up); return f instanceof Lambda ? applyLambda(f, args0.map(a => a(ctx)), ctx) : ERR.NAME; };
    }
    // A cell given straight to a function is a reference, not a typed value: SUM(A4) with text in A4 is 0,
    // not #VALUE!. So eager functions get it as a 1x1 range (lazy ones such as IF get the value).
    const asRange = n => n.t === "ref" ? { t: "range", sheet: n.sheet, r1: n.r, c1: n.c, r2: n.r, c2: n.c } : n;
    const args = node.args.map(n => compileNode(def && !def.lazy ? asRange(n) : n, refs));
    if (args.length < def.min || args.length > def.max) return () => ERR.VALUE;        // wrong number of arguments
    if (def.lazy) return ctx => def.fn(args, ctx);                                     // gets the compiled arguments
    return ctx => {
      const values = new Array(args.length);
      for (let i = 0; i < args.length; i++) {
        const v = args[i](ctx);
        if (isErr(v) && !def.errors) return v;                                         // errors pass through, as in Excel
        values[i] = v;
      }
      return def.fn(values, ctx);
    };
  }

  function walkCalls(node, fn) {
    if (!node || typeof node !== "object") return;
    if (node.t === "call") fn(node);
    for (const k of ["a", "b"]) if (node[k] && typeof node[k] === "object" && node[k].t) walkCalls(node[k], fn);
    if (node.args) node.args.forEach(n => walkCalls(n, fn));
    if (node.rows) node.rows.forEach(r => r.forEach(n => walkCalls(n, fn)));
  }

  // compile("SUM(A1:A3)*2") -> { ok, run(ctx), refs, volatile } or { ok: false, message, pos }
  function compile(text) {
    let ast;
    try { ast = E.parse(text); } catch (e) { if (e instanceof E.ParseError) return { ok: false, message: e.message, pos: e.pos }; throw e; }
    const refs = [];
    const fn = compileNode(ast, refs);
    let volatile = false;
    walkCalls(ast, c => { if (VOLATILE.has(c.name) || (E.functions[c.name] && E.functions[c.name].volatile)) volatile = true; });
    return { ok: true, ast, refs, volatile, run: ctx => finalize(fn(ctx), ctx), runRaw: fn };
  }

  Object.assign(E, { Lambda, applyLambda, compile, finalize, scalar, matrix, lift, isBlock, scalarOp, binary, VOLATILE });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

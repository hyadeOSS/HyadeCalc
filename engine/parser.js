// Tokens -> AST, with Excel's precedence (high to low): range ":", unary -, %, ^, * /, + -, &, comparisons.
// So -2^2 is 4, 2^50% is 2^0.5, and 2^3^2 is (2^3)^2 = 64 (left to right), as in Excel.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ParseError, MAX_ROWS, MAX_COLS } = E;

  function parse(src) {
    const toks = E.lex(src);
    let p = 0;
    const peek = () => toks[p], next = () => toks[p++];
    const expect = (type, what) => { if (peek().type !== type) throw new ParseError(`Expected ${what || type}`, peek().pos); return next(); };

    const COMPARE = new Set(["=", "<>", "<", ">", "<=", ">="]);
    function comparison() {
      let left = concat();
      while (COMPARE.has(peek().type)) { const op = next().type; left = { t: "bin", op, a: left, b: concat() }; }
      return left;
    }
    function concat() {
      let left = additive();
      while (peek().type === "&") { next(); left = { t: "bin", op: "&", a: left, b: additive() }; }
      return left;
    }
    function additive() {
      let left = multiplicative();
      while (peek().type === "+" || peek().type === "-") { const op = next().type; left = { t: "bin", op, a: left, b: multiplicative() }; }
      return left;
    }
    function multiplicative() {
      let left = power();
      while (peek().type === "*" || peek().type === "/") { const op = next().type; left = { t: "bin", op, a: left, b: power() }; }
      return left;
    }
    function power() {
      let left = percent();
      while (peek().type === "^") { next(); left = { t: "bin", op: "^", a: left, b: percent() }; }
      return left;
    }
    function percent() {
      let node = unary();
      while (peek().type === "%") { next(); node = { t: "pct", a: node }; }
      return node;
    }
    function unary() {
      const t = peek().type;
      if (t === "-" || t === "+") { next(); return { t: "un", op: t, a: unary() }; }
      return primary();
    }

    // a cell, a whole column or a whole row, with an optional sheet in front
    const point = tok => tok.type === "cell" ? { r: tok.row, c: tok.col, absR: tok.absR, absC: tok.absC, kind: "cell" }
      : tok.type === "colref" ? { r: 0, c: tok.col, absR: true, absC: tok.abs, kind: "col" }
      : tok.type === "rowref" ? { r: tok.row, c: 0, absR: tok.abs, absC: true, kind: "row" } : null;
    function reference() {
      let sheet = null;
      if (peek().type === "sheet") sheet = next().value;
      const tok = next();
      if (tok.type === "name" && sheet == null) return { t: "name", name: tok.value };
      const a = point(tok);
      if (!a) throw new ParseError("Expected a reference", tok.pos);
      if (a.r >= MAX_ROWS || a.c >= MAX_COLS) return { t: "err", v: "#REF!" };
      if (peek().type === ":" && !tok.spill) {
        next();
        const t2 = next(), b = point(t2);
        if (!b) throw new ParseError("Expected a reference after :", t2.pos);
        if (b.r >= MAX_ROWS || b.c >= MAX_COLS) return { t: "err", v: "#REF!" };
        const whole = a.kind === "col" && b.kind === "col" ? "cols" : a.kind === "row" && b.kind === "row" ? "rows" : null;
        const r1 = Math.min(a.r, b.r), r2 = Math.max(a.r, b.r), c1 = Math.min(a.c, b.c), c2 = Math.max(a.c, b.c);
        return { t: "range", sheet, whole, r1: whole === "cols" ? 0 : r1, r2: whole === "cols" ? MAX_ROWS - 1 : r2, c1: whole === "rows" ? 0 : c1, c2: whole === "rows" ? MAX_COLS - 1 : c2,
          a: { r: a.r, c: a.c, absR: a.absR, absC: a.absC }, b: { r: b.r, c: b.c, absR: b.absR, absC: b.absC } };
      }
      if (a.kind !== "cell") throw new ParseError("A column or row needs a range, like A:A", tok.pos);
      if (tok.spill) return { t: "spill", sheet, r: a.r, c: a.c };
      return { t: "ref", sheet, r: a.r, c: a.c, absR: a.absR, absC: a.absC };
    }

    function primary() {
      const tok = peek();
      switch (tok.type) {
        case "num": next(); return { t: "num", v: tok.value };
        case "str": next(); return { t: "str", v: tok.value };
        case "bool": next(); return { t: "bool", v: tok.value };
        case "err": next(); return { t: "err", v: tok.value };
        case "cell": case "colref": case "rowref": case "sheet": case "name": return reference();
        case "(": { next(); const inner = comparison(); expect(")", ")"); return inner; }
        case "{": return arrayLiteral();
        case "fn": {
          next(); expect("(", "(");
          const args = [];
          if (peek().type === ")") { next(); return { t: "call", name: tok.value, args }; }
          for (;;) {
            if (peek().type === "," || peek().type === ";" || peek().type === ")") args.push({ t: "empty" });
            else args.push(comparison());
            if (peek().type === "," || peek().type === ";") { next(); continue; }
            expect(")", ", or )"); break;
          }
          return { t: "call", name: tok.value, args };
        }
        default: throw new ParseError(tok.type === "end" ? "The formula ends too soon" : `Unexpected "${tok.type}"`, tok.pos);
      }
    }
    function arrayLiteral() {
      expect("{"); const rows = [[]];
      for (;;) {
        const sign = peek().type === "-" ? (next(), -1) : 1;
        const t = next();
        let v;
        if (t.type === "num") v = { t: "num", v: sign * t.value };
        else if (t.type === "str" && sign === 1) v = { t: "str", v: t.value };
        else if (t.type === "bool" && sign === 1) v = { t: "bool", v: t.value };
        else if (t.type === "err" && sign === 1) v = { t: "err", v: t.value };
        else throw new ParseError("An array can only hold numbers, text, TRUE/FALSE and errors", t.pos);
        rows[rows.length - 1].push(v);
        const d = next();
        if (d.type === ",") continue;
        if (d.type === ";") { rows.push([]); continue; }
        if (d.type === "}") break;
        throw new ParseError("Expected , ; or }", d.pos);
      }
      const width = rows[0].length;
      if (rows.some(r => r.length !== width)) throw new ParseError("Every row of an array needs the same number of values", 0);
      return { t: "arr", rows };
    }

    const ast = comparison();
    if (peek().type !== "end") throw new ParseError(`Unexpected "${peek().type}"`, peek().pos);
    return ast;
  }

  Object.assign(E, { parse });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

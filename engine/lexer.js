// Formula text -> tokens. The stored form is always English with "." decimals and "," between
// arguments; ";" is accepted between arguments too (and separates rows inside {...}).
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  class ParseError extends Error { constructor(message, pos) { super(message); this.pos = pos; } }

  const CELL = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_.(\[])/;
  const COLREF = /^(\$?)([A-Za-z]{1,3})(?=:\$?[A-Za-z])/;
  const ROWREF = /^(\$?)(\d+)(?=:\$?\d)/;
  const NUMBER = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/;
  const NUMBER_IT = /^(\d+,?\d*|,\d+)([eE][+-]?\d+)?/;      // Italian: the decimal mark is a comma
  const IDENT = /^[\p{L}_\\][\p{L}\p{N}_.\\]*/u;
  const ERRLIT = /^#(NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|CIRC!|SPILL!)/i;

  // the end of a [...] group starting at i (nested brackets and ' escapes allowed), or -1
  function bracketEnd(src, i) {
    let depth = 0;
    for (let k = i; k < src.length; k++) { const ch = src[k]; if (ch === "'") { k++; continue; } if (ch === "[") depth++; else if (ch === "]") { depth--; if (depth === 0) return k + 1; } }
    return -1;
  }
  // opts.locale "it": comma for decimals, VERO/FALSO, \ between the columns of {...}; the stored form (no opts) is English
  function lex(src, opts) {
    const it = !!(opts && opts.locale === "it"), toks = [], n = src.length;
    let i = 0, depth = 0;
    while (i < n) {
      const last = toks[toks.length - 1]; if (last && last.end === undefined) last.end = i;      // where the previous token stopped
      const ch = src[i], rest = () => src.slice(i);
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { i++; continue; }
      if (it && ch === "\\" && depth > 0) { toks.push({ type: ",", pos: i }); i++; continue; }          // Italian: \ between the columns of {...}
      if (ch === '"') {
        let j = i + 1, s = "";
        for (;;) {
          if (j >= n) throw new ParseError("Unterminated text", i);
          if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; }
          s += src[j++];
        }
        toks.push({ type: "str", value: s, pos: i }); i = j + 1; continue;
      }
      if (ch === "'") {
        let j = i + 1, s = "";
        for (;;) {
          if (j >= n) throw new ParseError("Unterminated sheet name", i);
          if (src[j] === "'") { if (src[j + 1] === "'") { s += "'"; j += 2; continue; } break; }
          s += src[j++];
        }
        if (src[j + 1] !== "!") throw new ParseError("A sheet name must be followed by !", j);
        toks.push({ type: "sheet", value: s, pos: i }); i = j + 2; continue;
      }
      if (ch === "#") {
        const m = ERRLIT.exec(rest());
        if (!m) throw new ParseError("Unknown error value", i);
        toks.push({ type: "err", value: "#" + m[1].toUpperCase(), pos: i }); i += m[0].length; continue;
      }
      let m;
      // the second half of A:C or 3:5
      const prev = toks[toks.length - 1], prev2 = toks[toks.length - 2];
      if (prev && prev.type === ":" && prev2 && prev2.type === "colref" && (m = /^(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_.(])/.exec(rest()))) { toks.push({ type: "colref", abs: !!m[1], col: E.colIndex(m[2]), pos: i }); i += m[0].length; continue; }
      if (prev && prev.type === ":" && prev2 && prev2.type === "rowref" && (m = /^(\$?)(\d+)(?![\d.])/.exec(rest()))) { toks.push({ type: "rowref", abs: !!m[1], row: Number(m[2]) - 1, pos: i }); i += m[0].length; continue; }
      if ((ch >= "0" && ch <= "9") || ch === "$") {
        if ((m = ROWREF.exec(rest()))) { toks.push({ type: "rowref", abs: !!m[1], row: Number(m[2]) - 1, pos: i }); i += m[0].length; continue; }
      }
      if (ch === "$" || /[A-Za-z]/.test(ch)) {
        if ((m = CELL.exec(rest()))) { const spill = src[i + m[0].length] === "#" && !/[A-Za-z]/.test(src[i + m[0].length + 1] || ""); toks.push({ type: "cell", absC: !!m[1], col: E.colIndex(m[2]), absR: !!m[3], row: Number(m[4]) - 1, pos: i, ...(spill ? { spill: true } : {}) }); i += m[0].length + (spill ? 1 : 0); continue; }
        if ((m = COLREF.exec(rest()))) { toks.push({ type: "colref", abs: !!m[1], col: E.colIndex(m[2]), pos: i }); i += m[0].length; continue; }
      }
      if ((ch >= "0" && ch <= "9") || (ch === (it ? "," : ".") && /[0-9]/.test(src[i + 1] || ""))) {
        m = (it ? NUMBER_IT : NUMBER).exec(rest());
        toks.push({ type: "num", value: Number(m[0].replace(",", ".")), pos: i }); i += m[0].length; continue;
      }
      if (ch === "[") { const e = bracketEnd(src, i); if (e < 0) throw new ParseError("Unclosed [", i); toks.push({ type: "structref", value: src.slice(i, e), pos: i }); i = e; continue; }      // [@Column] inside a table
      if ((m = IDENT.exec(rest()))) {
        const word = m[0], after = src[i + word.length];
        if (after === "[") { const e = bracketEnd(src, i + word.length); if (e < 0) throw new ParseError("Unclosed [", i); toks.push({ type: "structref", value: src.slice(i, e), pos: i }); i = e; continue; }      // Table1[Column]
        if (after === "!") { toks.push({ type: "sheet", value: word, pos: i }); i += word.length + 1; continue; }
        if (after === "(") { toks.push({ type: "fn", value: word.toUpperCase(), pos: i, end: i + word.length }); i += word.length + 1; toks.push({ type: "(", pos: i - 1 }); continue; }
        const up = word.toUpperCase();
        if (up === "TRUE" || up === "FALSE" || (it && (up === "VERO" || up === "FALSO"))) toks.push({ type: "bool", value: up === "TRUE" || up === "VERO", pos: i });
        else toks.push({ type: "name", value: word, pos: i });
        i += word.length; continue;
      }
      const two = src.substr(i, 2);
      if (two === "<=" || two === ">=" || two === "<>") { toks.push({ type: two, pos: i }); i += 2; continue; }
      if ("+-*/^&=<>%:,;(){}".includes(ch)) { if (ch === "{") depth++; else if (ch === "}") depth = Math.max(0, depth - 1); toks.push({ type: ch, pos: i }); i++; continue; }
      throw new ParseError(`Unexpected "${ch}"`, i);
    }
    const tail = toks[toks.length - 1]; if (tail && tail.end === undefined) tail.end = n;
    toks.push({ type: "end", pos: n, end: n });
    return toks;
  }

  Object.assign(E, { ParseError, lex, bracketEnd });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

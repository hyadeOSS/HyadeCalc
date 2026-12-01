// Move the relative references of a formula, as copying, pasting and filling do: =A1+$B$2 copied one
// row down becomes =A2+$B$2. A reference pushed off the sheet becomes #REF!.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { MAX_ROWS, MAX_COLS, colName } = E;

  function shiftFormula(text, dr, dc) {
    if (!dr && !dc) return text;
    let toks;
    try { toks = E.lex(text); } catch (e) { return text; }
    let out = "", pos = 0;
    for (const t of toks) {
      if (t.type === "end") break;
      out += text.slice(pos, t.pos);
      let piece = text.slice(t.pos, t.end);
      if (t.type === "cell") {
        const c = t.absC ? t.col : t.col + dc, r = t.absR ? t.row : t.row + dr;
        piece = c < 0 || c >= MAX_COLS || r < 0 || r >= MAX_ROWS ? "#REF!" : (t.absC ? "$" : "") + colName(c) + (t.absR ? "$" : "") + (r + 1);
      } else if (t.type === "colref") {
        const c = t.abs ? t.col : t.col + dc;
        piece = c < 0 || c >= MAX_COLS ? "#REF!" : (t.abs ? "$" : "") + colName(c);
      } else if (t.type === "rowref") {
        const r = t.abs ? t.row : t.row + dr;
        piece = r < 0 || r >= MAX_ROWS ? "#REF!" : (t.abs ? "$" : "") + (r + 1);
      }
      out += piece; pos = t.end;
    }
    return out + text.slice(pos);
  }

  // F4: A1 -> $A$1 -> A$1 -> $A1 -> A1, for the reference that ends at or contains the caret
  function cycleAbsolute(text, caret) {
    let toks;
    try { toks = E.lex(text); } catch (e) { return null; }
    for (const t of toks) {
      if (t.type !== "cell" || caret < t.pos || caret > t.end) continue;
      const next = !t.absC && !t.absR ? [true, true] : t.absC && t.absR ? [false, true] : !t.absC && t.absR ? [true, false] : [false, false];
      const piece = (next[0] ? "$" : "") + colName(t.col) + (next[1] ? "$" : "") + (t.row + 1);
      return { text: text.slice(0, t.pos) + piece + text.slice(t.end), start: t.pos, end: t.pos + piece.length };
    }
    return null;
  }

  // the references written in a formula, with where they are in the text, for colouring them while it is edited
  function references(text, locale) {
    let toks;
    try { toks = E.lex(text, locale === "it" ? { locale } : undefined); } catch (e) { return []; }
    const out = [];
    let sheet = null;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.type === "sheet") { sheet = { name: t.value, pos: t.pos }; continue; }
      if (t.type === "cell" || t.type === "colref" || t.type === "rowref") {
        const a = t;
        let b = a, end = a.end;
        if (toks[i + 1] && toks[i + 1].type === ":" && toks[i + 2] && (toks[i + 2].type === "cell" || toks[i + 2].type === "colref" || toks[i + 2].type === "rowref")) { b = toks[i + 2]; end = b.end; i += 2; }
        const rc = x => x.type === "cell" ? { r: x.row, c: x.col } : x.type === "colref" ? { r: 0, c: x.col } : { r: x.row, c: 0 };
        const p = rc(a), q = rc(b);
        const whole = a.type === "colref" ? "cols" : a.type === "rowref" ? "rows" : null;
        out.push({ sheet: sheet && sheet.name, start: sheet ? sheet.pos : a.pos, end,
          r1: whole === "cols" ? 0 : Math.min(p.r, q.r), r2: whole === "cols" ? MAX_ROWS - 1 : Math.max(p.r, q.r), c1: whole === "rows" ? 0 : Math.min(p.c, q.c), c2: whole === "rows" ? MAX_COLS - 1 : Math.max(p.c, q.c) });
        sheet = null;
      } else if (t.type !== "(" ) sheet = null;
    }
    return out;
  }

  Object.assign(E, { shiftFormula, cycleAbsolute, references });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

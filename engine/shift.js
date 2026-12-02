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


  // Rewrite a formula when rows or columns are inserted into / deleted from a sheet (Excel's rules): references move,
  // ranges grow or shrink, a reference to a deleted cell becomes #REF!.
  //   restructure(text, ownSheet, targetSheet, "rows" | "cols", "insert" | "delete", index, count)
  function restructure(text, ownSheet, target, axis, kind, index, count) {
    let toks;
    try { toks = E.lex(text); } catch (e) { return text; }
    const rows = axis === "rows", limit = rows ? MAX_ROWS : MAX_COLS, same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
    const isRef = t => t && (t.type === "cell" || t.type === "colref" || t.type === "rowref");
    const coord = t => t.type === "cell" ? (rows ? t.row : t.col) : t.type === "colref" ? (rows ? null : t.col) : (rows ? t.row : null);
    const withCoord = (t, v) => {
      if (t.type === "cell") { const r = rows ? v : t.row, c = rows ? t.col : v; return (t.absC ? "$" : "") + colName(c) + (t.absR ? "$" : "") + (r + 1); }
      if (t.type === "colref") return (t.abs ? "$" : "") + colName(v);
      return (t.abs ? "$" : "") + (v + 1);
    };
    const mapPoint = v => kind === "insert" ? (v >= index ? v + count : v) : (v < index ? v : v >= index + count ? v - count : null);
    const mapStart = v => kind === "insert" ? (v >= index ? v + count : v) : (v < index ? v : v >= index + count ? v - count : index);
    const mapEnd = v => kind === "insert" ? (v >= index ? v + count : v) : (v < index ? v : v >= index + count ? v - count : index - 1);
    const edits = [];
    let sheet = null, sheetPos = -1;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.type === "sheet") { sheet = t.value; sheetPos = t.pos; continue; }
      if (!isRef(t)) { if (t.type !== "(" && t.type !== "!") sheet = null; continue; }
      const applies = sheet ? same(sheet, target) : same(ownSheet, target), from = sheet ? sheetPos : t.pos;
      const isRange = toks[i + 1] && toks[i + 1].type === ":" && isRef(toks[i + 2]) && toks[i + 2].type === t.type;
      if (applies) {
        if (isRange) {
          const b = toks[i + 2], ca = coord(t), cb = coord(b);
          if (ca !== null && cb !== null) {
            const lo = Math.min(ca, cb), hi = Math.max(ca, cb), a2 = mapStart(lo), b2 = mapEnd(hi);
            if (b2 < a2 || b2 >= limit) edits.push([from, b.end, "#REF!"]);
            else if (a2 !== lo || b2 !== hi) edits.push([t.pos, b.end, withCoord(t, ca <= cb ? a2 : b2) + ":" + withCoord(b, ca <= cb ? b2 : a2)]);
          }
        } else {
          const v = coord(t);
          if (v !== null) { const n = mapPoint(v); if (n === null || n >= limit) edits.push([from, t.end, "#REF!"]); else if (n !== v) edits.push([t.pos, t.end, withCoord(t, n)]); }
        }
      }
      if (isRange) i += 2;
      sheet = null;
    }
    if (!edits.length) return text;
    let out = "", pos = 0;
    for (const [a, b, rep] of edits) { out += text.slice(pos, a) + rep; pos = b; }
    return out + text.slice(pos);
  }
  // a block of cells (r1..r2) after the same change; null when it is gone
  function restructureRange(rg, axis, kind, index, count) {
    const rows = axis === "rows", lo = rows ? rg.r1 : rg.c1, hi = rows ? rg.r2 : rg.c2;
    const s = kind === "insert" ? (lo >= index ? lo + count : lo) : (lo < index ? lo : lo >= index + count ? lo - count : index);
    const e = kind === "insert" ? (hi >= index ? hi + count : hi) : (hi < index ? hi : hi >= index + count ? hi - count : index - 1);
    if (e < s) return null;
    return rows ? { ...rg, r1: s, r2: e } : { ...rg, c1: s, c2: e };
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

  Object.assign(E, { restructure, restructureRange, shiftFormula, cycleAbsolute, references });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

// Find and replace over the cells of a sheet. Pure.
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); globalThis.HyadeCalcFind = module.exports; }
  else root.HyadeCalcFind = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // opts: { matchCase, whole, formulas }. Returns { test(text), replace(text, by), empty }
  function matcher(query, opts) {
    opts = opts || {};
    if (query === "") return { empty: true, test: () => false, replace: t => t };
    const body = opts.whole ? "^" + esc(query) + "$" : esc(query), re = new RegExp(body, opts.matchCase ? "g" : "gi");
    return { empty: false, test: text => { re.lastIndex = 0; return re.test(text); }, replace: (text, by) => text.replace(re, () => by) };
  }
  // the text of a cell that a search looks at
  const textOf = (cell, opts, shown) => cell.f != null && opts && opts.formulas ? "=" + cell.f : shown(cell);
  // every matching cell of a sheet: [{ r, c }] in reading order (rows first)
  function scan(sheet, m, opts, shown, limit) {
    if (m.empty) return [];
    const out = [];
    for (const [k, cell] of sheet.cells) { if (cell.v === undefined && cell.f == null) continue; const t = textOf(cell, opts, shown); if (t !== "" && m.test(t)) out.push({ r: Math.floor(k / 16384), c: k % 16384 }); }
    out.sort((a, b) => a.r - b.r || a.c - b.c);
    return limit ? out.slice(0, limit) : out;
  }
  // the next match after (r, c) in reading order, wrapping around; dir = 1 or -1
  function next(list, r, c, dir) {
    if (!list.length) return null;
    if (dir >= 0) { for (const p of list) if (p.r > r || (p.r === r && p.c > c)) return p; return list[0]; }
    for (let i = list.length - 1; i >= 0; i--) { const p = list[i]; if (p.r < r || (p.r === r && p.c < c)) return p; } return list[list.length - 1];
  }
  return { matcher, scan, next, textOf };
});

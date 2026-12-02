// Splitting a sheet into printed pages. Pure: sizes are in CSS pixels, paper and margins in points (1/72 in).
//   layout({ area:{r1,c1,r2,c2}, colSize(c), rowSize(r), paper:[w,h], landscape, margins:{t,r,b,l}, scale:{mode:"fixed"|"width"|"page", pct}, repeatRows })
//   -> { scale, pages:[{ r1, r2, c1, c2, rows:[[a,b],...], pageRow, pageCol }], cols, rowsCount }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HyadeCalcPrintLayout = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const PX_PT = 0.75;                                     // 1 CSS px = 0.75 pt
  const PAPER = { A4: [595.276, 841.89], A3: [841.89, 1190.551], Letter: [612, 792], Legal: [612, 1008] };
  const CM = 28.3465;                                     // points per cm
  const DEFAULTS = { paper: "A4", landscape: false, margins: { t: 1.9, r: 1.8, b: 1.9, l: 1.8 }, scale: { mode: "fixed", pct: 100 }, repeatRows: 0, gridlines: false, header: "", footer: "&P / &N", area: null, centerH: false };
  const sum = (size, a, b) => { let s = 0; for (let i = a; i <= b; i++) s += size(i); return s; };

  function paperSize(page) { const p = PAPER[page.paper] || PAPER.A4; return page.landscape ? [p[1], p[0]] : [p[0], p[1]]; }
  function layout(o) {
    const area = o.area; if (!area || area.r2 < area.r1 || area.c2 < area.c1) return { scale: 1, pages: [], cols: 0, rowsCount: 0 };
    const [pw, ph] = o.paper, m = o.margins;
    const availW = Math.max(40, pw - m.l - m.r), availH = Math.max(40, ph - m.t - m.b);
    const totalW = sum(o.colSize, area.c1, area.c2), totalH = sum(o.rowSize, area.r1, area.r2);
    let scale = (o.scale.pct || 100) / 100;
    if (o.scale.mode === "width") scale = Math.min(1, availW / (totalW * PX_PT));
    else if (o.scale.mode === "page") scale = Math.min(1, availW / (totalW * PX_PT), availH / (totalH * PX_PT));
    scale = Math.max(0.1, Math.min(4, scale));
    const W = availW / (PX_PT * scale), H = availH / (PX_PT * scale);         // the page, in sheet pixels
    // columns: greedy runs; a column wider than the page gets a page of its own
    const colRuns = []; for (let c = area.c1; c <= area.c2;) { let e = c, w = o.colSize(c); while (e + 1 <= area.c2 && w + o.colSize(e + 1) <= W + 0.01) { e++; w += o.colSize(e); } colRuns.push([c, e]); c = e + 1; }
    // rows: the repeated rows are on every page after the first
    const rep = Math.max(0, Math.min(o.repeatRows || 0, area.r2 - area.r1)), repEnd = area.r1 + rep - 1, repH = rep ? sum(o.rowSize, area.r1, repEnd) : 0;
    const rowRuns = [];
    for (let r = area.r1; r <= area.r2;) {
      const first = rowRuns.length === 0, room = H - (first ? 0 : repH); let e = r, h = o.rowSize(r);
      while (e + 1 <= area.r2 && h + o.rowSize(e + 1) <= room + 0.01) { e++; h += o.rowSize(e); }
      rowRuns.push([r, e]); r = e + 1;
    }
    const pages = [];
    for (let j = 0; j < colRuns.length; j++) for (let i = 0; i < rowRuns.length; i++) {
      const [r1, r2] = rowRuns[i], [c1, c2] = colRuns[j], rows = [];
      if (i > 0 && rep) rows.push([area.r1, repEnd]);
      rows.push([r1, r2]);
      pages.push({ r1, r2, c1, c2, rows, pageRow: i, pageCol: j });
    }
    return { scale, pages, cols: colRuns.length, rowsCount: rowRuns.length };
  }
  const withDefaults = page => ({ ...DEFAULTS, ...(page || {}), margins: { ...DEFAULTS.margins, ...((page && page.margins) || {}) }, scale: { ...DEFAULTS.scale, ...((page && page.scale) || {}) } });
  // "&P / &N" -> "2 / 5"; &D date, &S sheet name, &F file name
  const fill = (text, v) => String(text || "").replace(/&([PNDSF&])/g, (_, k) => k === "&" ? "&" : k === "P" ? v.page : k === "N" ? v.pages : k === "D" ? v.date : k === "S" ? v.sheet : v.file);
  return { layout, paperSize, withDefaults, fill, PAPER, CM, PX_PT, DEFAULTS };
});

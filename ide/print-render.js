// Painting a printed page on a canvas: cells, fills, borders, merges, pictures and charts, always dark-on-white.
// Uses the grid's own cell painter (G.drawCell) so text and number formats match the screen.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, L = window.HyadeCalcPrintLayout, M = window.HyadeCalcModel;
  const MAX_COLS = M.MAX_COLS;
  const INK = { bg: "#ffffff", line: "#c8c8c8", text: "#000000", num: "#000000", err: "#c0392b", accent: "#000000" };
  const images = new Map();
  const imageOf = o => {
    const hit = images.get(o.id);
    if (hit && hit.src === o.src) return hit.promise;
    const promise = new Promise(resolve => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = o.src; });
    images.set(o.id, { src: o.src, promise }); return promise;
  };

  // the cells to print: the used range, grown to take in pictures and charts
  function autoArea(sheet) {
    const used = sheet.usedRange();
    let r1 = used ? used.r1 : 0, c1 = used ? used.c1 : 0, r2 = used ? used.r2 : -1, c2 = used ? used.c2 : -1;
    for (const o of sheet.objects) {
      const right = sheet.cols.offset(o.c) + o.dx + o.w, bottom = sheet.rows.offset(o.r) + o.dy + o.h;
      c2 = Math.max(c2, sheet.cols.indexAt(Math.max(0, right - 1))); r2 = Math.max(r2, sheet.rows.indexAt(Math.max(0, bottom - 1)));
      if (r2 >= 0 && !used) { r1 = 0; c1 = 0; }
    }
    return r2 < 0 || c2 < 0 ? null : { r1, c1, r2: Math.min(r2, M.MAX_ROWS - 1), c2: Math.min(c2, MAX_COLS - 1) };
  }
  function plan(sheet, pageSettings) {
    const page = L.withDefaults(pageSettings), area = page.area || autoArea(sheet);
    const m = page.margins, pt = L.CM;
    const result = L.layout({ area, colSize: c => sheet.cols.size(c), rowSize: r => sheet.rows.size(r), paper: L.paperSize(page), margins: { t: m.t * pt, r: m.r * pt, b: m.b * pt, l: m.l * pt }, scale: page.scale, repeatRows: page.repeatRows });
    return { page, area, ...result };
  }

  async function drawPage(canvas, sheet, wb, planned, index, dpi, ctxInfo) {
    const { page, scale } = planned, pg = planned.pages[index], [pw, ph] = L.paperSize(page), k = dpi / 72;
    canvas.width = Math.round(pw * k); canvas.height = Math.round(ph * k);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const m = page.margins, ml = m.l * L.CM, mt = m.t * L.CM, availW = pw - ml - m.r * L.CM;
    const s = L.PX_PT * scale * k;                                          // sheet px -> device px
    const x0 = (page.centerH ? Math.max(0, (availW - (sheet.cols.offset(pg.c2 + 1) - sheet.cols.offset(pg.c1)) * L.PX_PT * scale) / 2) : 0) + ml;
    const xOf = c => (sheet.cols.offset(c) - sheet.cols.offset(pg.c1)) * s + x0 * k;
    const target = { ctx, colors: INK, spill: true };
    let segTop = mt * k;
    for (const [a, b] of pg.rows) {
      const yOf = r => segTop + (sheet.rows.offset(r) - sheet.rows.offset(a)) * s;
      const left = xOf(pg.c1), right = xOf(pg.c2 + 1), top = yOf(a), bottom = yOf(b + 1);
      ctx.save(); ctx.beginPath(); ctx.rect(left, top, right - left, bottom - top); ctx.clip();
      // gridlines
      if (page.gridlines) {
        ctx.strokeStyle = INK.line; ctx.lineWidth = Math.max(1, k * 0.5); ctx.beginPath();
        for (let c = pg.c1; c <= pg.c2 + 1; c++) { const x = Math.round(xOf(c)) + 0.5; ctx.moveTo(x, top); ctx.lineTo(x, bottom); }
        for (let r = a; r <= b + 1; r++) { const y = Math.round(yOf(r)) + 0.5; ctx.moveTo(left, y); ctx.lineTo(right, y); }
        ctx.stroke();
      }
      const mv = sheet.merges.filter(mm => mm.r2 >= a && mm.r1 <= b && mm.c2 >= pg.c1 && mm.c1 <= pg.c2);
      const inMerge = (r, c) => { for (const mm of mv) if (r >= mm.r1 && r <= mm.r2 && c >= mm.c1 && c <= mm.c2) return true; return false; };
      const list = [];
      const take = (r, c, cell) => { if (!mv.length || !inMerge(r, c)) list.push(r, c, cell); };
      if ((b - a + 1) * (pg.c2 - pg.c1 + 1) <= sheet.cells.size) { for (let r = a; r <= b; r++) for (let c = pg.c1; c <= pg.c2; c++) { const cell = sheet.get(r, c); if (cell) take(r, c, cell); } }
      else for (const [key, cell] of sheet.cells) { const r = Math.floor(key / MAX_COLS), c = key % MAX_COLS; if (r >= a && r <= b && c >= pg.c1 && c <= pg.c2) take(r, c, cell); }
      const box = (r, c, mm) => mm ? { x: xOf(mm.c1), y: yOf(mm.r1), x2: xOf(mm.c2 + 1), y2: yOf(mm.r2 + 1) } : { x: xOf(c), y: yOf(r), x2: xOf(c + 1), y2: yOf(r + 1) };
      const fill = (bx, color) => { ctx.fillStyle = color; ctx.fillRect(bx.x, bx.y, bx.x2 - bx.x, bx.y2 - bx.y); };
      // whole-column and whole-row fills, then each cell's own
      for (const [c, id] of sheet.colStyles) if (c >= pg.c1 && c <= pg.c2) { const fl = wb.style(id).fl; if (fl) fill({ x: xOf(c), y: top, x2: xOf(c + 1), y2: bottom }, fl); }
      for (const [r, id] of sheet.rowStyles) if (r >= a && r <= b) { const fl = wb.style(id).fl; if (fl) fill({ x: left, y: yOf(r), x2: right, y2: yOf(r + 1) }, fl); }
      for (let i = 0; i < list.length; i += 3) { const cell = list[i + 2]; if (!cell.s) continue; const fl = wb.style(cell.s).fl; if (fl) fill(box(list[i], list[i + 1]), fl); }
      for (const mm of mv) { const top0 = sheet.get(mm.r1, mm.c1), fl = wb.style(top0 ? top0.s || 0 : sheet.defaultStyle(mm.r1, mm.c1)).fl; if (fl) fill(box(0, 0, mm), fl); }
      const cfm = G.cfBlock(sheet, a, b, pg.c1, pg.c2);
      if (cfm) for (const [key, res] of cfm) { const f = G.cfFill(res); if (f) { const r = Math.floor(key / MAX_COLS), c = key % MAX_COLS; fill(box(r, c, sheet.mergeAt(r, c)), f); } }
      if (cfm) for (const [key, res] of cfm) { if (res.bar || res.icon) { const r = Math.floor(key / MAX_COLS), c = key % MAX_COLS; G.cfDecorate(ctx, res, box(r, c)); } }
      // borders
      const sides = (bd, bx) => {
        for (const side of ["t", "r", "b", "l"]) {
          const bb = bd[side]; if (!bb) continue;
          const kind = bb[0], w = (kind === 2 ? 2 : kind === 3 ? 3 : 1) * Math.max(1, k * 0.6);
          ctx.strokeStyle = bb[1] || "#000"; ctx.lineWidth = w; ctx.setLineDash(kind === 4 ? [5 * k * 0.6, 3 * k * 0.6] : kind === 5 ? [1.5 * k * 0.6, 2.5 * k * 0.6] : []);
          ctx.beginPath();
          if (side === "t") { ctx.moveTo(bx.x, bx.y); ctx.lineTo(bx.x2, bx.y); } else if (side === "b") { ctx.moveTo(bx.x, bx.y2); ctx.lineTo(bx.x2, bx.y2); }
          else if (side === "l") { ctx.moveTo(bx.x, bx.y); ctx.lineTo(bx.x, bx.y2); } else { ctx.moveTo(bx.x2, bx.y); ctx.lineTo(bx.x2, bx.y2); }
          ctx.stroke();
        }
        ctx.setLineDash([]);
      };
      for (let i = 0; i < list.length; i += 3) { const cell = list[i + 2]; if (!cell.s) continue; const bd = wb.style(cell.s).bd; if (bd) sides(bd, box(list[i], list[i + 1])); }
      for (const mm of mv) { const top0 = sheet.get(mm.r1, mm.c1); if (top0 && top0.s && wb.style(top0.s).bd) sides(wb.style(top0.s).bd, box(0, 0, mm)); }
      // text: the grid's own painter, with the page's scale applied
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < list.length; i += 3) { const res = cfm && cfm.get(list[i] * MAX_COLS + list[i + 1]); if (res && res.hideValue) continue; paintCell(ctx, sheet, list[i], list[i + 1], list[i + 2], pg.c2, box(list[i], list[i + 1]), target, s, res && res.style); }
      for (const mm of mv) { const top0 = sheet.get(mm.r1, mm.c1); if (top0) paintCell(ctx, sheet, mm.r1, mm.c1, top0, pg.c2, box(0, 0, mm), { ctx, colors: INK, spill: false }, s); }
      ctx.restore();
      for (const sp of sheet.sparklines || []) { const r = sp.cell.r, c = sp.cell.c; if (r >= a && r <= b && c >= pg.c1 && c <= pg.c2 && window.HyadeCalcSparkline) { const bx = box(r, c); ctx.save(); ctx.translate(bx.x, bx.y); ctx.scale(s, s); G.drawSparkline(ctx, sheet, sp, { x: 0, y: 0, x2: (bx.x2 - bx.x) / s, y2: (bx.y2 - bx.y) / s }, { axis: "#888" }); ctx.restore(); } }
      // pictures and charts that sit on this part of the page
      for (const o of sheet.objects) {
        const ox = xOf(o.c) + o.dx * s, oy = yOf(o.r) + o.dy * s, ow = o.w * s, oh = o.h * s;
        if (ox + ow < left || ox > right || oy + oh < top || oy > bottom) continue;
        if (o.type === "image") { const img = await imageOf(o); if (img) ctx.drawImage(img, ox, oy, ow, oh); }
        else if (o.type === "chart" && HC.Objects) {
          const cv = document.createElement("canvas"); HC.Objects.drawChart(cv, o, o.w, o.h, { bg: "#ffffff", text: "#222222", muted: "#666666", grid: "#dddddd" }, Math.max(1, s));
          ctx.drawImage(cv, ox, oy, ow, oh);
        }
      }
      ctx.restore();
      segTop = bottom;
    }
    // header and footer (inside the margins, centred)
    const info = ctxInfo || {};
    const v = { page: index + 1, pages: planned.pages.length, date: new Date().toLocaleDateString(HC.i18n.locale || undefined), sheet: sheet.name, file: info.file || "" };
    ctx.fillStyle = "#555"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `${9 * k}px Inter, "Segoe UI", system-ui, sans-serif`;
    if (page.header) ctx.fillText(L.fill(page.header, v), pw * k / 2, mt * k / 2);
    if (page.footer) ctx.fillText(L.fill(page.footer, v), pw * k / 2, (ph - m.b * L.CM / 2) * k);
    return canvas;
  }
  // one cell: the grid draws in sheet pixels, so scale the context to the page for the duration
  function paintCell(ctx, sheet, r, c, cell, lastCol, bx, target, s, ov) {
    ctx.save();
    ctx.translate(bx.x, bx.y); ctx.scale(s, s);
    const local = { x: 0, y: 0, x2: (bx.x2 - bx.x) / s, y2: (bx.y2 - bx.y) / s };
    G.drawCell(sheet, r, c, cell, lastCol, local, target, ov);
    ctx.restore();
  }
  HC.PrintRender = { plan, drawPage, autoArea };
})();

// Sparklines: tiny charts that live in one cell. Pure: drawing goes to any 2D context.
//   spark: { id, cell:{r,c}, range:{r1,c1,r2,c2,sheet?}, kind:"line"|"column"|"winloss", color, negColor, markers, axis:"auto"|"zero" }
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); globalThis.HyadeCalcSparkline = module.exports; }
  else root.HyadeCalcSparkline = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const KINDS = ["line", "column", "winloss"];
  const isColor = c => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c);
  function clean(s, maxRows, maxCols) {
    if (!s || typeof s !== "object" || !KINDS.includes(s.kind)) return null;
    const c = s.cell, g = s.range;
    if (!c || !Number.isInteger(c.r) || !Number.isInteger(c.c) || c.r < 0 || c.c < 0 || c.r >= maxRows || c.c >= maxCols) return null;
    if (!g || ![g.r1, g.c1, g.r2, g.c2].every(Number.isInteger) || g.r1 < 0 || g.c1 < 0 || g.r2 < g.r1 || g.c2 < g.c1 || g.r2 >= maxRows || g.c2 >= maxCols) return null;
    const out = { id: String(s.id || ""), cell: { r: c.r, c: c.c }, range: { r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2 }, kind: s.kind, color: isColor(s.color) ? s.color.toLowerCase() : "#4c8dff", negColor: isColor(s.negColor) ? s.negColor.toLowerCase() : "#e5484d" };
    if (typeof g === "object" && typeof s.range.sheet === "string" && s.range.sheet) out.range.sheet = s.range.sheet;
    if (s.markers === true) out.markers = true;
    if (s.axis === "zero") out.axis = "zero";
    return out;
  }
  // the numbers of the range in reading order (null where there is no number)
  const series = (spark, valueAt) => { const g = spark.range, out = []; if (g.r1 === g.r2) for (let c = g.c1; c <= g.c2; c++) out.push(valueAt(g.r1, c)); else for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) out.push(valueAt(r, c)); return out.map(v => typeof v === "number" && Number.isFinite(v) ? v : null); };

  // Draw into the box { x, y, x2, y2 }. colors: { axis } for the zero line.
  function draw(ctx, spark, values, box, colors) {
    const nums = values.filter(v => v !== null); if (!nums.length) return false;
    const pad = 3, x0 = box.x + pad + 1, x1 = box.x2 - pad - 1, y0 = box.y + pad, y1 = box.y2 - pad; if (x1 - x0 < 6 || y1 - y0 < 4) return false;
    const n = values.length;
    let lo = Math.min(...nums), hi = Math.max(...nums);
    if (spark.kind === "column" && spark.axis !== "auto" && false) lo = lo;
    if (spark.kind !== "line" || spark.axis === "zero") { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (lo === hi) { lo -= 1; hi += 1; }
    const yOf = v => y1 - (v - lo) / (hi - lo) * (y1 - y0), zero = yOf(0);
    ctx.save(); ctx.beginPath(); ctx.rect(box.x, box.y, box.x2 - box.x, box.y2 - box.y); ctx.clip();
    if (spark.kind === "line") {
      const xOf = i => n === 1 ? (x0 + x1) / 2 : x0 + i * (x1 - x0) / (n - 1);
      ctx.strokeStyle = spark.color; ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.beginPath(); let pen = false;
      values.forEach((v, i) => { if (v === null) { pen = false; return; } if (!pen) { ctx.moveTo(xOf(i), yOf(v)); pen = true; } else ctx.lineTo(xOf(i), yOf(v)); });
      ctx.stroke();
      if (spark.markers || nums.length === 1) {
        const mx = Math.max(...nums), mn = Math.min(...nums);
        values.forEach((v, i) => { if (v === null) return; const peak = spark.markers && (v === mx || v === mn); if (!spark.markers && nums.length !== 1) return; ctx.fillStyle = peak && v === mn && mn !== mx ? spark.negColor : spark.color; ctx.beginPath(); ctx.arc(xOf(i), yOf(v), peak ? 2.4 : 1.8, 0, Math.PI * 2); ctx.fill(); });
      }
    } else {
      const slot = (x1 - x0) / n, w = Math.max(1, slot * 0.7);
      values.forEach((v, i) => {
        if (v === null) return;
        const cx = x0 + slot * (i + 0.5);
        if (spark.kind === "winloss") { if (v === 0) { ctx.fillStyle = colors && colors.axis || "#888"; ctx.fillRect(cx - w / 2, (y0 + y1) / 2 - 0.5, w, 1); return; } ctx.fillStyle = v > 0 ? spark.color : spark.negColor; const h = (y1 - y0) / 2 - 1; ctx.fillRect(cx - w / 2, v > 0 ? (y0 + y1) / 2 - h : (y0 + y1) / 2 + 1, w, h); return; }
        ctx.fillStyle = v < 0 ? spark.negColor : spark.color; const top = Math.min(yOf(v), zero), h = Math.max(1, Math.abs(yOf(v) - zero)); ctx.fillRect(cx - w / 2, top, w, h);
      });
    }
    ctx.restore(); return true;
  }
  return { KINDS, clean, series, draw };
});

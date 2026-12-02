// Charts: the data of a chart from a block of cells, the axes, and the drawing on a canvas.
// Pure (no DOM besides the canvas context you pass in), so the numbers are tested in Node (test/charts.test.js).
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};

  const KINDS = ["column", "bar", "line", "area", "pie", "doughnut", "scatter", "radar"];
  const PALETTE = ["#4c8dff", "#ff8a4c", "#30a46c", "#b48cff", "#ffb224", "#e93d82", "#12a594", "#e5484d"];
  const FONT = '"Inter", "Segoe UI", system-ui, sans-serif';

  // ------------------------------------------------------------------ the data
  const num = v => typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
  const label = v => v == null ? "" : typeof v === "object" && v.err ? v.err : typeof v === "number" ? (E.numfmt ? E.numfmt.general(v, ".") : String(v)) : String(v);
  const transpose = m => m[0].map((_, j) => m.map(row => row[j]));
  // matrix: rows of cell values (numbers, text, null). Series are columns unless spec.byRows (null: whichever there are fewer of).
  function buildData(spec, matrix) {
    if (!matrix || !matrix.length || !matrix[0].length) return { categories: [], series: [], xs: null };
    const byRows = spec.byRows == null ? matrix[0].length > matrix.length : !!spec.byRows;
    const m = byRows ? transpose(matrix) : matrix;
    const headRow = spec.headRow !== false && m.length > 1, headCol = spec.headCol !== false && m[0].length > 1;
    const body = m.slice(headRow ? 1 : 0);
    const categories = body.map((row, i) => headCol ? row[0] : i + 1);
    const series = [];
    for (let j = headCol ? 1 : 0; j < m[0].length; j++) series.push({ name: headRow ? label(m[0][j]) || `Series ${series.length + 1}` : `Series ${series.length + 1}`, values: body.map(row => num(row[j])) });
    let xs = null;
    if (spec.kind === "scatter") { xs = categories.map((c, i) => num(c) ?? i + 1); }
    return { categories, series, xs };
  }

  // The data of a chart whose series point at their own ranges (as charts read from an .xlsx file do):
  // sources = { cat: range|null, series: [{ name: text|range, val: range, x: range|null }] }; getRange(range) -> the values, row by row.
  function buildFromSources(spec, getRange) {
    const src = spec.sources, flat = r => { const m = getRange(r) || []; return [].concat(...m); };
    const series = src.series.map((s, i) => ({ name: s.name && typeof s.name === "object" ? label(flat(s.name)[0]) || `Series ${i + 1}` : (s.name || `Series ${i + 1}`), values: flat(s.val).map(num) }));
    const n = Math.max(0, ...series.map(s => s.values.length));
    let categories = src.cat ? flat(src.cat) : null, xs = null;
    if (spec.kind === "scatter") { const first = src.series.find(s => s.x); xs = first ? flat(first.x).map((v, i) => num(v) ?? i + 1) : Array.from({ length: n }, (_, i) => i + 1); categories = xs; }
    if (!categories) categories = Array.from({ length: n }, (_, i) => i + 1);
    return { categories, series, xs };
  }

  // ------------------------------------------------------------------ axes
  const clean = x => Number(x.toPrecision(12));
  function niceScale(min, max, maxTicks) {
    maxTicks = maxTicks || 6;
    if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1; }
    if (min === max) { if (min === 0) max = 1; else { const d = Math.abs(min) * 0.1; min -= d; max += d; } }
    const rough = (max - min) / (maxTicks - 1), pow = Math.pow(10, Math.floor(Math.log10(rough))), f = rough / pow;
    const step = clean((f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow);
    const lo = clean(Math.floor(min / step) * step), hi = clean(Math.ceil(max / step) * step), ticks = [];
    for (let v = lo; v <= hi + step / 1e6; v = clean(v + step)) ticks.push(v);
    return { min: lo, max: hi, step, ticks };
  }
  function tickLabel(v) { const a = Math.abs(v); if (a >= 1e9) return clean(v / 1e9) + "B"; if (a >= 1e6) return clean(v / 1e6) + "M"; if (a >= 1e4) return clean(v / 1e3) + "k"; return String(clean(v)); }
  // the range of values a cartesian chart needs
  function valueRange(spec, data) {
    let min = Infinity, max = -Infinity;
    const stacked = !!spec.stacked && (spec.kind === "column" || spec.kind === "bar" || spec.kind === "area");
    if (stacked) {
      for (let i = 0; i < data.categories.length; i++) { let pos = 0, neg = 0; for (const s of data.series) { const v = s.values[i]; if (v == null) continue; if (v >= 0) pos += v; else neg += v; } min = Math.min(min, neg); max = Math.max(max, pos); }
    } else for (const s of data.series) for (const v of s.values) if (v != null) { if (v < min) min = v; if (v > max) max = v; }
    if (min === Infinity) { min = 0; max = 1; }
    if (spec.kind === "column" || spec.kind === "bar" || spec.kind === "area") { min = Math.min(min, 0); max = Math.max(max, 0); }
    return niceScale(min, max, 6);
  }

  // ------------------------------------------------------------------ drawing
  const colorOf = (spec, i) => (spec.colors && spec.colors[i]) || PALETTE[i % PALETTE.length];
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function curve(ctx, pts, smooth) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (!smooth || pts.length < 3) { for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); return; }
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      ctx.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
    }
  }
  // runs of non-null points (a gap breaks the line)
  function runs(points) { const out = []; let cur = []; for (const p of points) { if (p) cur.push(p); else { if (cur.length) out.push(cur); cur = []; } } if (cur.length) out.push(cur); return out; }

  // draw(ctx, w, h, spec, data, theme) -> shapes (for hover): [{ k: "rect"|"circle"|"arc", ..., info: { series, category, value } }]
  // theme: { bg, text, muted, grid }
  function draw(ctx, w, h, spec, data, theme) {
    const shapes = [], kind = KINDS.includes(spec.kind) ? spec.kind : "column";
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = theme.bg; rr(ctx, 0, 0, w, h, 10); ctx.fill();
    ctx.textBaseline = "middle";
    const pad = 12;
    let x0 = pad, y0 = pad, x1 = w - pad, y1 = h - pad;

    if (spec.title) { ctx.font = `600 14px ${FONT}`; ctx.fillStyle = theme.text; ctx.textAlign = "center"; ctx.fillText(spec.title, w / 2, y0 + 8, w - 2 * pad); y0 += 28; }

    // the legend
    const radial = kind === "pie" || kind === "doughnut";
    const items = radial ? data.categories.map((c, i) => ({ name: label(c), color: colorOf(spec, i) })) : data.series.map((s, i) => ({ name: s.name, color: colorOf(spec, i) }));
    const pos = spec.legend === undefined ? "bottom" : spec.legend;
    if (pos && pos !== "none" && items.length > (radial ? 0 : 1) || (pos && pos !== "none" && radial && items.length)) {
      ctx.font = `12px ${FONT}`; ctx.textAlign = "left";
      const widths = items.map(it => ctx.measureText(it.name).width + 24);
      if (pos === "right" || pos === "left") {
        const lw = Math.min(Math.max(...widths, 40), w * 0.3);
        const lx = pos === "right" ? x1 - lw : x0, ly = y0 + (y1 - y0) / 2 - items.length * 10;
        items.forEach((it, i) => { ctx.fillStyle = it.color; rr(ctx, lx, ly + i * 20 - 5, 10, 10, 2); ctx.fill(); ctx.fillStyle = theme.text; ctx.fillText(it.name, lx + 16, ly + i * 20, lw - 16); });
        if (pos === "right") x1 -= lw + 10; else x0 += lw + 10;
      } else {
        let lines = [[]], used = 0; const maxW = x1 - x0;
        items.forEach((it, i) => { if (used + widths[i] > maxW && lines[lines.length - 1].length) { lines.push([]); used = 0; } lines[lines.length - 1].push([it, widths[i]]); used += widths[i] + 6; });
        const lh = 20 * lines.length, ly0 = pos === "top" ? y0 : y1 - lh;
        lines.forEach((line, li) => {
          const total = line.reduce((a, [, wd]) => a + wd + 6, -6); let lx = x0 + (x1 - x0 - total) / 2;
          line.forEach(([it, wd]) => { ctx.fillStyle = it.color; rr(ctx, lx, ly0 + li * 20 + 5, 10, 10, 2); ctx.fill(); ctx.fillStyle = theme.text; ctx.fillText(it.name, lx + 16, ly0 + li * 20 + 10, wd); lx += wd + 6; });
        });
        if (pos === "top") y0 += lh + 4; else y1 -= lh + 4;
      }
    }

    if (!data.series.length || !data.categories.length) {
      ctx.fillStyle = theme.muted; ctx.textAlign = "center"; ctx.font = `13px ${FONT}`; ctx.fillText(spec.emptyText || "No data", (x0 + x1) / 2, (y0 + y1) / 2); ctx.restore(); return shapes;
    }

    if (radial) drawRadial(ctx, spec, data, theme, { x0, y0, x1, y1 }, shapes, kind === "doughnut");
    else if (kind === "radar") drawRadar(ctx, spec, data, theme, { x0, y0, x1, y1 }, shapes);
    else drawCartesian(ctx, spec, data, theme, { x0, y0, x1, y1 }, shapes, kind);
    ctx.restore();
    return shapes;
  }

  function drawCartesian(ctx, spec, data, theme, box, shapes, kind) {
    const horizontal = kind === "bar", scatter = kind === "scatter", stacked = !!spec.stacked && (kind === "column" || kind === "bar" || kind === "area");
    const cats = data.categories.length, S = data.series.length;
    let { x0, y0, x1, y1 } = box;
    ctx.font = `11.5px ${FONT}`;
    const scale = scatter ? niceScale(Math.min(...data.series.flatMap(s => s.values.filter(v => v != null)), 0 + Infinity), Math.max(...data.series.flatMap(s => s.values.filter(v => v != null)), -Infinity), 6) : valueRange(spec, data);
    const xscale = scatter ? niceScale(Math.min(...data.xs), Math.max(...data.xs), 6) : null;
    const tickText = scale.ticks.map(tickLabel), xTickText = scatter ? xscale.ticks.map(tickLabel) : null;
    const maxTick = Math.max(...(horizontal ? data.categories.map(c => ctx.measureText(label(c)).width) : tickText.map(t => ctx.measureText(t).width)), 10);
    const yTitle = horizontal ? spec.xTitle : spec.yTitle, xTitle = horizontal ? spec.yTitle : spec.xTitle;
    const left = x0 + (yTitle ? 18 : 0) + Math.min(maxTick, 110) + 10, bottom = y1 - (xTitle ? 18 : 0) - 22, right = x1 - 6, top = y0 + 8;
    if (right - left < 20 || bottom - top < 20) return;
    ctx.strokeStyle = theme.grid; ctx.lineWidth = 1; ctx.fillStyle = theme.muted;
    const vx = v => left + (v - scale.min) / (scale.max - scale.min) * (right - left), vy = v => bottom - (v - scale.min) / (scale.max - scale.min) * (bottom - top);
    const sx = v => left + (v - xscale.min) / (xscale.max - xscale.min) * (right - left);
    // gridlines and value labels
    ctx.textAlign = horizontal ? "center" : "right";
    scale.ticks.forEach((t, i) => {
      ctx.beginPath();
      if (horizontal) { const x = Math.round(vx(t)) + 0.5; ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.fillText(tickText[i], x, bottom + 14); }
      else { const y = Math.round(vy(t)) + 0.5; if (spec.gridlines !== false) { ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke(); } ctx.fillText(tickText[i], left - 8, y); }
    });
    if (scatter) { ctx.textAlign = "center"; xscale.ticks.forEach((t, i) => { const x = Math.round(sx(t)) + 0.5; if (spec.gridlines !== false) { ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); } ctx.fillText(xTickText[i], x, bottom + 14); }); }
    // the axis lines
    ctx.strokeStyle = theme.muted; ctx.beginPath();
    if (horizontal) { const x = Math.round(vx(Math.max(scale.min, 0))) + 0.5; ctx.moveTo(x, top); ctx.lineTo(x, bottom); }
    else { const y = Math.round(vy(Math.max(scale.min, Math.min(0, scale.max)))) + 0.5; ctx.moveTo(left, y); ctx.lineTo(right, y); }
    ctx.stroke();
    // axis titles
    ctx.fillStyle = theme.muted; ctx.font = `600 11.5px ${FONT}`; ctx.textAlign = "center";
    if (xTitle) ctx.fillText(xTitle, (left + right) / 2, y1 - 6);
    if (yTitle) { ctx.save(); ctx.translate(x0 + 6, (top + bottom) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(yTitle, 0, 0); ctx.restore(); }
    ctx.font = `11.5px ${FONT}`;

    const catSlot = horizontal ? (bottom - top) / cats : (right - left) / cats;
    // category labels, thinned out when they would touch
    if (!scatter) {
      ctx.fillStyle = theme.muted;
      const every = Math.max(1, Math.ceil(Math.max(...data.categories.map(c => ctx.measureText(label(c)).width), 8) / Math.max(catSlot, 1) * (horizontal ? 0 : 1.15)));
      data.categories.forEach((c, i) => {
        if (i % every) return;
        if (horizontal) { ctx.textAlign = "right"; ctx.fillText(label(c), left - 8, top + (i + 0.5) * catSlot, 110); }
        else { ctx.textAlign = "center"; ctx.fillText(label(c), left + (i + 0.5) * catSlot, bottom + 14, catSlot * every - 4); }
      });
    }
    const labels = (text, x, y, align) => { if (!spec.labels) return; ctx.fillStyle = theme.text; ctx.font = `11px ${FONT}`; ctx.textAlign = align || "center"; ctx.fillText(text, x, y); ctx.font = `11.5px ${FONT}`; };

    if (kind === "column" || kind === "bar") {
      const group = catSlot * 0.72, barW = stacked ? group : group / S, zero = horizontal ? vx(Math.max(scale.min, Math.min(0, scale.max))) : vy(Math.max(scale.min, Math.min(0, scale.max)));
      for (let i = 0; i < cats; i++) {
        let posBase = 0, negBase = 0;
        data.series.forEach((s, si) => {
          const v = s.values[i]; if (v == null) return;
          const from = stacked ? (v >= 0 ? posBase : negBase) : 0, to = from + v;
          if (stacked) { if (v >= 0) posBase = to; else negBase = to; }
          ctx.fillStyle = colorOf(spec, si);
          const info = { series: s.name, category: label(data.categories[i]), value: v };
          if (horizontal) {
            const y = top + i * catSlot + (catSlot - group) / 2 + (stacked ? 0 : si * barW), xa = vx(stacked ? from : 0), xb = vx(to);
            const r = { x: Math.min(xa, xb), y: y + 1, w: Math.abs(xb - xa), h: barW - 2 }; ctx.fillRect(r.x, r.y, Math.max(r.w, 1), r.h); shapes.push({ k: "rect", ...r, info });
            labels(String(clean(v)), xb + (v >= 0 ? 4 : -4), y + barW / 2, v >= 0 ? "left" : "right");
          } else {
            const x = left + i * catSlot + (catSlot - group) / 2 + (stacked ? 0 : si * barW), ya = vy(stacked ? from : 0), yb = vy(to);
            const r = { x: x + 1, y: Math.min(ya, yb), w: barW - 2, h: Math.abs(yb - ya) }; ctx.fillRect(r.x, r.y, r.w, Math.max(r.h, 1)); shapes.push({ k: "rect", ...r, info });
            labels(String(clean(v)), x + barW / 2, yb + (v >= 0 ? -8 : 10));
          }
        });
      }
      void zero;
    } else if (kind === "line" || kind === "area") {
      const acc = new Array(cats).fill(0);
      data.series.forEach((s, si) => {
        const color = colorOf(spec, si);
        const pts = s.values.map((v, i) => { if (v == null) return null; const base = stacked ? acc[i] : 0; if (stacked) acc[i] += v; return { x: left + (kind === "area" && cats > 1 ? i / (cats - 1) * (right - left) : (i + 0.5) * catSlot), y: vy(stacked ? base + v : v), y0: vy(stacked ? base : Math.max(scale.min, 0)), v, i }; });
        for (const run of runs(pts)) {
          if (kind === "area") {
            ctx.beginPath(); curve(ctx, run.map(p => [p.x, p.y]), spec.smooth); ctx.lineTo(run[run.length - 1].x, run[run.length - 1].y0); for (let k = run.length - 1; k >= 0; k--) ctx.lineTo(run[k].x, run[k].y0); ctx.closePath();
            ctx.globalAlpha = 0.35; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1;
          }
          ctx.beginPath(); curve(ctx, run.map(p => [p.x, p.y]), spec.smooth); ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.stroke();
        }
        for (const p of pts) if (p) {
          if (kind === "line" && spec.markers !== false) { ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fillStyle = theme.bg; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke(); }
          shapes.push({ k: "circle", x: p.x, y: p.y, r: 8, info: { series: s.name, category: label(data.categories[p.i]), value: p.v } });
          labels(String(clean(p.v)), p.x, p.y - 10);
        }
      });
    } else {                                                          // scatter
      data.series.forEach((s, si) => {
        const color = colorOf(spec, si);
        s.values.forEach((v, i) => { if (v == null) return; const x = sx(data.xs[i]), y = vy(v); ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.globalAlpha = 0.85; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1; shapes.push({ k: "circle", x, y, r: 8, info: { series: s.name, category: String(data.xs[i]), value: v } }); labels(String(clean(v)), x, y - 10); });
      });
    }
  }

  function drawRadial(ctx, spec, data, theme, box, shapes, ring) {
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, R = Math.max(10, Math.min(box.x1 - box.x0, box.y1 - box.y0) / 2 - (spec.labels ? 22 : 6));
    const values = data.series[0].values.map(v => v != null && v > 0 ? v : 0), total = values.reduce((a, b) => a + b, 0);
    if (!total) { ctx.fillStyle = theme.muted; ctx.textAlign = "center"; ctx.fillText(spec.emptyText || "No data", cx, cy); return; }
    let a = -Math.PI / 2;
    values.forEach((v, i) => {
      const da = v / total * Math.PI * 2, r0 = ring ? R * 0.58 : 0;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.arc(cx, cy, R, a, a + da); ctx.arc(cx, cy, r0, a + da, a, true); ctx.closePath();
      ctx.fillStyle = colorOf(spec, i); ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = theme.bg; ctx.stroke();
      shapes.push({ k: "arc", cx, cy, r0, r1: R, a0: a, a1: a + da, info: { series: data.series[0].name, category: label(data.categories[i]), value: data.series[0].values[i], share: v / total } });
      if (spec.labels && v > 0) { const m = a + da / 2, rr0 = R + 12; ctx.fillStyle = theme.text; ctx.font = `11px ${FONT}`; ctx.textAlign = Math.cos(m) >= 0 ? "left" : "right"; ctx.fillText(Math.round(v / total * 100) + "%", cx + Math.cos(m) * rr0 - (Math.cos(m) >= 0 ? 6 : -6), cy + Math.sin(m) * rr0); }
      a += da;
    });
  }

  function drawRadar(ctx, spec, data, theme, box, shapes) {
    const n = data.categories.length, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, R = Math.max(10, Math.min(box.x1 - box.x0, box.y1 - box.y0) / 2 - 22);
    let max = 0; for (const s of data.series) for (const v of s.values) if (v != null && v > max) max = v;
    const scale = niceScale(0, max || 1, 5), ang = i => -Math.PI / 2 + i / n * Math.PI * 2;
    ctx.strokeStyle = theme.grid; ctx.lineWidth = 1;
    scale.ticks.slice(1).forEach(t => { ctx.beginPath(); for (let i = 0; i < n; i++) { const r = t / scale.max * R, x = cx + Math.cos(ang(i)) * r, y = cy + Math.sin(ang(i)) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); ctx.stroke(); });
    ctx.fillStyle = theme.muted; ctx.font = `11.5px ${FONT}`;
    for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang(i)) * R, cy + Math.sin(ang(i)) * R); ctx.stroke(); const c = Math.cos(ang(i)); ctx.textAlign = Math.abs(c) < 0.2 ? "center" : c > 0 ? "left" : "right"; ctx.fillText(label(data.categories[i]), cx + Math.cos(ang(i)) * (R + 8), cy + Math.sin(ang(i)) * (R + 10), 80); }
    data.series.forEach((s, si) => {
      const color = colorOf(spec, si), pts = s.values.map((v, i) => [cx + Math.cos(ang(i)) * ((v || 0) / scale.max) * R, cy + Math.sin(ang(i)) * ((v || 0) / scale.max) * R]);
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.globalAlpha = 0.22; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
      pts.forEach((p, i) => shapes.push({ k: "circle", x: p[0], y: p[1], r: 8, info: { series: s.name, category: label(data.categories[i]), value: s.values[i] } }));
    });
  }

  // the shape under a point, for the hover tooltip
  function hitTest(shapes, x, y) {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const s = shapes[i];
      if (s.k === "rect" && x >= s.x && x <= s.x + s.w && y >= s.y - 2 && y <= s.y + s.h + 2) return s.info;
      if (s.k === "circle" && (x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r) return s.info;
      if (s.k === "arc") { const dx = x - s.cx, dy = y - s.cy, d = Math.hypot(dx, dy); let a = Math.atan2(dy, dx); while (a < s.a0) a += Math.PI * 2; if (d >= s.r0 && d <= s.r1 && a >= s.a0 && a <= s.a1) return s.info; }
    }
    return null;
  }

  E.charts = { KINDS, PALETTE, buildData, buildFromSources, niceScale, valueRange, draw, hitTest, tickLabel, label };
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

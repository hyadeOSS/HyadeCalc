// The grid: one <canvas> that draws only the visible cells, a native scroll area for the
// scrollbars, and an <input> that floats over the cell being edited.
(function () {
  "use strict";
  const HC = window.HyadeCalc, M = window.HyadeCalcModel, E = window.HyadeCalcEngine;
  const { MAX_ROWS, MAX_COLS } = M;
  const HEAD_W = 52, HEAD_H = 24, PAD = 6, HANDLE = 4;
  const FONT = '12.5px Inter, "Segoe UI", system-ui, sans-serif';

  const scroll = document.getElementById("grid-scroll"), spacer = document.getElementById("grid-spacer"),
    canvas = document.getElementById("grid-canvas"), editor = document.getElementById("cell-editor"), wrap = document.getElementById("grid-wrap");
  const ctx = canvas.getContext("2d"), screenCtx = ctx, screenColors = () => colors;

  const G = HC.Grid = { wb: null, sheetIndex: 0, sel: null, editing: null, onChange: () => {}, onSelection: () => {}, onEditText: () => {} };
  // ------------------------------------------------------------------ language: what you type and read vs what is stored
  // A formula is stored in English; in Italian you type SOMMA(A1;1,5) and read it back that way.
  const lang = () => HC.i18n.language === "it" ? "it" : "en";
  G.lang = lang;
  const decimal = () => lang() === "it" ? "," : ".";
  G.cellText = cell => {
    if (!cell) return "";
    if (cell.f != null) { const local = lang() === "en" || !E ? cell.f : E.translate(cell.f, "en", lang()); return "=" + (local == null ? cell.f : local); }
    return typeof cell.v === "number" ? M.editText(cell).replace(".", decimal()) : M.editText(cell);
  };
  // text typed by the user -> { cell } or { error }
  G.inputToCell = text => {
    if (text[0] === "=" && text.length > 1 && E) {
      const en = lang() === "en" ? text.slice(1) : E.translate(text.slice(1), lang(), "en");
      if (en === null) return { error: HC.t("hc.formula.unreadable", "This formula can't be read.") };
      const tables = G.wb && G.wb.engine && G.wb.engine._tables ? G.wb.engine._tables() : [], at = G.editing ? { r: G.editing.r, c: G.editing.c } : G.active();
      const own = { sheetIndex: G.sheetIndex, row: at.r, col: at.c }, canon = E.canonicalTables && en.includes("[") ? E.canonicalTables(en, tables, own) : en;
      const c = E.compile(E.expandTables && canon.includes("[") ? E.expandTables(canon, tables, own) : canon);
      if (!c.ok) return { error: HC.t("hc.formula.error", "Formula error: {message}", { message: c.message }) };
      return { cell: { f: canon } };
    }
    if (lang() === "it" && /^[+-]?(\d+,\d*|,\d+)(e[+-]?\d+)?%?$/i.test(text.trim())) text = text.trim().replace(",", ".");
    const typed = E && E.serialOf ? typedValue(text) : null;
    if (typed && typed.v !== undefined) return { cell: { v: typed.v }, nf: typed.nf };
    return { cell: M.parseInput(text), nf: typed ? typed.nf : null };
  };
  // the cell to store for something typed: it keeps the style the cell had, and a typed date or % brings its format
  function styledCell(r, c, parsed) {
    const sh = sheet(), existing = sh.get(r, c), base = parsed.cell ? { ...parsed.cell } : null;
    const own = existing ? existing.s || 0 : sh.defaultStyle(r, c);
    if (!base) return own ? { s: own } : null;
    let id = own;
    if (parsed.nf && !G.wb.style(own).nf) id = G.wb.styleId(M.mergeStyle(G.wb.style(own), { nf: parsed.nf }));
    if (id) base.s = id;
    return base;
  }
  G.styledCell = styledCell;
  // dates, times and percentages typed as text become numbers with the format Excel would give them
  const DATE_ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/, DATE_SLASH = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, TIME = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;
  function dateValue(y, m, d, nf) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 1900 ? { v: E.serialOf(y, m, d), nf } : null;
  }
  function typedValue(text) {
    const t = text.trim(); let m;
    if ((m = DATE_ISO.exec(t))) return dateValue(+m[1], +m[2], +m[3], "yyyy-mm-dd");
    if ((m = DATE_SLASH.exec(t))) return lang() === "it" ? dateValue(+m[3], +m[2], +m[1], "dd/mm/yyyy") : dateValue(+m[3], +m[1], +m[2], "mm/dd/yyyy");
    if ((m = TIME.exec(t)) && +m[1] < 24 && +m[2] < 60 && (!m[3] || +m[3] < 60)) return { v: (+m[1] * 3600 + +m[2] * 60 + (+m[3] || 0)) / 86400, nf: m[3] ? "hh:mm:ss" : "hh:mm" };
    if ((m = /^[+-]?\d*([.,])?(\d*)%$/.exec(t)) && /\d/.test(t)) return { nf: m[1] ? "0." + "0".repeat(m[2].length) + "%" : "0%" };
    return null;
  }
  const copyCell = (cell, dr, dc) => !cell ? null : cell.f != null && E ? (cell.s ? { f: E.shiftFormula(cell.f, dr, dc), s: cell.s } : { f: E.shiftFormula(cell.f, dr, dc) }) : { ...cell };
  G.editRefs = [];                                       // the references written in the formula being edited, to show them on the grid
  G.pointMode = () => false; G.pointInsert = () => {};   // clicking a cell while writing a formula (see formula-ui.js)
  const REF_COLORS = ["#4c8dff", "#ff8a4c", "#b48cff", "#3ddc97", "#ff5c9a", "#ffcf4c"];

  // ------------------------------------------------------------------ cell styles on the canvas
  const FONTS = {
    inter: '"Inter", "Segoe UI", system-ui, sans-serif', poppins: '"Poppins", "Inter", system-ui, sans-serif', arial: "Arial, Helvetica, sans-serif", verdana: "Verdana, Geneva, sans-serif",
    georgia: 'Georgia, "Times New Roman", serif', times: '"Times New Roman", Times, serif', courier: '"Courier New", Courier, monospace', mono: '"JetBrains Mono", "Cascadia Code", Consolas, monospace'
  };
  G.FONTS = [["inter", "Inter"], ["poppins", "Poppins"], ["arial", "Arial"], ["verdana", "Verdana"], ["georgia", "Georgia"], ["times", "Times New Roman"], ["courier", "Courier New"], ["mono", "JetBrains Mono"]];
  const DEFAULT_PT = 10, PX = pt => pt * 4 / 3;
  G.DEFAULT_PT = DEFAULT_PT;
  const fontCache = new WeakMap();
  const fontOf = st => {
    let f = fontCache.get(st);
    if (!f) { f = `${st.i ? "italic " : ""}${st.b ? "600 " : ""}${PX(st.z || DEFAULT_PT)}px ${FONTS[st.f] || FONTS.inter}`; fontCache.set(st, f); }
    return f;
  };
  G.fontOf = fontOf;
  const outLocale = () => lang() === "it" ? { decimal: ",", thousands: ".", locale: "it" } : { decimal: ".", thousands: ",", locale: "en" };
  // the text a cell shows, and a colour the number format may ask for ([Red])
  function shownText(cell, st) {
    if (st.nf && cell.v !== undefined && cell.v !== null && E && E.numfmt) { const f = E.numfmt.format(cell.v, st.nf, outLocale()); return f; }
    return { text: M.display(cell, decimal()), color: null };
  }
  G.shownText = cell => shownText(cell, G.wb.style(cell.s));
  G.drawCell = (sh, r, c, cell, lastCol, box, target, ov) => drawCell(sh, r, c, cell, lastCol, box, target, ov);
  let curCf = null;
  const fillOf = (sh, r, c, cell) => { const res = curCf && curCf.get(r * MAX_COLS + c), cf = res && G.cfFill(res); return cf || G.wb.style(cell ? cell.s || 0 : sh.defaultStyle(r, c)).fl || null; };
  const wrapCache = new Map();
  function wrapLines(text, maxW, cx) {
    cx = cx || ctx;
    const key = cx.font + "|" + maxW + "|" + text, hit = wrapCache.get(key);
    if (hit) return hit;
    const out = [];
    for (const para of String(text).split("\n")) {
      let line = "";
      for (const word of para.split(" ")) {
        const test = line ? line + " " + word : word;
        if (line && cx.measureText(test).width > maxW) { out.push(line); line = word; } else line = test;
      }
      out.push(line);
    }
    if (wrapCache.size > 3000) wrapCache.clear();
    wrapCache.set(key, out);
    return out;
  }

  let colors = {}, dpr = 1, viewW = 0, viewH = 0, raf = 0, clip = null;
  let anchor = { r: 0, c: 0 }, focus = { r: 0, c: 0 };      // the selection runs from anchor to focus; anchor is the active cell

  const sheet = () => G.wb.sheet(G.sheetIndex);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  // the selected range; it always takes in whole merged blocks
  const rect = () => {
    let rg = { r1: Math.min(anchor.r, focus.r), c1: Math.min(anchor.c, focus.c), r2: Math.max(anchor.r, focus.r), c2: Math.max(anchor.c, focus.c) };
    const ms = G.wb ? sheet().merges : [];
    for (let again = ms.length > 0; again;) {
      again = false;
      for (const m of ms) if (m.r1 <= rg.r2 && m.r2 >= rg.r1 && m.c1 <= rg.c2 && m.c2 >= rg.c1 && (m.r1 < rg.r1 || m.r2 > rg.r2 || m.c1 < rg.c1 || m.c2 > rg.c2)) {
        rg = { r1: Math.min(rg.r1, m.r1), c1: Math.min(rg.c1, m.c1), r2: Math.max(rg.r2, m.r2), c2: Math.max(rg.c2, m.c2) }; again = true;
      }
    }
    return rg;
  };
  const sameCell = (a, b) => a.r === b.r && a.c === b.c;

  // ------------------------------------------------------------------ colors (follow the theme)
  function readColors() {
    const s = getComputedStyle(wrap), v = name => s.getPropertyValue(name).trim();
    colors = { bg: v("--g-bg"), line: v("--g-line"), head: v("--g-head"), headText: v("--g-head-text"), headSel: v("--g-head-sel"), text: v("--g-text"), accent: v("--g-accent"), accentSoft: v("--g-accent-soft"), num: v("--g-num") || v("--g-text"), err: v("--g-err") || "#e5484d" };
  }
  new MutationObserver(() => { readColors(); invalidate(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // ------------------------------------------------------------------ layout
  function layout() {
    if (!G.wb) return;
    const sh = sheet();
    spacer.style.width = HEAD_W + sh.cols.total() + "px";
    spacer.style.height = HEAD_H + sh.rows.total() + "px";
    resizeCanvas();
  }
  function resizeCanvas() {
    dpr = window.devicePixelRatio || 1;
    viewW = scroll.clientWidth; viewH = scroll.clientHeight;
    canvas.style.width = viewW + "px"; canvas.style.height = viewH + "px";
    canvas.width = Math.max(1, Math.round(viewW * dpr)); canvas.height = Math.max(1, Math.round(viewH * dpr));
    invalidate();
  }
  new ResizeObserver(resizeCanvas).observe(scroll);
  scroll.addEventListener("scroll", () => { invalidate(); if (G.editing) placeEditor(); });
  const invalidate = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
  G.invalidate = invalidate;

  // pixel positions: the columns and rows left of / above the freeze line stay put, the others scroll
  const fcols = () => sheet().freeze.cols, frows = () => sheet().freeze.rows;
  const colX = c => HEAD_W + sheet().cols.offset(c) - (c < fcols() ? 0 : scroll.scrollLeft);
  const colRight = c => HEAD_W + sheet().cols.offset(c + 1) - (c < fcols() ? 0 : scroll.scrollLeft);
  const rowY = r => HEAD_H + sheet().rows.offset(r) - (r < frows() ? 0 : scroll.scrollTop);
  const rowBottom = r => HEAD_H + sheet().rows.offset(r + 1) - (r < frows() ? 0 : scroll.scrollTop);
  const colAt = x => { const sh = sheet(), rel = x - HEAD_W; return sh.cols.indexAt(rel < sh.cols.offset(sh.freeze.cols) ? rel : rel + scroll.scrollLeft); };
  const rowAt = y => { const sh = sheet(), rel = y - HEAD_H; return sh.rows.indexAt(rel < sh.rows.offset(sh.freeze.rows) ? rel : rel + scroll.scrollTop); };
  // the box of a cell on screen; a merged block is one box
  const boxOf = (r, c) => { const m = sheet().mergeAt(r, c), r1 = m ? m.r1 : r, r2 = m ? m.r2 : r, c1 = m ? m.c1 : c, c2 = m ? m.c2 : c; return { x: colX(c1), y: rowY(r1), x2: colRight(c2), y2: rowBottom(r2) }; };

  // the values a sparkline reads, and drawing it into a cell box
  G.sparkValues = (sh, sp) => {
    const src = sp.range.sheet ? G.wb.sheets.find(x => x.name.toLowerCase() === sp.range.sheet.toLowerCase()) : sh; if (!src) return [];
    const g = sp.range; if ((g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) > 5000) return [];
    return window.HyadeCalcSparkline.series(sp, (r, c) => { const x = src.get(r, c); return x ? x.v : null; });
  };
  G.drawSparkline = (ctx, sh, sp, box, colors) => window.HyadeCalcSparkline.draw(ctx, sp, G.sparkValues(sh, sp), box, colors || { axis: screenColors().headText || "#888" });

  // ------------------------------------------------------------------ conditional formatting
  const CF = window.HyadeCalcCondFmt;
  G.cfResolver = sh => {
    if (!CF || !sh.condFormats.length) return null;
    const hit = sh._cf, wbk = G.wb;
    if (hit && hit.rev === wbk.dataRev && hit.rules === sh.condFormats) return hit.resolve;
    const eachValue = (g, fn) => {
      const area = (g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1);
      if (area <= sh.cells.size || area <= 20000) { for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { const x = sh.get(r, c); fn(x ? x.v : null, r, c); } }
      else for (const [k, x] of sh.cells) { const r = Math.floor(k / MAX_COLS), c = k % MAX_COLS; if (r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2) fn(x.v, r, c); }
    };
    const idx = wbk.sheets.indexOf(sh);
    const resolve = CF.makeResolver(sh.condFormats, { eachValue, evalFormula: (text, r, c) => wbk.engine ? wbk.engine.evalWith(text, idx, r, c, E.NO_OVERRIDE) : null, shift: (text, dr, dc) => E.shiftFormula(text, dr, dc) });
    sh._cf = { rev: wbk.dataRev, rules: sh.condFormats, resolve };
    return resolve;
  };
  // table styles: header, banded rows and totals row as an under-layer of the conditional formats
  const TPAL = { blue: ["#2f5597", "#e9eff8", "#d5e0f2"], green: ["#548235", "#ecf3e4", "#d9e7c9"], orange: ["#c55a11", "#fbeee4", "#f5d9c3"], gray: ["#595959", "#efefef", "#dcdcdc"] };
  G.tableLayer = (sh, ra, rb, ca, cb) => {
    if (!sh.tables || !sh.tables.length) return null;
    let out = null;
    for (const t of sh.tables) {
      const pal = TPAL[t.style]; if (!pal) continue; const g = t.range;
      if (g.r2 < ra || g.r1 > rb || g.c2 < ca || g.c1 > cb) continue;
      const dataA = g.r1 + (t.header ? 1 : 0), dataB = g.r2 - (t.total ? 1 : 0);
      for (let r = Math.max(ra, g.r1); r <= Math.min(rb, g.r2); r++) for (let c = Math.max(ca, g.c1); c <= Math.min(cb, g.c2); c++) {
        let st = null;
        if (t.header && r === g.r1) st = { fl: pal[0], c: "#ffffff", b: true };
        else if (t.total && r === g.r2) st = { fl: pal[2], c: "#1f2328", b: true };
        else if (t.banded && (r - dataA) % 2 === 0 && r >= dataA && r <= dataB) st = { fl: pal[1], c: "#1f2328" };
        else if (r >= dataA && r <= dataB) st = { c: "#1f2328", fl: "#ffffff" };
        if (!st) continue;
        const cell = sh.get(r, c), own = cell ? G.wb.style(cell.s) : null;
        if (own && own.c && !(t.header && r === g.r1)) delete st.c;
        if (own && own.fl) delete st.fl;
        (out = out || new Map()).set(r * MAX_COLS + c, st);
      }
    }
    return out;
  };
  // the results for every cell of a block: Map(key -> result), or null
  G.cfBlock = (sh, ra, rb, ca, cb) => {
    const resolve = G.cfResolver(sh), tb = G.tableLayer(sh, ra, rb, ca, cb);
    if (!resolve && !tb) return null;
    const out = new Map();
    for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) {
      const key = r * MAX_COLS + c, x = sh.get(r, c); let res = resolve ? resolve(r, c, x ? x.v : null) : null; const t = tb && tb.get(key);
      if (t) {
        res = res || {}; const st = res.style || (res.style = {});
        if (st.fl === undefined && !res.fill && t.fl) st.fl = t.fl; if (st.c === undefined && t.c) st.c = t.c; if (st.b === undefined && t.b) st.b = true;
      }
      if (res) out.set(key, res);
    }
    return out.size ? out : null;
  };
  const mergedCache = new Map();
  const withStyle = (id, ov) => {
    const key = id + "|" + (ov.fl || "") + (ov.c || "") + (ov.b ? "b" : "") + (ov.i ? "i" : "") + (ov.u ? "u" : "") + (ov.st ? "s" : "");
    let st = mergedCache.get(key);
    if (!st) { if (mergedCache.size > 400) mergedCache.clear(); const base = G.wb.style(id); st = { ...base }; for (const k of ["fl", "c", "b", "i", "u", "st"]) if (ov[k] !== undefined) st[k] = ov[k]; mergedCache.set(key, st); }
    return st;
  };
  // the fill a result gives a cell
  G.cfFill = res => res && (res.fill || (res.style && res.style.fl)) || null;
  // data bar and icon, drawn inside the box (x, y, x2, y2) on any context
  G.cfDecorate = (ctx, res, bx) => {
    const w = bx.x2 - bx.x, h = bx.y2 - bx.y;
    if (res.bar && w > 8 && h > 8) {
      const len = (w - 4) * res.bar.frac, g = ctx.createLinearGradient(bx.x + 2, 0, bx.x + 2 + len, 0);
      if (res.bar.gradient) { g.addColorStop(0, res.bar.color); g.addColorStop(1, res.bar.color + "55"); ctx.fillStyle = g; } else ctx.fillStyle = res.bar.color;
      ctx.fillRect(bx.x + 2, bx.y + 3, len, h - 6);
    }
    if (res.icon && w > 16 && h > 10) { const sz = Math.min(14, h - 4); G.cfIcon(ctx, res.icon, bx.x + 4 + sz / 2, bx.y + h / 2, sz); }
  };
  const ICON_COLORS = { 3: ["#e5484d", "#ffb224", "#30a46c"], 4: ["#e5484d", "#f76808", "#ffb224", "#30a46c"], 5: ["#e5484d", "#f76808", "#ffb224", "#8bc34a", "#30a46c"] };
  G.cfIcon = (ctx, icon, cx, cy, size) => {
    const n = icon.count, i = icon.index, col = ICON_COLORS[n][i], r = size / 2;
    ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, size / 7); ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (icon.set.endsWith("arrows")) {
      const angle = n === 3 ? [90, 0, -90][i] : n === 4 ? [90, 45, -45, -90][i] : [90, 45, 0, -45, -90][i];
      ctx.translate(cx, cy); ctx.rotate(angle * Math.PI / 180);
      ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(0, -r * 0.9); ctx.lineTo(0, -r * 0.35); ctx.lineTo(-r, -r * 0.35); ctx.lineTo(-r, r * 0.35); ctx.lineTo(0, r * 0.35); ctx.lineTo(0, r * 0.9); ctx.closePath(); ctx.fill();
    } else if (icon.set.endsWith("traffic")) { ctx.beginPath(); ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2); ctx.fill(); }
    else if (icon.set.endsWith("symbols")) {
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.beginPath();
      if (i === 2) { ctx.moveTo(cx - r * 0.4, cy); ctx.lineTo(cx - r * 0.1, cy + r * 0.35); ctx.lineTo(cx + r * 0.45, cy - r * 0.4); }
      else if (i === 0) { ctx.moveTo(cx - r * 0.35, cy - r * 0.35); ctx.lineTo(cx + r * 0.35, cy + r * 0.35); ctx.moveTo(cx + r * 0.35, cy - r * 0.35); ctx.lineTo(cx - r * 0.35, cy + r * 0.35); }
      else { ctx.moveTo(cx, cy - r * 0.45); ctx.lineTo(cx, cy + r * 0.1); ctx.moveTo(cx, cy + r * 0.4); ctx.lineTo(cx, cy + r * 0.42); }
      ctx.stroke();
    } else {                                                  // rating: bars, as many filled as the level
      const bars = 4, bw = size / 6;
      for (let k = 0; k < bars; k++) { ctx.fillStyle = k < i ? "#556" : "rgba(128,128,128,0.35)"; const hh = size * (0.35 + 0.2 * k); ctx.fillRect(cx - size / 2 + k * (bw + 1), cy + size / 2 - hh, bw, hh); }
    }
    ctx.restore();
  };

  // ------------------------------------------------------------------ drawing
  function draw() {
    if (!G.wb) return;
    if (!colors.bg) readColors();
    const sh = sheet(), wb = G.wb;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, viewW, viewH);
    const left = scroll.scrollLeft, top = scroll.scrollTop, fc = sh.freeze.cols, fr = sh.freeze.rows, fW = sh.cols.offset(fc), fH = sh.rows.offset(fr);
    const c1 = sh.cols.indexAt(left + fW), c2 = Math.min(MAX_COLS - 1, sh.cols.indexAt(left + viewW - HEAD_W));
    const r1 = sh.rows.indexAt(top + fH), r2 = Math.min(MAX_ROWS - 1, sh.rows.indexAt(top + viewH - HEAD_H));
    const sel = rect(), bx0 = HEAD_W + fW, by0 = HEAD_H + fH;
    // the sheet is painted in up to four parts: the scrolling body, and the frozen columns, rows and corner
    const regions = [{ c: [c1, c2], r: [r1, r2], clip: [bx0, by0, viewW, viewH] }];
    if (fc) regions.push({ c: [0, fc - 1], r: [r1, r2], clip: [HEAD_W, by0, bx0, viewH] });
    if (fr) regions.push({ c: [c1, c2], r: [0, fr - 1], clip: [bx0, HEAD_H, viewW, by0] });
    if (fc && fr) regions.push({ c: [0, fc - 1], r: [0, fr - 1], clip: [HEAD_W, HEAD_H, bx0, by0] });
    for (const reg of regions) paintRegion(sh, wb, reg, sel);
    ctx.strokeStyle = colors.headText; ctx.globalAlpha = 0.55; ctx.lineWidth = 2; ctx.beginPath();
    if (fc) { ctx.moveTo(bx0, HEAD_H); ctx.lineTo(bx0, viewH); }
    if (fr) { ctx.moveTo(HEAD_W, by0); ctx.lineTo(viewW, by0); }
    ctx.stroke(); ctx.globalAlpha = 1;

    // headers
    ctx.fillStyle = colors.head; ctx.fillRect(0, 0, viewW, HEAD_H); ctx.fillRect(0, 0, HEAD_W, viewH);
    ctx.font = '11.5px Inter, "Segoe UI", system-ui, sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const colHeader = (ca, cb, x0, x1) => {
      ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, HEAD_H); ctx.clip();
      for (let c = ca; c <= cb; c++) {
        const x = colX(c), w = colRight(c) - x, on = c >= sel.c1 && c <= sel.c2;
        ctx.fillStyle = colors.head; ctx.fillRect(x, 0, w, HEAD_H);
        if (on) { ctx.fillStyle = colors.headSel; ctx.fillRect(x, 0, w, HEAD_H); ctx.fillStyle = colors.accent; ctx.fillRect(x, HEAD_H - 2, w, 2); }
        ctx.fillStyle = on ? colors.text : colors.headText; ctx.fillText(M.colName(c), x + w / 2, HEAD_H / 2 + 1);
        ctx.fillStyle = colors.line; ctx.fillRect(Math.round(x + w) - 1, 0, 1, HEAD_H);
      }
      ctx.restore();
    };
    const rowHeader = (ra, rb, y0, y1) => {
      ctx.save(); ctx.beginPath(); ctx.rect(0, y0, HEAD_W, y1 - y0); ctx.clip();
      for (let r = ra; r <= rb; r++) {
        const y = rowY(r), h = rowBottom(r) - y, on = r >= sel.r1 && r <= sel.r2;
        ctx.fillStyle = colors.head; ctx.fillRect(0, y, HEAD_W, h);
        if (on) { ctx.fillStyle = colors.headSel; ctx.fillRect(0, y, HEAD_W, h); ctx.fillStyle = colors.accent; ctx.fillRect(HEAD_W - 2, y, 2, h); }
        ctx.fillStyle = on ? colors.text : colors.headText; ctx.fillText(String(r + 1), HEAD_W / 2, y + h / 2 + 1);
        ctx.fillStyle = colors.line; ctx.fillRect(0, Math.round(y + h) - 1, HEAD_W, 1);
      }
      ctx.restore();
    };
    colHeader(c1, c2, bx0, viewW); if (fc) colHeader(0, fc - 1, HEAD_W, bx0);
    if (G.afterDraw) G.afterDraw();
    rowHeader(r1, r2, by0, viewH); if (fr) rowHeader(0, fr - 1, HEAD_H, by0);
    ctx.fillStyle = colors.line; ctx.fillRect(HEAD_W - 1, 0, 1, viewH); ctx.fillRect(0, HEAD_H - 1, viewW, 1);
    ctx.textAlign = "left";
  }

  // one part of the sheet: columns ca..cb by rows ra..rb, clipped to a rectangle of the screen
  function paintRegion(sh, wb, reg, sel) {
    const [ca, cb] = reg.c, [ra, rb] = reg.r, [cx1, cy1, cx2, cy2] = reg.clip;
    if (cx2 <= cx1 || cy2 <= cy1 || cb < ca || rb < ra) return;
    ctx.save(); ctx.beginPath(); ctx.rect(cx1, cy1, cx2 - cx1, cy2 - cy1); ctx.clip();

    // gridlines
    ctx.strokeStyle = colors.line; ctx.lineWidth = 1; ctx.beginPath();
    for (let c = ca; c <= cb; c++) { const x = Math.round(colX(c)) - 0.5; ctx.moveTo(x, cy1); ctx.lineTo(x, cy2); }
    { const x = Math.round(colRight(cb)) - 0.5; ctx.moveTo(x, cy1); ctx.lineTo(x, cy2); }
    for (let r = ra; r <= rb; r++) { const y = Math.round(rowY(r)) - 0.5; ctx.moveTo(cx1, y); ctx.lineTo(cx2, y); }
    { const y = Math.round(rowBottom(rb)) - 0.5; ctx.moveTo(cx1, y); ctx.lineTo(cx2, y); }
    ctx.stroke();

    // merged blocks in this part, and the cells (without the merged ones): a dense walk when the view is smaller than the data, else the data
    const mv = sh.merges.filter(m => m.r2 >= ra && m.r1 <= rb && m.c2 >= ca && m.c1 <= cb);
    const inMerge = (r, c) => { for (const m of mv) if (r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) return true; return false; };
    const list = [];
    const vr1 = Math.max(0, ra - 1), vr2 = Math.min(MAX_ROWS - 1, rb + 1), vc1 = Math.max(0, ca - 1), vc2 = Math.min(MAX_COLS - 1, cb + 1);
    const take = (r, c, cell) => { if (!mv.length || !inMerge(r, c)) list.push(r, c, cell); };
    if ((vr2 - vr1 + 1) * (vc2 - vc1 + 1) <= sh.cells.size) { for (let r = vr1; r <= vr2; r++) for (let c = vc1; c <= vc2; c++) { const cell = sh.get(r, c); if (cell) take(r, c, cell); } }
    else for (const [k, cell] of sh.cells) { const r = Math.floor(k / MAX_COLS), c = k % MAX_COLS; if (r >= vr1 && r <= vr2 && c >= vc1 && c <= vc2) take(r, c, cell); }

    const cfm = G.cfBlock(sh, ra, rb, ca, cb); curCf = cfm;
    // fills: whole columns and rows first, then each cell's own (a cell with another style covers them)
    const band = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
    for (let c = ca; c <= cb; c++) { const id = sh.colStyles.get(c); if (id) { const fl = wb.style(id).fl; if (fl) band(colX(c), HEAD_H, colRight(c) - colX(c), viewH, fl); } }
    for (let r = ra; r <= rb; r++) { const id = sh.rowStyles.get(r); if (id) { const fl = wb.style(id).fl; if (fl) band(HEAD_W, rowY(r), viewW, rowBottom(r) - rowY(r), fl); } }
    for (let i = 0; i < list.length; i += 3) {
      const r = list[i], c = list[i + 1], cell = list[i + 2];
      if (r < ra || r > rb || c < ca || c > cb || !cell.s) continue;
      const fl = wb.style(cell.s).fl, under = sh.defaultStyle(r, c) && wb.style(sh.defaultStyle(r, c)).fl;
      if (fl || under) band(colX(c), rowY(r), colRight(c) - colX(c), rowBottom(r) - rowY(r), fl || colors.bg);
    }
    for (const m of mv) {                                            // a merged block hides the gridlines inside it
      const b = boxOf(m.r1, m.c1), top = sh.get(m.r1, m.c1), fl = fillOf(sh, m.r1, m.c1, top);
      band(b.x, b.y, b.x2 - b.x, b.y2 - b.y, colors.bg); if (fl) band(b.x, b.y, b.x2 - b.x, b.y2 - b.y, fl);
    }
    if (cfm) for (const [key, res] of cfm) { const fl = G.cfFill(res); if (!fl) continue; const r = Math.floor(key / MAX_COLS), c = key % MAX_COLS; if (!sh.mergeAt(r, c)) band(colX(c), rowY(r), colRight(c) - colX(c), rowBottom(r) - rowY(r), fl); }
    // the selection, with the active cell left as it is
    const sx1 = colX(sel.c1), sy1 = rowY(sel.r1), sx2 = colRight(sel.c2), sy2 = rowBottom(sel.r2);
    ctx.fillStyle = colors.accentSoft; ctx.fillRect(sx1, sy1, sx2 - sx1, sy2 - sy1);
    const ab = boxOf(anchor.r, anchor.c);
    { ctx.fillStyle = colors.bg; ctx.fillRect(ab.x, ab.y, ab.x2 - ab.x, ab.y2 - ab.y); const fl = fillOf(sh, anchor.r, anchor.c, sh.get(anchor.r, anchor.c)); if (fl) { ctx.fillStyle = fl; ctx.fillRect(ab.x, ab.y, ab.x2 - ab.x, ab.y2 - ab.y); } }

    if (cfm) for (const [key, res] of cfm) { if (!res.bar && !res.icon) continue; const r = Math.floor(key / MAX_COLS), c = key % MAX_COLS; G.cfDecorate(ctx, res, boxOf(r, c)); }
    // borders
    const sides = (bd, x, y, x2, y2) => {
      for (const side of ["t", "r", "b", "l"]) {
        const b = bd[side]; if (!b) continue;
        const kind = b[0], w = kind === 2 ? 2 : kind === 3 ? 3 : 1, o = 0.5 * (w % 2);
        ctx.strokeStyle = b[1] || colors.text; ctx.lineWidth = w; ctx.setLineDash(kind === 4 ? [5, 3] : kind === 5 ? [1.5, 2.5] : []);
        ctx.beginPath();
        if (side === "t") { ctx.moveTo(x, Math.round(y) + o); ctx.lineTo(x2, Math.round(y) + o); }
        else if (side === "b") { ctx.moveTo(x, Math.round(y2) - o); ctx.lineTo(x2, Math.round(y2) - o); }
        else if (side === "l") { ctx.moveTo(Math.round(x) + o, y); ctx.lineTo(Math.round(x) + o, y2); }
        else { ctx.moveTo(Math.round(x2) - o, y); ctx.lineTo(Math.round(x2) - o, y2); }
        ctx.stroke();
      }
    };
    for (let i = 0; i < list.length; i += 3) {
      const cell = list[i + 2]; if (!cell.s) continue;
      const bd = wb.style(cell.s).bd; if (!bd) continue;
      const r = list[i], c = list[i + 1];
      sides(bd, colX(c), rowY(r), colRight(c), rowBottom(r));
    }
    for (const m of mv) { const top = sh.get(m.r1, m.c1); if (top && top.s && wb.style(top.s).bd) { const b = boxOf(m.r1, m.c1); sides(wb.style(top.s).bd, b.x, b.y, b.x2, b.y2); } }
    ctx.setLineDash([]);

    // text
    ctx.textBaseline = "middle";
    for (let i = 0; i < list.length; i += 3) { const r = list[i], c = list[i + 1]; if (r >= ra && r <= rb && c >= ca && c <= cb) { const res = cfm && cfm.get(r * MAX_COLS + c); if (res && res.hideValue) continue; drawCell(sh, r, c, list[i + 2], cb, null, undefined, res && res.style); } }
    for (const m of mv) { const top = sh.get(m.r1, m.c1); if (top) drawCell(sh, m.r1, m.c1, top, cb, boxOf(m.r1, m.c1)); }

    // sparklines
    if (sh.sparklines.length && window.HyadeCalcSparkline) for (const sp of sh.sparklines) {
      const r = sp.cell.r, c = sp.cell.c; if (r < ra || r > rb || c < ca || c > cb) continue;
      G.drawSparkline(ctx, sh, sp, boxOf(r, c));
    }
    // the references of the formula being edited, each in its own colour
    if (G.editing && G.editRefs.length) {
      ctx.lineWidth = 2;
      G.editRefs.forEach((ref, i) => {
        if (ref.sheet != null && ref.sheet.toLowerCase() !== sh.name.toLowerCase()) return;
        const x1 = colX(ref.c1), y1 = rowY(ref.r1), x2 = colRight(ref.c2), y2 = rowBottom(ref.r2), color = REF_COLORS[i % REF_COLORS.length];
        ctx.fillStyle = color + "22"; ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
        ctx.strokeStyle = color; ctx.strokeRect(x1 + 1, y1 + 1, x2 - x1 - 2, y2 - y1 - 2);
      });
    }

    // the AutoFilter's drop-down buttons on the header row
    { const f = sh.filter;
      if (f && f.r1 >= ra && f.r1 <= rb) for (let c = Math.max(ca, f.c1); c <= Math.min(cb, f.c2); c++) {
        const b = filterBtn(c); if (!b) continue;
        const on = !!(f.cols[c]);
        ctx.fillStyle = on ? colors.accent : colors.head; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 3); ctx.fill();
        ctx.strokeStyle = on ? colors.accent : colors.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 3); ctx.stroke();
        ctx.fillStyle = on ? "#fff" : colors.headText; ctx.beginPath(); ctx.moveTo(b.x + 4, b.y + 6); ctx.lineTo(b.x + b.w - 4, b.y + 6); ctx.lineTo(b.x + b.w / 2, b.y + 11); ctx.closePath(); ctx.fill();
      } }
    // selection border and active cell
    ctx.strokeStyle = colors.accent; ctx.lineWidth = 1.5;
    ctx.strokeRect(sx1 + 0.5, sy1 + 0.5, sx2 - sx1 - 1, sy2 - sy1 - 1);
    ctx.lineWidth = 2.2;
    ctx.strokeRect(ab.x + 1, ab.y + 1, ab.x2 - ab.x - 2, ab.y2 - ab.y - 2);
    { const b = listBtn(); if (b) { ctx.fillStyle = colors.head; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.strokeStyle = colors.line; ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1); ctx.fillStyle = colors.headText; ctx.beginPath(); ctx.moveTo(b.x + 4, b.y + b.h / 2 - 2); ctx.lineTo(b.x + b.w - 4, b.y + b.h / 2 - 2); ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2 + 3); ctx.closePath(); ctx.fill(); } }
    ctx.restore();
  }

  // target (optional): { ctx, colors } to paint somewhere else than the screen (printing); with it, box is always given and spill is on
  function drawCell(sh, r, c, cell, lastCol, box, target, ov) {
    const ctx = target ? target.ctx : screenCtx, colors = target ? target.colors : screenColors();
    if (cell.v === undefined && cell.f == null) return;
    const st = ov && Object.keys(ov).length ? withStyle(cell.s || 0, ov) : G.wb.style(cell.s), x = box ? box.x : colX(c), y = box ? box.y : rowY(r), w = (box ? box.x2 : colRight(c)) - x, h = (box ? box.y2 : rowBottom(r)) - y;
    const shown = shownText(cell, st);
    let text = shown.text;
    if (text === "") return;
    const isNum = typeof cell.v === "number", isBool = typeof cell.v === "boolean", isErr = !!cell.v && typeof cell.v === "object" && typeof cell.v.err === "string";
    ctx.font = fontOf(st);
    const px = PX(st.z || DEFAULT_PT);
    if ((isNum || st.nf) && ctx.measureText(text).width > w - 2 * PAD && !st.w) text = "#".repeat(Math.max(1, Math.floor((w - 2 * PAD) / ctx.measureText("#").width)));
    ctx.fillStyle = isErr ? colors.err : shown.color || st.c || (isNum ? colors.num : colors.text);
    const align = st.al === "l" ? "left" : st.al === "c" ? "center" : st.al === "r" ? "right" : isNum ? "right" : isBool || isErr ? "center" : "left";
    ctx.save();
    ctx.beginPath();
    let clipW = w;
    if ((!box || (target && target.spill)) && !isNum && !isBool && !isErr && !st.w && align === "left") {  // text spills into empty neighbours on the right
      let cc = c + 1;
      while (cc <= lastCol + 1 && clipW < 2000 && !sh.get(r, cc)) { clipW += sh.cols.size(cc); cc++; }
    }
    ctx.rect(x + 1, y + 1, clipW - 2, h - 2); ctx.clip();
    const indent = align === "left" ? (st.ind || 0) * 9 : 0;
    const tx = align === "left" ? x + PAD + indent : align === "right" ? x + w - PAD : x + w / 2;
    ctx.textAlign = align;
    const lines = st.w ? wrapLines(text, w - 2 * PAD - indent, ctx) : [text], lineH = px * 1.3, block = lines.length * lineH;
    const top = st.va === "t" ? y + 2 : st.va === "m" || (st.w && block > h - 4) ? y + (h - block) / 2 : y + h - 2 - block;
    lines.forEach((line, i) => {
      const ty = top + i * lineH + lineH / 2 + 0.5;
      ctx.fillText(line, tx, ty);
      if (st.u || st.st) {
        const width = ctx.measureText(line).width, x0 = align === "left" ? tx : align === "right" ? tx - width : tx - width / 2;
        ctx.fillRect(x0, st.u ? ty + px * 0.45 : ty, width, 1);
      }
    });
    ctx.restore(); ctx.textAlign = "left";
  }

  // ------------------------------------------------------------------ selection
  function setSelection(a, f, keep) {
    anchor = { r: clamp(a.r, 0, MAX_ROWS - 1), c: clamp(a.c, 0, MAX_COLS - 1) };
    const am = sheet().mergeAt(anchor.r, anchor.c);
    if (am) anchor = { r: am.r1, c: am.c1 };                          // the active cell of a merged block is its top-left
    focus = f ? { r: clamp(f.r, 0, MAX_ROWS - 1), c: clamp(f.c, 0, MAX_COLS - 1) } : { ...anchor };
    G.sel = rect();
    if (G.cellSelected) G.cellSelected();                              // choosing a cell lets go of a picture or chart
    if (!keep) reveal(focus.r, focus.c);
    invalidate(); G.onSelection(G.sel, anchor);
  }
  G.select = (r1, c1, r2, c2) => setSelection({ r: r1, c: c1 }, { r: r2, c: c2 });
  G.active = () => ({ ...anchor });
  G.range = rect;
  // scroll so that cell (r, c) is fully visible (frozen cells always are)
  function reveal(r, c) {
    const sh = sheet(), m = sh.mergeAt(r, c);
    if (m) { r = m.r1; c = m.c1; }
    const fc = sh.freeze.cols, fr = sh.freeze.rows, fW = sh.cols.offset(fc), fH = sh.rows.offset(fr);
    const x0 = sh.cols.offset(c), x1 = sh.cols.offset(c + 1), y0 = sh.rows.offset(r), y1 = sh.rows.offset(r + 1);
    const w = viewW - HEAD_W, h = viewH - HEAD_H;
    if (c >= fc) { if (x0 - fW < scroll.scrollLeft) scroll.scrollLeft = x0 - fW; else if (x1 > scroll.scrollLeft + w) scroll.scrollLeft = Math.min(x1 - w, x0 - fW); }
    if (r >= fr) { if (y0 - fH < scroll.scrollTop) scroll.scrollTop = y0 - fH; else if (y1 > scroll.scrollTop + h) scroll.scrollTop = Math.min(y1 - h, y0 - fH); }
  }
  function move(dr, dc, extend) {
    const from = extend ? focus : anchor, m = sheet().mergeAt(from.r, from.c);   // from a merged block, step over all of it
    const baseR = m ? (dr > 0 ? m.r2 : m.r1) : from.r, baseC = m ? (dc > 0 ? m.c2 : m.c1) : from.c;
    const r = clamp(baseR + dr, 0, MAX_ROWS - 1), c = clamp(baseC + dc, 0, MAX_COLS - 1);
    if (extend) setSelection(anchor, { r, c }); else setSelection({ r, c });
  }
  // Ctrl+Arrow: to the edge of the block of data, as in Excel
  function jump(dr, dc, extend) {
    const sh = sheet(), used = sh.usedRange(), from = extend ? focus : anchor;
    const has = (r, c) => !!sh.get(r, c);
    const inBounds = (r, c) => r >= 0 && r < MAX_ROWS && c >= 0 && c < MAX_COLS;
    let r = from.r, c = from.c;
    const nr = r + dr, nc = c + dc;
    if (!inBounds(nr, nc)) return;
    const limitR = used ? (dr > 0 ? used.r2 : used.r1) : r, limitC = used ? (dc > 0 ? used.c2 : used.c1) : c;
    const beyond = (rr, cc) => !used || (dr > 0 && rr > limitR) || (dr < 0 && rr < limitR) || (dc > 0 && cc > limitC) || (dc < 0 && cc < limitC);
    if (has(r, c) && has(nr, nc)) { while (inBounds(r + dr, c + dc) && has(r + dr, c + dc)) { r += dr; c += dc; } }
    else {
      r = nr; c = nc;
      while (inBounds(r, c) && !has(r, c)) { if (beyond(r, c)) { r = dr > 0 ? MAX_ROWS - 1 : dr < 0 ? 0 : from.r; c = dc > 0 ? MAX_COLS - 1 : dc < 0 ? 0 : from.c; break; } r += dr; c += dc; }
    }
    if (extend) setSelection(anchor, { r, c }); else setSelection({ r, c });
  }

  // the drop-down button of an AutoFilter column (null when the column is too narrow)
  function filterBtn(c) {
    const f = sheet().filter; if (!f) return null;
    const x2 = colRight(c), w = x2 - colX(c), y2 = rowBottom(f.r1), h = y2 - rowY(f.r1);
    if (w < 34 || h < 16) return null;
    return { x: x2 - 19, y: y2 - 19, w: 16, h: 16 };
  }
  // the drop-down arrow of the active cell, when a list rule covers it
  function listBtn() {
    if (!G.listRuleAt || G.editing) return null;
    const rule = G.listRuleAt(anchor.r, anchor.c); if (!rule) return null;
    const b = boxOf(anchor.r, anchor.c), h = b.y2 - b.y; if (h < 16 || b.x2 - b.x < 34) return null;
    return { x: b.x2 - 19, y: b.y + (h - 16) / 2, w: 16, h: 16 };
  }
  G.cellClientRect = (r, c) => { const b = boxOf(r, c), o = scroll.getBoundingClientRect(); return { left: o.left + b.x, right: o.left + b.x2, top: o.top + b.y, bottom: o.top + b.y2 }; };
  G.listButtonRect = () => { const b = listBtn(); if (!b) return null; const o = scroll.getBoundingClientRect(); return { left: o.left + b.x, right: o.left + b.x + b.w, top: o.top + b.y, bottom: o.top + b.y + b.h }; };
  G.filterButtonRect = c => { const b = filterBtn(c); if (!b) return null; const o = scroll.getBoundingClientRect(); return { left: o.left + b.x, right: o.left + b.x + b.w, top: o.top + b.y, bottom: o.top + b.y + b.h }; };

  // ------------------------------------------------------------------ hit testing
  function pointer(event) {
    const box = scroll.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }
  const inScrollbar = (p) => p.x >= viewW || p.y >= viewH;
  function hit(p) {
    const sh = sheet();
    if (p.x < HEAD_W && p.y < HEAD_H) return { kind: "corner" };
    if (p.y < HEAD_H) {
      const c = colAt(p.x), edge = colRight(c);
      if (Math.abs(p.x - edge) <= HANDLE) return { kind: "col-edge", c };
      if (Math.abs(p.x - colX(c)) <= HANDLE && c > 0) return { kind: "col-edge", c: c - 1 };
      return { kind: "col", c };
    }
    if (p.x < HEAD_W) {
      const r = rowAt(p.y), edge = rowBottom(r);
      if (Math.abs(p.y - edge) <= HANDLE) return { kind: "row-edge", r };
      if (Math.abs(p.y - rowY(r)) <= HANDLE && r > 0) return { kind: "row-edge", r: r - 1 };
      return { kind: "row", r };
    }
    return { kind: "cell", r: rowAt(p.y), c: colAt(p.x) };
  }

  let drag = null;
  scroll.addEventListener("mousedown", event => {
    if (event.button !== 0) return;
    const p = pointer(event);
    if (inScrollbar(p)) return;
    const h = hit(p);
    if (G.editing && h.kind === "cell" && G.pointMode()) {                         // writing a formula: a click adds the cell to it
      event.preventDefault(); drag = { kind: "point", from: { r: h.r, c: h.c } };
      G.pointInsert(M.formatRef(h.r, h.c), false);
      return;
    }
    if (G.editing && !commitEdit(0, 0)) { event.preventDefault(); return; }
    scroll.focus({ preventScroll: true });
    { const lb = h.kind === "cell" && listBtn();
      if (lb && p.x >= lb.x && p.x <= lb.x + lb.w && p.y >= lb.y && p.y <= lb.y + lb.h && G.onListButton) { event.preventDefault(); G.onListButton(); return; } }
    { const f = sheet().filter;
      if (f && h.kind === "cell" && h.r === f.r1 && h.c >= f.c1 && h.c <= f.c2) { const b = filterBtn(h.c); if (b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h && G.onFilterButton) { event.preventDefault(); G.onFilterButton(h.c); return; } } }
    if (h.kind === "col-edge") { drag = { kind: "resize-col", c: h.c, start: event.clientX, before: sheet().cols.size(h.c) }; event.preventDefault(); return; }
    if (h.kind === "row-edge") { drag = { kind: "resize-row", r: h.r, start: event.clientY, before: sheet().rows.size(h.r) }; event.preventDefault(); return; }
    if (h.kind === "corner") { setSelection({ r: 0, c: 0 }, { r: MAX_ROWS - 1, c: MAX_COLS - 1 }, true); return; }
    if (h.kind === "col") { drag = { kind: "cols", from: h.c }; setSelection(event.shiftKey ? anchor : { r: 0, c: h.c }, { r: MAX_ROWS - 1, c: h.c }, true); if (event.shiftKey) setSelection({ r: 0, c: anchor.c }, { r: MAX_ROWS - 1, c: h.c }, true); return; }
    if (h.kind === "row") { drag = { kind: "rows", from: h.r }; setSelection(event.shiftKey ? anchor : { r: h.r, c: 0 }, { r: h.r, c: MAX_COLS - 1 }, true); if (event.shiftKey) setSelection({ r: anchor.r, c: 0 }, { r: h.r, c: MAX_COLS - 1 }, true); return; }
    drag = { kind: "cells" };
    if (event.shiftKey) setSelection(anchor, { r: h.r, c: h.c }); else setSelection({ r: h.r, c: h.c });
  });
  window.addEventListener("mousemove", event => {
    if (!drag) {
      if (HC.screen !== "sheet" || event.target !== scroll) return;
      const p = pointer(event);
      if (inScrollbar(p)) { scroll.style.cursor = ""; return; }
      const h = hit(p);
      scroll.style.cursor = h.kind === "col-edge" ? "col-resize" : h.kind === "row-edge" ? "row-resize" : "";
      return;
    }
    const p = pointer(event), sh = sheet();
    if (drag.kind === "resize-col") { sh.cols.set(drag.c, clamp(drag.before + event.clientX - drag.start, 16, 1200)); layout(); if (G.editing) placeEditor(); return; }
    if (drag.kind === "resize-row") { sh.rows.set(drag.r, clamp(drag.before + event.clientY - drag.start, 8, 800)); layout(); return; }
    // dragging a selection: scroll when the pointer leaves the grid
    const dx = p.x < HEAD_W ? p.x - HEAD_W : p.x > viewW ? p.x - viewW : 0, dy = p.y < HEAD_H ? p.y - HEAD_H : p.y > viewH ? p.y - viewH : 0;
    if (dx || dy) { scroll.scrollLeft += dx / 2; scroll.scrollTop += dy / 2; }
    const c = colAt(clamp(p.x, HEAD_W, viewW - 1)), r = rowAt(clamp(p.y, HEAD_H, viewH - 1));
    if (drag.kind === "point") { const a = drag.from; G.pointInsert(M.formatRange({ r1: Math.min(a.r, r), c1: Math.min(a.c, c), r2: Math.max(a.r, r), c2: Math.max(a.c, c) }), true); return; }
    if (drag.kind === "cells") setSelection(anchor, { r, c }, true);
    else if (drag.kind === "cols") setSelection({ r: 0, c: drag.from }, { r: MAX_ROWS - 1, c }, true);
    else if (drag.kind === "rows") setSelection({ r: drag.from, c: 0 }, { r, c: MAX_COLS - 1 }, true);
  });
  window.addEventListener("mouseup", () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === "point") { editor.focus(); return; }
    if ((d.kind === "cells" || d.kind === "cols" || d.kind === "rows") && G.onSelectionDone) G.onSelectionDone();
    const sh = sheet();
    if (d.kind === "resize-col" && sh.cols.size(d.c) !== d.before) { G.wb.history.push({ cells: [], sizes: [{ sheet: G.sheetIndex, axis: "cols", index: d.c, before: d.before, after: sh.cols.size(d.c) }] }); G.onChange(); }
    if (d.kind === "resize-row" && sh.rows.size(d.r) !== d.before) { G.wb.history.push({ cells: [], sizes: [{ sheet: G.sheetIndex, axis: "rows", index: d.r, before: d.before, after: sh.rows.size(d.r) }] }); G.onChange(); }
  });
  scroll.addEventListener("dblclick", event => {
    const p = pointer(event);
    if (inScrollbar(p)) return;
    const h = hit(p);
    if (h.kind === "cell") startEdit(null, "edit");
    else if (h.kind === "col-edge") autosizeCol(h.c);
    else if (h.kind === "row-edge") { const before = sheet().rows.size(h.r); G.wb.resize(G.sheetIndex, "rows", h.r, 20); if (before !== 20) { layout(); G.onChange(); } }
  });
  function autosizeCol(c) {
    const sh = sheet();
    let widest = 0;
    for (const [k, cell] of sh.cells) { const u = M.unkey(k); if (u.c !== c) continue; const st = G.wb.style(cell.s); ctx.font = fontOf(st); widest = Math.max(widest, ctx.measureText(shownText(cell, st).text).width); }
    const size = clamp(Math.ceil(widest) + PAD * 2 + 4, 40, 700), before = sh.cols.size(c);
    if (widest && size !== before) { G.wb.resize(G.sheetIndex, "cols", c, size); layout(); G.onChange(); }
  }

  // ------------------------------------------------------------------ editing
  // mode "typing": started by typing, arrows commit; mode "edit": F2 / double click, arrows move the caret.
  function placeEditor() {
    const sh = sheet(), { r, c } = G.editing;
    const bo = boxOf(r, c), x = bo.x, y = bo.y, w = bo.x2 - bo.x, h = bo.y2 - bo.y;
    const box = scroll.getBoundingClientRect(), wbox = wrap.getBoundingClientRect();
    ctx.font = editor.style.font || FONT;
    const need = ctx.measureText(editor.value || "").width + PAD * 2 + 14;
    editor.style.left = (x + box.left - wbox.left) + "px"; editor.style.top = (y + box.top - wbox.top) + "px";
    editor.style.width = Math.min(Math.max(w, need), viewW - x - 4) + "px"; editor.style.height = h + "px";
    void sh;
  }
  function startEdit(initial, mode) {
    if (!G.wb || G.editing) return;
    const { r, c } = anchor;
    reveal(r, c);
    G.editing = { r, c, mode, original: G.cellText(sheet().get(r, c)) };
    { const cell = sheet().get(r, c), st = G.wb.style(cell ? cell.s : sheet().defaultStyle(r, c)); editor.style.font = fontOf(st); editor.style.color = st.c || ""; editor.style.textAlign = st.al === "r" ? "right" : st.al === "c" ? "center" : ""; }
    editor.value = initial != null ? initial : G.editing.original;
    editor.classList.remove("hidden");
    placeEditor();
    editor.focus();
    if (initial == null) editor.setSelectionRange(editor.value.length, editor.value.length);
    G.onEditText(editor.value, true);
  }
  G.startEdit = startEdit;
  // returns false when the formula can't be read: the editor stays open with the reason
  function commitEdit(dr, dc) {
    if (!G.editing) return true;
    const { r, c, original } = G.editing, text = editor.value;
    let cell = null;
    if (text !== original) {
      const parsed = G.inputToCell(text);
      if (parsed.error) { G.showEditError(parsed.error); editor.focus(); return false; }
      const blocked = G.validate && G.validate(r, c, parsed, text);
      if (blocked) { G.showEditError(blocked); editor.focus(); return false; }
      cell = styledCell(r, c, parsed);
    }
    G.editing = null; editor.classList.add("hidden"); editor.value = ""; G.editRefs = []; G.showEditError(null); G.hideSuggestions && G.hideSuggestions();
    if (text !== original) { G.wb.edit(G.sheetIndex, [{ r, c, cell }]); G.onChange(); }
    scroll.focus({ preventScroll: true });
    if (dr || dc) move(dr, dc, false); else { invalidate(); G.onSelection(G.sel, anchor); }
    return true;
  }
  function cancelEdit() {
    if (!G.editing) return;
    G.editing = null; editor.classList.add("hidden"); editor.value = ""; G.editRefs = []; G.showEditError(null); G.hideSuggestions && G.hideSuggestions();
    scroll.focus({ preventScroll: true }); invalidate(); G.onSelection(G.sel, anchor); G.onEditText(null, false);
  }
  G.commitEdit = () => commitEdit(0, 0);
  // the formula bar edits the active cell through these
  G.setCellText = text => {
    const { r, c } = anchor;
    if (text !== G.cellText(sheet().get(r, c))) {
      const parsed = G.inputToCell(text);
      if (parsed.error) { HC.toast("error", parsed.error); return false; }
      const blocked = G.validate && G.validate(r, c, parsed, text);
      if (blocked) { HC.toast("warn", blocked); return false; }
      G.wb.edit(G.sheetIndex, [{ r, c, cell: styledCell(r, c, parsed) }]); G.onChange();
    }
    invalidate(); G.onSelection(G.sel, anchor); return true;
  };
  // a small red note under the editor
  const note = document.createElement("div"); note.className = "edit-error hidden"; wrap.appendChild(note);
  G.showEditError = message => {
    if (!message) { note.classList.add("hidden"); return; }
    note.textContent = message; note.classList.remove("hidden");
    note.style.left = editor.style.left; note.style.top = (parseFloat(editor.style.top) + parseFloat(editor.style.height) + 6) + "px";
  };
  editor.addEventListener("input", () => { placeEditor(); G.showEditError(null); G.onEditText(editor.value, true); });
  editor.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); commitEdit(event.shiftKey ? -1 : 1, 0); }
    else if (event.key === "Tab") { event.preventDefault(); commitEdit(0, event.shiftKey ? -1 : 1); }
    else if (event.key === "Escape") { event.preventDefault(); cancelEdit(); }
    else if (G.editing && G.editing.mode === "typing" && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      commitEdit(event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0, event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0);
    }
    event.stopPropagation();
  });

  // clear the selected cells (one undo step)
  function clearSelection() {
    const sh = sheet(), s = rect(), edits = [];
    const area = (s.r2 - s.r1 + 1) * (s.c2 - s.c1 + 1);
    const keep = cell => cell && cell.s ? { s: cell.s } : null;                     // Delete clears the content, not the formatting
    if (area > sh.cells.size) { for (const [k, cell] of sh.cells) { const u = M.unkey(k); if (u.r >= s.r1 && u.r <= s.r2 && u.c >= s.c1 && u.c <= s.c2 && (cell.v !== undefined || cell.f != null)) edits.push({ r: u.r, c: u.c, cell: keep(cell) }); } }
    else for (let r = s.r1; r <= s.r2; r++) for (let c = s.c1; c <= s.c2; c++) { const cell = sh.get(r, c); if (cell && (cell.v !== undefined || cell.f != null)) edits.push({ r, c, cell: keep(cell) }); }
    if (edits.length) { G.wb.edit(G.sheetIndex, edits); G.onChange(); invalidate(); G.onSelection(G.sel, anchor); }
  }
  // Ctrl+D / Ctrl+R: copy the first row / column of the selection over the rest
  function fill(down) {
    const sh = sheet(), s = rect(), edits = [];
    if (down) { for (let c = s.c1; c <= s.c2; c++) { const src = sh.get(s.r1, c); for (let r = s.r1 + 1; r <= s.r2; r++) edits.push({ r, c, cell: copyCell(src, r - s.r1, 0) }); } }
    else { for (let r = s.r1; r <= s.r2; r++) { const src = sh.get(r, s.c1); for (let c = s.c1 + 1; c <= s.c2; c++) edits.push({ r, c, cell: copyCell(src, 0, c - s.c1) }); } }
    if (edits.length) { G.wb.edit(G.sheetIndex, edits); G.onChange(); invalidate(); G.onSelection(G.sel, anchor); }
  }

  // ------------------------------------------------------------------ clipboard
  const needsQuotes = s => /[\t\n\r"]/.test(s);
  const quote = s => needsQuotes(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  function toTSV(s) {
    const sh = sheet(), lines = [], cells = [];
    const rEnd = Math.min(s.r2, (sh.usedRange() || { r2: s.r1 }).r2), cEnd = Math.min(s.c2, (sh.usedRange() || { c2: s.c1 }).c2);
    for (let r = s.r1; r <= Math.max(rEnd, s.r1); r++) {
      const row = [], crow = [];
      for (let c = s.c1; c <= Math.max(cEnd, s.c1); c++) { const cell = sh.get(r, c); crow.push(cell && { ...cell }); row.push(quote(G.cellText(cell))); }
      lines.push(row.join("\t")); cells.push(crow);
    }
    return { text: lines.join("\n"), cells };
  }
  function parseTSV(text) {
    const rows = []; let row = [], field = "", i = 0, quoted = false;
    text = text.replace(/\r\n?/g, "\n"); if (text.endsWith("\n")) text = text.slice(0, -1);
    for (; i < text.length; i++) {
      const ch = text[i];
      if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch; }
      else if (ch === '"' && field === "") quoted = true;
      else if (ch === "\t") { row.push(field); field = ""; }
      else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else field += ch;
    }
    row.push(field); rows.push(row);
    return rows;
  }
  G.parseTSV = parseTSV; G.toTSV = toTSV;
  document.addEventListener("copy", event => { if (!canHandleClipboard(event)) return; doCopy(event, false); });
  document.addEventListener("cut", event => { if (!canHandleClipboard(event)) return; doCopy(event, true); });
  document.addEventListener("paste", event => { if (!canHandleClipboard(event)) return; doPaste(event); });
  const canHandleClipboard = event => HC.screen === "sheet" && G.wb && !G.editing && !G.objectSelected && !(event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName)) && !document.querySelector(".scrim");
  function doCopy(event, cut) {
    const s = rect(), { text, cells } = toTSV(s);
    event.clipboardData.setData("text/plain", text); event.preventDefault();
    clip = { text, cells, r: s.r1, c: s.c1, cut };
    if (cut) clearSelection();
  }
  function doPaste(event) {
    const text = event.clipboardData.getData("text/plain");
    if (text == null || (!text && event.clipboardData.files && event.clipboardData.files.length)) return;       // a picture is not a cell
    event.preventDefault();
    const edits = [], s = rect();
    let grid, internal = !!(clip && clip.text === text);
    if (internal) grid = clip.cells;
    else {
      grid = [];
      for (const row of parseTSV(text)) { const out = []; for (const field of row) { const parsed = field === "" ? { cell: null } : G.inputToCell(field); out.push(parsed.error ? { cell: { v: field } } : parsed); } grid.push(out); }
    }
    const rows = grid.length, cols = Math.max(...grid.map(row => row.length));
    // pasting one value over a bigger selection fills it
    const fillR = rows === 1 && cols === 1 ? s.r2 - s.r1 + 1 : rows, fillC = rows === 1 && cols === 1 ? s.c2 - s.c1 + 1 : cols;
    for (let dr = 0; dr < fillR; dr++) for (let dc = 0; dc < fillC; dc++) {
      const r = s.r1 + dr, c = s.c1 + dc;
      if (r >= MAX_ROWS || c >= MAX_COLS) continue;
      const src = grid[dr % rows][dc % cols];
      // copied formulas move their references along; cut ones keep them (the cells moved, the formulas didn't)
      edits.push({ r, c, cell: internal ? (clip.cut ? (src ? { ...src } : null) : copyCell(src, r - (clip.r + dr % rows), c - (clip.c + dc % cols))) : styledCell(r, c, src || { cell: null }) });
    }
    G.wb.edit(G.sheetIndex, edits); G.onChange();
    setSelection({ r: s.r1, c: s.c1 }, { r: Math.min(MAX_ROWS - 1, s.r1 + fillR - 1), c: Math.min(MAX_COLS - 1, s.c1 + fillC - 1) });
  }

  // ------------------------------------------------------------------ keyboard
  scroll.addEventListener("keydown", event => {
    if (G.editing) return;
    const ctrl = event.ctrlKey || event.metaKey, shift = event.shiftKey, k = event.key;
    const arrow = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
    if (arrow) { event.preventDefault(); if (ctrl) jump(arrow[0], arrow[1], shift); else move(arrow[0], arrow[1], shift); return; }
    const page = Math.max(1, Math.floor((viewH - HEAD_H) / sheet().rows.def) - 1);
    if (k === "PageDown") { event.preventDefault(); move(page, 0, shift); return; }
    if (k === "PageUp") { event.preventDefault(); move(-page, 0, shift); return; }
    if (k === "Home") { event.preventDefault(); if (ctrl) setSelection({ r: 0, c: 0 }); else if (shift) setSelection(anchor, { r: focus.r, c: 0 }); else setSelection({ r: anchor.r, c: 0 }); return; }
    if (k === "End" && ctrl) { event.preventDefault(); const u = sheet().usedRange(); if (u) setSelection({ r: u.r2, c: u.c2 }); return; }
    if (k === "Tab") { event.preventDefault(); move(0, shift ? -1 : 1, false); return; }
    if (k === "Enter") { event.preventDefault(); move(shift ? -1 : 1, 0, false); return; }
    if (k === "F2") { event.preventDefault(); startEdit(null, "edit"); return; }
    if (k === "Delete" || k === "Backspace") { event.preventDefault(); clearSelection(); return; }
    if (ctrl) {
      const key = k.toLowerCase();
      if (key === "a") { event.preventDefault(); setSelection({ r: 0, c: 0 }, { r: MAX_ROWS - 1, c: MAX_COLS - 1 }, true); }
      else if (key === "z") { event.preventDefault(); G.undo(); }
      else if (key === "y") { event.preventDefault(); G.redo(); }
      else if (key === "d") { event.preventDefault(); fill(true); }
      else if (key === "r") { event.preventDefault(); fill(false); }
      return;
    }
    if (k.length === 1 && !event.altKey) { event.preventDefault(); startEdit(k, "typing"); }
  });
  G.undo = () => { const g = G.wb.undo(); if (g) afterHistory(g); return !!g; };
  G.redo = () => { const g = G.wb.redo(); if (g) afterHistory(g); return !!g; };
  function afterHistory(group) {
    if ((group.sizes && group.sizes.length) || group.struct || (group.hides && group.hides.length) || (group.filters && group.filters.length)) layout();
    if ((group.merges && group.merges.length) || (group.freezes && group.freezes.length)) setSelection({ ...anchor }, null, true);
    const first = group.cells && group.cells[0];
    if (first && first.sheet === G.sheetIndex) setSelection({ r: first.r, c: first.c });
    G.onChange(); invalidate(); G.onSelection(G.sel, anchor);
  }

  // ------------------------------------------------------------------ formatting commands (the toolbar and the dialogs use these)
  G.activeStyle = () => { const c = sheet().get(anchor.r, anchor.c); return G.wb.style(c ? c.s : sheet().defaultStyle(anchor.r, anchor.c)); };
  G.activeCell = () => sheet().get(anchor.r, anchor.c);
  G.applyFormat = patch => {
    const g = G.wb.format(G.sheetIndex, rect(), patch);
    if (g && g.tooBig) { HC.toast("warn", HC.t("hc.format.too-big", "That's a lot of cells. Select whole columns or rows to format them all.")); return false; }
    if (g && (patch.w !== undefined || patch.z !== undefined || patch.__style !== undefined)) fitRows(rect(), g);
    G.onChange(); invalidate(); G.onSelection(G.sel, anchor);
    return true;
  };
  G.mergeSelection = mode => {
    const g = G.wb.mergeCells(G.sheetIndex, rect(), mode);
    if (!g) return false;
    G.onChange(); setSelection({ ...anchor }, null, true); return true;
  };
  // freeze the rows above and the columns left of a cell: setFreeze(rows, cols)
  G.setFreeze = (rows, cols) => {
    const sh = sheet();
    if (sh.cols.offset(cols) > (viewW - HEAD_W) * 0.7 || sh.rows.offset(rows) > (viewH - HEAD_H) * 0.7) { HC.toast("warn", HC.t("hc.freeze.too-big", "Too much of the window would be frozen.")); return false; }
    const g = G.wb.setFreeze(G.sheetIndex, rows, cols);
    if (g) { if (cols) scroll.scrollLeft = Math.max(0, scroll.scrollLeft); G.onChange(); invalidate(); }
    return true;
  };
  G.freeze = () => ({ ...sheet().freeze });
  // ---- inserting, deleting and hiding rows and columns
  const afterStructure = () => { scroll.focus({ preventScroll: true }); layout(); setSelection({ ...anchor }, { ...focus }, true); G.onChange(); invalidate(); G.onSelection(G.sel, anchor); };
  G.structure = (axis, kind, index, count) => {
    if (G.editing && !commitEdit(0, 0)) return false;
    const ok = G.wb.structure(G.sheetIndex, axis, kind, index, count);
    if (!ok) { HC.toast("warn", HC.t("hc.struct.refused", "That can't be done: it would push data off the end of the sheet.")); return false; }
    afterStructure(); return true;
  };
  G.setHidden = (axis, indices, hidden) => { const ok = G.wb.setHidden(G.sheetIndex, axis, indices, hidden); if (ok) afterStructure(); return ok; };
  // the whole rows / columns the selection covers, or null
  G.wholeSelection = () => { const s = rect(); if (s.c1 === 0 && s.c2 === MAX_COLS - 1) return { axis: "rows", a: s.r1, b: s.r2 }; if (s.r1 === 0 && s.r2 === MAX_ROWS - 1) return { axis: "cols", a: s.c1, b: s.c2 }; return null; };
  scroll.addEventListener("contextmenu", event => {
    const p = pointer(event); if (inScrollbar(p)) return;
    const h = hit(p); if (h.kind !== "row" && h.kind !== "col") return;
    event.preventDefault();
    if (G.editing && !commitEdit(0, 0)) return;
    const rows = h.kind === "row", idx = rows ? h.r : h.c, sel = G.wholeSelection();
    let a = idx, b = idx;
    if (sel && sel.axis === (rows ? "rows" : "cols") && idx >= sel.a && idx <= sel.b) { a = sel.a; b = sel.b; }
    else if (rows) setSelection({ r: idx, c: 0 }, { r: idx, c: MAX_COLS - 1 }, true); else setSelection({ r: 0, c: idx }, { r: MAX_ROWS - 1, c: idx }, true);
    const axis = rows ? "rows" : "cols", n = b - a + 1, t = HC.t, ax = sheet()[axis];
    const hiddenAround = []; for (let i = Math.max(0, a - 1); i <= b + 1; i++) if (ax.isHidden(i)) hiddenAround.push(i);
    HC.menu({ x: event.clientX, y: event.clientY }, [
      { icon: rows ? "keyboard_double_arrow_up" : "keyboard_double_arrow_left", label: rows ? t("hc.struct.ins-above", "Insert rows above") : t("hc.struct.ins-left", "Insert columns left"), action: () => G.structure(axis, "insert", a, n) },
      { icon: rows ? "keyboard_double_arrow_down" : "keyboard_double_arrow_right", label: rows ? t("hc.struct.ins-below", "Insert rows below") : t("hc.struct.ins-right", "Insert columns right"), action: () => G.structure(axis, "insert", b + 1, n) },
      { icon: "delete", label: rows ? t("hc.struct.del-rows", "Delete rows") : t("hc.struct.del-cols", "Delete columns"), kbd: "Ctrl+-", danger: true, action: () => G.structure(axis, "delete", a, n) },
      "-",
      { icon: "visibility_off", label: rows ? t("hc.struct.hide-rows", "Hide rows") : t("hc.struct.hide-cols", "Hide columns"), action: () => { const list = []; for (let i = a; i <= b; i++) list.push(i); G.setHidden(axis, list, true); } },
      { icon: "visibility", label: rows ? t("hc.struct.show-rows", "Show hidden rows") : t("hc.struct.show-cols", "Show hidden columns"), disabled: !hiddenAround.length, action: () => G.setHidden(axis, hiddenAround, false) }
    ]);
  });
  // for the layer of images and charts above the grid
  G.geom = {
    HEAD_W, HEAD_H, colX, rowY, colAt, rowAt, scroll, view: () => ({ w: viewW, h: viewH }),
    // the cell a pixel of the sheet is over, and the offset inside it
    anchorAt: (x, y) => { const c = colAt(Math.max(HEAD_W, Math.min(viewW - 1, x))), r = rowAt(Math.max(HEAD_H, Math.min(viewH - 1, y))); return { r, c, dx: Math.round(x - colX(c)), dy: Math.round(y - rowY(r)) }; }
  };
  G.activeMerged = () => !!sheet().mergeAt(anchor.r, anchor.c);
  G.applyBorders = (mode, border) => {
    const g = G.wb.borders(G.sheetIndex, rect(), mode, border);
    if (g && g.tooBig) { HC.toast("warn", HC.t("hc.format.too-big", "That's a lot of cells. Select whole columns or rows to format them all.")); return false; }
    G.onChange(); invalidate(); return true;
  };
  // rows grow to fit bigger text and wrapped lines (they never shrink: you may have sized them yourself)
  function fitRows(range, group) {
    const sh = sheet(), need = new Map();
    const consider = (r, c, cell) => {
      if (cell.v === undefined && cell.f == null) return;
      const st = G.wb.style(cell.s), px = PX(st.z || DEFAULT_PT);
      let h = Math.ceil(px * 1.2 + 4);
      if (st.w) { ctx.font = fontOf(st); h = Math.ceil(wrapLines(shownText(cell, st).text, sh.cols.size(c) - 2 * PAD - (st.ind || 0) * 9).length * px * 1.25 + 4); }
      if (h > (need.get(r) || 0)) need.set(r, h);
    };
    const area = (range.r2 - range.r1 + 1) * (range.c2 - range.c1 + 1);
    if (area > sh.cells.size) { for (const [k, cell] of sh.cells) { const u = M.unkey(k); if (u.r >= range.r1 && u.r <= range.r2 && u.c >= range.c1 && u.c <= range.c2) consider(u.r, u.c, cell); } }
    else for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) { const cell = sh.get(r, c); if (cell) consider(r, c, cell); }
    let changed = false;
    for (const [r, h] of need) { const before = sh.rows.size(r); if (h > before) { sh.rows.set(r, h); group.sizes.push({ sheet: G.sheetIndex, axis: "rows", index: r, before, after: h }); changed = true; } }
    if (changed) layout();
  }

  // ------------------------------------------------------------------ attach a workbook
  G.attach = (wb, sheetIndex) => {
    G.wb = wb; G.sheetIndex = sheetIndex || 0; G.editing = null; editor.classList.add("hidden");
    scroll.scrollLeft = 0; scroll.scrollTop = 0;
    readColors(); layout();
    setSelection({ r: 0, c: 0 });
    requestAnimationFrame(() => scroll.focus({ preventScroll: true }));
  };
  G.focus = () => scroll.focus({ preventScroll: true });
  G.layout = layout;
  G.stats = () => {
    const sh = sheet(), s = rect(); let count = 0, nums = 0, sum = 0;
    const take = cell => { if (!cell) return; const v = cell.v; if (v == null && cell.f == null) return; count++; if (typeof v === "number" && Number.isFinite(v)) { nums++; sum += v; } };
    const area = (s.r2 - s.r1 + 1) * (s.c2 - s.c1 + 1);
    if (area > sh.cells.size) { for (const [k, cell] of sh.cells) { const u = M.unkey(k); if (u.r >= s.r1 && u.r <= s.r2 && u.c >= s.c1 && u.c <= s.c2) take(cell); } }
    else for (let r = s.r1; r <= s.r2; r++) for (let c = s.c1; c <= s.c2; c++) take(sh.get(r, c));
    return { count, nums, sum, avg: nums ? sum / nums : null };
  };
})();

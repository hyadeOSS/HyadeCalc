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
  const ctx = canvas.getContext("2d");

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
      const c = E.compile(en);
      if (!c.ok) return { error: HC.t("hc.formula.error", "Formula error: {message}", { message: c.message }) };
      return { cell: { f: en } };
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
  const fillOf = (sh, r, c, cell) => G.wb.style(cell ? cell.s || 0 : sh.defaultStyle(r, c)).fl || null;
  const wrapCache = new Map();
  function wrapLines(text, maxW) {
    const key = ctx.font + "|" + maxW + "|" + text, hit = wrapCache.get(key);
    if (hit) return hit;
    const out = [];
    for (const para of String(text).split("\n")) {
      let line = "";
      for (const word of para.split(" ")) {
        const test = line ? line + " " + word : word;
        if (line && ctx.measureText(test).width > maxW) { out.push(line); line = word; } else line = test;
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
  const rect = () => ({ r1: Math.min(anchor.r, focus.r), c1: Math.min(anchor.c, focus.c), r2: Math.max(anchor.r, focus.r), c2: Math.max(anchor.c, focus.c) });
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

  // pixel position of a cell edge on screen
  const colX = c => HEAD_W + sheet().cols.offset(c) - scroll.scrollLeft;
  const rowY = r => HEAD_H + sheet().rows.offset(r) - scroll.scrollTop;

  // ------------------------------------------------------------------ drawing
  function draw() {
    if (!G.wb) return;
    if (!colors.bg) readColors();
    const sh = sheet();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, viewW, viewH);
    const left = scroll.scrollLeft, top = scroll.scrollTop;
    const c1 = sh.cols.indexAt(left), c2 = Math.min(MAX_COLS - 1, sh.cols.indexAt(left + viewW - HEAD_W));
    const r1 = sh.rows.indexAt(top), r2 = Math.min(MAX_ROWS - 1, sh.rows.indexAt(top + viewH - HEAD_H));
    const sel = rect(), whole = { rows: sel.c1 === 0 && sel.c2 === MAX_COLS - 1, cols: sel.r1 === 0 && sel.r2 === MAX_ROWS - 1 };

    ctx.save(); ctx.beginPath(); ctx.rect(HEAD_W, HEAD_H, viewW - HEAD_W, viewH - HEAD_H); ctx.clip();
    const sx1 = colX(sel.c1), sy1 = rowY(sel.r1), sx2 = colX(sel.c2 + 1), sy2 = rowY(sel.r2 + 1);

    // gridlines
    ctx.strokeStyle = colors.line; ctx.lineWidth = 1; ctx.beginPath();
    for (let c = c1; c <= c2 + 1; c++) { const x = Math.round(colX(c)) - 0.5; ctx.moveTo(x, HEAD_H); ctx.lineTo(x, viewH); }
    for (let r = r1; r <= r2 + 1; r++) { const y = Math.round(rowY(r)) - 0.5; ctx.moveTo(HEAD_W, y); ctx.lineTo(viewW, y); }
    ctx.stroke();

    // the cells in view (and one more around them, for borders): a dense walk when the view is smaller than the data, else the data
    const list = [], wb = G.wb;
    const vr1 = Math.max(0, r1 - 1), vr2 = Math.min(MAX_ROWS - 1, r2 + 1), vc1 = Math.max(0, c1 - 1), vc2 = Math.min(MAX_COLS - 1, c2 + 1);
    if ((vr2 - vr1 + 1) * (vc2 - vc1 + 1) <= sh.cells.size) { for (let r = vr1; r <= vr2; r++) for (let c = vc1; c <= vc2; c++) { const cell = sh.get(r, c); if (cell) list.push(r, c, cell); } }
    else for (const [k, cell] of sh.cells) { const r = Math.floor(k / MAX_COLS), c = k % MAX_COLS; if (r >= vr1 && r <= vr2 && c >= vc1 && c <= vc2) list.push(r, c, cell); }

    // fills: whole columns and rows first, then each cell's own (a cell with another style covers them)
    const band = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
    for (let c = c1; c <= c2; c++) { const id = sh.colStyles.get(c); if (id) { const fl = wb.style(id).fl; if (fl) band(colX(c), HEAD_H, colX(c + 1) - colX(c), viewH, fl); } }
    for (let r = r1; r <= r2; r++) { const id = sh.rowStyles.get(r); if (id) { const fl = wb.style(id).fl; if (fl) band(HEAD_W, rowY(r), viewW, rowY(r + 1) - rowY(r), fl); } }
    for (let i = 0; i < list.length; i += 3) {
      const r = list[i], c = list[i + 1], cell = list[i + 2];
      if (r < r1 || r > r2 || c < c1 || c > c2 || !cell.s) continue;
      const fl = wb.style(cell.s).fl, under = sh.defaultStyle(r, c) && wb.style(sh.defaultStyle(r, c)).fl;
      if (fl || under) band(colX(c), rowY(r), colX(c + 1) - colX(c), rowY(r + 1) - rowY(r), fl || colors.bg);
    }
    // the selection, with the active cell left as it is
    ctx.fillStyle = colors.accentSoft; ctx.fillRect(sx1, sy1, sx2 - sx1, sy2 - sy1);
    { const ax = colX(anchor.c), ay = rowY(anchor.r), aw = colX(anchor.c + 1) - ax, ah = rowY(anchor.r + 1) - ay, ac = sh.get(anchor.r, anchor.c);
      ctx.fillStyle = colors.bg; ctx.fillRect(ax, ay, aw, ah); const fl = fillOf(sh, anchor.r, anchor.c, ac); if (fl) { ctx.fillStyle = fl; ctx.fillRect(ax, ay, aw, ah); } }

    // borders
    for (let i = 0; i < list.length; i += 3) {
      const cell = list[i + 2]; if (!cell.s) continue;
      const bd = wb.style(cell.s).bd; if (!bd) continue;
      const r = list[i], c = list[i + 1], x = colX(c), y = rowY(r), x2 = colX(c + 1), y2 = rowY(r + 1);
      for (const side of ["t", "r", "b", "l"]) {
        const b = bd[side]; if (!b) continue;
        const kind = b[0], w = kind === 2 ? 2 : kind === 3 ? 3 : 1;
        ctx.strokeStyle = b[1] || colors.text; ctx.lineWidth = w; ctx.setLineDash(kind === 4 ? [5, 3] : kind === 5 ? [1.5, 2.5] : []);
        ctx.beginPath();
        if (side === "t") { ctx.moveTo(x, Math.round(y) + 0.5 * (w % 2)); ctx.lineTo(x2, Math.round(y) + 0.5 * (w % 2)); }
        else if (side === "b") { ctx.moveTo(x, Math.round(y2) - 0.5 * (w % 2)); ctx.lineTo(x2, Math.round(y2) - 0.5 * (w % 2)); }
        else if (side === "l") { ctx.moveTo(Math.round(x) + 0.5 * (w % 2), y); ctx.lineTo(Math.round(x) + 0.5 * (w % 2), y2); }
        else { ctx.moveTo(Math.round(x2) - 0.5 * (w % 2), y); ctx.lineTo(Math.round(x2) - 0.5 * (w % 2), y2); }
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    // text
    ctx.textBaseline = "middle";
    for (let i = 0; i < list.length; i += 3) { const r = list[i], c = list[i + 1]; if (r >= r1 && r <= r2 && c >= c1 && c <= c2) drawCell(sh, r, c, list[i + 2], c2); }

    // the references of the formula being edited, each in its own colour
    if (G.editing && G.editRefs.length) {
      ctx.lineWidth = 2;
      G.editRefs.forEach((ref, i) => {
        if (ref.sheet != null && ref.sheet.toLowerCase() !== sh.name.toLowerCase()) return;
        const x1 = colX(ref.c1), y1 = rowY(ref.r1), x2 = colX(ref.c2 + 1), y2 = rowY(ref.r2 + 1), color = REF_COLORS[i % REF_COLORS.length];
        ctx.fillStyle = color + "22"; ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
        ctx.strokeStyle = color; ctx.strokeRect(x1 + 1, y1 + 1, x2 - x1 - 2, y2 - y1 - 2);
      });
    }

    // selection border and active cell
    const bx = Math.max(sx1, HEAD_W - 2), by = Math.max(sy1, HEAD_H - 2);
    ctx.strokeStyle = colors.accent; ctx.lineWidth = 1.5;
    ctx.strokeRect(sx1 + 0.5, sy1 + 0.5, sx2 - sx1 - 1, sy2 - sy1 - 1);
    ctx.lineWidth = 2.2;
    { const ax = colX(anchor.c), ay = rowY(anchor.r); ctx.strokeRect(ax + 1, ay + 1, colX(anchor.c + 1) - ax - 2, rowY(anchor.r + 1) - ay - 2); }
    ctx.restore();

    // headers
    ctx.fillStyle = colors.head; ctx.fillRect(0, 0, viewW, HEAD_H); ctx.fillRect(0, 0, HEAD_W, viewH);
    ctx.font = '11.5px Inter, "Segoe UI", system-ui, sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.save(); ctx.beginPath(); ctx.rect(HEAD_W, 0, viewW - HEAD_W, HEAD_H); ctx.clip();
    for (let c = c1; c <= c2; c++) {
      const x = colX(c), w = colX(c + 1) - x, on = c >= sel.c1 && c <= sel.c2;
      if (on) { ctx.fillStyle = colors.headSel; ctx.fillRect(x, 0, w, HEAD_H); ctx.fillStyle = colors.accent; ctx.fillRect(x, HEAD_H - 2, w, 2); }
      ctx.fillStyle = on ? colors.text : colors.headText; ctx.fillText(M.colName(c), x + w / 2, HEAD_H / 2 + 1);
      ctx.fillStyle = colors.line; ctx.fillRect(Math.round(x + w) - 1, 0, 1, HEAD_H);
    }
    ctx.restore(); ctx.save(); ctx.beginPath(); ctx.rect(0, HEAD_H, HEAD_W, viewH - HEAD_H); ctx.clip();
    for (let r = r1; r <= r2; r++) {
      const y = rowY(r), h = rowY(r + 1) - y, on = r >= sel.r1 && r <= sel.r2;
      if (on) { ctx.fillStyle = colors.headSel; ctx.fillRect(0, y, HEAD_W, h); ctx.fillStyle = colors.accent; ctx.fillRect(HEAD_W - 2, y, 2, h); }
      ctx.fillStyle = on ? colors.text : colors.headText; ctx.fillText(String(r + 1), HEAD_W / 2, y + h / 2 + 1);
      ctx.fillStyle = colors.line; ctx.fillRect(0, Math.round(y + h) - 1, HEAD_W, 1);
    }
    ctx.restore();
    ctx.fillStyle = colors.line; ctx.fillRect(HEAD_W - 1, 0, 1, viewH); ctx.fillRect(0, HEAD_H - 1, viewW, 1);
    ctx.textAlign = "left";
    void bx; void by; void whole;
  }

  function drawCell(sh, r, c, cell, lastCol) {
    if (cell.v === undefined && cell.f == null) return;
    const st = G.wb.style(cell.s), x = colX(c), y = rowY(r), w = colX(c + 1) - x, h = rowY(r + 1) - y;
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
    if (!isNum && !isBool && !isErr && !st.w && align === "left") {  // text spills into empty neighbours on the right
      let cc = c + 1;
      while (cc <= lastCol + 1 && clipW < 2000 && !sh.get(r, cc)) { clipW += sh.cols.size(cc); cc++; }
    }
    ctx.rect(x + 1, y + 1, clipW - 2, h - 2); ctx.clip();
    const indent = align === "left" ? (st.ind || 0) * 9 : 0;
    const tx = align === "left" ? x + PAD + indent : align === "right" ? x + w - PAD : x + w / 2;
    ctx.textAlign = align;
    const lines = st.w ? wrapLines(text, w - 2 * PAD - indent) : [text], lineH = px * 1.3, block = lines.length * lineH;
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
    focus = f ? { r: clamp(f.r, 0, MAX_ROWS - 1), c: clamp(f.c, 0, MAX_COLS - 1) } : { ...anchor };
    G.sel = rect();
    if (!keep) reveal(focus.r, focus.c);
    invalidate(); G.onSelection(G.sel, anchor);
  }
  G.select = (r1, c1, r2, c2) => setSelection({ r: r1, c: c1 }, { r: r2, c: c2 });
  G.active = () => ({ ...anchor });
  G.range = rect;
  // scroll so that cell (r, c) is fully visible
  function reveal(r, c) {
    const sh = sheet(), x0 = sh.cols.offset(c), x1 = sh.cols.offset(c + 1), y0 = sh.rows.offset(r), y1 = sh.rows.offset(r + 1);
    const w = viewW - HEAD_W, h = viewH - HEAD_H;
    if (c < MAX_COLS && x0 < scroll.scrollLeft) scroll.scrollLeft = x0; else if (x1 > scroll.scrollLeft + w) scroll.scrollLeft = Math.min(x1 - w, x0);
    if (y0 < scroll.scrollTop) scroll.scrollTop = y0; else if (y1 > scroll.scrollTop + h) scroll.scrollTop = Math.min(y1 - h, y0);
  }
  function move(dr, dc, extend) {
    const from = extend ? focus : anchor;
    const r = clamp(from.r + dr, 0, MAX_ROWS - 1), c = clamp(from.c + dc, 0, MAX_COLS - 1);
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
      const c = sh.cols.indexAt(scroll.scrollLeft + p.x - HEAD_W), edge = colX(c + 1);
      if (Math.abs(p.x - edge) <= HANDLE) return { kind: "col-edge", c };
      if (Math.abs(p.x - colX(c)) <= HANDLE && c > 0) return { kind: "col-edge", c: c - 1 };
      return { kind: "col", c };
    }
    if (p.x < HEAD_W) {
      const r = sh.rows.indexAt(scroll.scrollTop + p.y - HEAD_H), edge = rowY(r + 1);
      if (Math.abs(p.y - edge) <= HANDLE) return { kind: "row-edge", r };
      if (Math.abs(p.y - rowY(r)) <= HANDLE && r > 0) return { kind: "row-edge", r: r - 1 };
      return { kind: "row", r };
    }
    return { kind: "cell", r: sh.rows.indexAt(scroll.scrollTop + p.y - HEAD_H), c: sh.cols.indexAt(scroll.scrollLeft + p.x - HEAD_W) };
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
    if (h.kind === "col-edge") { drag = { kind: "resize-col", c: h.c, start: event.clientX, before: sheet().cols.size(h.c) }; event.preventDefault(); return; }
    if (h.kind === "row-edge") { drag = { kind: "resize-row", r: h.r, start: event.clientY, before: sheet().rows.size(h.r) }; event.preventDefault(); return; }
    if (h.kind === "corner") { setSelection({ r: 0, c: 0 }, { r: MAX_ROWS - 1, c: MAX_COLS - 1 }, true); return; }
    if (h.kind === "col") { drag = { kind: "cols", from: h.c }; setSelection(event.shiftKey ? anchor : { r: 0, c: h.c }, { r: MAX_ROWS - 1, c: h.c }); if (event.shiftKey) setSelection({ r: 0, c: anchor.c }, { r: MAX_ROWS - 1, c: h.c }); return; }
    if (h.kind === "row") { drag = { kind: "rows", from: h.r }; setSelection(event.shiftKey ? anchor : { r: h.r, c: 0 }, { r: h.r, c: MAX_COLS - 1 }); if (event.shiftKey) setSelection({ r: anchor.r, c: 0 }, { r: h.r, c: MAX_COLS - 1 }); return; }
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
    const c = sh.cols.indexAt(scroll.scrollLeft + clamp(p.x, HEAD_W, viewW - 1) - HEAD_W), r = sh.rows.indexAt(scroll.scrollTop + clamp(p.y, HEAD_H, viewH - 1) - HEAD_H);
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
    const x = colX(c), y = rowY(r), w = colX(c + 1) - x, h = rowY(r + 1) - y;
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
  const canHandleClipboard = event => HC.screen === "sheet" && G.wb && !G.editing && !(event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName)) && !document.querySelector(".scrim");
  function doCopy(event, cut) {
    const s = rect(), { text, cells } = toTSV(s);
    event.clipboardData.setData("text/plain", text); event.preventDefault();
    clip = { text, cells, r: s.r1, c: s.c1, cut };
    if (cut) clearSelection();
  }
  function doPaste(event) {
    const text = event.clipboardData.getData("text/plain");
    if (text == null) return;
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
    if (group.sizes && group.sizes.length) layout();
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

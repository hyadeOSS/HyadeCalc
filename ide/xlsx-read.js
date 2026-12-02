// Reading an .xlsx file into a HyadeCalc workbook (the native JSON document).
//   const { doc, report } = await HyadeCalcXlsxRead.read(bytes, { locale: "en", onProgress, JSZip })
// It keeps values, formulas, styles, number formats, sizes, merges, frozen panes, pictures and charts, and reports what it can't
// keep (data validation, conditional formatting, tables, pivots, macros...). Pure: JSZip comes from the page (or the test).
(function (root, factory) {
  if (typeof module === "object" && module.exports) { require("./validation.js"); require("../engine/condfmt.js"); require("../engine/sparkline.js"); module.exports = factory(require("./xml.js"), require("./model.js"), globalThis.HyadeCalcEngine); }    // load the engine first in tests
  else root.HyadeCalcXlsxRead = factory(root.HyadeCalcXml, root.HyadeCalcModel, root.HyadeCalcEngine);
})(typeof self !== "undefined" ? self : this, function (X, M, E) {
  "use strict";
  class ReadError extends Error { constructor(code, message) { super(message); this.code = code; } }

  // ------------------------------------------------------------------ colours
  const THEME = ["FFFFFF", "000000", "E7E6E6", "44546A", "4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47", "0563C1", "954F72"];     // lt1 dk1 lt2 dk2 accent1-6 hlink folHlink
  const INDEXED = ["000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF", "000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF", "800000", "008000", "000080", "808000", "800080", "008080", "C0C0C0", "808080", "9999FF", "993366", "FFFFCC", "CCFFFF", "660066", "FF8080", "0066CC", "CCCCFF", "000080", "FF00FF", "FFFF00", "00FFFF", "800080", "800000", "008080", "0000FF", "00CCFF", "CCFFFF", "CCFFCC", "FFFF99", "99CCFF", "FF99CC", "CC99FF", "FFCC99", "3366FF", "33CCCC", "99CC00", "FFCC00", "FF9900", "FF6600", "666699", "969696", "003366", "339966", "003300", "333300", "993300", "993366", "333399", "333333"];
  function hls(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, l, s]; }
  function rgb(h, l, s) { const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; if (s === 0) return [l, l, l].map(v => Math.round(v * 255)); const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)].map(v => Math.round(v * 255)); }
  const hex = a => "#" + a.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
  function tinted(base, tint) {
    if (!tint) return "#" + base.toLowerCase();
    const n = [0, 2, 4].map(i => parseInt(base.slice(i, i + 2), 16)), [h, l, s] = hls(n[0], n[1], n[2]);
    return hex(rgb(h, tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint, s));
  }
  // <color rgb|theme|indexed|auto tint> -> "#rrggbb" or null (automatic)
  function colorOf(el, theme) {
    if (!el) return null;
    const a = el.attrs;
    if (a.rgb) return "#" + a.rgb.slice(-6).toLowerCase();
    if (a.theme !== undefined) { const base = (theme || THEME)[Number(a.theme)]; return base ? tinted(base, Number(a.tint) || 0) : null; }
    if (a.indexed !== undefined) { const i = Number(a.indexed); return i >= 8 && INDEXED[i - 8 + 8] ? "#" + INDEXED[i].toLowerCase() : null; }
    return null;
  }

  // ------------------------------------------------------------------ number formats
  const BUILTIN = { 0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 5: '"$"#,##0;("$"#,##0)', 6: '"$"#,##0;[Red]("$"#,##0)', 7: '"$"#,##0.00;("$"#,##0.00)', 8: '"$"#,##0.00;[Red]("$"#,##0.00)', 9: "0%", 10: "0.00%", 11: "0.00E+00", 12: "# ?/?", 13: "# ??/??",
    15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy", 18: "h:mm AM/PM", 19: "h:mm:ss AM/PM", 20: "h:mm", 21: "h:mm:ss", 22: "m/d/yyyy h:mm", 37: "#,##0;(#,##0)", 38: "#,##0;[Red](#,##0)", 39: "#,##0.00;(#,##0.00)", 40: "#,##0.00;[Red](#,##0.00)", 45: "mm:ss", 46: "[h]:mm:ss", 47: "mm:ss.0", 48: "##0.0E+0", 49: "@" };
  const isDateCode = code => E && E.numfmt ? E.numfmt.isDateFormat(code) : /[ymdhs]/i.test(String(code).replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));

  // ------------------------------------------------------------------ fonts
  function fontKey(name) {
    const n = String(name || "").toLowerCase();
    if (!n || /^(calibri|aptos|segoe|inter|system)/.test(n)) return null;
    if (/arial|helvetica/.test(n)) return "arial"; if (/verdana|tahoma/.test(n)) return "verdana"; if (/georgia|cambria|garamond/.test(n)) return "georgia"; if (/times/.test(n)) return "times";
    if (/courier/.test(n)) return "courier"; if (/consolas|mono|menlo/.test(n)) return "mono"; if (/poppins/.test(n)) return "poppins";
    return null;
  }
  const BORDER_KIND = { thin: 1, hair: 5, medium: 2, thick: 3, dashed: 4, mediumDashed: 4, dashDot: 4, mediumDashDot: 4, dashDotDot: 4, mediumDashDotDot: 4, slantDashDot: 4, dotted: 5, double: 3 };

  // ------------------------------------------------------------------ small helpers
  const nm = s => String(s).toLowerCase();
  function resolve(base, target) {                       // "xl/worksheets" + "../drawings/d1.xml" -> "xl/drawings/d1.xml"
    if (target[0] === "/") return target.slice(1);
    const parts = base.split("/").filter(Boolean); if (parts.length && /\./.test(parts[parts.length - 1])) parts.pop();
    for (const seg of target.split("/")) { if (seg === "..") parts.pop(); else if (seg !== ".") parts.push(seg); }
    return parts.join("/");
  }
  const relsOf = async (zip, part) => {
    const dir = part.slice(0, part.lastIndexOf("/") + 1), name = part.slice(part.lastIndexOf("/") + 1), f = zip.file(`${dir}_rels/${name}.rels`);
    if (!f) return {};
    const out = {}; for (const r of X.kids(X.parse(await f.async("string")), "Relationship")) out[r.attrs.Id] = { target: resolve(dir, r.attrs.Target), type: (r.attrs.Type || "").split("/").pop() };
    return out;
  };
  function colNum(letters) { let n = 0; for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64); return n - 1; }
  function parseRef(ref) { const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref); return m ? { r: Number(m[2]) - 1, c: colNum(m[1]) } : null; }
  const attrRe = /([\w:.-]+)="([^"]*)"/g;
  function quickAttrs(src) { const o = {}; attrRe.lastIndex = 0; let m; while ((m = attrRe.exec(src))) o[m[1]] = m[2]; return o; }
  const yieldUi = () => new Promise(r => setTimeout(r, 0));
  const px = chars => Math.round(chars * 7), EMU = 9525;          // a width in the file already includes Excel's 5 pixels of padding
  const mimeOf = name => ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml" })[name.split(".").pop().toLowerCase()] || null;
  const b64 = bytes => { let s = ""; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return typeof btoa === "function" ? btoa(s) : Buffer.from(s, "binary").toString("base64"); };

  // ------------------------------------------------------------------ shared strings
  function readSharedStrings(text) {
    const out = [];
    const siRe = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g, tRe = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g;
    let m;
    while ((m = siRe.exec(text))) {
      const body = (m[1] || "").replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");          // phonetic hints aren't text
      let s = "", t; tRe.lastIndex = 0;
      while ((t = tRe.exec(body))) s += t[1] || "";
      out.push(X.unescapeXlsx(X.unescape(s)));
    }
    return out;
  }

  // ------------------------------------------------------------------ styles.xml -> a function: xf index -> style id
  function readStyles(text, theme, wb, locale) {
    const root = X.parse(text), fmts = {};
    for (const nf of X.kids(X.child(root, "numFmts"), "numFmt")) fmts[nf.attrs.numFmtId] = nf.attrs.formatCode;
    const fonts = X.kids(X.child(root, "fonts"), "font"), fills = X.kids(X.child(root, "fills"), "fill"), borders = X.kids(X.child(root, "borders"), "border");
    const xfs = X.kids(X.child(root, "cellXfs"), "xf"), cache = new Array(xfs.length), dateXf = new Array(xfs.length);
    const val = (el, n) => { const c = X.child(el, n); return c ? (c.attrs.val === undefined ? true : c.attrs.val) : undefined; };
    const flag = (el, n) => { const v = val(el, n); return v !== undefined && v !== "0" && v !== "false" && v !== false; };
    function build(i) {
      const xf = xfs[i], st = {};
      const font = fonts[Number(xf.attrs.fontId) || 0];
      if (font) {
        if (flag(font, "b")) st.b = true; if (flag(font, "i")) st.i = true; if (X.child(font, "u") && val(font, "u") !== "none") st.u = true; if (flag(font, "strike")) st.st = true;
        const f = fontKey((X.child(font, "name") || { attrs: {} }).attrs.val); if (f) st.f = f;
        const sz = Number((X.child(font, "sz") || { attrs: {} }).attrs.val); if (sz && sz !== 11) st.z = sz;
        const c = colorOf(X.child(font, "color"), theme); if (c && c !== "#000000") st.c = c;
      }
      const fill = fills[Number(xf.attrs.fillId) || 0], pat = fill && X.child(fill, "patternFill");
      if (pat && pat.attrs.patternType === "solid") { const c = colorOf(X.child(pat, "fgColor"), theme); if (c && c !== "#ffffff") st.fl = c; }
      const border = borders[Number(xf.attrs.borderId) || 0];
      if (border) {
        const bd = {};
        for (const [side, key] of [["top", "t"], ["right", "r"], ["bottom", "b"], ["left", "l"]]) {
          const el = X.child(border, side), kind = el && BORDER_KIND[el.attrs.style];
          if (kind) { const c = colorOf(X.child(el, "color"), theme); bd[key] = [kind, c && c !== "#000000" ? c : null]; }
        }
        if (Object.keys(bd).length) st.bd = bd;
      }
      const al = X.child(xf, "alignment");
      if (al) {
        const h = al.attrs.horizontal; if (h === "left") st.al = "l"; else if (h === "center" || h === "centerContinuous") st.al = "c"; else if (h === "right") st.al = "r";
        const v = al.attrs.vertical; if (v === "top") st.va = "t"; else if (v === "center") st.va = "m";
        if (al.attrs.wrapText === "1" || al.attrs.wrapText === "true") st.w = true; const ind = Number(al.attrs.indent); if (ind > 0) st.ind = Math.min(15, ind);
      }
      const id = Number(xf.attrs.numFmtId) || 0;
      let code = fmts[id] !== undefined ? fmts[id] : id === 14 ? (locale === "it" ? "dd/mm/yyyy" : "mm/dd/yyyy") : BUILTIN[id];
      if (code && code !== "General") { st.nf = code; dateXf[i] = isDateCode(code); }
      return wb.styleId(st);
    }
    // differential formats (what conditional formatting applies)
    const dxfs = X.kids(X.child(root, "dxfs"), "dxf").map(d => {
      const st = {}, font = X.child(d, "font"), fill = X.child(d, "fill");
      if (font) { if (flag(font, "b")) st.b = true; if (flag(font, "i")) st.i = true; if (X.child(font, "u") && val(font, "u") !== "none") st.u = true; if (flag(font, "strike")) st.st = true; const c = colorOf(X.child(font, "color"), theme); if (c) st.c = c; }
      const pat = fill && X.child(fill, "patternFill");
      if (pat) { const c = colorOf(X.child(pat, "bgColor"), theme) || colorOf(X.child(pat, "fgColor"), theme); if (c && pat.attrs.patternType !== "none") st.fl = c; }
      return st;
    });
    return { dxf: i => dxfs[Number(i)] || {}, styleOf: i => { i = Number(i) || 0; if (i >= xfs.length) return 0; if (cache[i] === undefined) cache[i] = build(i); return cache[i]; }, isDate: i => { i = Number(i) || 0; if (i < xfs.length && cache[i] === undefined) cache[i] = build(i); return !!dateXf[i]; }, count: xfs.length };
  }

  // ------------------------------------------------------------------ page setup (print)
  const PAPER_OF = { 1: "Letter", 5: "Legal", 8: "A3", 9: "A4" };
  const unesc = t => X.unescape(t).replace(/&[LCR]/g, " ").replace(/&A/g, "&S").trim();
  function readPage(head, tail) {
    const page = {};
    const ps = /<pageSetup\b([^>]*)\/?>/.exec(tail), pm = /<pageMargins\b([^>]*)\/?>/.exec(tail), po = /<printOptions\b([^>]*)\/?>/.exec(tail);
    const fit = /<pageSetUpPr\b[^>]*fitToPage="(1|true)"/.test(head);
    if (ps) {
      const a = quickAttrs(ps[1]);
      if (PAPER_OF[a.paperSize]) page.paper = PAPER_OF[a.paperSize];
      if (a.orientation === "landscape") page.landscape = true;
      if (fit) page.scale = { mode: a.fitToHeight === "0" ? "width" : "page", pct: 100 };
      else if (a.scale && Number(a.scale) !== 100) page.scale = { mode: "fixed", pct: Number(a.scale) };
    }
    if (pm) {
      const a = quickAttrs(pm[1]), cm = v => Number.isFinite(Number(v)) ? Math.round(Number(v) * 2.54 * 100) / 100 : undefined;
      const m = { l: cm(a.left), r: cm(a.right), t: cm(a.top), b: cm(a.bottom) };
      for (const k of Object.keys(m)) if (m[k] === undefined) delete m[k];
      if (Object.keys(m).length && (m.l !== 1.78 || m.t !== 1.91)) page.margins = m;
    }
    if (po) { const a = quickAttrs(po[1]); if (a.gridLines === "1" || a.gridLines === "true") page.gridlines = true; if (a.horizontalCentered === "1" || a.horizontalCentered === "true") page.centerH = true; }
    const hf = /<headerFooter\b[^>]*>([\s\S]*?)<\/headerFooter>/.exec(tail);
    if (hf) { const h = /<oddHeader>([\s\S]*?)<\/oddHeader>/.exec(hf[1]), f = /<oddFooter>([\s\S]*?)<\/oddFooter>/.exec(hf[1]); if (h) page.header = unesc(h[1]); if (f) page.footer = unesc(f[1]); }
    return page;
  }
  // "Sheet1!$A$1:$D$20" or "Sheet1!$1:$2" -> the part after the "!" without dollar signs
  const nameRef = text => { const i = String(text).lastIndexOf("!"); return i < 0 ? null : { sheet: String(text).slice(0, i), ref: String(text).slice(i + 1).split("$").join("") }; };
  function printNames(wbXml) {
    const out = new Map();
    for (const d of X.kids(X.child(wbXml, "definedNames"), "definedName")) {
      const n = d.attrs.name || "", id = d.attrs.localSheetId; if (id === undefined || !/^_xlnm\.Print_(Area|Titles)$/.test(n)) continue;
      const parts = nameRef(X.textOf(d).split(",")[0]); if (!parts) continue;
      const entry = out.get(Number(id)) || {};
      let m;
      if (n.endsWith("Area") && (m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(parts.ref))) entry.area = { r1: Number(m[2]) - 1, c1: M.colIndex(m[1]), r2: Number(m[4]) - 1, c2: M.colIndex(m[3]) };
      else if (n.endsWith("Titles") && (m = /^(\d+):(\d+)$/.exec(parts.ref)) && Number(m[1]) === 1) entry.repeatRows = Number(m[2]);
      out.set(Number(id), entry);
    }
    return out;
  }

  // <autoFilter ref="A1:C10"><filterColumn colId="1"><filters><filter val="3"/></filters></filterColumn></autoFilter> -> a filter, or null
  function readAutoFilter(attrText, inner, report) {
    const a = quickAttrs(attrText), rg = a.ref ? M.parseRange(a.ref) : null, cols = {};
    if (!rg || rg.r2 <= rg.r1) return null;
    for (const fc of inner.matchAll(/<filterColumn\b([^>]*)>([\s\S]*?)<\/filterColumn>/g)) {
      const fa = quickAttrs(fc[1]), id = rg.c1 + Number(fa.colId), fl = /<filters\b([^>]*)>([\s\S]*?)<\/filters>/.exec(fc[2]);
      if (!fl || !Number.isInteger(id)) { report.lost.filterConditions = (report.lost.filterConditions || 0) + 1; continue; }
      const show = []; if (/blank="(1|true)"/.test(fl[1])) show.push("");
      for (const m of fl[2].matchAll(/<filter\b[^>]*val="([^"]*)"/g)) show.push(X.unescape(m[1]));
      cols[id] = { show };
    }
    return M.cleanFilter({ ...rg, cols });
  }
  const TABLE_STYLE_OF = n => [2, 6, 9, 13, 16, 20].includes(n) ? "blue" : [3, 10, 17].includes(n) ? "orange" : [7, 14, 21].includes(n) ? "green" : [1, 4, 8, 11, 15, 18].includes(n) ? "gray" : "blue";
  // xl/tables/tableN.xml -> a table (or null)
  function readTable(xml, sheet) {
    const head = /<table\b([^>]*)>/.exec(xml); if (!head) return null;
    const a = quickAttrs(head[1]), rg = a.ref ? M.parseRange(a.ref) : null; if (!rg) return null;
    const style = /<tableStyleInfo\b([^>]*)\/?>/.exec(xml), sa = style ? quickAttrs(style[1]) : {}, m = /(?:Medium|Light|Dark)(\d+)/.exec(sa.name || "");
    const header = a.headerRowCount !== "0", total = Number(a.totalsRowCount) > 0;
    const name = String(a.displayName || a.name || "").replace(/[^A-Za-z0-9_.\\]/g, "_");
    return M.cleanTable({ name: /^[A-Za-z_\\]/.test(name) ? name : "T_" + name, range: rg, header, total, style: sa.name ? (m ? TABLE_STYLE_OF(Number(m[1])) : "blue") : "none", banded: sa.showRowStripes !== "0" });
  }

  // ------------------------------------------------------------------ a worksheet
  const FN_RE = /([A-Za-z_][A-Za-z0-9_.]*)\(/g;
  async function readSheet(text, ctx, sheet, report, onCells) {
    const { shared, styles, date1904 } = ctx;
    const arrays = [];                                   // array formulas over several cells: the first cell keeps the formula, the others are filled by it
    const head = text.slice(0, text.indexOf("<sheetData")), dataStart = text.indexOf("<sheetData"), dataEnd = text.indexOf("</sheetData>");
    const tail = dataEnd < 0 ? "" : text.slice(dataEnd);
    let defCol = 64, defRow = 20;
    const fp = /<sheetFormatPr\b([^>]*)>/.exec(head); if (fp) { const a = quickAttrs(fp[1]); if (a.defaultColWidth) defCol = px(Number(a.defaultColWidth)); if (a.defaultRowHeight) defRow = Math.max(8, Math.round(Number(a.defaultRowHeight) * 4 / 3)); }
    sheet.cols = new M.Axis(defCol, M.MAX_COLS); sheet.rows = new M.Axis(defRow, M.MAX_ROWS);
    const pg = M.cleanPage(readPage(head, tail)); if (pg) sheet.page = pg;
    const pane = /<pane\b([^>]*)\/?>/.exec(head);
    if (pane) { const a = quickAttrs(pane[1]); if (a.state === "frozen" || a.state === "frozenSplit") sheet.freeze = { rows: Math.min(1000, Number(a.ySplit) || 0), cols: Math.min(100, Number(a.xSplit) || 0) }; else if (a.xSplit || a.ySplit) report.lost.splitPanes = (report.lost.splitPanes || 0) + 1; }
    const colsM = /<cols>([\s\S]*?)<\/cols>/.exec(head);
    if (colsM) for (const m of colsM[1].matchAll(/<col\b([^>]*?)\/?>/g)) {
      const a = quickAttrs(m[1]), min = Number(a.min) - 1, max = Math.min(Number(a.max) - 1, M.MAX_COLS - 1);
      if ((a.hidden === "1" || a.hidden === "true") && max - min < 20000) for (let c = min; c <= max; c++) sheet.cols.hid.add(c);
      if (a.width && max - min < 2000) for (let c = min; c <= max; c++) sheet.cols.set(c, px(Number(a.width)));
      const sid = a.style ? styles.styleOf(a.style) : 0; if (sid && max - min < 2000) for (let c = min; c <= max; c++) sheet.colStyles.set(c, sid);
    }
    const mergeRe = /<mergeCell\b[^>]*\bref="([^"]+)"/g; let mm;
    const mergeText = tail.indexOf("<mergeCells") >= 0 ? tail : (text.indexOf("<mergeCells") >= 0 ? text : "");
    while ((mm = mergeRe.exec(mergeText))) { const [a, b] = mm[1].split(":"), p = parseRef(a), q = b ? parseRef(b) : p; if (p && q && (q.r > p.r || q.c > p.c)) sheet.merges.push({ r1: p.r, c1: p.c, r2: q.r, c2: q.c }); }

    if (dataStart >= 0 && dataEnd > dataStart) {
      const sd = text.slice(dataStart, dataEnd), rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, sharedF = new Map();
      let rm, nextRow = 0, count = 0;
      while ((rm = rowRe.exec(sd))) {
        const ra = quickAttrs(rm[1]), r = ra.r ? Number(ra.r) - 1 : nextRow; nextRow = r + 1;
        if (r < 0 || r >= M.MAX_ROWS) continue;
        if (ra.ht && (ra.customHeight === "1" || Math.abs(Number(ra.ht) * 4 / 3 - defRow) > 1)) sheet.rows.set(r, Math.max(8, Math.round(Number(ra.ht) * 4 / 3)));
        if (ra.hidden === "1" || ra.hidden === "true") sheet.rows.hid.add(r);
        if (ra.customFormat === "1" && ra.s) { const sid = styles.styleOf(ra.s); if (sid) sheet.rowStyles.set(r, sid); }
        if (!rm[2]) continue;
        let cm, nextCol = 0; cellRe.lastIndex = 0;
        const body = rm[2];
        while ((cm = cellRe.exec(body))) {
          const ca = quickAttrs(cm[1]);
          let c = nextCol;
          if (ca.r) { const p = parseRef(ca.r); if (!p) continue; c = p.c; }
          nextCol = c + 1;
          if (c >= M.MAX_COLS) continue;
          const inner = cm[2] || "", t = ca.t || "n";
          const cell = {};
          const sid = ca.s ? styles.styleOf(ca.s) : 0; if (sid) cell.s = sid;
          let f = null, fa = null;
          const fm = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(inner);
          if (fm) { fa = quickAttrs(fm[1]); f = fm[2] !== undefined ? X.unescape(fm[2]) : ""; }
          const vm = /<v\b[^>]*?(?:\/>|>([\s\S]*?)<\/v>)/.exec(inner), raw = vm && vm[1] !== undefined ? vm[1] : null;
          let v;
          if (t === "s") v = raw !== null ? shared[Number(raw)] : undefined;
          else if (t === "str") v = raw !== null ? X.unescapeXlsx(X.unescape(raw)) : "";
          else if (t === "inlineStr") { const is = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(inner); v = is ? X.unescapeXlsx(X.unescape((is[1].match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || []).map(x => x.replace(/^<t\b[^>]*>|<\/t>$/g, "")).join(""))) : ""; }
          else if (t === "b") v = raw === "1";
          else if (t === "e") v = raw !== null ? { err: X.unescape(raw) } : undefined;
          else if (raw !== null && raw !== "") { v = Number(raw); if (!Number.isFinite(v)) v = undefined; else if (date1904 && styles.isDate(ca.s)) v += 1462; }
          if (v !== undefined) cell.v = v;
          if (f !== null) {
            let formula = f;
            if (fa.t === "shared") {
              if (formula) sharedF.set(fa.si, { text: formula, r, c });
              else { const master = sharedF.get(fa.si); formula = master ? (E && E.shiftFormula ? E.shiftFormula(master.text, r - master.r, c - master.c) : master.text) : ""; }
            } else if (fa.t === "array" && fa.ref && fa.ref.includes(":")) arrays.push({ r, c, ref: fa.ref });
            else if (fa.t === "dataTable") formula = "";
            formula = formula.replace(/_xlfn\.|_xlws\./g, "");
            if (formula) { cell.f = formula; report.formulas++; for (const fn of formula.matchAll(FN_RE)) report.functions.add(fn[1].toUpperCase()); }
          }
          if (cell.v !== undefined || cell.f !== undefined || cell.s) { sheet.set(r, c, cell); if (cell.v !== undefined || cell.f !== undefined) report.cells++; }
          if (++count % 40000 === 0) { if (onCells) onCells(count); await yieldUi(); }
        }
      }
    }
    for (const a of arrays) { const rg = M.parseRange(a.ref); if (!rg) continue; const rootKey = a.r * M.MAX_COLS + a.c; for (let rr = rg.r1; rr <= rg.r2; rr++) for (let cc = rg.c1; cc <= rg.c2; cc++) if (!(rr === a.r && cc === a.c)) { const x = sheet.get(rr, cc); if (x && x.f == null) x.sp = rootKey; } }
    // what the sheet has that we can't keep
    const count = re => (text.match(re) || []).length;
    const add = (key, n) => { if (n) report.lost[key] = (report.lost[key] || 0) + n; };
    { // data validation rules
      const V = (typeof globalThis !== "undefined" && globalThis.HyadeCalcValidation) || null;
      const OP = { between: "between", notBetween: "notBetween", equal: "equal", notEqual: "notEqual", greaterThan: "gt", lessThan: "lt", greaterThanOrEqual: "gte", lessThanOrEqual: "lte" };
      let skipped = 0;
      for (const m of text.matchAll(/<dataValidation\b([^>]*?)(?:\/>|>([\s\S]*?)<\/dataValidation>)/g)) {
        const a = quickAttrs(m[1]), body = m[2] || "", f1 = /<formula1>([\s\S]*?)<\/formula1>/.exec(body), f2 = /<formula2>([\s\S]*?)<\/formula2>/.exec(body);
        const type = a.type; if (!V || !a.sqref || !["list", "whole", "decimal", "date", "textLength", "custom"].includes(type) || !f1) { skipped++; continue; }
        const one = x => { const t0 = X.unescape(x).trim(); return /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(t0) ? Number(t0) : "=" + t0; };
        const base = { type, blank: a.allowBlank === "1" || a.allowBlank === "true", dropdown: !(a.showDropDown === "1" || a.showDropDown === "true") };
        if (a.showErrorMessage === "1" || a.showErrorMessage === "true") base.alert = { style: ["warning", "information"].includes(a.errorStyle) ? a.errorStyle : "stop", title: X.unescape(a.errorTitle || ""), msg: X.unescape(a.error || "") };
        if ((a.showInputMessage === "1" || a.showInputMessage === "true") && (a.promptTitle || a.prompt)) base.input = { title: X.unescape(a.promptTitle || ""), msg: X.unescape(a.prompt || "") };
        if (type === "list") {
          const raw = X.unescape(f1[1]).trim(), lit = /^"([\s\S]*)"$/.exec(raw);
          if (lit) base.list = lit[1].split(",").map(x => x.trim()).filter(Boolean); else base.source = raw.replace(/^=/, "");
        } else if (type === "custom") base.v1 = "=" + X.unescape(f1[1]).trim().replace(/^=/, "");
        else { base.op = OP[a.operator] || "between"; base.v1 = one(f1[1]); if (f2) base.v2 = one(f2[1]); }
        for (const ref of a.sqref.split(/\s+/)) { const rg = M.parseRange(ref); if (!rg) { skipped++; continue; } const rule = V.clean({ ...base, range: rg }, M.MAX_ROWS, M.MAX_COLS); if (rule) sheet.validations.push(rule); else skipped++; }
      }
      if (skipped) report.lost.dataValidations = (report.lost.dataValidations || 0) + skipped;
    }
    { // conditional formatting
      const CFm = (typeof globalThis !== "undefined" && globalThis.HyadeCalcCondFmt) || null;
      let skipped = 0;
      const bound = (raw, isText) => { const v = X.unescape(raw).trim(); if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(v)) return Number(v); const q = /^"([\s\S]*)"$/.exec(v); if (q) return q[1].replace(/""/g, '"'); return "=" + v; };
      const point = cv => { const a = quickAttrs(cv), ty = a.type; if (ty === "min" || ty === "max") return { type: ty }; if (ty === "num" || ty === "percent" || ty === "percentile") return Number.isFinite(Number(a.val)) ? { type: ty, val: Number(a.val) } : null; return null; };
      const found = [];
      for (const m of text.matchAll(/<conditionalFormatting\b([^>]*)>([\s\S]*?)<\/conditionalFormatting>/g)) {
        const sq = quickAttrs(m[1]).sqref || "", ranges = sq.split(/\s+/).map(x => M.parseRange(x)).filter(Boolean);
        for (const rm of m[2].matchAll(/<cfRule\b([^>]*?)(?:\/>|>([\s\S]*?)<\/cfRule>)/g)) {
          const a = quickAttrs(rm[1]), body = rm[2] || "", fs = [...body.matchAll(/<formula>([\s\S]*?)<\/formula>/g)].map(x => x[1]);
          const base = { ranges, stop: a.stopIfTrue === "1" || a.stopIfTrue === "true" || undefined, style: a.dxfId !== undefined && styles.dxf ? styles.dxf(a.dxfId) : {} };
          let rule = null;
          switch (a.type) {
            case "cellIs": { const OPM = { lessThan: "lt", lessThanOrEqual: "lte", equal: "equal", notEqual: "notEqual", greaterThanOrEqual: "gte", greaterThan: "gt", between: "between", notBetween: "notBetween" }; if (OPM[a.operator] && fs.length) rule = { ...base, type: "cell", op: OPM[a.operator], v1: bound(fs[0]), v2: fs[1] !== undefined ? bound(fs[1]) : undefined }; break; }
            case "containsText": rule = { ...base, type: "text", op: "contains", text: X.unescape(a.text || "") }; break;
            case "notContainsText": rule = { ...base, type: "text", op: "notContains", text: X.unescape(a.text || "") }; break;
            case "beginsWith": rule = { ...base, type: "text", op: "begins", text: X.unescape(a.text || "") }; break;
            case "endsWith": rule = { ...base, type: "text", op: "ends", text: X.unescape(a.text || "") }; break;
            case "containsBlanks": rule = { ...base, type: "blank" }; break; case "notContainsBlanks": rule = { ...base, type: "notBlank" }; break;
            case "containsErrors": rule = { ...base, type: "error" }; break; case "notContainsErrors": rule = { ...base, type: "noError" }; break;
            case "top10": rule = { ...base, type: a.bottom === "1" || a.bottom === "true" ? "bottom" : "top", n: Number(a.rank) || 10, percent: a.percent === "1" || a.percent === "true" }; break;
            case "aboveAverage": { const below = a.aboveAverage === "0" || a.aboveAverage === "false", eq = a.equalAverage === "1" || a.equalAverage === "true"; rule = { ...base, type: "average", op: below ? (eq ? "belowEq" : "below") : (eq ? "aboveEq" : "above") }; break; }
            case "duplicateValues": rule = { ...base, type: "duplicate" }; break; case "uniqueValues": rule = { ...base, type: "unique" }; break;
            case "expression": if (fs.length) rule = { ...base, type: "formula", f: X.unescape(fs[0]).trim() }; break;
            case "colorScale": {
              const cs = /<colorScale>([\s\S]*?)<\/colorScale>/.exec(body); if (!cs) break;
              const pts = [...cs[1].matchAll(/<cfvo\b([^>]*?)\/?>/g)].map(x => point(x[1])), cols = [...cs[1].matchAll(/<color\b([^>]*?)\/?>/g)].map(x => colorOf({ attrs: quickAttrs(x[1]) }, ctx.theme));
              if ([2, 3].includes(pts.length) && pts.length === cols.length && pts.every(Boolean) && cols.every(Boolean)) rule = { ranges, type: "scale", points: pts.map((p, i) => ({ ...p, color: cols[i] })) };
              break;
            }
            case "dataBar": {
              const db = /<dataBar\b[^>]*>([\s\S]*?)<\/dataBar>/.exec(body); if (!db) break;
              const pts = [...db[1].matchAll(/<cfvo\b([^>]*?)\/?>/g)].map(x => point(x[1])), col = /<color\b([^>]*?)\/?>/.exec(db[1]), c = col && colorOf({ attrs: quickAttrs(col[1]) }, ctx.theme);
              if (c) rule = { ranges, type: "bar", color: c, points: pts.length === 2 && pts.every(Boolean) ? pts : undefined };
              break;
            }
            case "iconSet": {
              const is = /<iconSet\b([^>]*)>([\s\S]*?)<\/iconSet>/.exec(body); if (!is) break;
              const ia = quickAttrs(is[1]), name = ia.iconSet || "3TrafficLights1", n = Number(name[0]) || 3, fam = /Arrows/.test(name) ? "arrows" : /Traffic|RedToBlack/.test(name) ? "traffic" : /Signs|Symbols|Flags/.test(name) ? "symbols" : "rating";
              let set = n + fam; if (!CFm || !CFm.ICON_SETS[set]) set = fam === "rating" ? "5rating" : fam === "arrows" ? (n >= 5 ? "5arrows" : n === 4 ? "4arrows" : "3arrows") : fam === "traffic" ? (n >= 4 ? "4traffic" : "3traffic") : "3symbols";
              const want = CFm && CFm.ICON_SETS[set] || n, pts = [...is[2].matchAll(/<cfvo\b([^>]*?)\/?>/g)].map(x => point(x[1]) || null).slice(1);
              const final = pts.length === want - 1 && pts.every(p => p && (p.type === "num" || p.type === "percent" || p.type === "percentile")) ? pts : undefined;
              rule = { ranges, type: "icons", set, points: final, reverse: ia.reverse === "1" || ia.reverse === "true" || undefined, hideValue: ia.showValue === "0" || ia.showValue === "false" || undefined };
              break;
            }
          }
          const priority = Number(a.priority) || 1e6;
          const cleaned = rule && CFm ? CFm.clean({ ...rule, id: "x" }, M.MAX_ROWS, M.MAX_COLS) : null;
          if (cleaned) found.push([priority, cleaned]); else skipped++;
        }
      }
      found.sort((x, y) => x[0] - y[0]).forEach(([, r], i) => { r.id = "cf" + (i + 1); sheet.condFormats.push(r); });
      if (skipped) report.lost.conditionalFormatting = (report.lost.conditionalFormatting || 0) + skipped;
    }
    void 0;
     add("hyperlinks", count(/<hyperlink\b/g)); 
    { // an AutoFilter on the sheet itself (a table's own filter is read with the table)
      const af = /<autoFilter\b([^>]*?)(\/>|>([\s\S]*?)<\/autoFilter>)/.exec(tail);
      if (af) { const f = readAutoFilter(af[1], af[3] || "", report); if (f) { sheet.filter = f; for (let r = f.r1 + 1; r <= f.r2; r++) sheet.rows.hid.delete(r); } else report.lost.autoFilters = (report.lost.autoFilters || 0) + 1; }
    }
        { // sparklines (an x14 extension of the worksheet)
      const SPk = (typeof globalThis !== "undefined" && globalThis.HyadeCalcSparkline) || null; let skipped = 0;
      for (const g of text.matchAll(/<x14:sparklineGroup\b([^>]*)>([\s\S]*?)<\/x14:sparklineGroup>/g)) {
        const a = quickAttrs(g[1]), body = g[2], kind = a.type === "column" ? "column" : a.type === "stacked" ? "winloss" : "line";
        const col = tag => { const m = new RegExp("<x14:" + tag + "\\b([^>]*?)\\/?>").exec(body); return m ? colorOf({ attrs: quickAttrs(m[1]) }, ctx.theme) : null; };
        const base = { kind, color: col("colorSeries") || "#4c8dff", negColor: col("colorNegative") || "#e5484d", markers: a.markers === "1" || a.markers === "true" || undefined, axis: a.displayXAxis === "1" || a.minAxisType === "custom" ? undefined : undefined };
        for (const sk of body.matchAll(/<x14:sparkline>([\s\S]*?)<\/x14:sparkline>/g)) {
          const f = /<xm:f>([\s\S]*?)<\/xm:f>/.exec(sk[1]), q = /<xm:sqref>([\s\S]*?)<\/xm:sqref>/.exec(sk[1]); if (!f || !q || !SPk) { skipped++; continue; }
          const ref = X.unescape(f[1]).trim(), bang = ref.lastIndexOf("!"), shName = bang < 0 ? null : ref.slice(0, bang).replace(/^'|'$/g, "").replace(/''/g, "'"), rg = M.parseRange((bang < 0 ? ref : ref.slice(bang + 1)).split("$").join("")), cell = M.parseRef(X.unescape(q[1]).trim().split("$").join(""));
          if (!rg || !cell) { skipped++; continue; }
          const spark = SPk.clean({ ...base, id: "x", cell: { r: cell.r, c: cell.c }, range: { ...rg, ...(shName && shName.toLowerCase() !== sheet.name.toLowerCase() ? { sheet: shName } : {}) } }, M.MAX_ROWS, M.MAX_COLS);
          if (spark) { spark.id = "sp" + (sheet.sparklines.length + 1); sheet.sparklines.push(spark); } else skipped++;
        }
      }
      if (skipped) report.lost.sparklines = (report.lost.sparklines || 0) + skipped;
    }
    add("protectedSheets", count(/<sheetProtection\b/g));  add("groupedRows", count(/outlineLevel=/g) ? 1 : 0);
    return { defCol, defRow };
  }

  // ------------------------------------------------------------------ drawings: pictures and charts
  function refOf(f, sheets, home) {                       // "Sheet1!$A$2:$B$5" -> { sheet, r1, c1, r2, c2 }
    const m = /^(?:'((?:[^']|'')+)'|([^!']+))!(.+)$/.exec(f.trim()); if (!m) return null;
    const sheet = (m[1] ? m[1].replace(/''/g, "'") : m[2]), [a, b] = m[3].replace(/\$/g, "").split(":"), p = parseRef(a), q = b ? parseRef(b) : p;
    return p && q ? { sheet: sheet === home ? null : sheet, r1: Math.min(p.r, q.r), c1: Math.min(p.c, q.c), r2: Math.max(p.r, q.r), c2: Math.max(p.c, q.c) } : null;
  }
  const CHART_KIND = { barChart: "column", bar3DChart: "column", lineChart: "line", line3DChart: "line", areaChart: "area", area3DChart: "area", pieChart: "pie", pie3DChart: "pie", doughnutChart: "doughnut", scatterChart: "scatter", radarChart: "radar", bubbleChart: "scatter", stockChart: "line", ofPieChart: "pie", surfaceChart: "column", surface3DChart: "column" };
  function readChart(text, home, theme, report) {
    const root = X.parse(text), plot = X.find(root, "plotArea"); if (!plot) return null;
    const types = plot.children.filter(c => CHART_KIND[X.local(c.name)]); if (!types.length) return null;
    if (types.length > 1) report.lost.comboCharts = (report.lost.comboCharts || 0) + 1;
    const el = types[0], tname = X.local(el.name); let kind = CHART_KIND[tname];
    if (/3D|bubble|stock|ofPie|surface/.test(tname)) report.lost.approximatedCharts = (report.lost.approximatedCharts || 0) + 1;
    if (tname === "barChart" || tname === "bar3DChart") { const dir = X.child(el, "barDir"); if (dir && dir.attrs.val === "bar") kind = "bar"; }
    const grouping = X.child(el, "grouping"), stacked = !!grouping && /stacked/i.test(grouping.attrs.val || "");
    const textOfTitle = t => t ? X.findAll(t, "t").map(x => x.text).join("") : "";
    const title = textOfTitle(X.child(X.child(root, "chart"), "title"));
    const axes = X.kids(plot, "catAx").concat(X.kids(plot, "valAx"), X.kids(plot, "dateAx"));
    let xTitle = "", yTitle = ""; for (const ax of axes) { const t = textOfTitle(X.child(ax, "title")); if (!t) continue; if (X.local(ax.name) === "valAx" && !(kind === "scatter" && !yTitle && !xTitle && axes.indexOf(ax) === 0)) yTitle = yTitle || t; else xTitle = xTitle || t; }
    if (kind === "bar") [xTitle, yTitle] = [yTitle, xTitle];                         // in a bar chart the value axis is the horizontal one
    const legend = X.child(X.child(root, "chart"), "legend"), pos = legend && X.child(legend, "legendPos");
    const legendPos = !legend ? "none" : ({ b: "bottom", r: "right", t: "top", l: "left", tr: "right" })[pos && pos.attrs.val] || "right";
    const dl = X.find(el, "dLbls"), labels = !!dl && !!X.child(dl, "showVal") && X.child(dl, "showVal").attrs.val !== "0" && X.child(dl, "showVal").attrs.val !== "false";
    const smoothEl = X.find(el, "smooth"), smooth = !!smoothEl && smoothEl.attrs.val !== "0" && smoothEl.attrs.val !== "false";
    const fillOf = sp => { const sf = sp && X.find(sp, "solidFill"); if (!sf) return null; const c = sf.children[0]; if (!c) return null; if (X.local(c.name) === "srgbClr") return "#" + c.attrs.val.toLowerCase(); if (X.local(c.name) === "schemeClr") { const i = ({ accent1: 4, accent2: 5, accent3: 6, accent4: 7, accent5: 8, accent6: 9, dk1: 1, lt1: 0, dk2: 3, lt2: 2 })[c.attrs.val]; return i !== undefined ? "#" + (theme || THEME)[i].toLowerCase() : null; } return null; };
    const sers = X.kids(el, "ser"), series = [], colors = []; let catRef = null, anyRef = false;
    sers.forEach((ser, i) => {
      const fOf = (n, sub) => { const e = X.child(ser, n), f = e && X.find(e, "f"); return f ? refOf(f.text, null, home) : null; };
      const tx = X.child(ser, "tx"), txf = tx && X.find(tx, "f"), txv = tx && (X.find(tx, "v") || null);
      const name = txf ? refOf(txf.text, null, home) : (txv ? txv.text : `Series ${i + 1}`);
      const val = fOf(kind === "scatter" ? "yVal" : "val"), cat = fOf(kind === "scatter" ? "xVal" : "cat");
      if (!val) { report.lost.chartLiterals = (report.lost.chartLiterals || 0) + 1; return; }
      anyRef = true; if (cat && !catRef) catRef = cat;
      series.push({ name, val, cat: kind === "scatter" ? cat : undefined });
      const c = fillOf(X.child(ser, "spPr")); if (c) colors[series.length - 1] = c;
    });
    if (kind === "pie" || kind === "doughnut") for (const dp of X.kids(sers[0], "dPt")) { const idx = Number((X.child(dp, "idx") || { attrs: {} }).attrs.val), c = fillOf(X.child(dp, "spPr")); if (c && Number.isFinite(idx)) colors[idx] = c; }
    if (!anyRef) return null;
    // the bounding block of everything the chart points at
    const refs = []; for (const s of series) { if (s.val) refs.push(s.val); if (s.cat) refs.push(s.cat); if (s.name && typeof s.name === "object") refs.push(s.name); } if (catRef) refs.push(catRef);
    const range = { sheet: refs[0].sheet, r1: Math.min(...refs.map(r => r.r1)), c1: Math.min(...refs.map(r => r.c1)), r2: Math.max(...refs.map(r => r.r2)), c2: Math.max(...refs.map(r => r.c2)) };
    return { type: "chart", kind, stacked, range, sources: { cat: kind === "scatter" ? null : catRef, series: series.map(s => ({ name: s.name, val: s.val, x: s.cat })) }, title, xTitle, yTitle, legend: legendPos, labels, smooth, colors: colors.filter(Boolean).length ? colors : undefined, headRow: true, headCol: true };
  }

  async function readDrawing(zip, part, sheet, home, ctx, report) {
    const f = zip.file(part); if (!f) return [];
    const rels = await relsOf(zip, part), root = X.parse(await f.async("string")), out = [];
    const emuPx = n => Math.round(Number(n) / EMU);
    const xOf = (c, off) => sheet.cols.offset(Math.min(Number(c), M.MAX_COLS - 1)) + emuPx(off || 0), yOf = (r, off) => sheet.rows.offset(Math.min(Number(r), M.MAX_ROWS - 1)) + emuPx(off || 0);
    for (const a of root.children) {
      const kind = X.local(a.name); if (!/Anchor$/.test(kind)) continue;
      const from = X.child(a, "from"), to = X.child(a, "to"), ext = X.child(a, "ext");
      const num = (el, n) => Number(X.textOf(X.child(el, n))) || 0;
      let r = 0, c = 0, dx = 0, dy = 0, w = 320, h = 200;
      if (from) { r = num(from, "row"); c = num(from, "col"); dx = emuPx(num(from, "colOff")); dy = emuPx(num(from, "rowOff")); }
      if (kind === "twoCellAnchor" && to) { w = xOf(num(to, "col"), num(to, "colOff")) - xOf(c, num(from, "colOff")); h = yOf(num(to, "row"), num(to, "rowOff")) - yOf(r, num(from, "rowOff")); }
      else if (ext) { w = emuPx(ext.attrs.cx); h = emuPx(ext.attrs.cy); }
      if (kind === "absoluteAnchor") { const pos = X.child(a, "pos"); if (pos) { const ax = emuPx(pos.attrs.x), ay = emuPx(pos.attrs.y); c = sheet.cols.indexAt(ax); r = sheet.rows.indexAt(ay); dx = ax - sheet.cols.offset(c); dy = ay - sheet.rows.offset(r); } }
      const base = { r, c, dx, dy, w: Math.max(20, w), h: Math.max(20, h) };
      const pic = X.child(a, "pic"), gf = X.child(a, "graphicFrame");
      if (pic) {
        const blip = X.find(pic, "blip"), rid = blip && (blip.attrs["r:embed"] || blip.attrs["r:link"]), rel = rid && rels[rid], pr = X.find(pic, "cNvPr");
        const mime = rel && mimeOf(rel.target), file = rel && zip.file(rel.target);
        if (!file || !mime) { report.lost.unsupportedPictures = (report.lost.unsupportedPictures || 0) + 1; continue; }
        const bytes = await file.async("uint8array");
        out.push({ type: "image", ...base, src: `data:${mime};base64,${b64(bytes)}`, name: (pr && pr.attrs.name) || rel.target.split("/").pop(), alt: (pr && pr.attrs.descr) || "" });
        report.images++;
      } else if (gf) {
        const ch = X.find(gf, "chart"), rid = ch && ch.attrs["r:id"], rel = rid && rels[rid], file = rel && zip.file(rel.target);
        if (!file) { report.lost.unsupportedObjects = (report.lost.unsupportedObjects || 0) + 1; continue; }
        let spec = null; try { spec = readChart(await file.async("string"), home, ctx.theme, report); } catch (e) { spec = null; }
        if (!spec) { report.lost.unsupportedCharts = (report.lost.unsupportedCharts || 0) + 1; continue; }
        out.push({ ...spec, ...base }); report.charts++;
      } else if (X.child(a, "sp") || X.child(a, "grpSp") || X.child(a, "cxnSp")) report.lost.shapes = (report.lost.shapes || 0) + 1;
    }
    return out;
  }

  // ------------------------------------------------------------------ the whole file
  async function read(bytes, options) {
    options = options || {};
    const JSZip = options.JSZip || (typeof self !== "undefined" ? self.JSZip : undefined) || (typeof globalThis !== "undefined" ? globalThis.JSZip : undefined);
    if (!JSZip) throw new ReadError("no-zip-library", "The zip library isn't loaded");
    const report = { sheets: 0, cells: 0, formulas: 0, images: 0, charts: 0, lost: {}, unknownFunctions: [], warnings: [], functions: new Set() };
    let zip;
    try { zip = await JSZip.loadAsync(bytes); } catch (e) { throw new ReadError("not-a-zip", "This isn't an .xlsx file (it can't be opened as a zip)."); }
    const text = async name => { const f = zip.file(name); return f ? f.async("string") : null; };
    let wbPath = "xl/workbook.xml";
    const rootRels = await text("_rels/.rels");
    if (rootRels) { try { const rel = X.kids(X.parse(rootRels), "Relationship").find(r => /officeDocument$/.test(r.attrs.Type || "")); if (rel) wbPath = resolve("", rel.attrs.Target); } catch (e) { /* fall back */ } }
    const wbText = await text(wbPath);
    if (wbText === null) throw new ReadError("no-workbook", "This zip has no workbook inside, so it isn't a spreadsheet.");
    let wbXml; try { wbXml = X.parse(wbText); } catch (e) { throw new ReadError("bad-xml", "The workbook part of this file is damaged."); }
    const wbRels = await relsOf(zip, wbPath), date1904 = !!X.child(wbXml, "workbookPr") && /^(1|true)$/.test(X.child(wbXml, "workbookPr").attrs.date1904 || "");
    report.date1904 = date1904;
    const names = Object.keys(zip.files);
    const lost = report.lost, addLost = (k, n) => { if (n) lost[k] = (lost[k] || 0) + n; };
    addLost("definedNames", X.kids(X.child(wbXml, "definedNames"), "definedName").filter(d => !/^_xlnm\./.test(d.attrs.name || "")).length);
    addLost("comments", names.filter(n => /^xl\/comments\d*\.xml$/.test(n)).length); addLost("pivotTables", names.filter(n => /^xl\/pivotTables\//.test(n) && /\.xml$/.test(n)).length);
    addLost("macros", names.filter(n => /vbaProject\.bin$/.test(n)).length); addLost("externalLinks", names.filter(n => /^xl\/externalLinks\//.test(n) && /\.xml$/.test(n)).length); addLost("slicers", names.filter(n => /^xl\/slicers\//.test(n) && /\.xml$/.test(n)).length);
    // theme colours
    let theme = null;
    const themeText = await text("xl/theme/theme1.xml");
    if (themeText) { try { const th = X.find(X.parse(themeText), "clrScheme"); if (th) { const get = n => { const e = X.child(th, n), c = e && e.children[0]; return c ? (c.attrs.lastClr || c.attrs.val) : null; }; const arr = [get("lt1"), get("dk1"), get("lt2"), get("dk2"), get("accent1"), get("accent2"), get("accent3"), get("accent4"), get("accent5"), get("accent6"), get("hlink"), get("folHlink")]; theme = arr.map((c, i) => /^[0-9a-f]{6}$/i.test(c || "") ? c.toUpperCase() : THEME[i]); } } catch (e) { theme = null; } }
    const wb = new M.Workbook([new M.Sheet("tmp")]);                // a model to hold the style table and the sheets
    const sharedText = await text("xl/sharedStrings.xml"), shared = sharedText ? readSharedStrings(sharedText) : [];
    let styles;
    const stylesText = await text("xl/styles.xml");
    try { styles = stylesText ? readStyles(stylesText, theme, wb, options.locale) : null; } catch (e) { report.warnings.push("styles-damaged"); }
    if (!styles) styles = { styleOf: () => 0, isDate: () => false };
    const ctx = { shared, styles, date1904, theme };
    const sheets = [], sheetEls = X.kids(X.child(wbXml, "sheets"), "sheet");
    if (!sheetEls.length) throw new ReadError("no-sheets", "This workbook has no sheets.");
    let done = 0;
    for (const el of sheetEls) {
      const rid = el.attrs["r:id"] || el.attrs.id, rel = wbRels[rid];
      const sheet = new M.Sheet(String(el.attrs.name || `Sheet${sheets.length + 1}`).slice(0, 31) || `Sheet${sheets.length + 1}`);
      sheets.push(sheet);
      if (el.attrs.state === "hidden" || el.attrs.state === "veryHidden") lost.hiddenSheets = (lost.hiddenSheets || 0) + 1;
      if (!rel || rel.type === "chartsheet" || rel.type === "dialogsheet") { if (rel && rel.type !== "worksheet") lost.chartSheets = (lost.chartSheets || 0) + 1; continue; }
      const sheetText = await text(rel.target);
      if (sheetText === null) { report.warnings.push("missing-sheet:" + sheet.name); continue; }
      try {
        await readSheet(sheetText, ctx, sheet, report, n => options.onProgress && options.onProgress((done + 0.5) / sheetEls.length, n));
        const rels = await relsOf(zip, rel.target), drawingRid = (/<drawing\b[^>]*r:id="([^"]+)"/.exec(sheetText) || [])[1];
        for (const m of sheetText.matchAll(/<tablePart\b[^>]*r:id="([^"]+)"/g)) {
          const tr = rels[m[1]]; if (!tr) continue;
          const tx = await text(tr.target); const tb = tx ? readTable(tx, sheet) : null;
          if (tb) {
            tb.id = "t" + (sheets.reduce((n, sh) => n + sh.tables.length, 0) + 1);
            if (!sheets.some(sh => sh.tables.some(x => x.name.toLowerCase() === tb.name.toLowerCase()))) {
              sheet.tables.push(tb);
              const af = /<autoFilter\b([^>]*?)(\/>|>([\s\S]*?)<\/autoFilter>)/.exec(tx || "");
              if (af && !sheet.filter) { const f = readAutoFilter(af[1].includes("ref=") ? af[1] : af[1] + ` ref="${M.formatRange(tb.range)}"`, af[3] || "", report); if (f) { sheet.filter = f; for (let r = f.r1 + 1; r <= f.r2; r++) sheet.rows.hid.delete(r); } }
            } else report.lost.tables = (report.lost.tables || 0) + 1;
          } else report.lost.tables = (report.lost.tables || 0) + 1;
        }
        if (drawingRid && rels[drawingRid]) sheet.objects = (await readDrawing(zip, rels[drawingRid].target, sheet, sheet.name, ctx, report)).map((o, i) => M.cleanObject({ ...o, id: `o${i + 1}` })).filter(Boolean);
        if (/<legacyDrawing\b/.test(sheetText) && !lost.comments) lost.comments = 1;
      } catch (e) {
        if (e instanceof ReadError) throw e;
        report.warnings.push(`damaged-sheet:${sheet.name}:${e.message}`); sheet.cells.clear();
      }
      done++; if (options.onProgress) options.onProgress(done / sheetEls.length, report.cells);
    }
    // print area and title rows live in defined names
    printNames(wbXml).forEach((v, i) => { const sh = sheets[i]; if (sh) { const merged = M.cleanPage({ ...(sh.page || {}), ...v }); if (merged) sh.page = merged; } });
    // unique object ids across the workbook
    let n = 1; for (const sh of sheets) for (const o of sh.objects) o.id = "o" + n++;
    // functions HyadeCalc doesn't know
    if (E && E.functions) report.unknownFunctions = [...report.functions].filter(f => !E.functions[f]).sort();
    report.functions = [...report.functions].sort();
    report.sheets = sheets.length;
    const out = new M.Workbook(sheets);
    out.styles = wb.styles; out._styleIds = wb._styleIds;
    return { doc: out.toJSON(), report };
  }

  return { read, ReadError, readSharedStrings, colorOf, tinted, resolve, parseRef, BUILTIN };
});

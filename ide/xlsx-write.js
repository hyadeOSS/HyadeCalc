// Writing a HyadeCalc workbook (the native JSON document) as an .xlsx file, with JSZip.
//   const bytes = await HyadeCalcXlsxWrite.write(doc, { JSZip, omitValues })
// The file keeps values, formulas (with their last result), styles, number formats, sizes, merges, frozen panes, pictures and charts.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(globalThis.HyadeCalcEngine, require("./model.js"));
  else root.HyadeCalcXlsxWrite = factory(root.HyadeCalcEngine, root.HyadeCalcModel);
})(typeof self !== "undefined" ? self : this, function (E, M) {
  "use strict";
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const MAX_CELL_TEXT = 32767, EMU = 9525;

  // ------------------------------------------------------------------ text
  const BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;       // characters XML can't carry
  const esc = s => String(s).replace(BAD, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const escA = s => esc(s).replace(/"/g, "&quot;");
  const rgbOf = c => { const h = String(c).replace("#", ""); return "FF" + (/^[0-9a-f]{6}$/i.test(h) ? h.toUpperCase() : /^[0-9a-f]{3}$/i.test(h) ? h.split("").map(x => x + x).join("").toUpperCase() : "000000"); };
  const colName = i => { let n = i + 1, s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const ref = (r, c) => colName(c) + (r + 1);
  const num = v => { const s = String(v); return s === "NaN" || s.includes("Infinity") ? null : s; };

  // functions Excel only knows under an _xlfn. prefix
  const XLFN = new Set(["CONCAT", "TEXTJOIN", "IFS", "SWITCH", "XLOOKUP", "XMATCH", "MAXIFS", "MINIFS", "IFNA", "STDEV.S", "STDEV.P", "VAR.S", "VAR.P", "MODE.SNGL", "RANK.EQ", "PERCENTILE.INC", "QUARTILE.INC", "DAYS", "XOR", "COVARIANCE.S", "COVARIANCE.P", "NORM.DIST", "NORM.S.DIST", "NORM.INV", "NORM.S.INV", "CONFIDENCE.NORM", "UNICODE", "UNICHAR", "NUMBERVALUE", "ARABIC", "BASE", "DECIMAL", "TEXTBEFORE", "TEXTAFTER", "TEXTSPLIT", "ISOWEEKNUM", "FORECAST.LINEAR", "PERCENTRANK.INC", "AGGREGATE", "MAP", "REDUCE", "SCAN", "BYROW", "BYCOL", "MAKEARRAY", "LAMBDA", "FILTER", "SORT", "SORTBY", "UNIQUE", "SEQUENCE", "RANDARRAY", "LET", "TAKE", "DROP", "VSTACK", "HSTACK", "CHOOSECOLS", "CHOOSEROWS", "TOCOL", "TOROW", "EXPAND"]);
  function excelFormula(text) {
    if (E && E.lex) {
      try {
        const toks = E.lex(text); let out = "", pos = 0;
        for (const t of toks) { if (t.type === "end") break; out += text.slice(pos, t.pos); let piece = text.slice(t.pos, t.end); if (t.type === "fn" && XLFN.has(t.value)) piece = "_xlfn." + t.value; out += piece; pos = t.end; }
        return out + text.slice(pos);
      } catch (e) { /* write it as it is */ }
    }
    return text;
  }

  // ------------------------------------------------------------------ number formats
  const BUILTIN = { General: 0, "0": 1, "0.00": 2, "#,##0": 3, "#,##0.00": 4, "0%": 9, "0.00%": 10, "0.00E+00": 11, "# ?/?": 12, "# ??/??": 13, "h:mm AM/PM": 18, "h:mm:ss AM/PM": 19, "h:mm": 20, "h:mm:ss": 21, "mm:ss": 45, "[h]:mm:ss": 46, "@": 49 };
  const FONTS = { arial: "Arial", verdana: "Verdana", georgia: "Georgia", times: "Times New Roman", courier: "Courier New", mono: "Consolas", poppins: "Poppins", inter: "Calibri" };
  const BORDER = { 1: "thin", 2: "medium", 3: "thick", 4: "dashed", 5: "dotted" };

  const TABLE_STYLE_NAME = { blue: "TableStyleMedium2", green: "TableStyleMedium7", orange: "TableStyleMedium3", gray: "TableStyleMedium1", none: "" };
  // the table headers must be unique text that matches the header cells
  function tableColumns(sh, t) {
    const seen = new Set(), names = [];
    for (let c = t.range.c1; c <= t.range.c2; c++) {
      const x = (sh.cells || {})[ref(t.range.r1, c)]; let name = x && x.v != null && x.v !== "" && !(typeof x.v === "object") ? String(x.v) : "Column" + (c - t.range.c1 + 1); const base = name; let k = 2;
      while (seen.has(name.toLowerCase())) name = base + k++; seen.add(name.toLowerCase()); names.push(name);
    }
    return names;
  }
  function tableXml(sh, t, id) {
    const names = tableColumns(sh, t), g = t.range, ref0 = `${ref(g.r1, g.c1)}:${ref(g.r2, g.c2)}`, dataEnd = g.r2 - (t.total ? 1 : 0);
    const f = sh.filter && sh.filter.r1 === g.r1 && sh.filter.c1 === g.c1 && sh.filter.c2 === g.c2 && (sh.filter.r2 === dataEnd || sh.filter.r2 === g.r2) ? sh.filter : null;
    let af = "";
    if (t.header !== false && f) {
      const cols = Object.entries(f.cols || {}).map(([c, v]) => { const blank = v.show.includes(""), vals = v.show.filter(x => x !== ""); return `<filterColumn colId="${Number(c) - g.c1}"><filters${blank ? ' blank="1"' : ""}>${vals.map(x => `<filter val="${escA(x)}"/>`).join("")}</filters></filterColumn>`; });
      af = `<autoFilter ref="${ref(g.r1, g.c1)}:${ref(dataEnd, g.c2)}">${cols.join("")}</autoFilter>`;
    }
    const sn = TABLE_STYLE_NAME[t.style];
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${id}" name="${escA(t.name)}" displayName="${escA(t.name)}" ref="${ref0}"${t.header === false ? ' headerRowCount="0"' : ""}${t.total ? ' totalsRowCount="1"' : ""}>${af}<tableColumns count="${names.length}">${names.map((n, i) => `<tableColumn id="${i + 1}" name="${escA(n)}"/>`).join("")}</tableColumns><tableStyleInfo${sn ? ` name="${sn}"` : ""} showFirstColumn="0" showLastColumn="0" showRowStripes="${t.banded === false ? 0 : 1}" showColumnStripes="0"/></table>`;
  }
  // structured references the way files spell them: Table1[Col] or Table1[[#This Row],[Col]] (never [@Col] or a bare [[#This Row],Col])
  function normalizeStructured(text, tables, own) {
    if (!E || !E.lex || text.indexOf("[") < 0) return text;
    let toks; try { toks = E.lex(text); } catch (e) { return text; }
    let out = "", pos = 0;
    for (const t of toks) {
      if (t.type === "end") break;
      out += text.slice(pos, t.pos); let piece = text.slice(t.pos, t.end);
      if (t.type === "structref") {
        const i = piece.indexOf("["), name = piece.slice(0, i), inner = piece.slice(i + 1, -1);
        const table = name ? null : tables.find(x => x.sheetIndex === own.sheetIndex && own.row >= x.range.r1 && own.row <= x.range.r2 && own.col >= x.range.c1 && own.col <= x.range.c2);
        const tname = name || (table && table.name);
        if (tname) {
          const items = []; let depth = 0, cur = "";
          for (let k = 0; k < inner.length; k++) { const ch = inner[k]; if (ch === "'") { cur += ch + (inner[k + 1] || ""); k++; continue; } if (ch === "[") depth++; if (ch === "]") depth--; if (ch === "," && depth === 0) { items.push(cur.trim()); cur = ""; } else cur += ch; }
          if (cur.trim() || !items.length) items.push(cur.trim());
          const fixed = [];
          for (let it of items) {
            if (it.startsWith("@")) { fixed.push("[#This Row]"); it = it.slice(1); if (!it) continue; }
            fixed.push(it.startsWith("[") ? it : (it.startsWith("#") ? "[" + it + "]" : "[" + it + "]"));
          }
          piece = fixed.length === 1 && !/^\[#/.test(fixed[0]) ? tname + fixed[0] : tname + "[" + fixed.join(",") + "]";
        }
      }
      out += piece; pos = t.end;
    }
    return out + text.slice(pos);
  }
  // differential formats for conditional formatting
  function dxfXml(list) {
    if (!list.length) return '<dxfs count="0"/>';
    return `<dxfs count="${list.length}">` + list.map(d => `<dxf>${d.b || d.i || d.u || d.st || d.c ? `<font>${d.b ? "<b/>" : ""}${d.i ? "<i/>" : ""}${d.st ? "<strike/>" : ""}${d.u ? "<u/>" : ""}${d.c ? `<color rgb="${rgbOf(d.c)}"/>` : ""}</font>` : ""}${d.fl ? `<fill><patternFill patternType="solid"><fgColor rgb="${rgbOf(d.fl)}"/><bgColor rgb="${rgbOf(d.fl)}"/></patternFill></fill>` : ""}</dxf>`).join("") + "</dxfs>";
  }
  // ------------------------------------------------------------------ styles.xml (xf i is style i of the workbook's table)
  function stylesXml(styles, dxfs) {
    const fmts = [], fmtId = new Map(), fonts = ['<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>'], fontId = new Map(), fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], fillId = new Map(), borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>"], borderId = new Map();
    const intern = (list, map, xml) => { let id = map.get(xml); if (id === undefined) { id = list.length; list.push(xml); map.set(xml, id); } return id; };
    const xfs = styles.map((st, i) => {
      st = st || {};
      let nfid = 0;
      if (st.nf && st.nf !== "General") { if (BUILTIN[st.nf] !== undefined) nfid = BUILTIN[st.nf]; else { if (!fmtId.has(st.nf)) { fmtId.set(st.nf, 164 + fmts.length); fmts.push(st.nf); } nfid = fmtId.get(st.nf); } }
      let fid = 0;
      if (st.b || st.i || st.u || st.st || st.f || st.z || st.c) {
        fid = intern(fonts, fontId, `<font>${st.b ? "<b/>" : ""}${st.i ? "<i/>" : ""}${st.st ? "<strike/>" : ""}${st.u ? "<u/>" : ""}<sz val="${st.z || 11}"/>${st.c ? `<color rgb="${rgbOf(st.c)}"/>` : '<color theme="1"/>'}<name val="${escA(FONTS[st.f] || "Calibri")}"/><family val="2"/></font>`);
      }
      const flid = st.fl ? intern(fills, fillId, `<fill><patternFill patternType="solid"><fgColor rgb="${rgbOf(st.fl)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
      let bid = 0;
      if (st.bd) {
        const side = (n, k) => { const b = st.bd[k]; return b ? `<${n} style="${BORDER[b[0]] || "thin"}"><color ${b[1] ? `rgb="${rgbOf(b[1])}"` : 'auto="1"'}/></${n}>` : `<${n}/>`; };
        bid = intern(borders, borderId, `<border>${side("left", "l")}${side("right", "r")}${side("top", "t")}${side("bottom", "b")}<diagonal/></border>`);
      }
      const hor = st.al === "l" ? "left" : st.al === "c" ? "center" : st.al === "r" ? "right" : st.ind ? "left" : null, ver = st.va === "t" ? "top" : st.va === "m" ? "center" : null;
      const al = hor || ver || st.w || st.ind ? `<alignment${hor ? ` horizontal="${hor}"` : ""}${ver ? ` vertical="${ver}"` : ""}${st.w ? ' wrapText="1"' : ""}${st.ind ? ` indent="${st.ind}"` : ""}/>` : "";
      return i === 0 ? '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        : `<xf numFmtId="${nfid}" fontId="${fid}" fillId="${flid}" borderId="${bid}" xfId="0"${nfid ? ' applyNumberFormat="1"' : ""}${fid ? ' applyFont="1"' : ""}${flid ? ' applyFill="1"' : ""}${bid ? ' applyBorder="1"' : ""}${al ? ' applyAlignment="1">' + al + "</xf>" : "/>"}`;
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      (fmts.length ? `<numFmts count="${fmts.length}">${fmts.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escA(c)}"/>`).join("")}</numFmts>` : "") +
      `<fonts count="${fonts.length}">${fonts.join("")}</fonts><fills count="${fills.length}">${fills.join("")}</fills><borders count="${borders.length}">${borders.join("")}</borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${dxfXml(dxfs || [])}<tableStyles count="0" defaultTableStyle="TableStyleMedium9" defaultPivotStyle="PivotStyleLight16"/></styleSheet>`;
  }

  // ------------------------------------------------------------------ page setup
  const PAPER_ID = { A4: 9, A3: 8, Letter: 1, Legal: 5 };
  const inch = cm => +(cm / 2.54).toFixed(4);
  const hfText = t => esc(String(t).replace(/&S/g, "&A"));
  function pageParts(page) {
    page = page || {};
    const m = Object.assign({ t: 1.9, r: 1.8, b: 1.9, l: 1.8 }, page.margins), sc = page.scale || { mode: "fixed", pct: 100 };
    const fit = sc.mode === "width" || sc.mode === "page";
    const hf = (page.header || page.footer) ? `<headerFooter>${page.header ? `<oddHeader>&amp;C${hfText(page.header)}</oddHeader>` : ""}${page.footer ? `<oddFooter>&amp;C${hfText(page.footer)}</oddFooter>` : ""}</headerFooter>` : "";
    return {
      sheetPr: fit ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : "",
      options: page.gridlines || page.centerH ? `<printOptions${page.centerH ? ' horizontalCentered="1"' : ""}${page.gridlines ? ' gridLines="1"' : ""}/>` : "",
      margins: `<pageMargins left="${inch(m.l)}" right="${inch(m.r)}" top="${inch(m.t)}" bottom="${inch(m.b)}" header="0.3" footer="0.3"/>`,
      setup: `<pageSetup paperSize="${PAPER_ID[page.paper] || 9}"${!fit && sc.pct && sc.pct !== 100 ? ` scale="${Math.round(sc.pct)}"` : ""}${fit ? ` fitToWidth="1" fitToHeight="${sc.mode === "page" ? 1 : 0}"` : ""} orientation="${page.landscape ? "landscape" : "portrait"}"/>`,
      hf
    };
  }
  const qname = name => /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
  const absCell = (r, c) => `$${colName(c)}$${r + 1}`;
  function printNames(sheets, names) {
    const out = [];
    sheets.forEach((sh, i) => {
      const p = sh.page; if (!p) return;
      if (p.area) out.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">${esc(qname(names[i]))}!${absCell(p.area.r1, p.area.c1)}:${absCell(p.area.r2, p.area.c2)}</definedName>`);
      if (p.repeatRows) out.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(qname(names[i]))}!$1:$${p.repeatRows}</definedName>`);
    });
    return out.length ? `<definedNames>${out.join("")}</definedNames>` : "";
  }

  // ------------------------------------------------------------------ a worksheet
  function sheetXml(sh, idx, strings, opts, hasDrawing, selected, tableRids) {
    const used = { r2: 0, c2: 0 }; let any = false;
    const cellKeys = Object.keys(sh.cells || {});
    const cells = [];
    for (const refText of cellKeys) { const p = M.parseRef(refText); if (p) { cells.push([p.r, p.c, sh.cells[refText]]); any = true; if (p.r > used.r2) used.r2 = p.r; if (p.c > used.c2) used.c2 = p.c; } }
    cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const rowSize = new Map(Object.entries(sh.rows || {}).map(([k, v]) => [Number(k), v])), rowStyle = new Map(Object.entries(sh.rowStyles || {}).map(([k, v]) => [Number(k), v]));
    const defRow = sh.rowHeight || 20, defCol = sh.colWidth || 88;
    let out = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet ${NS}>`;
    const pp = pageParts(sh.page);
    out += pp.sheetPr;
    out += `<dimension ref="${any ? `A1:${ref(used.r2, used.c2)}` : "A1"}"/>`;
    // views: frozen panes
    const fz = sh.freeze || { rows: 0, cols: 0 };
    out += `<sheetViews><sheetView workbookViewId="0"${selected ? ' tabSelected="1"' : ""}>`;
    if (fz.rows || fz.cols) {
      const active = fz.rows && fz.cols ? "bottomRight" : fz.rows ? "bottomLeft" : "topRight";
      out += `<pane${fz.cols ? ` xSplit="${fz.cols}"` : ""}${fz.rows ? ` ySplit="${fz.rows}"` : ""} topLeftCell="${ref(fz.rows, fz.cols)}" activePane="${active}" state="frozen"/><selection pane="${active}" activeCell="${ref(fz.rows, fz.cols)}" sqref="${ref(fz.rows, fz.cols)}"/>`;
    } else out += '<selection activeCell="A1" sqref="A1"/>';
    out += "</sheetView></sheetViews>";
    out += `<sheetFormatPr defaultColWidth="${+(defCol / 7).toFixed(6)}" defaultRowHeight="${+(defRow * 0.75).toFixed(4)}"${defRow !== 20 ? ' customHeight="1"' : ""}/>`;
    // columns
    const colInfo = new Map();
    for (const [k, v] of Object.entries(sh.cols || {})) colInfo.set(Number(k), { w: v });
    for (const [k, v] of Object.entries(sh.colStyles || {})) { const i = colInfo.get(Number(k)) || {}; i.s = v; colInfo.set(Number(k), i); }
    for (const k of sh.hiddenCols || []) { const i = colInfo.get(k) || {}; i.h = true; colInfo.set(k, i); }
    if (colInfo.size) {
      const keys = [...colInfo.keys()].sort((a, b) => a - b), parts = [];
      for (let i = 0; i < keys.length;) {
        let j = i; const a = colInfo.get(keys[i]);
        while (j + 1 < keys.length && keys[j + 1] === keys[j] + 1 && colInfo.get(keys[j + 1]).w === a.w && colInfo.get(keys[j + 1]).s === a.s && !!colInfo.get(keys[j + 1]).h === !!a.h) j++;
        const w = a.w || defCol;
        parts.push(`<col min="${keys[i] + 1}" max="${keys[j] + 1}" width="${+(w / 7).toFixed(6)}"${a.w ? ' customWidth="1"' : ""}${a.s ? ` style="${a.s}"` : ""}${a.h ? ' hidden="1"' : ""}/>`);
        i = j + 1;
      }
      out += `<cols>${parts.join("")}</cols>`;
    }
    // rows and cells
    out += "<sheetData>";
    const rowsToWrite = new Set(cells.map(c => c[0])); for (const r of rowSize.keys()) rowsToWrite.add(r); for (const r of rowStyle.keys()) rowsToWrite.add(r); const hiddenRows = new Set(sh.hiddenRows || []);
    if (sh.filter) { const f = sh.filter, active = Object.entries(f.cols || {}).map(([c, v]) => [Number(c), new Set(v.show)]); const key = v => v == null ? "" : typeof v === "object" && v.err ? v.err : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : String(v); for (let r = f.r1 + 1; r <= f.r2 && active.length; r++) for (const [c, show] of active) { const x = (sh.cells || {})[ref(r, c)]; if (!show.has(key(x ? x.v : null))) { hiddenRows.add(r); break; } } } for (const r of hiddenRows) rowsToWrite.add(r);
    const rowList = [...rowsToWrite].sort((a, b) => a - b); let ci = 0;
    for (const r of rowList) {
      const attrs = `r="${r + 1}"${rowSize.has(r) ? ` ht="${+(rowSize.get(r) * 0.75).toFixed(4)}" customHeight="1"` : ""}${rowStyle.has(r) ? ` s="${rowStyle.get(r)}" customFormat="1"` : ""}${hiddenRows.has(r) ? ' hidden="1"' : ""}`;
      let row = "";
      while (ci < cells.length && cells[ci][0] === r) {
        const [, c, cell] = cells[ci++], s = cell.s ? ` s="${cell.s}"` : "", at = `r="${ref(r, c)}"${s}`;
        let v = cell.v;
        if (cell.f !== undefined && cell.f !== null) {
          const arr = cell.spill ? ` t="array" ref="${ref(r, c)}:${ref(r + cell.spill.rows - 1, c + cell.spill.cols - 1)}"` : "";
          const f = `<f${arr}>${esc(excelFormula(opts.structured ? opts.structured(String(cell.f), idx, r, c) : String(cell.f)))}</f>`;
          if (opts.omitValues || v === undefined || v === null) row += `<c ${at}>${f}</c>`;
          else if (v && typeof v === "object" && v.err) row += `<c ${at} t="e">${f}<v>${esc(v.err)}</v></c>`;
          else if (typeof v === "boolean") row += `<c ${at} t="b">${f}<v>${v ? 1 : 0}</v></c>`;
          else if (typeof v === "number") { const n = num(v); row += n === null ? `<c ${at} t="e">${f}<v>#NUM!</v></c>` : `<c ${at}>${f}<v>${n}</v></c>`; }
          else row += `<c ${at} t="str">${f}<v>${esc(String(v).slice(0, MAX_CELL_TEXT))}</v></c>`;
        } else if (v === undefined || v === null) row += `<c ${at}/>`;
        else if (typeof v === "number") { const n = num(v); row += n === null ? `<c ${at} t="e"><v>#NUM!</v></c>` : `<c ${at}><v>${n}</v></c>`; }
        else if (typeof v === "boolean") row += `<c ${at} t="b"><v>${v ? 1 : 0}</v></c>`;
        else if (typeof v === "object" && v.err) row += `<c ${at} t="e"><v>${esc(v.err)}</v></c>`;
        else { let id = strings.map.get(v); if (id === undefined) { id = strings.list.length; strings.map.set(v, id); strings.list.push(v); } strings.count++; row += `<c ${at} t="s"><v>${id}</v></c>`; }
      }
      out += `<row ${attrs}>${row}</row>`;
    }
    out += "</sheetData>";
    const ownedByTable = sh.filter && (sh.tables || []).some(t => t.header !== false && sh.filter.r1 === t.range.r1 && sh.filter.c1 === t.range.c1 && sh.filter.c2 === t.range.c2 && (sh.filter.r2 === t.range.r2 - (t.total ? 1 : 0) || sh.filter.r2 === t.range.r2));
    if (sh.filter && !ownedByTable) {
      const f = sh.filter, ref = `${colName(f.c1)}${f.r1 + 1}:${colName(f.c2)}${f.r2 + 1}`;
      const cols = Object.entries(f.cols || {}).map(([c, v]) => { const blank = v.show.includes(""), vals = v.show.filter(x => x !== ""); return `<filterColumn colId="${Number(c) - f.c1}"><filters${blank ? ' blank="1"' : ""}>${vals.map(x => `<filter val="${escA(x)}"/>`).join("")}</filters></filterColumn>`; });
      out += cols.length ? `<autoFilter ref="${ref}">${cols.join("")}</autoFilter>` : `<autoFilter ref="${ref}"/>`;
    }
    const merges = sh.merges || [];
    if (merges.length) out += `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${ref(m[0], m[1])}:${ref(m[2], m[3])}"/>`).join("")}</mergeCells>`;
    if ((sh.condFormats || []).length) {
      const OPX = { gt: "greaterThan", lt: "lessThan", gte: "greaterThanOrEqual", lte: "lessThanOrEqual", equal: "equal", notEqual: "notEqual", between: "between", notBetween: "notBetween" };
      const ICONX = { "3arrows": "3Arrows", "3traffic": "3TrafficLights1", "3symbols": "3Symbols", "4arrows": "4Arrows", "4traffic": "4TrafficLights", "5arrows": "5Arrows", "5rating": "5Rating" };
      const argb = c => "FF" + c.replace("#", "").toUpperCase();
      const cfvo = p => p.type === "min" || p.type === "max" ? `<cfvo type="${p.type}"/>` : `<cfvo type="${p.type}" val="${p.val}"/>`;
      const lit = v => typeof v === "number" ? String(v) : String(v).startsWith("=") ? String(v).slice(1) : '"' + String(v).replace(/"/g, '""') + '"';
      let priority = 1; const blocks = [];
      for (const r of sh.condFormats) {
        const sq = r.ranges.map(g => g.r1 === g.r2 && g.c1 === g.c2 ? ref(g.r1, g.c1) : `${ref(g.r1, g.c1)}:${ref(g.r2, g.c2)}`).join(" "), tl = ref(r.ranges[0].r1, r.ranges[0].c1);
        const dx = r.style && Object.keys(r.style).length ? ` dxfId="${opts.dxfId(r.style)}"` : "", common = `priority="${priority++}"${r.stop ? ' stopIfTrue="1"' : ""}`;
        let rule;
        switch (r.type) {
          case "cell": rule = `<cfRule type="cellIs"${dx} ${common} operator="${OPX[r.op]}"><formula>${esc(lit(r.v1))}</formula>${r.v2 !== undefined ? `<formula>${esc(lit(r.v2))}</formula>` : ""}</cfRule>`; break;
          case "text": { const T = { contains: ["containsText", t => `NOT(ISERROR(SEARCH("${t}",${tl})))`], notContains: ["notContainsText", t => `ISERROR(SEARCH("${t}",${tl}))`], begins: ["beginsWith", t => `LEFT(${tl},LEN("${t}"))="${t}"`], ends: ["endsWith", t => `RIGHT(${tl},LEN("${t}"))="${t}"`] }[r.op], tx = r.text.replace(/"/g, '""'); rule = `<cfRule type="${T[0]}"${dx} ${common} operator="${T[0]}" text="${escA(r.text)}"><formula>${esc(T[1](tx))}</formula></cfRule>`; break; }
          case "blank": rule = `<cfRule type="containsBlanks"${dx} ${common}><formula>LEN(TRIM(${tl}))=0</formula></cfRule>`; break;
          case "notBlank": rule = `<cfRule type="notContainsBlanks"${dx} ${common}><formula>LEN(TRIM(${tl}))&gt;0</formula></cfRule>`; break;
          case "error": rule = `<cfRule type="containsErrors"${dx} ${common}><formula>ISERROR(${tl})</formula></cfRule>`; break;
          case "noError": rule = `<cfRule type="notContainsErrors"${dx} ${common}><formula>NOT(ISERROR(${tl}))</formula></cfRule>`; break;
          case "top": case "bottom": rule = `<cfRule type="top10"${dx} ${common}${r.percent ? ' percent="1"' : ""}${r.type === "bottom" ? ' bottom="1"' : ""} rank="${r.n}"/>`; break;
          case "average": rule = `<cfRule type="aboveAverage"${dx} ${common}${r.op.startsWith("below") ? ' aboveAverage="0"' : ""}${r.op.endsWith("Eq") ? ' equalAverage="1"' : ""}/>`; break;
          case "duplicate": rule = `<cfRule type="duplicateValues"${dx} ${common}/>`; break;
          case "unique": rule = `<cfRule type="uniqueValues"${dx} ${common}/>`; break;
          case "formula": rule = `<cfRule type="expression"${dx} ${common}><formula>${esc(r.f)}</formula></cfRule>`; break;
          case "scale": rule = `<cfRule type="colorScale" ${common}><colorScale>${r.points.map(cfvo).join("")}${r.points.map(p => `<color rgb="${argb(p.color)}"/>`).join("")}</colorScale></cfRule>`; break;
          case "bar": rule = `<cfRule type="dataBar" ${common}><dataBar>${(r.points || [{ type: "min" }, { type: "max" }]).map(cfvo).join("")}<color rgb="${argb(r.color)}"/></dataBar></cfRule>`; break;
          case "icons": rule = `<cfRule type="iconSet" ${common}><iconSet iconSet="${ICONX[r.set]}"${r.reverse ? ' reverse="1"' : ""}${r.hideValue ? ' showValue="0"' : ""}>${[{ type: "percent", val: 0 }, ...r.points].map(cfvo).join("")}</iconSet></cfRule>`; break;
        }
        if (rule) blocks.push(`<conditionalFormatting sqref="${sq}">${rule}</conditionalFormatting>`);
      }
      out += blocks.join("");
    }
    if ((sh.validations || []).length) {
      const OPX = { between: "between", notBetween: "notBetween", equal: "equal", notEqual: "notEqual", gt: "greaterThan", lt: "lessThan", gte: "greaterThanOrEqual", lte: "lessThanOrEqual" };
      const rules = sh.validations.slice(0, 500).map(v => {
        const rg = v.range, sq = rg.r1 === rg.r2 && rg.c1 === rg.c2 ? ref(rg.r1, rg.c1) : `${ref(rg.r1, rg.c1)}:${ref(rg.r2, rg.c2)}`;
        let attrs = `type="${v.type}"`;
        if (v.type !== "list" && v.type !== "custom" && v.op && v.op !== "between") attrs += ` operator="${OPX[v.op]}"`;
        if (v.alert) attrs += ` errorStyle="${v.alert.style === "stop" ? "stop" : v.alert.style}" showErrorMessage="1"` + (v.alert.title ? ` errorTitle="${escA(v.alert.title)}"` : "") + (v.alert.msg ? ` error="${escA(v.alert.msg)}"` : "");
        if (v.blank !== false) attrs += ' allowBlank="1"';
        if (v.input) attrs += ` showInputMessage="1"` + (v.input.title ? ` promptTitle="${escA(v.input.title)}"` : "") + (v.input.msg ? ` prompt="${escA(v.input.msg)}"` : "");
        if (v.type === "list" && v.dropdown === false) attrs += ' showDropDown="1"';
        const f = x => typeof x === "string" ? x.replace(/^=/, "") : String(x);
        let body;
        if (v.type === "list") body = `<formula1>${v.list ? esc('"' + v.list.join(",").replace(/"/g, '""') + '"') : esc(v.source)}</formula1>`;
        else if (v.type === "custom") body = `<formula1>${esc(f(v.v1))}</formula1>`;
        else body = `<formula1>${esc(f(v.v1))}</formula1>` + (v.v2 !== undefined ? `<formula2>${esc(f(v.v2))}</formula2>` : "");
        return `<dataValidation ${attrs} sqref="${sq}">${body}</dataValidation>`;
      });
      out += `<dataValidations count="${rules.length}">${rules.join("")}</dataValidations>`;
    }
    out += pp.options + pp.margins + pp.setup + pp.hf;
    void idx;
    if (hasDrawing) out += '<drawing r:id="rId1"/>';
    if (tableRids && tableRids.length) out += `<tableParts count="${tableRids.length}">${tableRids.map(r => `<tablePart r:id="${r}"/>`).join("")}</tableParts>`;
    if ((sh.sparklines || []).length) {
      const argb = c => "FF" + c.replace("#", "").toUpperCase(), groups = new Map();
      for (const sp of sh.sparklines) { const key = [sp.kind, sp.color, sp.negColor, !!sp.markers].join("|"); (groups.get(key) || groups.set(key, []).get(key)).push(sp); }
      const sheetName = opts.sheetNames ? opts.sheetNames[idx] : "Sheet1", qn = n => /^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
      const xml = [...groups.values()].map(list => {
        const f = list[0], type = f.kind === "column" ? ' type="column"' : f.kind === "winloss" ? ' type="stacked"' : "";
        return `<x14:sparklineGroup${type} displayEmptyCellsAs="gap"${f.markers ? ' markers="1"' : ""}><x14:colorSeries rgb="${argb(f.color)}"/><x14:colorNegative rgb="${argb(f.negColor)}"/><x14:colorAxis rgb="FF000000"/><x14:colorMarkers rgb="${argb(f.color)}"/><x14:colorFirst rgb="${argb(f.color)}"/><x14:colorLast rgb="${argb(f.color)}"/><x14:colorHigh rgb="${argb(f.color)}"/><x14:colorLow rgb="${argb(f.negColor)}"/><x14:sparklines>${list.map(sp => { const g = sp.range, rg = `${qn(g.sheet || sheetName)}!$${colName(g.c1)}$${g.r1 + 1}:$${colName(g.c2)}$${g.r2 + 1}`; return `<x14:sparkline><xm:f>${esc(rg)}</xm:f><xm:sqref>${ref(sp.cell.r, sp.cell.c)}</xm:sqref></x14:sparkline>`; }).join("")}</x14:sparklines></x14:sparklineGroup>`;
      }).join("");
      out += `<extLst><ext uri="{05C60535-1F16-4fd2-B633-F4F36F0B64E0}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"><x14:sparklineGroups xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main">${xml}</x14:sparklineGroups></ext></extLst>`;
    }
    return out + "</worksheet>";
  }

  function sharedStringsXml(strings) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.count}" uniqueCount="${strings.list.length}">` +
      strings.list.map(s => { s = String(s).slice(0, MAX_CELL_TEXT); return `<si><t${/^\s|\s$|[\n\r\t]/.test(s) ? ' xml:space="preserve"' : ""}>${esc(s).replace(/\r/g, "&#13;")}</t></si>`; }).join("") + "</sst>";
  }

  // ------------------------------------------------------------------ charts
  const PALETTE = ["#4c8dff", "#ff8a4c", "#30a46c", "#b48cff", "#ffb224", "#e93d82", "#12a594", "#e5484d"];
  const A = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const qsheet = name => /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
  const absRef = (rg, home) => `${qsheet(rg.sheet || home)}!$${colName(rg.c1)}$${rg.r1 + 1}${rg.r1 === rg.r2 && rg.c1 === rg.c2 ? "" : `:$${colName(rg.c2)}$${rg.r2 + 1}`}`;
  // the series of a chart as ranges: from the ranges it points at, or worked out from its block of cells the way the grid does
  function chartSeries(spec, home, cellAt) {
    if (spec.sources && spec.sources.series && spec.sources.series.length) return { cat: spec.sources.cat, series: spec.sources.series.map(s => ({ name: s.name, val: s.val, x: s.x })) };
    const rg = spec.range, h = rg.r2 - rg.r1 + 1, w = rg.c2 - rg.c1 + 1, byRows = spec.byRows == null ? w > h : !!spec.byRows;
    const rows = byRows ? w : h, cols = byRows ? h : w, headRow = spec.headRow !== false && rows > 1, headCol = spec.headCol !== false && cols > 1;
    const at = (i, j) => byRows ? { r: rg.r1 + j, c: rg.c1 + i } : { r: rg.r1 + i, c: rg.c1 + j };          // i down the data, j across the series
    const rng = (i1, j1, i2, j2) => { const a = at(i1, j1), b = at(i2, j2); return { sheet: rg.sheet, r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) }; };
    const first = headRow ? 1 : 0, series = [];
    for (let j = headCol ? 1 : 0; j < cols; j++) series.push({ name: headRow ? rng(0, j, 0, j) : `Series ${series.length + 1}`, val: rng(first, j, rows - 1, j), x: spec.kind === "scatter" && headCol ? rng(first, 0, rows - 1, 0) : null });
    void cellAt;
    return { cat: headCol && spec.kind !== "scatter" ? rng(first, 0, rows - 1, 0) : null, series };
  }
  function chartXml(spec, home, getRange) {
    const kind = spec.kind, { cat, series } = chartSeries(spec, home), radial = kind === "pie" || kind === "doughnut", stacked = !!spec.stacked && (kind === "column" || kind === "bar" || kind === "area");
    const strCache = (rg) => { const vals = [].concat(...getRange(rg)); return `<c:strCache><c:ptCount val="${vals.length}"/>${vals.map((v, i) => v === null || v === undefined || v === "" ? "" : `<c:pt idx="${i}"><c:v>${esc(typeof v === "object" ? v.err || "" : String(v))}</c:v></c:pt>`).join("")}</c:strCache>`; };
    const numCache = (rg) => { const vals = [].concat(...getRange(rg)); return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${vals.length}"/>${vals.map((v, i) => typeof v === "number" && Number.isFinite(v) ? `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>` : "").join("")}</c:numCache>`; };
    const catXml = rg => { if (!rg) return ""; const vals = [].concat(...getRange(rg)); const numeric = vals.length && vals.every(v => typeof v === "number"); return `<c:cat>${numeric ? `<c:numRef><c:f>${esc(absRef(rg, home))}</c:f>${numCache(rg)}</c:numRef>` : `<c:strRef><c:f>${esc(absRef(rg, home))}</c:f>${strCache(rg)}</c:strRef>`}</c:cat>`; };
    const color = i => ((spec.colors && spec.colors[i]) || PALETTE[i % PALETTE.length]).replace("#", "").toUpperCase();
    const rich = (text, size, bold) => `<c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="${size}" b="${bold ? 1 : 0}"/></a:pPr><a:r><a:rPr lang="en-US" sz="${size}" b="${bold ? 1 : 0}"/><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx>`;
    const dLbls = spec.labels ? `<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>` : "";
    const serXml = series.map((s, i) => {
      const tx = s.name && typeof s.name === "object" ? `<c:tx><c:strRef><c:f>${esc(absRef(s.name, home))}</c:f>${strCache(s.name)}</c:strRef></c:tx>` : `<c:tx><c:v>${esc(s.name || "Series " + (i + 1))}</c:v></c:tx>`;
      let sp, extra = "";
      if (kind === "line" || kind === "radar") sp = `<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${color(i)}"/></a:solidFill><a:round/></a:ln></c:spPr>`;
      else if (kind === "scatter") sp = `<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr>`;
      else sp = `<c:spPr><a:solidFill><a:srgbClr val="${color(i)}"/></a:solidFill></c:spPr>`;
      if (kind === "scatter") extra = `<c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr><a:solidFill><a:srgbClr val="${color(i)}"/></a:solidFill></c:spPr></c:marker>`;
      if (kind === "line" && spec.markers === false) extra = `<c:marker><c:symbol val="none"/></c:marker>`;
      const inv = kind === "column" || kind === "bar" ? '<c:invertIfNegative val="0"/>' : "";
      let dpts = ""; if (radial && i === 0) dpts = [].concat(...getRange(cat || s.val)).map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${color(k)}"/></a:solidFill></c:spPr></c:dPt>`).join("");
      const vals = kind === "scatter" ? `<c:xVal>${s.x ? `<c:numRef><c:f>${esc(absRef(s.x, home))}</c:f>${numCache(s.x)}</c:numRef>` : `<c:numLit><c:ptCount val="0"/></c:numLit>`}</c:xVal><c:yVal><c:numRef><c:f>${esc(absRef(s.val, home))}</c:f>${numCache(s.val)}</c:numRef></c:yVal>` : `${catXml(cat)}<c:val><c:numRef><c:f>${esc(absRef(s.val, home))}</c:f>${numCache(s.val)}</c:numRef></c:val>`;
      const smooth = kind === "line" || kind === "scatter" ? `<c:smooth val="${spec.smooth ? 1 : 0}"/>` : "";
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx}${sp}${inv}${extra}${dpts}${i === 0 || true ? dLbls : ""}${vals}${smooth}</c:ser>`;
    }).join("");
    const ids = '<c:axId val="111111111"/><c:axId val="222222222"/>';
    let plot;
    if (kind === "column" || kind === "bar") plot = `<c:barChart><c:barDir val="${kind === "bar" ? "bar" : "col"}"/><c:grouping val="${stacked ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${serXml}<c:gapWidth val="150"/>${stacked ? '<c:overlap val="100"/>' : ""}${ids}</c:barChart>`;
    else if (kind === "line") plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${serXml}<c:marker val="1"/>${ids}</c:lineChart>`;
    else if (kind === "area") plot = `<c:areaChart><c:grouping val="${stacked ? "stacked" : "standard"}"/><c:varyColors val="0"/>${serXml}${ids}</c:areaChart>`;
    else if (kind === "pie") plot = `<c:pieChart><c:varyColors val="1"/>${serXml}<c:firstSliceAng val="0"/></c:pieChart>`;
    else if (kind === "doughnut") plot = `<c:doughnutChart><c:varyColors val="1"/>${serXml}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>`;
    else if (kind === "scatter") plot = `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${serXml}${ids}</c:scatterChart>`;
    else plot = `<c:radarChart><c:radarStyle val="marker"/><c:varyColors val="0"/>${serXml}${ids}</c:radarChart>`;
    let axes = "";
    if (!radial) {
      const horizontal = kind === "bar", xt = spec.xTitle, yt = spec.yTitle, catTitle = horizontal ? yt : xt, valTitle = horizontal ? xt : yt;
      const title = (t, rot) => t ? `<c:title>${rich(t, 1000, false).replace("<a:bodyPr/>", rot ? '<a:bodyPr rot="-5400000" vert="horz"/>' : "<a:bodyPr/>")}<c:overlay val="0"/></c:title>` : "";
      if (kind === "scatter") axes = `<c:valAx><c:axId val="111111111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${title(xt, false)}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="222222222"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx><c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${spec.gridlines === false ? "" : "<c:majorGridlines/>"}${title(yt, true)}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111111111"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`;
      else axes = `<c:catAx><c:axId val="111111111"/><c:scaling><c:orientation val="${horizontal ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? "l" : "b"}"/>${title(catTitle, horizontal)}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="222222222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? "b" : "l"}"/>${spec.gridlines === false ? "" : "<c:majorGridlines/>"}${title(valTitle, !horizontal)}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111111111"/><c:crosses val="${horizontal ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`;
    }
    const pos = spec.legend === undefined ? "b" : ({ bottom: "b", right: "r", top: "t", left: "l" })[spec.legend], legend = pos ? `<c:legend><c:legendPos val="${pos}"/><c:overlay val="0"/></c:legend>` : "";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace ${A}><c:roundedCorners val="0"/><c:chart>${spec.title ? `<c:title>${rich(spec.title, 1400, true)}<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>'}<c:plotArea><c:layout/>${plot}${axes}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
  }

  // ------------------------------------------------------------------ the whole package
  function cleanName(name, taken) {
    let n = String(name).replace(/[\[\]:*?\/\\]/g, "_").replace(/^'+|'+$/g, "").slice(0, 31) || "Sheet";
    let k = 2, base = n;
    while (taken.has(n.toLowerCase())) { const suffix = ` (${k++})`; n = base.slice(0, 31 - suffix.length) + suffix; }
    taken.add(n.toLowerCase()); return n;
  }
  const decodeDataUrl = src => { const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(src); return m ? { mime: m[1], b64: m[2] } : null; };

  // doc: the native document ({ sheets: [...], styles: [...] }). options: { JSZip, omitValues, pageSetup: [xml per sheet] }
  async function write(doc, options) {
    options = options || {};
    const JSZip = options.JSZip || (typeof self !== "undefined" ? self.JSZip : undefined) || globalThis.JSZip;
    if (!JSZip) throw new Error("The zip library isn't loaded");
    const zip = new JSZip(), taken = new Set(), report = { sheets: 0, images: 0, charts: 0, skipped: [], truncated: 0 };
    const sheets = doc.sheets && doc.sheets.length ? doc.sheets : [{ name: "Sheet1", cells: {} }];
    const names = sheets.map(s => cleanName(s.name, taken));
    const strings = { map: new Map(), list: [], count: 0 }, styles = [{}].concat((doc.styles || []).slice(1));
    const overrides = [], types = new Set(), sheetRels = [];
    const flatTables = []; sheets.forEach((x, k) => { for (const tb of x.tables || []) flatTables.push({ name: tb.name, sheetIndex: k, range: tb.range }); });
    const dxfList = [], dxfMap = new Map(), sheetOpts = { ...options, sheetNames: names, structured: (text, sheetIdx, row, col) => normalizeStructured(text, flatTables, { sheetIndex: sheetIdx, row, col }), dxfId: st => { const key = JSON.stringify(st); let id = dxfMap.get(key); if (id === undefined) { id = dxfList.length; dxfList.push(st); dxfMap.set(key, id); } return id; } };
    let imageN = 0, chartN = 0, drawingN = 0, tableN = 0;
    const getRangeFor = home => rg => { const sh = sheets.find((s, i) => names[i] === (rg.sheet || home)) || sheets.find(s => s.name === (rg.sheet || home)); const out = []; for (let r = rg.r1; r <= rg.r2; r++) { const row = []; for (let c = rg.c1; c <= rg.c2; c++) { const x = sh && sh.cells && sh.cells[ref(r, c)]; row.push(x && x.v !== undefined ? x.v : null); } out.push(row); } return out; };

    for (let i = 0; i < sheets.length; i++) {
      const sh = sheets[i], objects = sh.objects || [], rels = [], parts = [];
      let drawingXml = "", drawingRels = "", rid = 0;
      const sheetName = names[i];
      const pxCol = c => { let x = 0; const def = sh.colWidth || 88, ov = sh.cols || {}; for (let k = 0; k < c; k++) x += ov[k] !== undefined ? ov[k] : def; return x; };
      void pxCol;
      for (const o of objects) {
        const from = `<xdr:from><xdr:col>${o.c}</xdr:col><xdr:colOff>${Math.round(Math.max(0, o.dx) * EMU)}</xdr:colOff><xdr:row>${o.r}</xdr:row><xdr:rowOff>${Math.round(Math.max(0, o.dy) * EMU)}</xdr:rowOff></xdr:from>`, ext = `<xdr:ext cx="${Math.round(o.w * EMU)}" cy="${Math.round(o.h * EMU)}"/>`;
        const id = ++rid;
        if (o.type === "image") {
          const d = decodeDataUrl(o.src), extn = d && ({ "image/png": "png", "image/jpeg": "jpeg", "image/gif": "gif", "image/bmp": "bmp" })[d.mime];
          if (!d || !extn) { report.skipped.push(`picture:${o.name || o.id}`); rid--; continue; }
          imageN++; zip.file(`xl/media/image${imageN}.${extn}`, d.b64, { base64: true }); types.add(extn);
          drawingRels += `<Relationship Id="rId${id}" Type="${REL}/image" Target="../media/image${imageN}.${extn}"/>`;
          drawingXml += `<xdr:oneCellAnchor>${from}${ext}<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id + 1}" name="${escA(o.name || "Picture " + id)}" descr="${escA(o.alt || "")}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(o.w * EMU)}" cy="${Math.round(o.h * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
          report.images++;
        } else if (o.type === "chart") {
          chartN++; zip.file(`xl/charts/chart${chartN}.xml`, chartXml(o, sheetName, getRangeFor(sheetName)));
          overrides.push([`/xl/charts/chart${chartN}.xml`, "application/vnd.openxmlformats-officedocument.drawingml.chart+xml"]);
          drawingRels += `<Relationship Id="rId${id}" Type="${REL}/chart" Target="../charts/chart${chartN}.xml"/>`;
          drawingXml += `<xdr:oneCellAnchor>${from}${ext}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id + 1}" name="Chart ${id}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${id}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
          report.charts++;
        }
      }
      const hasDrawing = !!drawingXml, sheetRelList = [];
      if (hasDrawing) {
        drawingN++;
        zip.file(`xl/drawings/drawing${drawingN}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}">${drawingXml}</xdr:wsDr>`);
        zip.file(`xl/drawings/_rels/drawing${drawingN}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drawingRels}</Relationships>`);
        overrides.push([`/xl/drawings/drawing${drawingN}.xml`, "application/vnd.openxmlformats-officedocument.drawing+xml"]);
        sheetRelList.push(`<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing${drawingN}.xml"/>`);
      }
      void rels; void parts; void sheetRels;
      const tableRids = [];
      for (const tb of sh.tables || []) {
        tableN++; const rid = "rId" + (sheetRelList.length + 1);
        zip.file(`xl/tables/table${tableN}.xml`, tableXml(sh, tb, tableN));
        overrides.push([`/xl/tables/table${tableN}.xml`, "application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"]);
        sheetRelList.push(`<Relationship Id="${rid}" Type="${REL}/table" Target="../tables/table${tableN}.xml"/>`); tableRids.push(rid); report.tables = (report.tables || 0) + 1;
      }
      if (sheetRelList.length) zip.file(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRelList.join("")}</Relationships>`);
      zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sh, i, strings, sheetOpts, hasDrawing, i === 0, tableRids));
      overrides.push([`/xl/worksheets/sheet${i + 1}.xml`, "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"]);
    }
    zip.file("xl/sharedStrings.xml", sharedStringsXml(strings));
    zip.file("xl/styles.xml", stylesXml(styles, dxfList));
    zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ${NS}><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="16000"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${escA(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${printNames(sheets, names)}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
    zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((n, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${names.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${names.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);
    zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`);
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    zip.file("docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>HyadeCalc</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
    zip.file("docProps/app.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>HyadeCalc</Application></Properties>`);
    const ct = [["/xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"], ["/xl/styles.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"], ["/xl/sharedStrings.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"], ["/docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml"], ["/docProps/app.xml", "application/vnd.openxmlformats-officedocument.extended-properties+xml"], ...overrides];
    const mimeOfExt = { png: "image/png", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp" };
    zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...types].map(e => `<Default Extension="${e}" ContentType="${mimeOfExt[e]}"/>`).join("")}${ct.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join("")}</Types>`);
    report.sheets = sheets.length;
    const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
    return { bytes, report };
  }

  return { write, excelFormula, chartXml, stylesXml, cleanName, XLFN };
});

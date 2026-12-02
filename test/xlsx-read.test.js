// Tests of the .xlsx reader on files made by xlsxwriter (an independent writer): node test/xlsx-read.test.js
const assert = require("assert");
const fs = require("fs"), path = require("path");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
const JSZip = require(process.env.JSZIP || path.join(process.env.HYADEOS_DIR || path.join(__dirname, "../../hyadeoss/stable"), "desktop/assets/vendor/jszip.min.js"));
globalThis.JSZip = JSZip;
require("../engine/tables.js"); const R = require("../ide/xlsx-read.js");
const fx = n => fs.readFileSync(path.join(__dirname, "fixtures", n));
let passed = 0, failed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const open = async (name, o) => { const { doc, report } = await R.read(fx(name), { locale: "en", ...o }); return { doc, report, wb: M.Workbook.fromJSON(doc, E.Engine) }; };
const cell = (wb, s, ref) => { const p = M.parseRef(ref); return wb.sheet(s).get(p.r, p.c); };
const style = (wb, s, ref) => wb.style((cell(wb, s, ref) || {}).s);
const eq = assert.deepStrictEqual;

(async () => {
  await test("basic: values, strings (shared), booleans, errors", async () => {
    const { wb, report } = await open("basic.xlsx");
    eq(wb.sheets.map(s => s.name), ["Data", "Other"]);
    eq(cell(wb, 0, "A1").v, "Item"); eq(cell(wb, 0, "B2").v, 12); eq(cell(wb, 0, "C2").v, 1.5); eq(cell(wb, 0, "A5").v, "Café ☕ & <co>", "entities and unicode");
    eq(cell(wb, 0, "A8").v, true); eq(cell(wb, 0, "B8").v, false); eq(cell(wb, 0, "A10").v, "  leading spaces  "); eq(cell(wb, 0, "A11").v, "line1\nline2"); eq(cell(wb, 0, "A12").v, "007", "text stays text"); eq(cell(wb, 0, "A13").v, "=not a formula");
    eq(cell(wb, 0, "A19").v, 1); eq(cell(wb, 0, "B19").v, 1e-10); eq(cell(wb, 0, "C19").v, 123456789012345); eq(cell(wb, 0, "D19").v, -0.5);
    eq(cell(wb, 1, "A1").v, "from other"); eq([report.sheets, report.images, report.charts], [2, 0, 0]);
  });
  await test("basic: formulas are read in English and calculated again by our engine", async () => {
    const { wb, report } = await open("basic.xlsx");
    eq(cell(wb, 0, "D2").f, "B2*C2"); eq(cell(wb, 0, "D2").v, 18); eq(cell(wb, 0, "D6").f, "SUM(D2:D5)"); eq(cell(wb, 0, "D6").v, 18 + 7.92 + 900 + 6.75);
    assert.ok(E.isErr(cell(wb, 0, "A9").v) && cell(wb, 0, "A9").v.err === "#DIV/0!"); eq(cell(wb, 0, "B9").v, "many"); eq(cell(wb, 0, "A20").v, "Item-from other", "a formula across sheets");
    eq(report.formulas, 8); assert.ok(report.functions.includes("SUM") && report.functions.includes("IF")); eq(report.unknownFunctions, []);
  });
  await test("basic: dates become serial numbers with a format", async () => {
    const { wb } = await open("basic.xlsx");
    eq(cell(wb, 0, "A16").v, 46357); eq(style(wb, 0, "A16").nf, "yyyy-mm-dd"); assert.ok(Math.abs(cell(wb, 0, "B16").v - 46357.5208333333) < 1e-9); eq(style(wb, 0, "B16").nf, "hh:mm"); eq(style(wb, 0, "C16").nf, "dd/mm/yyyy hh:mm"); eq(cell(wb, 0, "A17").v, 61);
    eq(E.numfmt.format(cell(wb, 0, "A16").v, style(wb, 0, "A16").nf).text, "2026-12-01"); eq(E.numfmt.format(cell(wb, 0, "C16").v, style(wb, 0, "C16").nf).text, "01/12/2026 18:45");
  });
  await test("the 1904 date system is converted", async () => {
    const { wb, report } = await open("date1904.xlsx");
    eq(report.date1904, true); eq(cell(wb, 0, "A1").v, 46357, "the same day as in the 1900 system"); eq(cell(wb, 0, "B1").v, 5, "plain numbers are not shifted");
  });
  await test("styles: fonts, colours, alignment, wrap, indent", async () => {
    const { wb } = await open("styles.xlsx");
    eq(style(wb, 0, "A1").b, true); eq(style(wb, 0, "A2").i, true); eq(style(wb, 0, "A3").u, true); eq(style(wb, 0, "A4").st, true);
    eq([style(wb, 0, "A5").f, style(wb, 0, "A5").z], ["arial", 14]); eq([style(wb, 0, "A6").f, style(wb, 0, "A6").z], ["courier", 9]); eq(style(wb, 0, "A7").c, "#e5484d"); eq(style(wb, 0, "A8").fl, "#ffb224");
    eq(style(wb, 0, "A9").al, "c"); eq(style(wb, 0, "A10").al, "r"); eq(style(wb, 0, "A11").va, "t"); eq(style(wb, 0, "A12").va, "m"); assert.ok(style(wb, 0, "A13").ind >= 1); eq(style(wb, 0, "A14").w, true);
    const s = style(wb, 0, "A21"); eq([s.b, s.fl, s.c, s.al, !!s.bd], [true, "#12a594", "#ffffff", "c", true]);
    eq(style(wb, 0, "A1").z, undefined, "the default size (11) is our default"); eq(style(wb, 0, "A1").f, undefined, "Calibri is our default font");
  });
  await test("styles: the five kinds of border and their colour", async () => {
    const { wb } = await open("styles.xlsx");
    eq(style(wb, 0, "A15").bd.t[0], 1); eq(style(wb, 0, "A16").bd.l[0], 2); eq(style(wb, 0, "A17").bd.b[0], 3); eq(style(wb, 0, "A18").bd.r[0], 4); eq(style(wb, 0, "A19").bd.t[0], 5);
    eq(style(wb, 0, "A20").bd.t, [1, "#ff0000"]); assert.ok(!style(wb, 0, "A20").bd.b);
  });
  await test("styles: number formats, built in and custom", async () => {
    const { wb } = await open("styles.xlsx");
    const codes = ["0", "0.00", "#,##0", "#,##0.00", "0%", "0.00%", "0.00E+00", "# ?/?", '"$"#,##0.00', "#,##0.00;[Red]-#,##0.00", "d mmmm yyyy", "h:mm AM/PM", "dddd"];
    codes.forEach((code, i) => { const st = style(wb, 0, "B" + (i + 1)); eq(code === "0" ? st.nf : st.nf, code, `B${i + 1}`); });
    const shown = ref => E.numfmt.format(cell(wb, 0, ref).v, style(wb, 0, ref).nf).text;
    eq([shown("B1"), shown("B4"), shown("B5"), shown("B11"), shown("B12"), shown("B13")], ["1235", "1,234.57", "26%", "1 December 2026", "6:00 PM", "Tuesday"]);
  });
  await test("layout: widths, heights, merges, frozen panes, hidden sheets", async () => {
    const { wb, report } = await open("layout.xlsx");
    eq(wb.sheets.map(s => s.name), ["Layout", "Second", "Hidden one"]);
    const sh = wb.sheet(0); eq(sh.cols.size(0), 215); eq(sh.cols.size(1), 89); eq(sh.rows.size(1), 60); eq(sh.rows.size(3), 40); eq(sh.cols.def, 64, "the file's default column width");
    eq(sh.merges, [{ r1: 0, c1: 0, r2: 0, c2: 2 }, { r1: 2, c1: 0, r2: 3, c2: 0 }]); eq(sh.get(0, 0).v, "Merged title"); eq(sh.freeze, { rows: 1, cols: 1 }); eq(wb.sheet(1).freeze, { rows: 2, cols: 0 });
    eq(report.lost.hiddenSheets, 1); eq(wb.sheet(2).get(0, 0).v, "secret");
  });
  await test("pictures: kept with their place, size and alt text", async () => {
    const { wb, report } = await open("objects.xlsx");
    const imgs = wb.sheet(0).objects.filter(o => o.type === "image"); eq(imgs.length, 1); eq(report.images, 1);
    const im = imgs[0]; assert.ok(im.src.startsWith("data:image/png;base64,") && im.src.length > 100); eq([im.r, im.c], [7, 0]); eq([im.w, im.h], [120, 80]); eq(im.alt, "A green picture"); assert.ok(im.dx >= 4 && im.dy >= 4);
  });
  await test("charts: every kind is recognised with title, legend, axes, series", async () => {
    const { wb, report } = await open("objects.xlsx");
    const charts = wb.sheet(0).objects.filter(o => o.type === "chart"); eq(report.charts, 10);
    const kinds = charts.map(c => c.kind + (c.stacked ? "+stacked" : "")); eq(kinds.slice(0, 8), ["column", "bar", "line", "area", "pie", "doughnut", "radar", "column+stacked"]); eq(kinds.slice(8), ["scatter", "column"]);
    eq(charts[0].title, "Column chart"); eq(charts[0].legend, "right"); eq(charts[1].legend, "none"); eq(charts[0].xTitle, "Items"); eq(charts[0].yTitle, "Amount"); eq(charts[1].xTitle, "Items", "in a bar chart the horizontal axis is the value axis (xlsxwriter titles it 'Items' here)"); eq(charts[1].yTitle, "Amount");
    eq(charts[0].sources.series.length, 3); eq(charts[4].sources.series.length, 1); eq(charts[0].sources.series[0].name, { sheet: null, r1: 0, c1: 1, r2: 0, c2: 1 }); eq(charts[0].sources.cat, { sheet: null, r1: 1, c1: 0, r2: 4, c2: 0 });
    eq(charts[0].range, { sheet: null, r1: 0, c1: 0, r2: 4, c2: 3 }); const scatter = charts.find(c => c.kind === "scatter"); eq(scatter.sources.series[0].x, { sheet: null, r1: 1, c1: 1, r2: 4, c2: 1 });
    const lab = charts[charts.length - 1]; eq(lab.labels, true); eq(lab.colors, ["#ff8a4c"]); eq(lab.legend, "none");
  });
  await test("a file the reader can't open gives a clear error, never a crash", async () => {
    for (const [name, bytes, code] of [["not a zip", Buffer.from("hello, this is not a zip"), "not-a-zip"], ["empty zip", await new JSZip().generateAsync({ type: "nodebuffer" }), "no-workbook"]]) {
      try { await R.read(bytes, {}); assert.fail("should refuse " + name); } catch (e) { eq(e.code, code, name); assert.ok(e.message.length > 10); }
    }
    const z = new JSZip(); z.file("xl/workbook.xml", "<workbook><sheets/></workbook>"); try { await R.read(await z.generateAsync({ type: "nodebuffer" }), {}); assert.fail(); } catch (e) { eq(e.code, "no-sheets"); }
    const bad = new JSZip(); bad.file("xl/workbook.xml", "<workbook><sheets>"); try { await R.read(await bad.generateAsync({ type: "nodebuffer" }), {}); assert.fail(); } catch (e) { eq(e.code, "bad-xml"); }
    try { await R.read(fx("basic.xlsx").subarray(0, 2000), {}); assert.fail("a cut-off file"); } catch (e) { assert.ok(e.code === "not-a-zip", e.code); }
  });
  await test("a damaged sheet is skipped with a warning, the others are kept", async () => {
    const zip = await JSZip.loadAsync(fx("basic.xlsx")); zip.file("xl/worksheets/sheet2.xml", "<worksheet><sheetData><row r=\"1\"><c r=\"A1\"><v>1</v></c></row>");   // never closed
    const { doc, report } = await R.read(await zip.generateAsync({ type: "nodebuffer" }), {});
    eq(doc.sheets.length, 2); assert.ok(doc.sheets[0].cells.A1); assert.ok(Array.isArray(report.warnings));
  });
  await test("hand-made parts: shared formulas, inline strings, cells without a position, theme and indexed colours", async () => {
    const zip = await JSZip.loadAsync(fx("basic.xlsx"));
    zip.file("xl/worksheets/sheet1.xml", `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetFormatPr defaultRowHeight="15"/><sheetData>
      <row r="1"><c r="A1"><v>1</v></c><c r="B1" t="inlineStr"><is><t>inline &amp; text</t></is></c><c t="str"><f>A1&amp;"x"</f><v>1x</v></c></row>
      <row r="2"><c r="A2"><f t="shared" ref="A2:A4" si="0">A1*2</f><v>2</v></c><c r="B2" t="b"><v>1</v></c><c r="C2" t="e"><v>#N/A</v></c></row>
      <row r="3"><c r="A3"><f t="shared" si="0"/><v>4</v></c></row><row r="4"><c r="A4"><f t="shared" si="0"/><v>8</v></c></row>
      <row r="5"><c r="A5"><f>_xlfn.CONCAT("a","b")</f><v>ab</v></c><c r="B5"><f>_xlfn.NOSUCHFUNCTION(1)+SUM(1)</f><v>0</v></c></row></sheetData></worksheet>`);
    const { doc, report } = await R.read(await zip.generateAsync({ type: "nodebuffer" }), {}), c = doc.sheets[0].cells;
    eq(c.B1.v, "inline & text"); eq(c.C1.v, "1x"); eq(c.A3.f, "A2*2", "a shared formula moves its references"); eq(c.A4.f, "A3*2"); eq(c.B2.v, true); eq(c.C2.v, { err: "#N/A" }); eq(c.A5.f, 'CONCAT("a","b")', "_xlfn. is dropped");
    eq(report.unknownFunctions, ["NOSUCHFUNCTION"]);
  });
  await test("colours: theme, tint and indexed resolve to hex", async () => {
    eq(R.colorOf({ attrs: { rgb: "FFE5484D" } }), "#e5484d"); eq(R.colorOf({ attrs: { theme: "4" } }), "#4472c4"); eq(R.colorOf({ attrs: { indexed: "10" } }), "#ff0000"); eq(R.colorOf({ attrs: { auto: "1" } }), null); eq(R.colorOf(null), null);
    const lighter = R.tinted("4472C4", 0.4), darker = R.tinted("4472C4", -0.25); assert.ok(lighter !== "#4472c4" && darker !== "#4472c4"); assert.ok(parseInt(lighter.slice(1, 3), 16) > 0x44 && parseInt(darker.slice(1, 3), 16) < 0x44, lighter + " " + darker); eq(R.tinted("FFFFFF", -0.5).length, 7);
  });
  await test("paths inside the zip resolve like Excel's relationships", async () => {
    eq(R.resolve("xl/worksheets/", "../drawings/drawing1.xml"), "xl/drawings/drawing1.xml"); eq(R.resolve("xl/", "worksheets/sheet1.xml"), "xl/worksheets/sheet1.xml"); eq(R.resolve("xl/", "/xl/sharedStrings.xml"), "xl/sharedStrings.xml");
  });
  await test("a big sheet reads in reasonable time", async () => {
    const rows = []; for (let r = 1; r <= 100000; r++) rows.push(`<row r="${r}">` + Array.from({ length: 10 }, (_, c) => `<c r="${String.fromCharCode(65 + c)}${r}"${c % 3 === 0 ? ' t="s"><v>' + (r % 50) + "</v></c>" : "><v>" + (r * c) + "</v></c>"}`).join("") + "</row>");
    const zip = await JSZip.loadAsync(fx("basic.xlsx"));
    zip.file("xl/sharedStrings.xml", `<sst>${Array.from({ length: 50 }, (_, i) => `<si><t>text ${i}</t></si>`).join("")}</sst>`);
    zip.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData>${rows.join("")}</sheetData></worksheet>`);
    const bytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }), t0 = Date.now();
    const { doc, report } = await R.read(bytes, {}), ms = Date.now() - t0;
    eq(report.cells, 1000001); eq(doc.sheets[0].cells.I100000.v, 800000); eq(doc.sheets[0].cells.J100000.v, "text 0"); console.log(`      1 000 000 cells (${Math.round(bytes.length / 1024)} KB zipped): ${ms} ms`); assert.ok(ms < 15000, ms + " ms");
  });
  await test("validation: every kind of rule is read, with its messages and options", async () => {
    const { wb, report } = await open("validation.xlsx"), v = wb.sheet(0).validations, V = globalThis.HyadeCalcValidation, at = (r, c) => V.ruleAt(v, r, c);
    eq(at(0, 1).list, ["Yes", "No", "Maybe"]); eq(at(0, 1).input, { title: "Pick", msg: "Choose one" }); eq(at(0, 1).alert, { style: "stop", title: "Oops", msg: "Not in list" });
    eq(at(1, 1).source, "$G$1:$G$3"); eq(at(1, 1).dropdown, false);
    eq([at(3, 1).type, at(3, 1).op, at(3, 1).v1, at(3, 1).v2, at(3, 1).alert.style], ["whole", "between", 1, 10, "warning"]); eq(at(4, 1).range, { r1: 2, c1: 1, r2: 4, c2: 1 });
    eq([at(0, 2).type, at(0, 2).op, at(0, 2).v1, at(0, 2).blank], ["decimal", "gt", "=A10", false]);
    eq([at(1, 2).type, at(1, 2).op, typeof at(1, 2).v1, at(1, 2).alert.style], ["date", "gte", "number", "information"]);
    eq([at(2, 2).type, at(2, 2).op, at(2, 2).v1], ["textLength", "lte", 5]); eq([at(3, 2).type, at(3, 2).v1], ["custom", "=COUNTIF($C$4:$C$9,C4)=1"]);
    eq([at(0, 3).op, at(0, 3).alert], ["notBetween", undefined]); eq(report.lost.dataValidations, undefined);
  });
  await test("conditional formatting: all kinds of rules are read, in priority order, with their formats", async () => {
    const { wb, report } = await open("conditional.xlsx"), cf = wb.sheet(0).condFormats, by = (t, f) => cf.find(r => r.type === t && (!f || f(r)));
    eq(report.lost.conditionalFormatting, undefined); eq(cf.length, 15);
    const cell = by("cell", r => r.op === "gt"); eq([cell.v1, cell.style.fl, cell.style.c, cell.style.b], [50, "#ffc7ce", "#9c0006", true]); eq(cell.ranges, [{ r1: 0, c1: 0, r2: 9, c2: 0 }]);
    eq(by("cell", r => r.op === "between").style, { c: "#006100", i: true }); eq([by("cell", r => r.op === "between").v1, by("cell", r => r.op === "between").v2], [10, 30]);
    eq(by("text", r => r.op === "contains").text, "item 1"); eq(by("text", r => r.op === "begins").text, "item");
    eq([by("top").n, by("top").percent], [2, undefined]); eq([by("bottom").n, by("bottom").percent], [30, true]); eq(by("average").op, "above"); assert.ok(by("duplicate") && by("blank"));
    const f = by("formula"); eq([f.f, f.stop], ["$A1>$C1*10", true]);
    eq(by("scale", r => r.points.length === 3).points.map(p => p.color), ["#f8696b", "#ffeb84", "#63be7b"]); eq(by("scale", r => r.points.length === 2).points.map(p => p.type), ["min", "max"]);
    eq(by("bar").color, "#638ec6"); eq([by("icons", r => r.set === "3arrows").reverse, by("icons", r => r.set === "3arrows").hideValue], [true, true]);
    const traffic = by("icons", r => r.set === "4traffic"); eq(traffic.points, [{ type: "num", val: 10 }, { type: "num", val: 50 }, { type: "num", val: 90 }].sort((a, b) => a.val - b.val));
  });
  await test("tables: names, ranges, styles and totals rows are read; structured formulas calculate", async () => {
    const { wb, report } = await open("tables.xlsx"), tb = wb.sheet(0).tables;
    eq(report.lost.tables, undefined); eq(tb.map(t => t.name), ["Sales", "Plain"]);
    eq([tb[0].range, tb[0].total, tb[0].style, tb[0].banded], [{ r1: 0, c1: 0, r2: 4, c2: 3 }, true, "green", true]); eq([tb[1].style, tb[1].banded, tb[1].total], ["orange", false, false]);
    eq(cell(wb, 0, "H1").f, "SUM(Sales[Qty])"); eq(cell(wb, 0, "H1").v, 7);
    assert.ok(cell(wb, 0, "D2").f.includes("#This Row")); eq(cell(wb, 0, "D2").v, 6); eq(cell(wb, 0, "D4").v, 900);
    eq(wb.sheet(0).filter, { r1: 0, c1: 0, r2: 3, c2: 3, cols: {} }, "the first table's own filter (a sheet has one)");
  });
  await test("sparklines: type, colours, markers and data are read", async () => {
    const { wb, report } = await open("sparklines.xlsx"), sp = wb.sheet(0).sparklines.slice().sort((a, b) => a.cell.r - b.cell.r);
    eq(report.lost.sparklines, undefined); eq(sp.map(x => x.kind), ["line", "column", "winloss"]); eq(sp.map(x => [x.cell.r, x.cell.c]), [[0, 5], [1, 5], [2, 5]]);
    eq([sp[0].color, sp[0].markers, sp[1].color, sp[1].negColor], ["#1f77b4", true, "#2ca02c", "#d62728"]); eq(sp[1].range, { r1: 1, c1: 0, r2: 1, c2: 4 });
  });
  console.log(`\n${passed} passed${failed ? `, ${failed} FAILED` : ""}`); process.exitCode = failed ? 1 : 0;
})();

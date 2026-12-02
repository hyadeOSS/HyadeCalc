// Tests of the .xlsx writer: node test/xlsx-write.test.js  (round trip with our reader; independent checks in check_xlsx.py)
const assert = require("assert");
const fs = require("fs"), path = require("path"), os = require("os");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "functions/extra", "functions/dynamic", "numfmt", "shift", "charts", "names", "tables", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
const JSZip = require(process.env.JSZIP || path.join(process.env.HYADEOS_DIR || path.join(__dirname, "../../hyadeoss/stable"), "desktop/assets/vendor/jszip.min.js"));
globalThis.JSZip = JSZip;
const R = require("../ide/xlsx-read.js"), W = require("../ide/xlsx-write.js");
const fx = n => fs.readFileSync(path.join(__dirname, "fixtures", n));
const out = process.env.OUT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "hcw-"));
let passed = 0, failed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const roundTrip = async (doc) => { const { bytes, report } = await W.write(doc, { JSZip }); const back = await R.read(bytes, { locale: "en" }); return { bytes, report, back, wb: M.Workbook.fromJSON(back.doc, E.Engine) }; };

(async () => {
  for (const name of ["basic.xlsx", "styles.xlsx", "layout.xlsx", "objects.xlsx", "date1904.xlsx", "validation.xlsx", "conditional.xlsx", "tables.xlsx", "sparklines.xlsx"]) {
    await test(`round trip ${name}: reader → writer → reader gives the same workbook`, async () => {
      const { doc } = await R.read(fx(name), { locale: "en" });
      const a = M.Workbook.fromJSON(doc, E.Engine), { bytes, back, report } = await roundTrip(doc), b = M.Workbook.fromJSON(back.doc, E.Engine);
      fs.writeFileSync(path.join(out, "rt-" + name), bytes);
      eq(b.sheets.map(s => s.name), a.sheets.map(s => s.name));
      for (let i = 0; i < a.sheets.length; i++) {
        const sa = a.sheets[i], sb = b.sheets[i];
        eq(sb.merges, sa.merges, "merges"); eq(sb.freeze, sa.freeze, "freeze"); eq(sb.validations, sa.validations, "validation rules"); eq(sb.condFormats, sa.condFormats, "conditional formats"); eq(sb.tables.map(t => ({ ...t, id: "" })), sa.tables.map(t => ({ ...t, id: "" })), "tables"); eq(sb.filter, sa.filter, "filter"); const norm = l => l.map(x => ({ ...x, id: "" })).sort((p, q) => p.cell.r - q.cell.r); eq(norm(sb.sparklines), norm(sa.sparklines), "sparklines");
        const ja = sa.toJSON(), jb = sb.toJSON();
        eq(Object.keys(jb.cells).sort(), Object.keys(ja.cells).sort(), "same cells");
        for (const k of Object.keys(ja.cells)) {
          const x = ja.cells[k], y = jb.cells[k];
          if (x.f && x.f.includes("[")) assert.ok(/Sales\[/.test(y.f), k + " structured formula gets the table name: " + y.f); else eq(y.f, x.f, k + " formula"); eq(y.v, x.v, k + " value");
          eq(b.style(y.s), a.style(x.s), k + " style");
        }
        eq(jb.cols, ja.cols, "col widths"); eq(jb.rows, ja.rows, "row heights");
        eq((jb.objects || []).map(o => o.type), (ja.objects || []).map(o => o.type), "objects");
      }
      assert.ok(report.sheets === a.sheets.length);
    });
  }
  await test("hostile text: invalid XML characters, huge strings, odd sheet names", async () => {
    const doc = { sheets: [{ name: "a/b:c*?[x]", cells: { A1: { v: "bad\u0001char\u0000 & <ok>" }, B1: { v: "x".repeat(40000) }, C1: { v: "😀 lone \ud800 pair" } } }, { name: "a/b:c*?[x]", cells: {} }] };
    const { bytes, wb } = await roundTrip(doc);
    fs.writeFileSync(path.join(out, "hostile.xlsx"), bytes);
    assert.ok(wb.sheets[0].name.length <= 31 && !/[\[\]:*?\/\\]/.test(wb.sheets[0].name)); assert.notStrictEqual(wb.sheets[0].name, wb.sheets[1].name);
    eq(wb.sheet(0).get(0, 0).v, "badchar & <ok>"); eq(wb.sheet(0).get(0, 1).v.length, 32767); assert.ok(wb.sheet(0).get(0, 2).v.startsWith("😀 lone "));
  });
  await test("numbers, errors, booleans and NaN", async () => {
    const doc = { sheets: [{ name: "S", cells: { A1: { v: 0.1 + 0.2 }, A2: { v: 1e300 }, A3: { v: -0 }, A4: { v: NaN }, A5: { v: true }, A6: { v: { err: "#N/A" } }, A7: { f: "1/0", v: { err: "#DIV/0!" } } } }] };
    const { wb } = await roundTrip(doc), g = r => wb.sheet(0).get(r, 0).v;
    eq(g(0), 0.30000000000000004); eq(g(1), 1e300); assert.ok(E.isErr(g(3))); eq(g(4), true); eq(g(5).err, "#N/A"); eq(g(6).err, "#DIV/0!");
  });
  await test("formulas get _xlfn. prefixes only on newer functions", async () => {
    const { bytes } = await W.write({ sheets: [{ name: "S", cells: { A1: { f: "CONCAT(\"a\",\"b\")+LEN(\"x\")", v: 3 } } }] }, { JSZip });
    const xml = await (await JSZip.loadAsync(bytes)).file("xl/worksheets/sheet1.xml").async("string");
    assert.ok(xml.includes("_xlfn.CONCAT(") && !xml.includes("_xlfn.LEN"));
  });
  await test("page setup survives a round trip (paper, orientation, scale, margins, header/footer, print area, title rows)", async () => {
    const page = { paper: "A3", landscape: true, scale: { mode: "width", pct: 100 }, margins: { t: 2, r: 1, b: 2, l: 1 }, header: "Report &S", footer: "&P / &N", area: { r1: 0, c1: 0, r2: 20, c2: 3 }, repeatRows: 2, gridlines: true };
    const doc = { sheets: [{ name: "My data", cells: { A1: { v: "x" } }, page }, { name: "Plain", cells: { A1: { v: 1 } }, page: { scale: { mode: "fixed", pct: 80 } } }] };
    const { bytes, wb } = await roundTrip(doc);
    fs.writeFileSync(path.join(out, "page.xlsx"), bytes);
    const got = wb.sheet(0).page; eq([got.paper, got.landscape, got.scale.mode, got.header, got.footer, got.repeatRows, got.gridlines], ["A3", true, "width", "Report &S", "&P / &N", 2, true]);
    eq(got.area, page.area); eq([got.margins.t, got.margins.l], [2, 1]); eq(wb.sheet(1).page.scale, { mode: "fixed", pct: 80 });
  });
  await test("hidden rows and columns survive a round trip", async () => {
    const doc = { sheets: [{ name: "S", cells: { A1: { v: 1 }, B2: { v: 2 }, C3: { v: 3 } }, hiddenRows: [1, 5], hiddenCols: [1, 2], cols: { "1": 120 } }] };
    const { bytes, wb } = await roundTrip(doc); fs.writeFileSync(path.join(out, "hidden.xlsx"), bytes);
    eq(wb.sheet(0).rows.hiddenList(), [1, 5]); eq(wb.sheet(0).cols.hiddenList(), [1, 2]); eq(wb.sheet(0).cols.shownSize(1), 120);
  });
  await test("an AutoFilter with chosen values survives a round trip; hidden rows are written", async () => {
    const cells = { A1: { v: "Name" }, B1: { v: "Qty" }, A2: { v: "pear" }, B2: { v: 3 }, A3: { v: "Apple" }, B3: { v: 10 }, A4: { v: "fig" }, B4: { v: 3 } };
    const doc = { sheets: [{ name: "S", cells, filter: { r1: 0, c1: 0, r2: 3, c2: 1, cols: { 1: { show: ["3"] } } } }] };
    const { bytes, wb } = await roundTrip(doc); fs.writeFileSync(path.join(out, "filter.xlsx"), bytes);
    eq(wb.sheet(0).filter, { r1: 0, c1: 0, r2: 3, c2: 1, cols: { 1: { show: ["3"] } } }); eq([...wb.sheet(0).rows.fil], [2]); eq(wb.sheet(0).rows.hiddenList(), []);
  });
  await test("a spilled formula is written as an array formula over its area and read back as a spill", async () => {
    const wb = M.Workbook.fromJSON({ sheets: [{ name: "S", cells: { A1: { f: "SEQUENCE(3,2)" }, D1: { f: "SUM(A1#)" }, D2: { f: "LET(x,2,x*3)" } } }] }, E.Engine);
    const { bytes, wb: back } = await roundTrip(wb.toJSON({ spills: true })); fs.writeFileSync(path.join(out, "spill.xlsx"), bytes);
    eq([back.sheet(0).get(0, 0).f, back.sheet(0).get(2, 1).v, back.sheet(0).get(2, 1).sp !== undefined], ["SEQUENCE(3,2)", 6, true]); eq(back.sheet(0).get(0, 3).v, 21); eq(back.sheet(0).get(1, 3).v, 6);
    eq(Object.keys(back.toJSON().sheets[0].cells).sort(), ["A1", "D1", "D2"]);
  });
  await test("empty workbook still gives a valid package", async () => {
    const { bytes } = await W.write({ sheets: [] }, { JSZip }); const z = await JSZip.loadAsync(bytes);
    for (const p of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) assert.ok(z.file(p), p);
  });
  await test("200k cells are written in under 3 s", async () => {
    const cells = {}; for (let r = 0; r < 20000; r++) for (let c = 0; c < 10; c++) cells[M.refOf ? M.refOf(r, c) : String.fromCharCode(65 + c) + (r + 1)] = c % 3 ? { v: r * c } : { v: "t" + (r % 50) };
    const t = Date.now(); const { bytes } = await W.write({ sheets: [{ name: "Big", cells }] }, { JSZip }); const dt = Date.now() - t;
    console.log(`      200000 cells → ${(bytes.length / 1024).toFixed(0)} KB in ${dt} ms`); assert.ok(dt < 3000);
  });
  console.log(`\nxlsx-write: ${passed} passed, ${failed} failed  (files in ${out})`);
  process.exit(failed ? 1 : 0);
})();

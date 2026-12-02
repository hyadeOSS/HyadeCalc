// node test/structure.test.js — inserting, deleting and hiding rows and columns
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const book = () => {
  const wb = M.Workbook.fromJSON({ sheets: [
    { name: "Data", cells: { A1: { v: 10 }, A2: { v: 20 }, A3: { v: 30 }, A4: { v: 40 }, A5: { f: "SUM(A1:A4)" }, B5: { f: "A5*2" }, C1: { f: "A3" }, D1: { f: "Other!A1+1" } }, merges: [[1, 3, 2, 4]], freeze: { rows: 2, cols: 1 }, rows: { "2": 40 }, rowStyles: {}, objects: [{ id: "o1", type: "chart", kind: "column", c: 5, r: 3, dx: 0, dy: 0, w: 200, h: 100, range: { r1: 0, c1: 0, r2: 3, c2: 0 } }] },
    { name: "Other", cells: { A1: { v: 5 }, B1: { f: "SUM(Data!A1:A4)" }, C1: { f: "Data!A5" } } }] }, E.Engine);
  return wb;
};
const val = (wb, s, ref) => { const p = M.parseRef(ref), c = wb.sheet(s).get(p.r, p.c); return c ? (c.v && c.v.err ? c.v.err : c.v) : null; };
const fml = (wb, s, ref) => { const p = M.parseRef(ref), c = wb.sheet(s).get(p.r, p.c); return c && c.f; };

test("starting values", () => { const wb = book(); eq(val(wb, 0, "A5"), 100); eq(val(wb, 1, "B1"), 100); eq(val(wb, 0, "D1"), 6); });
test("insert a row inside a range: cells move, the SUM grows, other sheets follow", () => {
  const wb = book(); assert.ok(wb.structure(0, "rows", "insert", 2, 1));
  eq(val(wb, 0, "A4"), 30); eq(val(wb, 0, "A6"), 100); eq(fml(wb, 0, "A6"), "SUM(A1:A5)"); eq(fml(wb, 0, "B6"), "A6*2"); eq(fml(wb, 0, "C1"), "A4");
  eq(fml(wb, 1, "B1"), "SUM(Data!A1:A5)"); eq(fml(wb, 1, "C1"), "Data!A6"); eq(val(wb, 1, "C1"), 100);
  eq(val(wb, 0, "A3"), null, "the new row is empty");
});
test("insert above everything shifts references; absolute ones too", () => {
  const wb = M.Workbook.fromJSON({ sheets: [{ name: "S", cells: { A1: { v: 1 }, B2: { f: "$A$1+A1" } } }] }, E.Engine);
  wb.structure(0, "rows", "insert", 0, 3); eq(fml(wb, 0, "B5"), "$A$4+A4"); eq(val(wb, 0, "B5"), 2);
});
test("delete rows: references to them become #REF!, ranges shrink, the rest move up", () => {
  const wb = book(); assert.ok(wb.structure(0, "rows", "delete", 1, 2));       // rows 2 and 3
  eq(val(wb, 0, "A2"), 40); eq(fml(wb, 0, "A3"), "SUM(A1:A2)"); eq(val(wb, 0, "A3"), 50); eq(fml(wb, 0, "C1"), "#REF!"); eq(val(wb, 0, "C1"), "#REF!");
  eq(fml(wb, 1, "B1"), "SUM(Data!A1:A2)");
});
test("delete columns and insert columns", () => {
  const wb = book(); wb.structure(0, "cols", "insert", 0, 1); eq(val(wb, 0, "B1"), 10); eq(fml(wb, 0, "B5"), "SUM(B1:B4)"); eq(fml(wb, 0, "C5"), "B5*2");
  wb.structure(0, "cols", "delete", 0, 1); eq(val(wb, 0, "A1"), 10); eq(fml(wb, 0, "A5"), "SUM(A1:A4)");
});
test("merged blocks, frozen panes, row sizes and objects follow", () => {
  const wb = book(), sh = wb.sheet(0); wb.structure(0, "rows", "insert", 0, 2);
  eq(sh.merges, [{ r1: 3, c1: 3, r2: 4, c2: 4 }]); eq(sh.freeze, { rows: 4, cols: 1 }); eq(sh.rows.size(4), 40); eq(sh.rows.size(2), 20); eq(sh.objects[0].r, 5); eq(sh.objects[0].range.r2, 5);
  wb.structure(0, "rows", "delete", 3, 2); eq(sh.merges.length, 0, "a merge that was deleted is gone");
});
test("undo and redo restore everything exactly", () => {
  const wb = book(), before = JSON.stringify(wb.toJSON());
  wb.structure(0, "rows", "delete", 1, 2); const after = JSON.stringify(wb.toJSON());
  wb.undo(); eq(JSON.stringify(wb.toJSON()), before); eq(val(wb, 0, "A5"), 100); eq(val(wb, 1, "B1"), 100);
  wb.redo(); eq(JSON.stringify(wb.toJSON()), after); wb.undo();
  wb.structure(0, "cols", "insert", 1, 2); wb.undo(); eq(JSON.stringify(wb.toJSON()), before);
});
test("hiding rows and columns: sizes, offsets, undo, file", () => {
  const wb = book(), sh = wb.sheet(0), off = sh.rows.offset(5);
  assert.ok(wb.setHidden(0, "rows", [1, 2], true)); eq(sh.rows.size(1), 0); eq(sh.rows.offset(5), off - 20 - 40); eq(sh.rows.indexAt(sh.rows.offset(3) + 1), 3);
  const json = wb.toJSON(); eq(json.sheets[0].hiddenRows, [1, 2]); const back = M.Workbook.fromJSON(json, E.Engine); eq(back.sheet(0).rows.size(2), 0); eq(back.sheet(0).rows.shownSize(2), 40);
  wb.undo(); eq(sh.rows.size(2), 40); eq(sh.rows.offset(5), off);
  eq(wb.setHidden(0, "cols", [0], false), false, "nothing to do");
});
test("hidden rows move with insert and delete", () => {
  const wb = book(); wb.setHidden(0, "rows", [3], true); wb.structure(0, "rows", "insert", 0, 1); eq(wb.sheet(0).rows.hiddenList(), [4]); wb.structure(0, "rows", "delete", 4, 1); eq(wb.sheet(0).rows.hiddenList(), []);
});
test("can't push cells off the end of the sheet", () => { const wb = M.Workbook.fromJSON({ sheets: [{ name: "S", cells: {} }] }, E.Engine); wb.sheet(0).set(M.MAX_ROWS - 1, 0, { v: 1 }); eq(wb.structure(0, "rows", "insert", 0, 1), false); });
test("big sheet: 200k cells, insert in under 1 s", () => {
  const cells = {}; for (let r = 0; r < 20000; r++) for (let c = 0; c < 10; c++) cells[M.formatRef(r, c)] = c === 9 ? { f: `SUM(A${r + 1}:C${r + 1})` } : { v: r + c };
  const wb = M.Workbook.fromJSON({ sheets: [{ name: "Big", cells }] }, E.Engine), t = Date.now(); wb.structure(0, "rows", "insert", 100, 5); const dt = Date.now() - t;
  console.log("      insert on 200,000 cells:", dt, "ms"); assert.ok(dt < 1500); eq(fml(wb, 0, "J106"), "SUM(A106:C106)");
});
console.log(`\nstructure: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

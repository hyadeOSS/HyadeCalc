// node test/tables.test.js — tables, structured references and SUBTOTAL
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "tables", "graph"]) require(`../engine/${f}.js`);
require("../engine/pivot.js"); const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const make = () => M.Workbook.fromJSON({ sheets: [{ name: "Data", cells: { A1: { v: "Item" }, B1: { v: "Qty" }, C1: { v: "Price" }, D1: { v: "Line" }, A2: { v: "Bread" }, B2: { v: 2 }, C2: { v: 3 }, A3: { v: "Milk" }, B3: { v: 4 }, C3: { v: 1.5 }, A4: { v: "Rent" }, B4: { v: 1 }, C4: { v: 900 }, G1: { f: "SUM(Sales[Qty])" }, G2: { f: "SUM(Sales[Price])*2" } } }, { name: "Other", cells: { A1: { f: "SUM(Sales[Qty])" } } }] }, E.Engine);
const val = (wb, s, ref) => { const p = M.parseRef(ref), c = wb.sheet(s).get(p.r, p.c); return c ? (c.v && c.v.err ? c.v.err : c.v) : null; };
const withTable = () => { const wb = make(); const r = wb.createTable(0, { name: "Sales", range: { r1: 0, c1: 0, r2: 3, c2: 3 }, style: "green" }); assert.ok(r.ok, JSON.stringify(r)); return wb; };

test("structured references inside formulas follow the table", () => {
  const wb = withTable(); eq(val(wb, 0, "G1"), 7); eq(val(wb, 1, "A1"), 7, "from another sheet"); eq(val(wb, 0, "G2"), (3 + 1.5 + 900) * 2);
  wb.edit(0, [{ r: 5, c: 0, cell: { f: "Sales[[#Headers],[Item]]&\"!\"" } }]); eq(val(wb, 0, "A6"), "Item!");
});
test("[@Column] and [#This Row] work inside the table; the result is per row", () => {
  const wb = withTable(); wb.edit(0, [1, 2, 3].map(r => ({ r, c: 3, cell: { f: "Sales[[#This Row],[Qty]]*Sales[[#This Row],[Price]]" } })));
  eq([val(wb, 0, "D2"), val(wb, 0, "D3"), val(wb, 0, "D4")], [6, 6, 900]);
  eq(E.canonicalTables("[@Qty]*2", wb.allTables().map(t => ({ ...t, columns: ["Item", "Qty", "Price", "Line"] })), { sheetIndex: 0, row: 1, col: 3 }), "Sales[[#This Row],[Qty]]*2");
});
test("typing under the table grows it; formulas over the table take in the new row; undo", () => {
  const wb = withTable(); wb.edit(0, [{ r: 4, c: 0, cell: { v: "Power" } }, { r: 4, c: 1, cell: { v: 10 } }]);
  eq(wb.sheet(0).tables[0].range.r2, 4); eq(val(wb, 0, "G1"), 17); wb.undo(); eq(wb.sheet(0).tables[0].range.r2, 3); eq(val(wb, 0, "G1"), 7); wb.redo(); eq(val(wb, 0, "G1"), 17);
  wb.edit(0, [{ r: 7, c: 0, cell: { v: "far away" } }]); eq(wb.sheet(0).tables[0].range.r2, 4, "a gap doesn't count");
});
test("the table styles, names and options are validated", () => {
  const wb = make(); eq(wb.createTable(0, { name: "A1", range: { r1: 0, c1: 0, r2: 3, c2: 2 } }).error, "name"); eq(wb.createTable(0, { name: "bad name", range: { r1: 0, c1: 0, r2: 3, c2: 2 } }).error, "name");
  assert.ok(wb.createTable(0, { name: "T", range: { r1: 0, c1: 0, r2: 3, c2: 2 } }).ok); eq(wb.createTable(0, { name: "T", range: { r1: 6, c1: 0, r2: 8, c2: 2 } }).error, "name", "names are unique"); eq(wb.createTable(0, { name: "U", range: { r1: 1, c1: 0, r2: 3, c2: 2 } }).error, "overlap");
  eq(wb.nextTableName(), "Table1");
});
test("making a table without a header row adds one (Column1..)", () => {
  const wb = M.Workbook.fromJSON({ sheets: [{ name: "S", cells: { A1: { v: 1 }, B1: { v: 2 }, A2: { v: 3 }, B2: { v: 4 } } }] }, E.Engine);
  assert.ok(wb.createTable(0, { name: "T", header: false, range: { r1: 0, c1: 0, r2: 1, c2: 1 } }).ok); eq(val(wb, 0, "A1"), "Column1"); eq(val(wb, 0, "B1"), "Column2"); eq(val(wb, 0, "A2"), 1); eq(wb.sheet(0).tables[0].range, { r1: 0, c1: 0, r2: 2, c2: 1 });
});
test("duplicate or empty headers are made unique", () => {
  const wb = M.Workbook.fromJSON({ sheets: [{ name: "S", cells: { A1: { v: "x" }, B1: { v: "x" }, A2: { v: 1 }, B2: { v: 2 } } }] }, E.Engine);
  assert.ok(wb.createTable(0, { name: "T", range: { r1: 0, c1: 0, r2: 1, c2: 2 } }).ok); eq([val(wb, 0, "A1"), val(wb, 0, "B1"), val(wb, 0, "C1")], ["x", "x2", "Column3"]);
});
test("totals row: SUBTOTAL formulas, which ignore filtered rows", () => {
  const wb = withTable(); assert.ok(wb.updateTable(0, "t1", { total: true }));
  const t = wb.sheet(0).tables[0]; eq([t.total, t.range.r2], [true, 4]); eq(val(wb, 0, "A5"), "Total"); eq(val(wb, 0, "B5"), 7); eq(val(wb, 0, "C5"), 904.5);
  eq(wb.sheet(0).get(4, 1).f, "SUBTOTAL(109,Sales[Qty])"); eq(val(wb, 0, "G1"), 7, "structured refs skip the totals row");
  wb.setFilter(0, { r1: 0, c1: 0, r2: 3, c2: 3, cols: { 0: { show: ["Milk"] } } }); eq(val(wb, 0, "B5"), 4, "the total follows the filter");
  wb.setFilter(0, null); eq(val(wb, 0, "B5"), 7);
  assert.ok(wb.updateTable(0, "t1", { total: false })); eq(wb.sheet(0).tables[0].range.r2, 3); eq(val(wb, 0, "A5"), null);
});
test("renaming a table updates the formulas that use it", () => {
  const wb = withTable(); assert.ok(wb.updateTable(0, "t1", { name: "Orders" })); eq(wb.sheet(0).get(0, 6).f, "SUM(Orders[Qty])"); eq(wb.sheet(1).get(0, 0).f, "SUM(Orders[Qty])"); eq(val(wb, 1, "A1"), 7);
  eq(wb.updateTable(0, "t1", { name: "1bad" }), false);
});
test("inserting and deleting rows and columns resizes the table", () => {
  const wb = withTable(); wb.structure(0, "rows", "insert", 2, 1); eq(wb.sheet(0).tables[0].range, { r1: 0, c1: 0, r2: 4, c2: 3 }); eq(val(wb, 0, "G1"), 7);
  wb.structure(0, "cols", "delete", 3, 1); eq(wb.sheet(0).tables[0].range.c2, 2); wb.undo(); wb.undo(); eq(wb.sheet(0).tables[0].range, { r1: 0, c1: 0, r2: 3, c2: 3 });
  wb.structure(0, "rows", "delete", 0, 1); eq(wb.sheet(0).tables.length, 0, "deleting the header removes the table"); eq(val(wb, 0, "G1"), "#REF!"); wb.undo(); eq(wb.sheet(0).tables.length, 1); eq(val(wb, 0, "G1"), 7);
});
test("convert to range keeps the cells; undo brings the table back; formulas turn into #REF!", () => {
  const wb = withTable(); assert.ok(wb.removeTable(0, "t1")); eq(val(wb, 0, "A2"), "Bread"); eq(val(wb, 0, "G1"), "#REF!"); wb.undo(); eq(wb.sheet(0).tables.length, 1); eq(val(wb, 0, "G1"), 7);
});
test("saved with the file", () => { const wb = withTable(); const back = M.Workbook.fromJSON(wb.toJSON(), E.Engine); eq(back.sheet(0).tables, wb.sheet(0).tables); eq(val(back, 0, "G1"), 7); eq(M.cleanTable({ name: "x y", range: { r1: 0, c1: 0, r2: 3, c2: 3 } }), null); });
test("SUBTOTAL codes: 1-11 and 101-111, hidden rows by hand", () => {
  const wb = M.Workbook.fromJSON({ sheets: [{ name: "S", cells: { A1: { v: 1 }, A2: { v: 2 }, A3: { v: 3 }, A4: { v: 4 }, B1: { f: "SUBTOTAL(9,A1:A4)" }, B2: { f: "SUBTOTAL(109,A1:A4)" }, B3: { f: "SUBTOTAL(1,A1:A4)" }, B4: { f: "SUBTOTAL(4,A1:A4)" }, B5: { f: "SUBTOTAL(2,A1:A4)" }, B6: { f: "SUBTOTAL(99,A1:A4)" } } }] }, E.Engine);
  eq([val(wb, 0, "B1"), val(wb, 0, "B2"), val(wb, 0, "B3"), val(wb, 0, "B4"), val(wb, 0, "B5"), val(wb, 0, "B6")], [10, 10, 2.5, 4, 4, "#VALUE!"]);
  wb.setHidden(0, "rows", [1], true); eq([val(wb, 0, "B1"), val(wb, 0, "B2")], [10, 8], "109 skips hand-hidden rows, 9 doesn't");
});
console.log(`\ntables: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

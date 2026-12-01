// Unit tests for the workbook model: node test/model.test.js
const assert = require("assert");
const M = require("../ide/model.js");
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { console.log("FAIL  " + name + "\n      " + e.message); process.exitCode = 1; } };

test("column names both ways", () => {
  assert.deepStrictEqual([0, 1, 25, 26, 27, 701, 702, 16383].map(M.colName), ["A", "B", "Z", "AA", "AB", "ZZ", "AAA", "XFD"]);
  assert.strictEqual(M.colIndex("XFD"), 16383); assert.strictEqual(M.colIndex("aa"), 26);
});
test("parseRef accepts $ and rejects out of range", () => {
  assert.deepStrictEqual(M.parseRef("$B$12"), { r: 11, c: 1 });
  assert.strictEqual(M.parseRef("XFE1"), null); assert.strictEqual(M.parseRef("A1048577"), null); assert.strictEqual(M.parseRef("A0"), null);
  assert.deepStrictEqual(M.parseRef("XFD1048576"), { r: 1048575, c: 16383 });
});
test("parseRange and formatRange", () => {
  assert.deepStrictEqual(M.parseRange("C3:A1"), { r1: 0, c1: 0, r2: 2, c2: 2 });
  assert.strictEqual(M.formatRange(M.parseRange("B:C")), "B:C");
  assert.strictEqual(M.formatRange(M.parseRange("3:5")), "3:5");
  assert.strictEqual(M.formatRange(M.parseRange("D4")), "D4");
  assert.strictEqual(M.parseRange("A1:B2:C3"), null);
});
test("Axis offsets with overrides", () => {
  const a = new M.Axis(20, 1000);
  assert.strictEqual(a.offset(10), 200);
  a.set(2, 50); a.set(5, 10);
  assert.strictEqual(a.size(2), 50); assert.strictEqual(a.offset(2), 40); assert.strictEqual(a.offset(3), 90);
  assert.strictEqual(a.offset(6), 6 * 20 + 30 - 10);   // two overrides above row 6: +30 and -10
});
test("Axis indexAt is the inverse of offset (random)", () => {
  const a = new M.Axis(20, 100000);
  for (let i = 0; i < 300; i++) a.set(Math.floor(Math.random() * 100000), 5 + Math.floor(Math.random() * 90));
  for (let n = 0; n < 2000; n++) {
    const px = Math.random() * a.total();
    const i = a.indexAt(px);
    assert.ok(a.offset(i) <= px && px < a.offset(i + 1) + 1e-9, `px ${px} -> ${i}`);
  }
  assert.strictEqual(a.indexAt(-5), 0);
});
test("Axis handles a million rows fast", () => {
  const a = new M.Axis(20, M.MAX_ROWS); for (let i = 0; i < 5000; i++) a.set(i * 200, 30);
  const t = Date.now(); for (let i = 0; i < 20000; i++) a.indexAt(Math.random() * a.total()); const ms = Date.now() - t;
  assert.ok(ms < 1500, "took " + ms + " ms"); console.log("      20 000 lookups in a 1 048 576-row axis: " + ms + " ms");
});
test("parseInput", () => {
  assert.deepStrictEqual(M.parseInput("12"), { v: 12 }); assert.deepStrictEqual(M.parseInput("-3.5"), { v: -3.5 });
  assert.deepStrictEqual(M.parseInput("1e3"), { v: 1000 }); assert.deepStrictEqual(M.parseInput("50%"), { v: 0.5 });
  assert.deepStrictEqual(M.parseInput("true"), { v: true }); assert.deepStrictEqual(M.parseInput("=SUM(A1:A3)"), { f: "SUM(A1:A3)" });
  assert.deepStrictEqual(M.parseInput("'123"), { v: "123" }); assert.deepStrictEqual(M.parseInput("hello"), { v: "hello" });
  assert.strictEqual(M.parseInput(""), null); assert.deepStrictEqual(M.parseInput("="), { v: "=" });
  assert.deepStrictEqual(M.parseInput("12abc"), { v: "12abc" });
});
test("editText round-trips formulas and booleans", () => {
  assert.strictEqual(M.editText({ f: "A1+1" }), "=A1+1"); assert.strictEqual(M.editText({ v: false }), "FALSE"); assert.strictEqual(M.editText(null), "");
});
test("sheet: sparse storage, usedRange, JSON round-trip", () => {
  const s = new M.Sheet("S"); s.set(0, 0, { v: "a" }); s.set(9, 3, { v: 5 }); s.set(2, 2, { f: "A1" }); s.rows.set(4, 40); s.cols.set(1, 120);
  assert.deepStrictEqual(s.usedRange(), { r1: 0, c1: 0, r2: 9, c2: 3 });
  const back = M.Sheet.fromJSON(JSON.parse(JSON.stringify(s)));
  assert.deepStrictEqual(back.get(9, 3), { v: 5 }); assert.deepStrictEqual(back.get(2, 2), { f: "A1" }); assert.strictEqual(back.rows.size(4), 40); assert.strictEqual(back.cols.size(1), 120);
  s.set(9, 3, null); assert.strictEqual(s.cells.size, 2);
});
test("workbook: edit, undo, redo", () => {
  const wb = new M.Workbook();
  wb.edit(0, [{ r: 0, c: 0, cell: { v: 1 } }, { r: 1, c: 0, cell: { v: 2 } }]);
  wb.edit(0, [{ r: 0, c: 0, cell: { v: 10 } }]);
  assert.strictEqual(wb.sheet(0).get(0, 0).v, 10);
  wb.undo(); assert.strictEqual(wb.sheet(0).get(0, 0).v, 1);
  wb.undo(); assert.strictEqual(wb.sheet(0).get(0, 0), null); assert.strictEqual(wb.sheet(0).get(1, 0), null);
  assert.strictEqual(wb.undo(), null);
  wb.redo(); wb.redo(); assert.strictEqual(wb.sheet(0).get(0, 0).v, 10); assert.strictEqual(wb.sheet(0).get(1, 0).v, 2);
  wb.edit(0, [{ r: 5, c: 5, cell: { v: 9 } }]); assert.strictEqual(wb.redo(), null, "a new edit clears redo");
});
test("workbook: no-op edits make no history; resize undoes", () => {
  const wb = new M.Workbook(); wb.edit(0, [{ r: 0, c: 0, cell: null }]); assert.ok(!wb.history.canUndo());
  wb.resize(0, "cols", 2, 150); assert.strictEqual(wb.sheet(0).cols.size(2), 150); wb.undo(); assert.strictEqual(wb.sheet(0).cols.size(2), 88);
});
test("history limit", () => {
  const wb = new M.Workbook(); wb.history.limit = 3;
  for (let i = 1; i <= 6; i++) wb.edit(0, [{ r: 0, c: 0, cell: { v: i } }]);
  wb.undo(); wb.undo(); wb.undo(); assert.strictEqual(wb.undo(), null); assert.strictEqual(wb.sheet(0).get(0, 0).v, 3);
});
test("uniqueSheetName", () => {
  const wb = new M.Workbook([new M.Sheet("Sheet1"), new M.Sheet("Sheet2")]); assert.strictEqual(wb.uniqueSheetName(), "Sheet3");
});
console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);

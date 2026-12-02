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
test("styles: merge patches, clean empties, share ids", () => {
  const wb = new M.Workbook();
  assert.strictEqual(wb.styleId({}), 0); const a = wb.styleId({ b: true, c: "#f00" }), b = wb.styleId({ c: "#f00", b: 1 });
  assert.strictEqual(a, b, "the same style has one id"); assert.deepStrictEqual(wb.style(a), { b: true, c: "#f00" });
  assert.deepStrictEqual(M.mergeStyle({ b: true, i: true }, { b: false, u: true }), { i: true, u: true });
  assert.deepStrictEqual(M.mergeStyle({ bd: { t: [1, null], l: [1, null] } }, { bd: { t: null, b: [2, "#000"] } }), { bd: { l: [1, null], b: [2, "#000"] } });
  assert.deepStrictEqual(M.cleanStyle({ b: false, z: 0, nf: "", al: "c" }), { al: "c" });
});
test("format a range: one undo step, cells keep their content", () => {
  const wb = new M.Workbook(); wb.edit(0, [{ r: 0, c: 0, cell: { v: 5 } }]);
  wb.format(0, { r1: 0, c1: 0, r2: 1, c2: 1 }, { b: true });
  assert.strictEqual(wb.sheet(0).get(0, 0).v, 5); assert.strictEqual(wb.style(wb.sheet(0).get(0, 0).s).b, true);
  assert.ok(wb.sheet(0).get(1, 1) && wb.sheet(0).get(1, 1).v === undefined, "an empty cell holds just a style");
  assert.strictEqual(wb.sheet(0).cells.size, 4);
  wb.undo(); assert.strictEqual(wb.sheet(0).cells.size, 1); assert.strictEqual(wb.sheet(0).get(0, 0).s, undefined); assert.strictEqual(wb.sheet(0).get(0, 0).v, 5);
  wb.redo(); assert.strictEqual(wb.sheet(0).cells.size, 4);
});
test("format toggles off and clears", () => {
  const wb = new M.Workbook(); wb.format(0, { r1: 0, c1: 0, r2: 0, c2: 0 }, { b: true, i: true }); wb.format(0, { r1: 0, c1: 0, r2: 0, c2: 0 }, { b: false });
  assert.deepStrictEqual(wb.style(wb.sheet(0).get(0, 0).s), { i: true });
  wb.format(0, { r1: 0, c1: 0, r2: 0, c2: 0 }, { __clear: true }); assert.strictEqual(wb.sheet(0).cells.size, 0, "a cell with no content and no style is gone");
});
test("whole columns and rows keep a default style, inherited by new cells", () => {
  const wb = new M.Workbook(); wb.edit(0, [{ r: 3, c: 1, cell: { v: "x" } }]);
  wb.format(0, { r1: 0, c1: 1, r2: M.MAX_ROWS - 1, c2: 1 }, { fl: "#ff0" });
  assert.strictEqual(wb.sheet(0).cells.size, 1, "no million cells are made"); assert.ok(wb.sheet(0).colStyles.get(1) > 0); assert.strictEqual(wb.style(wb.sheet(0).get(3, 1).s).fl, "#ff0");
  wb.edit(0, [{ r: 50, c: 1, cell: { v: 7 } }]); assert.strictEqual(wb.style(wb.sheet(0).get(50, 1).s).fl, "#ff0", "typing in the column takes its style");
  wb.edit(0, [{ r: 50, c: 2, cell: { v: 7 } }]); assert.strictEqual(wb.sheet(0).get(50, 2).s, undefined);
  wb.undo(); wb.undo(); wb.undo(); assert.strictEqual(wb.sheet(0).colStyles.size, 0, "undo restores the column");
  wb.format(0, { r1: 2, c1: 0, r2: 2, c2: M.MAX_COLS - 1 }, { b: true }); assert.ok(wb.sheet(0).rowStyles.get(2) > 0);
});
test("a huge area is refused, not built", () => {
  const wb = new M.Workbook(); const r = wb.format(0, { r1: 0, c1: 0, r2: 99999, c2: 9 }, { b: true }); assert.ok(r.tooBig); assert.strictEqual(wb.sheet(0).cells.size, 0);
});
test("styles survive JSON, and old files without styles open", () => {
  const wb = new M.Workbook(); wb.edit(0, [{ r: 0, c: 0, cell: { v: 1 } }]); wb.format(0, { r1: 0, c1: 0, r2: 0, c2: 1 }, { b: true, nf: "0.00" }); wb.format(0, { r1: 0, c1: 3, r2: M.MAX_ROWS - 1, c2: 3 }, { fl: "#abc" });
  const json = JSON.parse(JSON.stringify(wb.toJSON())); assert.ok(Array.isArray(json.styles) && json.styles.length === 3);
  const back = M.Workbook.fromJSON(json);
  assert.deepStrictEqual(back.style(back.sheet(0).get(0, 0).s), { b: true, nf: "0.00" }); assert.strictEqual(back.style(back.sheet(0).colStyles.get(3)).fl, "#abc"); assert.strictEqual(back.sheet(0).get(0, 1).v, undefined);
  const old = M.Workbook.fromJSON({ sheets: [{ name: "S", cells: { A1: { v: 1 } } }] }); assert.strictEqual(old.styles.length, 1);
});
test("sameCell sees a style change", () => { assert.ok(!M.sameCell({ v: 1 }, { v: 1, s: 2 })); assert.ok(M.sameCell({ v: 1, s: 2 }, { v: 1, s: 2 })); assert.ok(M.sameCell({ f: "A1", v: 3 }, { f: "A1" })); });
test("merge cells: the top-left stays, the others are emptied, undo restores", () => {
  const wb = new M.Workbook(); wb.edit(0, [{ r: 0, c: 0, cell: { v: "a" } }, { r: 0, c: 1, cell: { v: "b" } }, { r: 1, c: 0, cell: { v: "c" } }]);
  wb.mergeCells(0, { r1: 0, c1: 0, r2: 1, c2: 1 }, "merge");
  assert.deepStrictEqual(wb.sheet(0).merges, [{ r1: 0, c1: 0, r2: 1, c2: 1 }]); assert.strictEqual(wb.sheet(0).get(0, 0).v, "a"); assert.strictEqual(wb.sheet(0).get(0, 1), null); assert.strictEqual(wb.sheet(0).get(1, 0), null);
  assert.deepStrictEqual(wb.sheet(0).mergeAt(1, 1), { r1: 0, c1: 0, r2: 1, c2: 1 }); assert.strictEqual(wb.sheet(0).mergeAt(2, 2), null);
  wb.undo(); assert.deepStrictEqual(wb.sheet(0).merges, []); assert.strictEqual(wb.sheet(0).get(0, 1).v, "b"); assert.strictEqual(wb.sheet(0).get(1, 0).v, "c");
  wb.redo(); assert.strictEqual(wb.sheet(0).merges.length, 1);
  wb.mergeCells(0, { r1: 0, c1: 0, r2: 0, c2: 0 }, "unmerge"); assert.strictEqual(wb.sheet(0).merges.length, 0, "unmerge by touching any cell of the block");
  wb.undo(); assert.strictEqual(wb.sheet(0).merges.length, 1);
});
test("merge across, a single cell, and overlapping merges", () => {
  const wb = new M.Workbook(); wb.mergeCells(0, { r1: 0, c1: 0, r2: 2, c2: 1 }, "across");
  assert.strictEqual(wb.sheet(0).merges.length, 3, "one block per row"); assert.strictEqual(wb.mergeCells(0, { r1: 5, c1: 5, r2: 5, c2: 5 }, "merge"), null, "one cell is not a merge");
  wb.mergeCells(0, { r1: 0, c1: 0, r2: 5, c2: 5 }, "merge"); assert.strictEqual(wb.sheet(0).merges.length, 1, "a new merge replaces the ones it covers");
});
test("merges and freeze survive JSON", () => {
  const wb = new M.Workbook(); wb.mergeCells(0, { r1: 1, c1: 1, r2: 2, c2: 3 }, "merge"); wb.setFreeze(0, 2, 1);
  const back = M.Workbook.fromJSON(JSON.parse(JSON.stringify(wb.toJSON())));
  assert.deepStrictEqual(back.sheet(0).merges, [{ r1: 1, c1: 1, r2: 2, c2: 3 }]); assert.deepStrictEqual(back.sheet(0).freeze, { rows: 2, cols: 1 });
  wb.undo(); assert.deepStrictEqual(wb.sheet(0).freeze, { rows: 0, cols: 0 }); wb.undo(); assert.strictEqual(wb.sheet(0).merges.length, 0);
  assert.strictEqual(wb.setFreeze(0, 0, 0), null);
});
test("objects: add, update, order, remove, undo and redo", () => {
  const wb = new M.Workbook(), IMG = "data:image/png;base64,AAAA";
  const a = wb.addObject(0, { type: "image", src: IMG, r: 2, c: 1, w: 100, h: 80 }), b = wb.addObject(0, { type: "chart", kind: "column", range: { r1: 0, c1: 0, r2: 3, c2: 2 }, w: 300, h: 200 });
  assert.deepStrictEqual([a.id, b.id], ["o1", "o2"]); assert.strictEqual(wb.sheet(0).objects.length, 2);
  wb.updateObject(0, "o2", { title: "Sales", w: 400 }); assert.strictEqual(wb.sheet(0).objects[1].title, "Sales"); assert.strictEqual(wb.sheet(0).objects[1].w, 400);
  wb.updateObject(0, "o1", { w: 1, h: 99999 }); assert.deepStrictEqual([wb.sheet(0).objects[0].w, wb.sheet(0).objects[0].h], [20, 4000], "sizes are kept sane");
  wb.orderObject(0, "o1", "front"); assert.deepStrictEqual(wb.sheet(0).objects.map(o => o.id), ["o2", "o1"]);
  wb.removeObject(0, "o2"); assert.strictEqual(wb.sheet(0).objects.length, 1);
  wb.undo(); assert.strictEqual(wb.sheet(0).objects.length, 2); wb.undo(); assert.deepStrictEqual(wb.sheet(0).objects.map(o => o.id), ["o1", "o2"]);
  wb.undo(); wb.undo(); assert.strictEqual(wb.sheet(0).objects[1].title, undefined); wb.undo(); wb.undo(); assert.strictEqual(wb.sheet(0).objects.length, 0);
  wb.redo(); assert.strictEqual(wb.sheet(0).objects.length, 1);
});
test("objects: live changes are recorded once, bad objects are refused, JSON round trip", () => {
  const wb = new M.Workbook(); wb.addObject(0, { type: "image", src: "data:image/png;base64,AAAA", w: 50, h: 50 });
  const before = wb.sheet(0).objects.map(o => ({ ...o })); wb.sheet(0).objects[0].r = 5; wb.sheet(0).objects[0].dx = 12;
  assert.ok(wb.recordObjects(0, before)); assert.strictEqual(wb.recordObjects(0, wb.sheet(0).objects.map(o => ({ ...o }))), null, "no change, no step");
  wb.undo(); assert.strictEqual(wb.sheet(0).objects[0].r, 0);
  assert.strictEqual(wb.addObject(0, { type: "image", src: "http://evil/x.png" }), null); assert.strictEqual(wb.addObject(0, { type: "script" }), null); assert.strictEqual(wb.addObject(0, { type: "chart" }), null);
  wb.addObject(0, { type: "chart", kind: "pie", range: { r1: 0, c1: 0, r2: 2, c2: 1 }, title: "T" });
  const back = M.Workbook.fromJSON(JSON.parse(JSON.stringify(wb.toJSON()))); assert.strictEqual(back.sheet(0).objects.length, 2); assert.strictEqual(back.sheet(0).objects[1].title, "T");
  assert.strictEqual(back.nextObjectId(), "o3");
  const dirty = M.Workbook.fromJSON({ sheets: [{ name: "S", objects: [{ id: "o1", type: "image", src: "javascript:alert(1)" }, { id: "o2", type: "x" }, null, { id: "o3", type: "chart", range: { r1: 0, c1: 0, r2: 1, c2: 1 }, w: -5 }] }] });
  assert.deepStrictEqual(dirty.sheet(0).objects.map(o => o.id), ["o3"]); assert.strictEqual(dirty.sheet(0).objects[0].w, 20);
});
console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);

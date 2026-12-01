// Tests of the dependency graph and the recalculation: node test/graph.test.js
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 3).join("\n      ")); process.exitCode = 1; } };
const newBook = (sheets) => new M.Workbook(sheets, E.Engine);
const put = (wb, ref, text, s = 0) => { const p = M.parseRef(ref); wb.edit(s, [{ r: p.r, c: p.c, cell: M.parseInput(text) }]); };
const val = (wb, ref, s = 0) => { const p = M.parseRef(ref), c = wb.sheet(s).get(p.r, p.c); return c ? c.v : null; };
const err = v => E.isErr(v) ? v.err : v;

test("a formula is calculated when typed and follows its inputs", () => {
  const wb = newBook(); put(wb, "A1", "1"); put(wb, "A2", "=A1+1"); assert.strictEqual(val(wb, "A2"), 2);
  put(wb, "A1", "10"); assert.strictEqual(val(wb, "A2"), 11);
});
test("a chain updates in order", () => {
  const wb = newBook(); put(wb, "A1", "1"); put(wb, "A2", "=A1*2"); put(wb, "A3", "=A2*2"); put(wb, "A4", "=A3*2");
  assert.strictEqual(val(wb, "A4"), 8); put(wb, "A1", "5"); assert.deepStrictEqual([val(wb, "A2"), val(wb, "A3"), val(wb, "A4")], [10, 20, 40]);
});
test("formulas written before their inputs are fixed once the inputs arrive", () => {
  const wb = newBook(); put(wb, "C1", "=A1+B1"); assert.strictEqual(val(wb, "C1"), 0); put(wb, "A1", "3"); put(wb, "B1", "4"); assert.strictEqual(val(wb, "C1"), 7);
});
test("a range follows cells inside it, also empty ones that get filled", () => {
  const wb = newBook(); put(wb, "A1", "1"); put(wb, "B1", "=SUM(A1:A5)"); assert.strictEqual(val(wb, "B1"), 1);
  put(wb, "A4", "10"); assert.strictEqual(val(wb, "B1"), 11); put(wb, "A4", ""); assert.strictEqual(val(wb, "B1"), 1);
  put(wb, "A6", "100"); assert.strictEqual(val(wb, "B1"), 1, "outside the range: no change");
});
test("whole columns and rows", () => {
  const wb = newBook(); put(wb, "C1", "=SUM(A:A)"); put(wb, "C2", "=SUM(1:1)"); put(wb, "A1", "5"); put(wb, "B1", "6"); put(wb, "A900000", "1");
  assert.strictEqual(val(wb, "C1"), 6); assert.strictEqual(val(wb, "C2"), 17, "row 1 holds A1, B1 and C1 itself... C1 is the SUM of column A");
});
test("only the dependents are evaluated again", () => {
  const wb = newBook(); for (let i = 1; i <= 50; i++) put(wb, "B" + i, "=A" + i + "*2"); put(wb, "C1", "=B1+B2");
  const before = wb.engine.evalCount; put(wb, "A7", "3");
  assert.strictEqual(wb.engine.evalCount - before, 1, "just B7");
  const b2 = wb.engine.evalCount; put(wb, "A1", "1"); assert.strictEqual(wb.engine.evalCount - b2, 2, "B1 and C1");
});
test("a loop gives #CIRC! and breaks when fixed", () => {
  const wb = newBook(); put(wb, "A1", "=B1+1"); put(wb, "B1", "=A1+1");
  assert.strictEqual(err(val(wb, "A1")), "#CIRC!"); assert.strictEqual(err(val(wb, "B1")), "#CIRC!"); assert.ok(wb.engine.circular >= 2);
  put(wb, "B1", "5"); assert.strictEqual(val(wb, "A1"), 6); assert.strictEqual(wb.engine.circular, 0);
  put(wb, "C1", "=C1"); assert.strictEqual(err(val(wb, "C1")), "#CIRC!", "a cell reading itself");
  put(wb, "D1", "=SUM(D1:D3)"); assert.strictEqual(err(val(wb, "D1")), "#CIRC!", "a cell inside its own range");
});
test("references across sheets", () => {
  const wb = newBook([new M.Sheet("Data"), new M.Sheet("Report")]); put(wb, "A1", "20", 0); put(wb, "A1", "=Data!A1*2", 1); assert.strictEqual(val(wb, "A1", 1), 40);
  put(wb, "A1", "30", 0); assert.strictEqual(val(wb, "A1", 1), 60);
});
test("renaming or removing a sheet is read again by sheetsChanged()", () => {
  const wb = newBook([new M.Sheet("Data"), new M.Sheet("Report")]); put(wb, "A1", "20", 0); put(wb, "A1", "=Data!A1+1", 1);
  wb.sheets[0].name = "Numbers"; wb.sheetsChanged(); assert.strictEqual(err(val(wb, "A1", 1)), "#REF!");
  wb.sheets[0].name = "Data"; wb.sheetsChanged(); assert.strictEqual(val(wb, "A1", 1), 21);
});
test("errors flow and clear", () => {
  const wb = newBook(); put(wb, "A1", "=1/0"); put(wb, "A2", "=A1+1"); put(wb, "A3", "=IFERROR(A2,-1)");
  assert.deepStrictEqual([err(val(wb, "A1")), err(val(wb, "A2")), val(wb, "A3")], ["#DIV/0!", "#DIV/0!", -1]);
  put(wb, "A1", "=1/2"); assert.deepStrictEqual([val(wb, "A2"), val(wb, "A3")], [1.5, 1.5]);
});
test("undo and redo calculate again", () => {
  const wb = newBook(); put(wb, "A1", "2"); put(wb, "A2", "=A1*10"); put(wb, "A1", "3"); assert.strictEqual(val(wb, "A2"), 30);
  wb.undo(); assert.strictEqual(val(wb, "A2"), 20); wb.undo(); assert.strictEqual(val(wb, "A2"), null, "the formula is gone"); wb.undo(); assert.strictEqual(val(wb, "A1"), null);
  wb.redo(); wb.redo(); assert.strictEqual(val(wb, "A2"), 20); wb.redo(); assert.strictEqual(val(wb, "A2"), 30);
});
test("typing the same formula again is not an edit", () => {
  const wb = newBook(); put(wb, "A1", "=1+1"); const n = wb.history.undoStack.length; put(wb, "A1", "=1+1"); assert.strictEqual(wb.history.undoStack.length, n);
});
test("opening a file calculates everything, including values read back from JSON", () => {
  const wb0 = newBook(); put(wb0, "A1", "4"); put(wb0, "A2", "=A1^2"); put(wb0, "A3", "=1/0");
  const json = JSON.parse(JSON.stringify(wb0.toJSON()));
  assert.deepStrictEqual(json.sheets[0].cells.A2, { f: "A1^2", v: 16 }); assert.deepStrictEqual(json.sheets[0].cells.A3.v, { err: "#DIV/0!" });
  json.sheets[0].cells.A2.v = 999;                                  // a stale value in the file is not trusted
  const wb = M.Workbook.fromJSON(json, E.Engine);
  assert.strictEqual(val(wb, "A2"), 16); assert.strictEqual(err(val(wb, "A3")), "#DIV/0!"); assert.ok(E.isErr(val(wb, "A3")));
  const noV = { sheets: [{ name: "S", cells: { A1: { v: 2 }, A2: { f: "A1+1" } } }] };        // a file written by something else: no cached value
  assert.strictEqual(val(M.Workbook.fromJSON(noV, E.Engine), "A2"), 3);
});
test("volatile formulas are evaluated on every change", () => {
  const wb = newBook(); E.define("COUNTER", { min: 0, max: 0, volatile: true, fn: () => (E.__n = (E.__n || 0) + 1) });
  put(wb, "A1", "=COUNTER()"); const a = val(wb, "A1"); put(wb, "B1", "1"); assert.ok(val(wb, "A1") > a);
});
test("a bad formula shows #NAME? and does not stop the others", () => {
  const wb = newBook(); put(wb, "A1", "=1+"); put(wb, "A2", "=2+2"); assert.strictEqual(err(val(wb, "A1")), "#NAME?"); assert.strictEqual(val(wb, "A2"), 4);
});
test("deleting a formula's cell stops its updates", () => {
  const wb = newBook(); put(wb, "A1", "1"); put(wb, "B1", "=A1+1"); put(wb, "B1", ""); const n = wb.engine.evalCount; put(wb, "A1", "2"); assert.strictEqual(wb.engine.evalCount, n); assert.strictEqual(wb.engine.formulas.size, 0);
});

// ---------------------------------------------------------------- speed
test("a chain of 20 000 formulas: first calculation and one change at the top", () => {
  const wb = newBook(); const sh = wb.sheet(0); sh.set(0, 0, { v: 1 });
  for (let r = 1; r < 20000; r++) sh.set(r, 0, { f: `A${r}+1` });
  let t = Date.now(); wb.engine.rebuild(); const full = Date.now() - t;
  assert.strictEqual(sh.get(19999, 0).v, 20000);
  t = Date.now(); wb.edit(0, [{ r: 0, c: 0, cell: { v: 5 } }]); const inc = Date.now() - t;
  assert.strictEqual(sh.get(19999, 0).v, 20004);
  console.log(`      20 000 chained formulas: full ${full} ms, change at the top ${inc} ms`);
  assert.ok(full < 2000 && inc < 1000);
});
test("5 000 SUMIF-like ranges over a 100 000-row column: a change in the column", () => {
  const wb = newBook(); const sh = wb.sheet(0);
  for (let r = 0; r < 100000; r++) sh.set(r, 0, { v: r });
  for (let i = 0; i < 5000; i++) sh.set(i, 2, { f: `SUM(A1:A${1000 + i * 10})` });
  let t = Date.now(); wb.engine.rebuild(); const full = Date.now() - t;
  t = Date.now(); wb.edit(0, [{ r: 5, c: 0, cell: { v: 1000 } }]); const inc = Date.now() - t;
  console.log(`      5 000 SUMs (ranges up to 51 000 rows): full ${full} ms, one change ${inc} ms`);
  assert.ok(sh.get(0, 2).v === 499500 + 1000 - 5);
  assert.ok(full < 2000 && inc < 1000);
});
test("a change far from every range costs nothing", () => {
  const wb = newBook(); const sh = wb.sheet(0);
  for (let i = 0; i < 20000; i++) sh.set(i, 1, { f: `SUM(A${i + 1}:A${i + 3})` }); wb.engine.rebuild();
  const n = wb.engine.evalCount, t = Date.now(); for (let k = 0; k < 200; k++) wb.edit(0, [{ r: 500000 + k, c: 0, cell: { v: k } }]); const ms = Date.now() - t;
  assert.strictEqual(wb.engine.evalCount, n); console.log(`      200 edits outside 20 000 ranges: ${ms} ms`); assert.ok(ms < 500);
});
console.log(`\n${passed} passed`);

// node test/pivot.test.js — grouping and summarising
const assert = require("assert");
const P = require("../engine/pivot.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const T = [["Region", "Product", "Qty", "Price"], ["North", "Apple", 10, 1.5], ["South", "Apple", 5, 1.5], ["North", "Pear", 7, 2], ["North", "Apple", 3, 1.5], ["South", "Pear", 8, 2], ["east", "Fig", 2, 4], ["North", "Fig", null, 4]];
const grid = res => res.cells.map(r => r.map(c => c.v));

test("one row field, one value: sum, sorted labels, grand total", () => {
  const r = P.compute(T, { rows: [0], values: [{ c: 2, agg: "sum" }] });
  eq(grid(r), [["Region", "Sum of Qty"], ["east", 2], ["North", 20], ["South", 13], ["Grand Total", 35]]); eq([r.rows, r.cols, r.headerRows, r.labelCols], [5, 2, 1, 1]);
});
test("case does not split groups", () => { const r = P.compute([["a", "n"], ["x", 1], ["X", 2]], { rows: [0], values: [{ c: 1, agg: "sum" }] }); eq(grid(r).slice(1), [["x", 3], ["Grand Total", 3]]); });
test("a column field spreads across; totals both ways", () => {
  const r = P.compute(T, { rows: [0], cols: [1], values: [{ c: 2, agg: "sum" }] });
  eq(grid(r), [["Region", "Apple", "Fig", "Pear", "Grand Total"], ["east", null, 2, null, 2], ["North", 13, 0, 7, 20], ["South", 5, null, 8, 13], ["Grand Total", 18, 2, 15, 35]]);
});
test("two row fields: outer labels only on the first row of their group", () => {
  const r = P.compute(T, { rows: [0, 1], values: [{ c: 2, agg: "sum" }] });
  eq(grid(r), [["Region", "Product", "Sum of Qty"], ["east", "Fig", 2], ["North", "Apple", 13], ["", "Fig", 0], ["", "Pear", 7], ["South", "Apple", 5], ["", "Pear", 8], ["Grand Total", "", 35]]);
});
test("several values: two header rows when there is a column field", () => {
  const r = P.compute(T, { rows: [0], cols: [1], values: [{ c: 2, agg: "sum" }, { c: 3, agg: "max" }] });
  eq(r.headerRows, 2); eq(grid(r)[0].slice(0, 5), ["", "Apple", "", "Fig", ""]); eq(grid(r)[1].slice(0, 5), ["Region", "Sum of Qty", "Max of Price", "Sum of Qty", "Max of Price"]);
  eq(grid(r)[3].slice(0, 3), ["North", 13, 1.5]);
});
test("averages are over the underlying values, not averages of averages", () => {
  const r = P.compute([["g", "h", "n"], ["a", "x", 1], ["a", "x", 2], ["a", "y", 9]], { rows: [0], cols: [1], values: [{ c: 2, agg: "average" }] });
  eq(grid(r)[1], ["a", 1.5, 9, 4]);
});
test("count, counta, min, max, product, distinct", () => {
  const t = [["k", "v"], ["a", 2], ["a", 3], ["a", "x"], ["a", null], ["a", 3]], v = agg => grid(P.compute(t, { rows: [0], values: [{ c: 1, agg }] }))[1][1];
  eq([v("count"), v("counta"), v("min"), v("max"), v("product"), v("distinct"), v("sum"), v("average")], [3, 4, 2, 3, 18, 3, 8, 8 / 3]);
});
test("blank keys are grouped as (blank)", () => { const r = P.compute([["k", "n"], [null, 1], ["", 2], ["a", 3]], { rows: [0], values: [{ c: 1, agg: "sum" }] }); eq(grid(r).map(x => x[0]), ["k", "a", "(blank)", "Grand Total"]); eq(grid(r)[2][1], 3); });
test("numbers sort as numbers, before text", () => { const r = P.compute([["k", "n"], [10, 1], [9, 1], ["b", 1], [100, 1]], { rows: [0], values: [{ c: 1, agg: "count" }] }); eq(grid(r).slice(1, 5).map(x => x[0]), [9, 10, 100, "b"]); });
test("totals can be switched off", () => { const r = P.compute(T, { rows: [0], cols: [1], values: [{ c: 2, agg: "sum" }], totals: { rows: false, cols: false } }); eq(grid(r)[0], ["Region", "Apple", "Fig", "Pear"]); eq(grid(r).length, 4); });
test("only a column field (no rows)", () => { const r = P.compute(T, { cols: [0], values: [{ c: 2, agg: "sum" }] }); eq(grid(r), [["", "east", "North", "South", "Grand Total"], ["Grand Total", 2, 20, 13, 35]]); });
test("no value fields, no result", () => eq(P.compute(T, { rows: [0], values: [] }).empty, true));
test("localised names", () => { const r = P.compute(T, { rows: [0], values: [{ c: 2, agg: "sum" }] }, { sum: "Somma", of: "di", grand: "Totale complessivo" }); eq(grid(r)[0], ["Region", "Somma di Qty"]); eq(grid(r).pop()[0], "Totale complessivo"); });
test("clean", () => {
  const ok = P.clean({ source: { r1: 0, c1: 0, r2: 9, c2: 3 }, rows: [0, 9], cols: [1], values: [{ c: 2, agg: "sum" }, { c: 2, agg: "nope" }] }, 1e6, 1e4); eq([ok.rows, ok.cols, ok.values.length], [[0], [1], 1]);
  eq(P.clean({ source: { r1: 0, c1: 0, r2: 9, c2: 3 }, values: [] }, 1e6, 1e4), null); eq(P.clean({ source: { r1: 0, c1: 0, r2: 0, c2: 3 }, values: [{ c: 0, agg: "sum" }] }, 1e6, 1e4), null);
});
test("100,000 rows are summarised in well under a second", () => { const rows = [["g", "h", "n"]]; for (let i = 0; i < 100000; i++) rows.push(["g" + (i % 50), "h" + (i % 7), i]); const t = Date.now(); const r = P.compute(rows, { rows: [0], cols: [1], values: [{ c: 2, agg: "sum" }, { c: 2, agg: "average" }] }); const dt = Date.now() - t; console.log("      100,000 rows, 50 x 7 groups:", dt, "ms"); assert.ok(dt < 1500 && r.rows === 53); });

// ---- on the workbook
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
const book = () => { const cells = {}; T.forEach((row, r) => row.forEach((v, c) => { if (v !== null) cells[M.formatRef(r, c)] = { v }; })); return M.Workbook.fromJSON({ sheets: [{ name: "Data", cells }, { name: "Out", cells: {} }] }, E.Engine); };
const val = (wb, s, ref) => { const p = M.parseRef(ref), c = wb.sheet(s).get(p.r, p.c); return c ? c.v : null; };
const def = { id: "p1", name: "Sales", source: { r1: 0, c1: 0, r2: 7, c2: 3 }, rows: [0], cols: [], values: [{ c: 2, agg: "sum" }] };
test("workbook: the pivot is written as cells, with styles for headers and totals", () => {
  const wb = book(); const res = wb.writePivot(0, def, { r: 0, c: 6 }); assert.ok(res.ok);
  eq([val(wb, 0, "G1"), val(wb, 0, "H1"), val(wb, 0, "G3"), val(wb, 0, "H3"), val(wb, 0, "G5"), val(wb, 0, "H5")], ["Region", "Sum of Qty", "North", 20, "Grand Total", 35]);
  eq(wb.sheet(0).pivots[0].out, { r1: 0, c1: 6, r2: 4, c2: 7 }); assert.ok(wb.style(wb.sheet(0).get(0, 6).s).b, "header is bold"); assert.ok(wb.style(wb.sheet(0).get(4, 7).s).b, "total is bold");
  eq(wb.pivotAt(0, 2, 7).id, "p1"); eq(wb.pivotAt(0, 2, 2), null);
});
test("workbook: refresh follows the data and removes what is no longer there; one undo reverts it all", () => {
  const wb = book(); wb.writePivot(0, def, { r: 0, c: 6 });
  wb.edit(0, [{ r: 6, c: 0, cell: { v: "west" } }, { r: 6, c: 2, cell: { v: 100 } }]);
  const before = JSON.stringify(wb.toJSON()); wb.writePivot(0, wb.sheet(0).pivots[0]);
  eq([val(wb, 0, "G2"), val(wb, 0, "G4"), val(wb, 0, "G5"), val(wb, 0, "H5")], ["North", "west", "Grand Total", 20 + 13 + 100]);       // 'east' was renamed 'west' in row 7, with 100
  wb.undo(); eq(JSON.stringify(wb.toJSON()), before); wb.redo(); eq(val(wb, 0, "G5"), "Grand Total");
  wb.edit(0, [0, 1, 2, 3].map(c => ({ r: 6, c, cell: null })));
  wb.writePivot(0, wb.sheet(0).pivots[0]); eq([val(wb, 0, "G4"), val(wb, 0, "G5")], ["Grand Total", null], "the output block shrank without leaving rows behind");
});
test("workbook: a new sheet as destination, source on another sheet", () => {
  const wb = book(), d = { ...def, source: { sheet: "Data", r1: 0, c1: 0, r2: 7, c2: 3 }, rows: [0], cols: [1] }; assert.ok(wb.writePivot(1, d, { r: 2, c: 1 }).ok);
  eq(val(wb, 1, "B3"), "Region"); eq(val(wb, 1, "C3"), "Apple"); eq(wb.sheet(1).pivots[0].source.sheet, "Data");
});
test("workbook: overlapping the source is refused; bad definitions too", () => {
  const wb = book(); eq(wb.writePivot(0, def, { r: 2, c: 1 }).error, "overlap"); eq(wb.writePivot(0, { ...def, values: [] }, { r: 0, c: 6 }).error, "values"); eq(wb.writePivot(0, { ...def, source: { sheet: "Nope", r1: 0, c1: 0, r2: 5, c2: 2 } }, { r: 0, c: 6 }).error, "source");
});
test("workbook: removing a pivot clears its cells; saved with the file; follows inserted rows", () => {
  const wb = book(); wb.writePivot(0, def, { r: 0, c: 6 });
  const back = M.Workbook.fromJSON(wb.toJSON(), E.Engine); eq(back.sheet(0).pivots, wb.sheet(0).pivots);
  wb.structure(0, "rows", "insert", 0, 2); eq(wb.sheet(0).pivots[0].out.r1, 2); eq(wb.sheet(0).pivots[0].source.r1, 2); wb.undo(); eq(wb.sheet(0).pivots[0].out.r1, 0);
  assert.ok(wb.removePivot(0, "p1")); eq(val(wb, 0, "G1"), null); eq(wb.sheet(0).pivots.length, 0); wb.undo(); eq(val(wb, 0, "G1"), "Region"); eq(wb.sheet(0).pivots.length, 1);
});
console.log(`\npivot: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

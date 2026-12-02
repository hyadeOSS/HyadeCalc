// node test/sortfilter.test.js — sorting and AutoFilter on the model
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const make = rows => { const cells = {}; rows.forEach((row, r) => row.forEach((v, c) => { if (v !== null && v !== undefined) cells[M.formatRef(r, c)] = typeof v === "object" ? v : { v }; })); return M.Workbook.fromJSON({ sheets: [{ name: "S", cells }] }, E.Engine); };
const col = (wb, c, n) => Array.from({ length: n }, (_, r) => { const x = wb.sheet(0).get(r, c); return x ? (x.v && x.v.err ? x.v.err : x.v) : null; });
const data = () => make([["Name", "Qty"], ["pear", 3], ["Apple", 10], ["fig", 3], [null, 7], ["Banana", 1]]);

test("compare: numbers < text < booleans < errors, blanks always last", () => {
  const sort = (arr, desc) => arr.slice().sort((a, b) => M.compareValues(a, b, desc));
  const vals = [null, "b", 2, true, { err: "#N/A" }, "A", 1];
  eq(sort(vals), [1, 2, "A", "b", true, { err: "#N/A" }, null]);
  eq(sort(vals, true), [{ err: "#N/A" }, true, "b", "A", 2, 1, null]);
});
test("sort ascending by text, header kept, blank last", () => { const wb = data(); assert.ok(wb.sortRange(0, { r1: 0, c1: 0, r2: 5, c2: 1 }, [{ c: 0 }], true).ok); eq(col(wb, 0, 6), ["Name", "Apple", "Banana", "fig", "pear", null]); eq(col(wb, 1, 6), ["Qty", 10, 1, 3, 3, 7]); });
test("the whole row moves; sort is stable; descending by a number", () => { const wb = data(); wb.sortRange(0, { r1: 0, c1: 0, r2: 5, c2: 1 }, [{ c: 1, desc: true }], true); eq(col(wb, 1, 6), ["Qty", 10, 7, 3, 3, 1]); eq(col(wb, 0, 6), ["Name", "Apple", null, "pear", "fig", "Banana"]); });
test("two keys: Qty then Name", () => { const wb = data(); wb.sortRange(0, { r1: 0, c1: 0, r2: 5, c2: 1 }, [{ c: 1 }, { c: 0 }], true); eq(col(wb, 0, 6), ["Name", "Banana", "fig", "pear", null, "Apple"]); });
test("undo and redo of a sort", () => { const wb = data(), before = JSON.stringify(wb.toJSON()); wb.sortRange(0, { r1: 0, c1: 0, r2: 5, c2: 1 }, [{ c: 0 }], true); const after = JSON.stringify(wb.toJSON()); wb.undo(); eq(JSON.stringify(wb.toJSON()), before); wb.redo(); eq(JSON.stringify(wb.toJSON()), after); });
test("formulas in a row follow it (relative references to the same row stay right)", () => {
  const wb = make([["n", "double"], [3, { f: "A2*2" }], [1, { f: "A3*2" }], [2, { f: "A4*2" }]]);
  wb.sortRange(0, { r1: 0, c1: 0, r2: 3, c2: 1 }, [{ c: 0 }], true); eq(col(wb, 0, 4), ["n", 1, 2, 3]); eq(col(wb, 1, 4), ["double", 2, 4, 6]); eq(wb.sheet(0).get(1, 1).f, "A2*2");
});
test("merged cells and one-row blocks are refused", () => {
  const wb = data(); wb.sheet(0).merges.push({ r1: 1, c1: 0, r2: 2, c2: 0 }); eq(wb.sortRange(0, { r1: 0, c1: 0, r2: 5, c2: 1 }, [{ c: 0 }], true).error, "merged");
  eq(data().sortRange(0, { r1: 0, c1: 0, r2: 1, c2: 1 }, [{ c: 0 }], true).error, "nothing"); eq(data().sortRange(0, { r1: 0, c1: 0, r2: 5, c2: 1 }, [], true).error, "keys");
});
test("region around a cell", () => { const wb = data(); eq(M.regionAround(wb.sheet(0), 3, 1), { r1: 0, c1: 0, r2: 5, c2: 1 }); eq(M.regionAround(wb.sheet(0), 20, 20), { r1: 20, c1: 20, r2: 20, c2: 20 }); });
test("filter: values listed with counts, rows hidden, undo, saved with the file", () => {
  const wb = data(); eq(wb.filterValues(0, 1), []);
  wb.setFilter(0, { r1: 0, c1: 0, r2: 5, c2: 1, cols: {} }); eq(wb.filterValues(0, 1), [{ key: "1", count: 1 }, { key: "3", count: 2 }, { key: "7", count: 1 }, { key: "10", count: 1 }]);
  wb.setFilter(0, { r1: 0, c1: 0, r2: 5, c2: 1, cols: { 1: { show: ["3", "10"] } } });
  eq([...wb.sheet(0).rows.fil].sort(), [4, 5]); eq(wb.sheet(0).rows.size(4), 0); eq(wb.sheet(0).rows.size(1), 20);
  const back = M.Workbook.fromJSON(wb.toJSON(), E.Engine); eq([...back.sheet(0).rows.fil].sort(), [4, 5]);
  wb.undo(); eq(wb.sheet(0).rows.fil.size, 0); eq(wb.sheet(0).filter.cols, {}); wb.undo(); eq(wb.sheet(0).filter, null); wb.redo(); wb.redo(); eq(wb.sheet(0).rows.fil.size, 2);
});
test("blanks can be filtered by the empty key", () => { const wb = data(); wb.setFilter(0, { r1: 0, c1: 0, r2: 5, c2: 1, cols: { 0: { show: [""] } } }); eq([...wb.sheet(0).rows.fil].sort(), [1, 2, 3, 5]); });
test("two columns filtered together (AND)", () => { const wb = data(); wb.setFilter(0, { r1: 0, c1: 0, r2: 5, c2: 1, cols: { 0: { show: ["pear", "fig", "Apple"] }, 1: { show: ["3"] } } }); eq([...wb.sheet(0).rows.fil].sort(), [2, 4, 5]); });
test("inserting a row above the block moves the filter and keeps rows hidden", () => {
  const wb = data(); wb.setFilter(0, { r1: 0, c1: 0, r2: 5, c2: 1, cols: { 1: { show: ["3"] } } }); wb.structure(0, "rows", "insert", 0, 2);
  eq([wb.sheet(0).filter.r1, wb.sheet(0).filter.r2], [2, 7]); eq([...wb.sheet(0).rows.fil].sort(), [4, 6, 7]); wb.undo(); eq(wb.sheet(0).filter.r1, 0); eq([...wb.sheet(0).rows.fil].sort(), [2, 4, 5]);
});
test("sorting 100,000 rows", () => {
  const cells = {}; for (let r = 0; r < 100000; r++) { cells[M.formatRef(r, 0)] = { v: (r * 7919) % 100003 }; cells[M.formatRef(r, 1)] = { v: "x" + r }; }
  const wb = M.Workbook.fromJSON({ sheets: [{ name: "S", cells }] }, E.Engine), t = Date.now(); const res = wb.sortRange(0, { r1: 0, c1: 0, r2: 99999, c2: 1 }, [{ c: 0 }], false); const dt = Date.now() - t;
  console.log("      100,000 rows x 2:", dt, "ms"); assert.ok(res.ok && dt < 4000); const a = col(wb, 0, 100000); for (let i = 1; i < a.length; i += 997) assert.ok(a[i - 1] <= a[i]);
});
console.log(`\nsortfilter: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

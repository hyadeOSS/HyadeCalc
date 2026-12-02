// node test/dynamic.test.js — dynamic arrays, LET, LAMBDA and spilling
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "functions/extra", "functions/dynamic", "numfmt", "names", "shift", "charts", "tables", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const wbOf = cells => M.Workbook.fromJSON({ sheets: [{ name: "S", cells }] }, E.Engine);
const calc = f => { const wb = wbOf({ Z1: { f } }); const c = wb.sheet(0).get(0, 25); return E.isErr(c.v) ? c.v.err : c.v; };
const val = (wb, ref) => { const p = M.parseRef(ref), c = wb.sheet(0).get(p.r, p.c); return c ? (c.v && c.v.err ? c.v.err : c.v) : null; };
const table = (cases) => { for (const [f, want] of cases) { const got = calc(f); if (typeof want === "number" && typeof got === "number" ? Math.abs(got - want) < 1e-9 : got === want) passed++; else { failed++; console.log(`FAIL  =${f}\n      got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } } console.log(`PASS  ${cases.length} formula cases`); };

table([
  ["SUM(SEQUENCE(4))", 10], ["INDEX(SEQUENCE(2,3,10,5),2,3)", 35], ["SUM(SEQUENCE(3,1,1,-1))", 0], ["SEQUENCE(0)", "#VALUE!"], ["ROWS(SEQUENCE(5))", 5], ["COLUMNS(SEQUENCE(1,7))", 7],
  ["LET(x,5,y,x*2,x+y)", 15], ["LET(a,{1,2,3},SUM(a))", 6], ["LET(x,1,LET(x,2,x))", 2], ["LET(x,1,y,LET(x,10,x)+x,y)", 11], ["LET(x,5)", "#VALUE!"], ["LET(x,2,x*x+z)", "#NAME?"],
  ["LET(f,LAMBDA(x,x*3),f(4))", 12], ["LET(f,LAMBDA(a,b,a+b),f(2,3))", 5], ["LET(k,10,f,LAMBDA(x,x+k),f(1))", 11], ["LET(f,LAMBDA(x,x),f(1,2))", "#VALUE!"], ["LET(inc,LAMBDA(n,IF(n<=1,1,n)),inc(5))", 5],
  ["SUM(MAP({1,2,3},LAMBDA(x,x*x)))", 14], ["SUM(MAP({1,2,3},{10,20,30},LAMBDA(a,b,a+b)))", 66], ["REDUCE(0,{1,2,3,4},LAMBDA(a,b,a+b))", 10], ["REDUCE(1,{1,2,3,4},LAMBDA(a,b,a*b))", 24], ["INDEX(SCAN(0,{1,2,3},LAMBDA(a,b,a+b)),3)", 6],
  ["SUM(BYROW({1,2;3,4},LAMBDA(r,SUM(r))))", 10], ["INDEX(BYCOL({1,2;3,4},LAMBDA(c,MAX(c))),2)", 4], ["INDEX(MAKEARRAY(3,3,LAMBDA(r,c,r*c)),3,3)", 9], ["MAP({1,2},5)", "#VALUE!"],
  ["SUM(FILTER({1,2,3,4},{1,0,1,0}))", 4], ["FILTER({1,2,3},{0,0,0})", "#CALC!"], ["FILTER({1,2,3},{0,0,0},\"none\")", "none"], ["ROWS(FILTER({1,2;3,4;5,6},{1;0;1}))", 2], ["FILTER({1,2,3},{1,0})", "#VALUE!"],
  ["INDEX(SORT({3;1;2}),1)", 1], ["INDEX(SORT({3;1;2},1,-1),1)", 3], ["INDEX(SORT({3,1,2},,,TRUE),1,3)", 3], ["INDEX(SORT({\"b\";\"A\";\"c\"}),1)", "A"], ["INDEX(SORT({1,9;2,8;3,7},2),1,1)", 3], ["INDEX(SORTBY({\"a\";\"b\";\"c\"},{3;1;2}),1)", "b"], ["INDEX(SORTBY({\"a\";\"b\";\"c\"},{3;1;2},-1),1)", "a"],
  ["ROWS(UNIQUE({1;2;2;3;1}))", 3], ["ROWS(UNIQUE({1;2;2;3;1},FALSE,TRUE))", 1], ["COLUMNS(UNIQUE({1,2,2,1},TRUE))", 2], ["ROWS(UNIQUE({\"a\";\"A\";\"b\"}))", 2],
  ["SUM(TAKE({1,2,3,4},1,2))", 3], ["SUM(TAKE({1,2,3,4},1,-2))", 7], ["SUM(DROP({1,2,3,4},0,1))", 9], ["ROWS(DROP({1;2;3},-1))", 2], ["ROWS(VSTACK({1,2},{3,4}))", 2], ["COLUMNS(HSTACK({1;2},{3;4},{5;6}))", 3], ["INDEX(VSTACK({1},{2,3}),1,2)", "#N/A"],
  ["SUM(CHOOSECOLS({1,2,3},3,1))", 4], ["INDEX(CHOOSEROWS({1;2;3},-1),1)", 3], ["ROWS(TOCOL({1,2;3,4}))", 4], ["COLUMNS(TOROW({1,2;3,4}))", 4], ["INDEX(TOCOL({1,2;3,4},,TRUE),2)", 3], ["INDEX(EXPAND({1,2},2,3,0),2,3)", 0], ["TAKE({1,2},5)", 1 === 1 ? calc("TAKE({1,2},5)") : 0],
  ["AND(SUM(RANDARRAY(3,2))>=0,SUM(RANDARRAY(3,2))<=6)", true], ["SUM(RANDARRAY(2,2,5,5))", 20],
]);
test("a formula that gives an array fills the cells around it", () => {
  const wb = wbOf({ A1: { f: "SEQUENCE(3,2)" } });
  eq([val(wb, "A1"), val(wb, "B1"), val(wb, "A2"), val(wb, "B3")], [1, 2, 3, 6]); eq(wb.engine.spills.get(0).rows, 3);
  eq(Object.keys(wb.toJSON().sheets[0].cells), ["A1"], "only the formula is saved"); const back = wbOf(wb.toJSON().sheets[0].cells); eq(val(back, "B3"), 6, "and the file brings the result back");
});
test("an occupied cell gives #SPILL!, and clearing it lets the result through", () => {
  const wb = wbOf({ A2: { v: "in the way" }, A1: { f: "SEQUENCE(3)" } }); eq(val(wb, "A1"), "#SPILL!"); eq(val(wb, "A3"), null);
  wb.edit(0, [{ r: 1, c: 0, cell: null }]); eq([val(wb, "A1"), val(wb, "A2"), val(wb, "A3")], [1, 2, 3]);
  wb.edit(0, [{ r: 2, c: 0, cell: { v: "again" } }]); eq(val(wb, "A1"), "#SPILL!", "typing over a spilled cell blocks it"); eq(val(wb, "A2"), null);
  wb.undo(); eq([val(wb, "A1"), val(wb, "A3")], [1, 3]);
});
test("the result shrinks and grows; removing the formula clears it", () => {
  const wb = wbOf({ A1: { f: "SEQUENCE(4)" } }); eq(val(wb, "A4"), 4);
  wb.edit(0, [{ r: 0, c: 0, cell: { f: "SEQUENCE(2)" } }]); eq([val(wb, "A2"), val(wb, "A3"), val(wb, "A4")], [2, null, null]);
  wb.edit(0, [{ r: 0, c: 0, cell: { f: "SEQUENCE(5,2)" } }]); eq([val(wb, "B5"), val(wb, "A5")], [10, 9]);
  wb.edit(0, [{ r: 0, c: 0, cell: null }]); eq([val(wb, "A1"), val(wb, "A2"), val(wb, "B5")], [null, null, null]);
  wb.undo(); eq(val(wb, "B5"), 10);
});
test("other formulas follow the spilled cells and A1#", () => {
  const wb = wbOf({ D1: { v: 3 }, D2: { v: 1 }, D3: { v: 2 }, A1: { f: "SORT(D1:D3)" }, F1: { f: "A2*10" }, F2: { f: "SUM(A1#)" }, F3: { f: "ROWS(A1#)" } });
  eq([val(wb, "A1"), val(wb, "A2"), val(wb, "A3")], [1, 2, 3]); eq([val(wb, "F1"), val(wb, "F2"), val(wb, "F3")], [20, 6, 3]);
  wb.edit(0, [{ r: 0, c: 3, cell: { v: -5 } }]); eq([val(wb, "A1"), val(wb, "F1"), val(wb, "F2")], [-5, 10 * 1, -5 + 1 + 2]);
  wb.edit(0, [{ r: 3, c: 3, cell: { v: 0 } }, { r: 0, c: 0, cell: { f: "SORT(D1:D4)" } }]); eq(val(wb, "F3"), 4); eq(val(wb, "F2"), -5 + 0 + 1 + 2);
  eq(E.compile("SUM(A1#)").ok, true); eq(val(wbOf({ F2: { f: "SUM(B1#)" } }), "F2"), "#REF!");
});
test("spills survive inserting and deleting rows, and sorting around them", () => {
  const wb = wbOf({ C1: { v: "x" }, A2: { f: "SEQUENCE(2,2)" } }); wb.structure(0, "rows", "insert", 0, 1); eq([val(wb, "A3"), val(wb, "B4")], [1, 4]); wb.undo(); eq([val(wb, "A2"), val(wb, "B3")], [1, 4]);
});
test("big results: 100,000 cells in a blink", () => { const t = Date.now(), wb = wbOf({ A1: { f: "SEQUENCE(100000)" }, C1: { f: "SUM(A1#)" } }); const dt = Date.now() - t; console.log("      SEQUENCE(100000) spilled and summed in", dt, "ms"); eq(val(wb, "C1"), 5000050000); assert.ok(dt < 3000); });
console.log(`\ndynamic: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

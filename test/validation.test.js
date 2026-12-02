// node test/validation.test.js — data validation rules on the model and the engine
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "graph"]) require(`../engine/${f}.js`);
const V = require("../ide/validation.js"), E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const wb0 = () => M.Workbook.fromJSON({ sheets: [{ name: "S", cells: { A1: { v: 10 }, A2: { v: 20 }, B1: { v: "x" }, B2: { v: "y" } } }] }, E.Engine);
const ctxOf = (wb, r = 0, c = 3, over) => ({ listValues: rule => rule.list || ["x", "y"], evalFormula: text => wb.engine.evalWith(text, 0, r, c, over), number: v => { const n = Number(v); return Number.isFinite(n) ? n : null; } });
const R = (type, extra) => V.clean({ range: { r1: 0, c1: 3, r2: 9, c2: 3 }, type, ...extra }, M.MAX_ROWS, M.MAX_COLS);
const ok = (rule, v, wb) => V.check(rule, v, ctxOf(wb || wb0())).ok;

test("clean drops nonsense and keeps good rules", () => {
  eq(V.clean({ type: "nope", range: { r1: 0, c1: 0, r2: 0, c2: 0 } }, 100, 100), null); eq(V.clean({ type: "list", range: { r1: 0, c1: 0, r2: 0, c2: 0 } }, 100, 100), null);
  eq(V.clean({ type: "whole", op: "between", v1: 1, range: { r1: 0, c1: 0, r2: 0, c2: 0 } }, 100, 100), null, "between needs two bounds");
  const r = R("whole", { op: "between", v1: 1, v2: 10, alert: { style: "weird", title: "t", msg: "m" } }); eq(r.alert.style, "stop"); eq(r.blank, true); eq(r.dropdown, true);
});
test("list", () => { const r = R("list", { list: ["Red", "Green"] }); assert.ok(ok(r, "red") && ok(r, " Green ") && !ok(r, "Blue")); assert.ok(ok(r, "") && ok(r, null)); assert.ok(!ok(R("list", { list: ["a"], blank: false }), "")); });
test("whole numbers", () => { const r = R("whole", { op: "between", v1: 1, v2: 10 }); assert.ok(ok(r, 5) && ok(r, 1) && ok(r, 10) && !ok(r, 11) && !ok(r, 2.5) && !ok(r, "5") && !ok(r, "abc")); });
test("decimals and every operator", () => {
  const t = (op, v1, v2, good, bad) => { const r = R("decimal", { op, v1, v2 }); assert.ok(ok(r, good), op + " accepts " + good); assert.ok(!ok(r, bad), op + " rejects " + bad); };
  t("between", 0, 1, 0.5, 1.5); t("notBetween", 0, 1, 2, 0.5); t("equal", 3, undefined, 3, 4); t("notEqual", 3, undefined, 4, 3); t("gt", 3, undefined, 3.1, 3); t("lt", 3, undefined, 2.9, 3); t("gte", 3, undefined, 3, 2.9); t("lte", 3, undefined, 3, 3.1);
});
test("dates are serial numbers", () => { const r = R("date", { op: "gte", v1: 45000 }); assert.ok(ok(r, 45001) && !ok(r, 44999) && !ok(r, "text")); });
test("text length", () => { const r = R("textLength", { op: "lte", v1: 5 }); assert.ok(ok(r, "hello") && !ok(r, "hello!") && ok(r, 12345)); });
test("bounds can be formulas that read the sheet", () => { const wb = wb0(), r = R("whole", { op: "lte", v1: "=A1" }); assert.ok(ok(r, 10, wb) && !ok(r, 11, wb)); });
test("custom formula sees the new value in its own cell", () => {
  const wb = wb0(), r = V.clean({ range: { r1: 0, c1: 3, r2: 9, c2: 3 }, type: "custom", v1: "=AND(D1>5,D1<A1)" }, M.MAX_ROWS, M.MAX_COLS);
  assert.ok(V.check(r, 7, ctxOf(wb, 0, 3, 7)).ok); assert.ok(!V.check(r, 12, ctxOf(wb, 0, 3, 12)).ok); assert.ok(!V.check(r, 3, ctxOf(wb, 0, 3, 3)).ok);
  const r2 = V.clean({ range: { r1: 0, c1: 3, r2: 9, c2: 3 }, type: "custom", v1: "=COUNTIF($D$1:$D$9,D1)=0" }, M.MAX_ROWS, M.MAX_COLS); assert.ok(V.check(r2, 7, ctxOf(wb, 0, 3, 7)).ok);
});
test("the workbook keeps rules: set, undo/redo, save, structure changes", () => {
  const wb = wb0(), rule = R("list", { list: ["a", "b"], alert: { style: "warning", title: "Hey", msg: "Pick one" }, input: { title: "T", msg: "M" } });
  assert.ok(wb.setValidations(0, [rule])); eq(wb.sheet(0).validations.length, 1); eq(wb.setValidations(0, [rule]), false, "same list: nothing to do");
  wb.undo(); eq(wb.sheet(0).validations, []); wb.redo(); eq(wb.sheet(0).validations[0].alert.style, "warning");
  const back = M.Workbook.fromJSON(wb.toJSON(), E.Engine); eq(back.sheet(0).validations, wb.sheet(0).validations);
  wb.structure(0, "rows", "insert", 0, 2); eq(wb.sheet(0).validations[0].range, { r1: 2, c1: 3, r2: 11, c2: 3 }); wb.undo(); eq(wb.sheet(0).validations[0].range.r1, 0);
  wb.structure(0, "cols", "delete", 3, 1); eq(wb.sheet(0).validations.length, 0, "a rule on a deleted column is gone"); wb.undo(); eq(wb.sheet(0).validations.length, 1);
});
test("ruleAt finds the first rule covering a cell", () => { const a = R("list", { list: ["a"] }), b = V.clean({ range: { r1: 0, c1: 0, r2: 99, c2: 9 }, type: "whole", op: "gt", v1: 0 }, 1e6, 1e4); eq(V.ruleAt([a, b], 2, 3), a); eq(V.ruleAt([a, b], 2, 5), b); eq(V.ruleAt([a, b], 200, 5), null); });
console.log(`\nvalidation: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

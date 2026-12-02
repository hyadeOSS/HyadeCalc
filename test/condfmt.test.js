// node test/condfmt.test.js — conditional formatting rules
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "graph"]) require(`../engine/${f}.js`);
const CF = require("../engine/condfmt.js"), E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const RED = { fl: "#ffc7ce", c: "#9c0006" };
const sheetOf = rows => { const cells = {}; rows.forEach((row, r) => row.forEach((v, c) => { if (v !== null) cells[M.formatRef(r, c)] = typeof v === "object" && v.f ? v : { v }; })); return M.Workbook.fromJSON({ sheets: [{ name: "S", cells }] }, E.Engine); };
const resolverFor = (wb, rules) => {
  const sh = wb.sheet(0), clean = rules.map((r, i) => CF.clean({ id: "r" + i, ranges: [{ r1: 0, c1: 0, r2: 99, c2: 9 }], ...r }, M.MAX_ROWS, M.MAX_COLS));
  clean.forEach((c, i) => assert.ok(c, "rule " + i + " valid"));
  return CF.makeResolver(clean, { eachValue: (g, fn) => { for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { const x = sh.get(r, c); fn(x ? x.v : null, r, c); } }, evalFormula: (t, r, c) => wb.engine.evalWith(t, 0, r, c, E.NO_OVERRIDE), shift: (t, dr, dc) => E.shiftFormula(t, dr, dc) });
};
const at = (res, wb, ref) => { const p = M.parseRef(ref), x = wb.sheet(0).get(p.r, p.c); return res(p.r, p.c, x ? x.v : null); };
const col = [[5], [15], [25], [35], ["text"], [null], [15]];

test("cell value rules: every operator", () => {
  const wb = sheetOf(col), r = op => resolverFor(wb, [{ type: "cell", op: op.op, v1: op.v1, v2: op.v2, style: RED }]);
  const hit = (op, ref) => !!at(r(op), wb, ref);
  assert.ok(hit({ op: "gt", v1: 20 }, "A3") && !hit({ op: "gt", v1: 20 }, "A2") && hit({ op: "gt", v1: 20 }, "A5") && !hit({ op: "gt", v1: 20 }, "A6"), "gt: text counts as bigger than numbers (as in Excel); blanks don't match");
  assert.ok(hit({ op: "between", v1: 10, v2: 30 }, "A2") && !hit({ op: "between", v1: 10, v2: 30 }, "A4")); assert.ok(hit({ op: "notBetween", v1: 10, v2: 30 }, "A4"));
  assert.ok(hit({ op: "equal", v1: 15 }, "A7") && hit({ op: "notEqual", v1: 15 }, "A1") && hit({ op: "lte", v1: 5 }, "A1") && hit({ op: "gte", v1: 35 }, "A4") && hit({ op: "lt", v1: 6 }, "A1"));
  assert.ok(hit({ op: "equal", v1: "TEXT" }, "A5"), "text equal ignores case");
  eq(at(r({ op: "gt", v1: 20 }), wb, "A3"), { style: RED });
});
test("a rule can compare with a formula", () => { const wb = sheetOf([[5, 10], [15, 10]]); const res = resolverFor(wb, [{ type: "cell", op: "gt", v1: "=$B$1", style: RED }]); assert.ok(!at(res, wb, "A1") && at(res, wb, "A2")); });
test("text rules", () => {
  const wb = sheetOf([["Apple pie"], ["banana"], [null], [12]]), r = op => resolverFor(wb, [{ type: "text", op, text: "AN", style: RED }]);
  assert.ok(!at(r("contains"), wb, "A1") && at(r("contains"), wb, "A2") && !at(r("contains"), wb, "A4"));
  assert.ok(at(r("notContains"), wb, "A1") && at(r("notContains"), wb, "A3")); assert.ok(at(resolverFor(wb, [{ type: "text", op: "begins", text: "apple", style: RED }]), wb, "A1") && at(resolverFor(wb, [{ type: "text", op: "ends", text: "pie", style: RED }]), wb, "A1"));
});
test("blank / error rules", () => { const wb = sheetOf([[1], [null], [{ f: "1/0" }]]); const b = resolverFor(wb, [{ type: "blank", style: RED }]), e = resolverFor(wb, [{ type: "error", style: RED }]); assert.ok(!at(b, wb, "A1") && at(b, wb, "A2") && at(e, wb, "A3") && !at(e, wb, "A1")); });
test("top and bottom N, and percent", () => {
  const wb = sheetOf([[1], [9], [5], [7], [3], [9]]), top = resolverFor(wb, [{ type: "top", n: 2, style: RED }]), bot = resolverFor(wb, [{ type: "bottom", n: 1, style: RED }]), pct = resolverFor(wb, [{ type: "top", n: 50, percent: true, style: RED }]);
  assert.ok(at(top, wb, "A2") && at(top, wb, "A6") && !at(top, wb, "A3")); assert.ok(at(bot, wb, "A1") && !at(bot, wb, "A5")); assert.ok(at(pct, wb, "A4") && at(pct, wb, "A2") && !at(pct, wb, "A5"));
});
test("above / below average", () => { const wb = sheetOf([[1], [2], [9]]); assert.ok(at(resolverFor(wb, [{ type: "average", op: "above", style: RED }]), wb, "A3") && !at(resolverFor(wb, [{ type: "average", op: "above", style: RED }]), wb, "A1") && at(resolverFor(wb, [{ type: "average", op: "below", style: RED }]), wb, "A1")); });
test("duplicates and unique values (text without case)", () => { const wb = sheetOf([["a"], ["A"], ["b"], [3], [3], [null], [null]]); const d = resolverFor(wb, [{ type: "duplicate", style: RED }]), u = resolverFor(wb, [{ type: "unique", style: RED }]); assert.ok(at(d, wb, "A1") && at(d, wb, "A2") && at(d, wb, "A4") && !at(d, wb, "A3") && !at(d, wb, "A6") && at(u, wb, "A3") && !at(u, wb, "A1")); });
test("formula rules are relative to the first cell of the range", () => { const wb = sheetOf([[1, 5], [9, 5], [2, 5]]); const res = resolverFor(wb, [{ type: "formula", f: "=$A1>$B1", style: RED, ranges: [{ r1: 0, c1: 0, r2: 2, c2: 1 }] }]); assert.ok(!at(res, wb, "A1") && at(res, wb, "A2") && at(res, wb, "B2") && !at(res, wb, "B3")); });
test("colour scale: 2 and 3 colours, outside values are clamped, text ignored", () => {
  const wb = sheetOf([[0], [50], [100], ["x"]]), two = resolverFor(wb, [{ type: "scale", points: [{ type: "min", color: "#000000" }, { type: "max", color: "#ffffff" }] }]);
  eq(at(two, wb, "A1").fill, "#000000"); eq(at(two, wb, "A3").fill, "#ffffff"); eq(at(two, wb, "A2").fill, "#808080"); eq(at(two, wb, "A4"), null);
  const three = resolverFor(wb, [{ type: "scale", points: [{ type: "min", color: "#ff0000" }, { type: "percentile", val: 50, color: "#ffff00" }, { type: "max", color: "#00ff00" }] }]);
  eq(at(three, wb, "A1").fill, "#ff0000"); eq(at(three, wb, "A2").fill, "#ffff00"); eq(at(three, wb, "A3").fill, "#00ff00");
  const fixed = resolverFor(wb, [{ type: "scale", points: [{ type: "num", val: 25, color: "#000000" }, { type: "num", val: 75, color: "#ffffff" }] }]); eq(at(fixed, wb, "A1").fill, "#000000"); eq(at(fixed, wb, "A2").fill, "#808080");
});
test("data bars grow with the value", () => { const wb = sheetOf([[0], [50], [100]]), res = resolverFor(wb, [{ type: "bar", color: "#4c8dff" }]); const a = at(res, wb, "A1").bar.frac, b = at(res, wb, "A2").bar.frac, c = at(res, wb, "A3").bar.frac; assert.ok(a < b && b < c && a >= 0.1 && c <= 0.9); eq(at(res, wb, "A3").bar.color, "#4c8dff"); });
test("icon sets: thresholds and reverse", () => {
  const wb = sheetOf([[1], [50], [99]]), res = resolverFor(wb, [{ type: "icons", set: "3arrows" }]);
  eq([1, 2, 3].map(i => at(res, wb, "A" + i).icon.index), [0, 1, 2]); eq(at(res, wb, "A1").icon.count, 3);
  const rev = resolverFor(wb, [{ type: "icons", set: "3arrows", reverse: true, hideValue: true }]); eq([1, 2, 3].map(i => at(rev, wb, "A" + i).icon.index), [2, 1, 0]); assert.ok(at(rev, wb, "A1").hideValue);
  const num = resolverFor(wb, [{ type: "icons", set: "4traffic", points: [{ type: "num", val: 10 }, { type: "num", val: 60 }, { type: "num", val: 90 }] }]); eq([1, 2, 3].map(i => at(num, wb, "A" + i).icon.index), [0, 1, 3]);
});
test("priority: earlier rules win per property; stop ends the list", () => {
  const wb = sheetOf([[10]]);
  const res = resolverFor(wb, [{ type: "cell", op: "gt", v1: 5, style: { fl: "#111111" } }, { type: "cell", op: "gt", v1: 1, style: { fl: "#222222", b: true } }]);
  eq(at(res, wb, "A1").style, { fl: "#111111", b: true });
  const stopped = resolverFor(wb, [{ type: "cell", op: "gt", v1: 5, style: { fl: "#111111" }, stop: true }, { type: "cell", op: "gt", v1: 1, style: { b: true } }]); eq(at(stopped, wb, "A1").style, { fl: "#111111" });
  const mixed = resolverFor(wb, [{ type: "scale", points: [{ type: "min", color: "#000000" }, { type: "max", color: "#ffffff" }] }, { type: "cell", op: "gt", v1: 5, style: { c: "#ff0000" } }]); const m = at(mixed, wb, "A1"); eq([m.fill, m.style.c], ["#000000", "#ff0000"]);
});
test("clean rejects broken rules and tidies the rest", () => {
  eq(CF.clean({ type: "nope", ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }] }, 100, 100), null); eq(CF.clean({ type: "blank", ranges: [] }, 100, 100), null); eq(CF.clean({ type: "cell", op: "gt", ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }] }, 100, 100), null);
  eq(CF.clean({ type: "scale", points: [{ type: "min", color: "red" }, { type: "max", color: "#ffffff" }], ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }] }, 100, 100), null);
  eq(CF.clean({ type: "blank", ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], style: { fl: "#ABCDEF", c: "bad", b: true, x: 1 } }, 100, 100).style, { fl: "#abcdef", b: true });
});
test("the workbook keeps rules: undo/redo, save, structure changes", () => {
  const wb = sheetOf([[1], [2], [3]]), rule = { type: "cell", op: "gt", v1: 1, style: RED, ranges: [{ r1: 0, c1: 0, r2: 2, c2: 0 }] }; const rev = wb.dataRev;
  assert.ok(wb.setCondFormats(0, [rule])); assert.ok(wb.dataRev > rev); eq(wb.sheet(0).condFormats.length, 1); eq(wb.setCondFormats(0, wb.sheet(0).condFormats), false);
  wb.undo(); eq(wb.sheet(0).condFormats, []); wb.redo(); eq(M.Workbook.fromJSON(wb.toJSON(), E.Engine).sheet(0).condFormats, wb.sheet(0).condFormats);
  wb.structure(0, "rows", "insert", 1, 2); eq(wb.sheet(0).condFormats[0].ranges[0], { r1: 0, c1: 0, r2: 4, c2: 0 }); wb.undo(); eq(wb.sheet(0).condFormats[0].ranges[0].r2, 2);
  wb.structure(0, "cols", "delete", 0, 1); eq(wb.sheet(0).condFormats.length, 0); wb.undo(); eq(wb.sheet(0).condFormats.length, 1);
});
console.log(`\ncondfmt: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

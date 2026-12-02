// node test/sparkline.test.js — sparkline rules and drawing (on a recording context)
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "names", "shift", "charts", "tables", "graph"]) require(`../engine/${f}.js`);
const S = require("../engine/sparkline.js"), E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const rec = () => { const ops = []; const ctx = new Proxy({}, { get: (t, k) => k === "ops" ? ops : (...a) => { ops.push([k, ...a]); }, set: (t, k, v) => { ops.push(["set:" + k, v]); return true; } }); return ctx; };
const box = { x: 0, y: 0, x2: 100, y2: 30 };
const spark = (extra) => S.clean({ id: "s1", cell: { r: 0, c: 5 }, range: { r1: 0, c1: 0, r2: 0, c2: 4 }, kind: "line", ...extra }, 1e6, 1e4);

test("clean fixes colours and rejects broken sparklines", () => {
  eq(spark({ color: "red" }).color, "#4c8dff"); eq(spark({ color: "#ABCDEF" }).color, "#abcdef"); eq(S.clean({ kind: "pie", cell: { r: 0, c: 0 }, range: { r1: 0, c1: 0, r2: 1, c2: 1 } }, 100, 100), null); eq(S.clean({ kind: "line", cell: { r: 0, c: 0 }, range: { r1: 3, c1: 0, r2: 1, c2: 1 } }, 100, 100), null);
});
test("series: a row or a column in reading order; text is a gap", () => {
  const data = { "0:0": 1, "0:1": "x", "0:2": 3, "1:0": 4 }, at = (r, c) => data[r + ":" + c];
  eq(S.series(spark(), at), [1, null, 3, null, null]); eq(S.series(spark({ range: { r1: 0, c1: 0, r2: 1, c2: 0 } }), at), [1, 4]);
});
test("a line goes through every point; gaps lift the pen", () => {
  const ctx = rec(); assert.ok(S.draw(ctx, spark(), [1, 3, null, 2, 5], box, {})); const moves = ctx.ops.filter(o => o[0] === "moveTo"), lines = ctx.ops.filter(o => o[0] === "lineTo");
  eq(moves.length, 2); eq(lines.length, 2); assert.ok(ctx.ops.some(o => o[0] === "stroke")); const ys = [...moves, ...lines].map(o => o[2]); assert.ok(Math.max(...ys) <= 27 && Math.min(...ys) >= 3, "inside the cell");
});
test("the highest point is the highest on screen", () => { const ctx = rec(); S.draw(ctx, spark(), [1, 9, 4], box, {}); const pts = [...ctx.ops.filter(o => o[0] === "moveTo"), ...ctx.ops.filter(o => o[0] === "lineTo")].map(o => o[2]); eq(pts.indexOf(Math.min(...pts)), 1); });
test("columns: one bar per value, negatives go the other way in the other colour", () => {
  const ctx = rec(), s = spark({ kind: "column", color: "#111111", negColor: "#222222" }); S.draw(ctx, s, [2, -2, 4], box, {});
  const rects = ctx.ops.filter(o => o[0] === "fillRect"); eq(rects.length, 3); const fills = ctx.ops.filter(o => o[0] === "set:fillStyle").map(o => o[1]); eq(fills, ["#111111", "#222222", "#111111"]);
  assert.ok(rects[1][2] > rects[0][2] - 0.0001, "the negative bar starts at the zero line (below the positive bar's top)"); assert.ok(rects[2][4] > rects[0][4], "a bigger value is a taller bar");
});
test("win/loss: equal bars above and below the middle", () => { const ctx = rec(); S.draw(ctx, spark({ kind: "winloss" }), [5, -3, 0, 9], box, {}); const r = ctx.ops.filter(o => o[0] === "fillRect"); eq(r.length, 4); eq(r[0][4], r[3][4]); assert.ok(r[0][2] < r[1][2]); });
test("nothing to draw, or no room", () => { eq(S.draw(rec(), spark(), [null, null], box, {}), false); eq(S.draw(rec(), spark(), [1, 2], { x: 0, y: 0, x2: 8, y2: 30 }, {}), false); });
test("flat data and a single point still draw", () => { assert.ok(S.draw(rec(), spark(), [5, 5, 5], box, {})); assert.ok(S.draw(rec(), spark({ kind: "column" }), [5], box, {})); const ctx = rec(); S.draw(ctx, spark(), [7], box, {}); assert.ok(ctx.ops.some(o => o[0] === "arc"), "one point is a dot"); });
test("markers mark the extremes", () => { const ctx = rec(); S.draw(ctx, spark({ markers: true }), [3, 1, 8, 4], box, {}); eq(ctx.ops.filter(o => o[0] === "arc").length, 4); });
test("the workbook keeps sparklines: undo/redo, save, structure changes", () => {
  const wb = M.Workbook.fromJSON({ sheets: [{ name: "S", cells: { A1: { v: 1 }, B1: { v: 2 }, C1: { v: 3 } } }] }, E.Engine);
  const list = [{ cell: { r: 0, c: 5 }, range: { r1: 0, c1: 0, r2: 0, c2: 2 }, kind: "column" }];
  assert.ok(wb.setSparklines(0, list)); eq(wb.sheet(0).sparklines.length, 1); eq(wb.setSparklines(0, wb.sheet(0).sparklines), false);
  wb.undo(); eq(wb.sheet(0).sparklines, []); wb.redo(); eq(M.Workbook.fromJSON(wb.toJSON(), E.Engine).sheet(0).sparklines, wb.sheet(0).sparklines);
  wb.structure(0, "rows", "insert", 0, 2); eq([wb.sheet(0).sparklines[0].cell.r, wb.sheet(0).sparklines[0].range.r1], [2, 2]); wb.undo(); eq(wb.sheet(0).sparklines[0].cell.r, 0);
  wb.structure(0, "cols", "delete", 0, 3); eq(wb.sheet(0).sparklines.length, 0, "its data is gone, so is it"); wb.undo(); eq(wb.sheet(0).sparklines.length, 1);
});
console.log(`\nsparkline: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

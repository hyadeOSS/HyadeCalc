// Unit tests for the chart data and axes: node test/charts.test.js
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/datetime", "numfmt", "charts"]) require(`../engine/${f}.js`);
const C = globalThis.HyadeCalcEngine.charts;
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 3).join("\n      ")); process.exitCode = 1; } };
const table = [["", "Q1", "Q2"], ["Bread", 120, 135], ["Milk", 80, "95"], ["Rent", 900, null]];

test("series are columns: names from the first row, categories from the first column", () => {
  const d = C.buildData({ kind: "column" }, table);
  assert.deepStrictEqual(d.categories, ["Bread", "Milk", "Rent"]); assert.deepStrictEqual(d.series.map(s => s.name), ["Q1", "Q2"]);
  assert.deepStrictEqual(d.series[0].values, [120, 80, 900]); assert.deepStrictEqual(d.series[1].values, [135, 95, null], "text numbers count, empty is a gap");
});
test("series in rows, headers off, wide tables choose rows by themselves", () => {
  const d = C.buildData({ kind: "column", byRows: true }, table);
  assert.deepStrictEqual(d.series.map(s => s.name), ["Bread", "Milk", "Rent"]); assert.deepStrictEqual(d.categories, ["Q1", "Q2"]);
  const raw = C.buildData({ kind: "line", headRow: false, headCol: false }, [[1, 2], [3, 4]]);
  assert.deepStrictEqual(raw.series.map(s => s.name), ["Series 1", "Series 2"]); assert.deepStrictEqual(raw.categories, [1, 2]);
  const wide = C.buildData({ kind: "line" }, [["", "a", "b", "c", "d"], ["x", 1, 2, 3, 4]]);
  assert.strictEqual(wide.series.length, 1, "1 x 4 numbers: one series along the row");
});
test("scatter takes X from the first column", () => {
  const d = C.buildData({ kind: "scatter" }, [["x", "y"], [1, 10], [2, 20], [4, 40]]);
  assert.deepStrictEqual(d.xs, [1, 2, 4]); assert.deepStrictEqual(d.series[0].values, [10, 20, 40]);
});
test("empty and one-row data do not throw", () => {
  assert.deepStrictEqual(C.buildData({}, []).series, []); assert.strictEqual(C.buildData({ kind: "column" }, [[5]]).series.length, 1);
});
test("nice axes", () => {
  const s = C.niceScale(0, 900); assert.deepStrictEqual([s.min, s.max, s.step], [0, 1000, 200]);
  const t = C.niceScale(0.2, 0.93); assert.ok(t.min <= 0.2 && t.max >= 0.93 && t.ticks.length >= 3, JSON.stringify(t));
  const u = C.niceScale(-50, 130); assert.ok(u.min <= -50 && u.max >= 130 && u.ticks.includes(0));
  const same = C.niceScale(5, 5); assert.ok(same.min < 5 && same.max > 5);
  const zero = C.niceScale(0, 0); assert.strictEqual(zero.max, 1);
  const f = C.niceScale(0, 1); assert.deepStrictEqual(f.ticks, [0, 0.2, 0.4, 0.6, 0.8, 1], "no floating point noise: " + f.ticks);
  for (let i = 0; i < 500; i++) { const a = (Math.random() - 0.5) * 10 ** (Math.random() * 8 - 2), b = a + Math.random() * 10 ** (Math.random() * 8 - 2); const sc = C.niceScale(a, b); assert.ok(sc.min <= a + 1e-9 && sc.max >= b - 1e-9 && sc.ticks.length >= 2 && sc.ticks.length <= 12, `${a} ${b} ${JSON.stringify(sc)}`); }
});
test("value range: bars include zero, stacked sums, lines may not", () => {
  const d = C.buildData({ kind: "column" }, [["", "a", "b"], ["x", 50, 60], ["y", 70, 80]]);
  assert.strictEqual(C.valueRange({ kind: "column" }, d).min, 0); assert.ok(C.valueRange({ kind: "column", stacked: true }, d).max >= 140);
  assert.ok(C.valueRange({ kind: "line" }, d).min > 0);
});
test("tick labels are short", () => { assert.deepStrictEqual([0, 250, 12000, 3500000, 2e9, 0.25].map(C.tickLabel), ["0", "250", "12k", "3.5M", "2B", "0.25"]); });
test("hit test finds bars, points and pie slices", () => {
  const shapes = [{ k: "rect", x: 10, y: 10, w: 20, h: 50, info: "bar" }, { k: "circle", x: 100, y: 100, r: 8, info: "dot" }, { k: "arc", cx: 200, cy: 200, r0: 0, r1: 50, a0: 0, a1: Math.PI / 2, info: "slice" }];
  assert.strictEqual(C.hitTest(shapes, 15, 30), "bar"); assert.strictEqual(C.hitTest(shapes, 104, 103), "dot"); assert.strictEqual(C.hitTest(shapes, 220, 220), "slice"); assert.strictEqual(C.hitTest(shapes, 180, 180), null); assert.strictEqual(C.hitTest(shapes, 400, 400), null);
});
console.log(`\n${passed} passed`);

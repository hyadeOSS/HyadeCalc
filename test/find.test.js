// node test/find.test.js
const assert = require("assert");
const F = require("../ide/find.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const eq = assert.deepStrictEqual;
const sheet = cells => ({ cells: new Map(Object.entries(cells).map(([k, v]) => { const [r, c] = k.split(",").map(Number); return [r * 16384 + c, v]; })) });
const shown = c => c.v == null ? "" : String(c.v);
test("matcher: case, whole cell, special characters", () => {
  eq([F.matcher("app").test("Apple"), F.matcher("app", { matchCase: true }).test("Apple"), F.matcher("apple", { whole: true }).test("Apple"), F.matcher("app", { whole: true }).test("Apple")], [true, false, true, false]);
  eq(F.matcher("1.5").test("125"), false); eq(F.matcher("a+b").test("xa+by"), true); eq(F.matcher("").test("x"), false); eq(F.matcher("(").test("f(x)"), true);
  eq(F.matcher("a").replace("banana", "$&"), "b$&n$&n$&", "the replacement is taken literally");
});
test("scan: reading order, values or formulas", () => {
  const sh = sheet({ "2,1": { v: "cat" }, "0,3": { v: "concat" }, "1,0": { f: "CONCAT(A1,\"cat\")", v: "xcat" }, "0,0": { v: 5 } });
  eq(F.scan(sh, F.matcher("cat"), {}, shown), [{ r: 0, c: 3 }, { r: 1, c: 0 }, { r: 2, c: 1 }]); eq(F.scan(sh, F.matcher("concat"), { formulas: true }, shown), [{ r: 0, c: 3 }, { r: 1, c: 0 }]);
  eq(F.scan(sh, F.matcher("5"), {}, shown), [{ r: 0, c: 0 }]); eq(F.scan(sh, F.matcher(""), {}, shown), []); eq(F.scan(sh, F.matcher("cat"), {}, shown, 2).length, 2);
});
test("next: forwards and backwards, wrapping", () => { const l = [{ r: 0, c: 3 }, { r: 1, c: 0 }, { r: 2, c: 1 }]; eq(F.next(l, 0, 0, 1), l[0]); eq(F.next(l, 0, 3, 1), l[1]); eq(F.next(l, 2, 1, 1), l[0]); eq(F.next(l, 0, 3, -1), l[2]); eq(F.next(l, 2, 5, -1), l[2]); eq(F.next([], 0, 0, 1), null); });
console.log(`\nfind: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

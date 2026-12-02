// node test/print.test.js — splitting a sheet into pages
const assert = require("assert");
const L = require("../ide/print-layout.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
const base = (o) => { const page = L.withDefaults(o.page); return { area: o.area, colSize: o.colSize || (() => 88), rowSize: o.rowSize || (() => 20), paper: L.paperSize(page), margins: { t: page.margins.t * L.CM, r: page.margins.r * L.CM, b: page.margins.b * L.CM, l: page.margins.l * L.CM }, scale: page.scale, repeatRows: page.repeatRows }; };
const run = o => L.layout(base(o));
const covered = (res, area) => { const seen = new Set(); for (const p of res.pages) for (const [a, b] of p.rows) for (let r = a; r <= b; r++) for (let c = p.c1; c <= p.c2; c++) seen.add(r + ":" + c); let n = 0; for (let r = area.r1; r <= area.r2; r++) for (let c = area.c1; c <= area.c2; c++) if (seen.has(r + ":" + c)) n++; return n === (area.r2 - area.r1 + 1) * (area.c2 - area.c1 + 1); };

test("an empty area gives no pages", () => assert.strictEqual(run({ area: null }).pages.length, 0));
test("a small block fits on one A4 page", () => { const r = run({ area: { r1: 0, c1: 0, r2: 9, c2: 4 } }); assert.strictEqual(r.pages.length, 1); assert.strictEqual(r.scale, 1); });
test("100 rows are split in pages, nothing lost or repeated", () => { const area = { r1: 0, c1: 0, r2: 99, c2: 3 }, r = run({ area }); assert.ok(r.pages.length >= 3 && r.pages.length <= 4, r.pages.length); assert.ok(covered(r, area)); const rows = r.pages.flatMap(p => p.rows.map(x => x[1] - x[0] + 1)).reduce((a, b) => a + b, 0); assert.strictEqual(rows, 100); });
test("wide sheets continue on pages to the right, down first", () => { const area = { r1: 0, c1: 0, r2: 59, c2: 14 }, r = run({ area }); assert.ok(r.cols >= 2 && covered(r, area)); assert.strictEqual(r.pages[0].pageCol, 0); assert.strictEqual(r.pages[r.rowsCount].pageCol, 1); });
test("landscape holds more columns", () => { const area = { r1: 0, c1: 0, r2: 5, c2: 11 }; assert.ok(run({ area, page: { landscape: true } }).cols < run({ area }).cols || run({ area }).cols === 2); assert.strictEqual(run({ area, page: { landscape: true } }).cols, 2); });
test("fit to width makes one column of pages", () => { const area = { r1: 0, c1: 0, r2: 99, c2: 14 }, r = run({ area, page: { scale: { mode: "width" } } }); assert.strictEqual(r.cols, 1); assert.ok(r.scale < 1); assert.ok(covered(r, area)); });
test("fit to one page gives exactly one page", () => { const area = { r1: 0, c1: 0, r2: 199, c2: 20 }, r = run({ area, page: { scale: { mode: "page" } } }); assert.strictEqual(r.pages.length, 1); assert.ok(r.scale < 0.5); });
test("a fixed scale of 50% doubles the room", () => { const area = { r1: 0, c1: 0, r2: 99, c2: 3 }; assert.ok(run({ area, page: { scale: { mode: "fixed", pct: 50 } } }).pages.length < run({ area }).pages.length); });
test("repeated rows come back on every page after the first", () => { const area = { r1: 0, c1: 0, r2: 99, c2: 3 }, r = run({ area, page: { repeatRows: 2 } }); assert.ok(r.pages.length > 2); assert.strictEqual(r.pages[0].rows.length, 1); for (const p of r.pages.slice(1)) assert.deepStrictEqual(p.rows[0], [0, 1]); assert.ok(covered(r, area)); });
test("a column wider than the page still prints, on its own page", () => { const area = { r1: 0, c1: 0, r2: 2, c2: 2 }, r = run({ area, colSize: c => c === 1 ? 2000 : 88 }); assert.ok(r.cols >= 2 && covered(r, area)); });
test("a row taller than the page still prints", () => { const area = { r1: 0, c1: 0, r2: 2, c2: 1 }, r = run({ area, rowSize: r => r === 1 ? 5000 : 20 }); assert.ok(r.pages.length >= 2 && covered(r, area)); });
test("an area that starts away from A1 pages correctly", () => { const area = { r1: 40, c1: 3, r2: 139, c2: 5 }, r = run({ area }); assert.ok(covered(r, area) && r.pages[0].r1 === 40 && r.pages[0].c1 === 3); });
test("header and footer codes", () => assert.strictEqual(L.fill("&S — &P / &N (&D) &&", { page: 2, pages: 5, date: "1/2/2026", sheet: "Data", file: "x" }), "Data — 2 / 5 (1/2/2026) &"));
console.log(`\nprint: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

// Scrolling and memory with a big sheet and every visual feature on (table, conditional formats, sparklines, filter, validation): node dev/perf8.js [port]
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
  const page = await browser.newPage({ viewport: { width: 1180, height: 720 } });
  await page.goto(`http://127.0.0.1:${process.argv[2] || 4173}/`);
  await page.waitForSelector(".doc-card"); await page.locator(".doc-card").first().click(); await page.waitForSelector("#sheet.shown");
  const r = await page.evaluate(async () => {
    const M = HyadeCalcModel, sh = HyadeCalc.workbook.model.sheet(0);
    const heap = () => performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0;
    const h0 = heap();
    let t = performance.now();
    for (let r = 0; r < 20000; r++) for (let c = 0; c < 10; c++) sh.set(r, c, c % 3 === 0 ? { v: "item " + r } : { v: r * c + 0.5 });
    const fillMs = performance.now() - t, h1 = heap();
    const wb = HyadeCalc.workbook.model;
    wb.createTable(0, { name: "Big", range: { r1: 0, c1: 0, r2: 19999, c2: 9 }, style: "blue" });
    wb.setCondFormats(0, [{ type: "scale", ranges: [{ r1: 1, c1: 1, r2: 19999, c2: 1 }], points: [{ type: "min", color: "#f8696b" }, { type: "max", color: "#63be7b" }] }, { type: "bar", color: "#4c8dff", ranges: [{ r1: 1, c1: 2, r2: 19999, c2: 2 }] }, { type: "cell", op: "gt", v1: 5000, style: { fl: "#ffc7ce" }, ranges: [{ r1: 1, c1: 4, r2: 19999, c2: 4 }] }, { type: "top", n: 10, style: { b: true }, ranges: [{ r1: 1, c1: 5, r2: 19999, c2: 5 }] }, { type: "duplicate", style: { c: "#9c0006" }, ranges: [{ r1: 1, c1: 0, r2: 19999, c2: 0 }] }]);
    wb.setSparklines(0, Array.from({ length: 400 }, (_, i) => ({ cell: { r: i + 1, c: 10 }, range: { r1: i + 1, c1: 1, r2: i + 1, c2: 9 }, kind: "line" })));
    wb.setValidations(0, [{ type: "list", list: ["a", "b"], range: { r1: 1, c1: 8, r2: 19999, c2: 8 }, alert: { style: "stop", title: "", msg: "" } }]);
    wb.setFilter(0, { r1: 0, c1: 0, r2: 19999, c2: 9, cols: {} });
    const scroll = document.getElementById("grid-scroll");
    const frame = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    HyadeCalc.Grid.invalidate(); await frame();
    const times = [];
    for (let i = 0; i < 120; i++) { scroll.scrollTop = i * 700; scroll.scrollLeft = (i % 7) * 40; const s = performance.now(); HyadeCalc.Grid.invalidate(); await frame(); times.push(performance.now() - s); }
    times.sort((a, b) => a - b);
    return { cells: sh.cells.size, fillMs: Math.round(fillMs), heapMB: Math.round(h1 - h0), median: times[60].toFixed(1), p95: times[114].toFixed(1), max: times[119].toFixed(1) };
  });
  console.log(`200 000 cells: filled in ${r.fillMs} ms, ~${r.heapMB} MB of JS heap`);
  console.log(`scroll + redraw, 120 positions (includes 2 animation frames each): median ${r.median} ms, p95 ${r.p95} ms, max ${r.max} ms`);
  await browser.close();
})();

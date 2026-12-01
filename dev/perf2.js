// Scrolling and memory with a big sheet: node dev/perf2.js [port]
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

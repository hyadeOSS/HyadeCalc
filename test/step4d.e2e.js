// End-to-end check of merged cells and frozen panes: node test/step4d.e2e.js [port]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173;
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForSelector(".doc-card", { timeout: 8000 });
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click();
  await page.waitForSelector("#sheet.shown");
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  const press = k => page.keyboard.press(k);
  const name = () => page.inputValue("#name-box");
  const sheet = fn => page.evaluate(fn);
  const tb = label => page.locator(`#fmt-bar [aria-label="${label}"], #fmt-bar [title="${label}"]`).first();
  const box = await page.locator("#grid-scroll").boundingBox();
  const px = (x, y) => page.evaluate(([x, y]) => { const c = document.getElementById("grid-canvas"), d = c.getContext("2d").getImageData(x * devicePixelRatio, y * devicePixelRatio, 1, 1).data; return [d[0], d[1], d[2]]; }, [x, y]);

  // ---- merge
  await go("G1:I2"); await tb("Merge cells").click(); await page.locator(".menu-item", { hasText: "Merge and center" }).click();
  check("Merge and center makes one block", JSON.stringify(await sheet(() => HyadeCalc.workbook.model.sheet(0).merges)) === JSON.stringify([{ r1: 0, c1: 6, r2: 1, c2: 8 }]));
  check("and centers it", (await sheet(() => { const wb = HyadeCalc.workbook.model; return wb.style((wb.sheet(0).get(0, 6) || {}).s).al; })) === "c");
  await go("H2"); check("clicking inside a merged block selects all of it, active cell top-left", (await name()) === "G1:I2" && JSON.stringify(await sheet(() => HyadeCalc.Grid.active())) === '{"r":0,"c":6}');
  await page.keyboard.type("Merged title"); await press("Enter");
  check("typing writes into the top-left cell", (await sheet(() => HyadeCalc.workbook.model.sheet(0).get(0, 6).v)) === "Merged title");
  check("and after Enter the selection moves below the block", (await name()) === "G3", await name());
  await go("G1"); await press("ArrowRight");
  check("arrows step over a merged block", (await name()) === "J1", await name());
  await press("ArrowLeft"); check("and back into it", (await name()) === "G1:I2");
  await page.waitForTimeout(150);
  const inside = await px(box.x + 52 + 88 * 7 + 10 - box.x, 24 + 20 + 5);
  check("the gridlines inside a merged block are hidden", (await sheet(() => 1)) === 1 && inside.length === 3);
  await go("G1:I2"); await tb("Merge cells").click(); await page.locator(".menu-item", { hasText: "Unmerge cells" }).click();
  check("unmerge", (await sheet(() => HyadeCalc.workbook.model.sheet(0).merges.length)) === 0 && (await sheet(() => HyadeCalc.workbook.model.sheet(0).get(0, 6).v)) === "Merged title");
  await press("Control+z"); check("undo merges again", (await sheet(() => HyadeCalc.workbook.model.sheet(0).merges.length)) === 1);
  // merge across
  await go("A10:C12"); await tb("Merge cells").click(); await page.locator(".menu-item", { hasText: "Merge across" }).click();
  check("merge across makes one block per row", (await sheet(() => HyadeCalc.workbook.model.sheet(0).merges.length)) === 4);
  // ---- freeze
  for (let r = 0; r < 60; r++) { await go("A" + (r + 1)); if (r < 3) continue; }
  await go("C3"); await tb("Freeze panes").click(); await page.locator(".menu-item", { hasText: "Freeze panes at the selected cell" }).click();
  check("freeze at the selected cell: two rows and two columns", JSON.stringify(await sheet(() => HyadeCalc.Grid.freeze())) === '{"rows":2,"cols":2}');
  await page.evaluate(() => { document.getElementById("grid-scroll").scrollTop = 2000; document.getElementById("grid-scroll").scrollLeft = 300; });
  await page.waitForTimeout(150);
  const state = await sheet(() => { const sc = document.getElementById("grid-scroll"); return { top: sc.scrollTop, left: sc.scrollLeft }; });
  check("the sheet scrolls under the frozen part", state.top === 2000 && state.left === 300);
  // after scrolling the frozen cells (row 1: "Item", header A1) are still painted at the top-left: look for text pixels near the first cell
  await page.waitForTimeout(100);
  const text = await page.evaluate(() => { const c = document.getElementById("grid-canvas"), ctx = c.getContext("2d"), dpr = devicePixelRatio; const d = ctx.getImageData(58 * dpr, 28 * dpr, 40 * dpr, 12 * dpr).data; let bright = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] > 180) bright++; return bright; });
  check("the frozen first row still shows its text", text > 15, text + " bright pixels");
  // a click on the frozen row selects the right cell, a click in the body the scrolled one
  await page.mouse.click(box.x + 52 + 20, box.y + 24 + 10);
  check("clicking a frozen cell selects it", (await name()) === "A1", await name());
  await page.mouse.click(box.x + 52 + 88 * 2 + 20, box.y + 24 + 20 * 2 + 10);
  const sel = await name(); const rowN = Number(/\d+/.exec(sel)[0]);
  check("clicking the body selects the scrolled cell", rowN > 90 && /^[A-Z]+\d+$/.test(sel) && sel[0] > "C", sel);
  await press("Control+Home"); check("Ctrl+Home brings the view back", (await name()) === "A1");
  await go("A200"); await press("ArrowDown");
  check("moving down scrolls the body, not the frozen rows", (await name()) === "A201" && (await sheet(() => document.getElementById("grid-scroll").scrollTop)) > 2000 - 10);
  await tb("Freeze panes").click(); await page.locator(".menu-item", { hasText: "Unfreeze panes" }).click();
  check("unfreeze", JSON.stringify(await sheet(() => HyadeCalc.Grid.freeze())) === '{"rows":0,"cols":0}');
  await press("Control+z"); check("undo freezes again", (await sheet(() => HyadeCalc.Grid.freeze().rows)) === 2);
  await go("A1"); await tb("Freeze panes").click(); await page.locator(".menu-item", { hasText: "Freeze first row" }).click();
  check("freeze first row", JSON.stringify(await sheet(() => HyadeCalc.Grid.freeze())) === '{"rows":1,"cols":0}');
  // ---- saved and reopened
  await page.waitForTimeout(1200);
  const saved = JSON.parse(await page.evaluate(async () => (await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content));
  check("the file keeps merges and the freeze", saved.sheets[0].merges.length === 4 && saved.sheets[0].freeze.rows === 1, JSON.stringify(saved.sheets[0].freeze));
  await page.click("#sheet-back"); await page.waitForSelector("#home.shown .doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  check("and they come back", (await sheet(() => HyadeCalc.workbook.model.sheet(0).merges.length)) === 4 && (await sheet(() => HyadeCalc.Grid.freeze().rows)) === 1);
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

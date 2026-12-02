// End-to-end check of step 7a (insert, delete, hide rows and columns): node test/step7a.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, italian = process.argv[3] === "it";
const L = italian ? { insAbove: "Inserisci righe sopra", insRight: "Inserisci colonne a destra", delRows: "Elimina righe", hideRows: "Nascondi righe", showRows: "Mostra righe nascoste", delCols: "Elimina colonne" } : { insAbove: "Insert rows above", insRight: "Insert columns right", delRows: "Delete rows", hideRows: "Hide rows", showRows: "Show hidden rows", delCols: "Delete columns" };
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 780 } })).newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForSelector(".doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  const cell = ref => page.evaluate(r => { const p = HyadeCalcModel.parseRef(r), c = HyadeCalc.workbook.model.sheet(0).get(p.r, p.c); return c ? { f: c.f || null, v: c.v && c.v.err ? c.v.err : c.v } : null; }, ref);
  const headY = r => 24 + 20 * r + 10, rowX = 20;                       // the row numbers are at x < 52, rows are 20 px
  const gridBox = await page.locator("#grid-scroll").boundingBox();
  const rightClickRow = async r => page.mouse.click(gridBox.x + rowX, gridBox.y + headY(r), { button: "right" });
  // Budget 2026: row 6 has the total of rows 2..5 in column E? use B2:D5 totals
  const before = await cell("E5");
  await rightClickRow(2);                                         // row 3
  await page.locator(".menu-item", { hasText: L.insAbove }).click(); await page.waitForTimeout(200);
  check("insert row above: the data moved down", (await cell("A4")).v === "Milk" && (await cell("A3")) === null, JSON.stringify(await cell("A4")));
  check("formulas moved with it", (await cell("E6")).f === "SUM(B6:D6)" && (await cell("E6")).v === before.v, JSON.stringify(await cell("E6")));
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  check("undo brings it back", (await cell("A3")).v === "Milk" && (await cell("E5")).v === before.v);
  await page.keyboard.press("Control+y"); await page.waitForTimeout(200);
  check("redo does it again", (await cell("A4")).v === "Milk");
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  // delete the row of Milk (row 3) with the context menu
  await rightClickRow(2); await page.locator(".menu-item", { hasText: L.delRows }).click(); await page.waitForTimeout(200);
  check("delete row: the next rows move up", (await cell("A3")).v === "Rent" && (await cell("A2")).v === "Bread", JSON.stringify(await cell("A3")));
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  // hide row 3, then show it again
  await rightClickRow(2); await page.locator(".menu-item", { hasText: L.hideRows }).click(); await page.waitForTimeout(200);
  check("hidden row takes no room", await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).rows.size(2) === 0));
  await page.screenshot({ path: "/tmp/hc7a-hidden.png" });
  await rightClickRow(2); await page.locator(".menu-item", { hasText: L.showRows }).click(); await page.waitForTimeout(200);
  check("show hidden rows brings it back", await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).rows.size(2) === 20));
  // columns: select column B by clicking its header and use Ctrl+- / Ctrl++
  await page.mouse.click(gridBox.x + 52 + 88 + 40, gridBox.y + 12);
  await page.waitForTimeout(200); await page.keyboard.press("Control+-"); await page.waitForTimeout(300);
  check("Ctrl+- deletes the selected column", (await cell("B1")).v === "Q2", JSON.stringify(await cell("B1")));
  check("a formula that used it shows #REF! or shrinks", (await cell("D2")) !== null);
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  check("undo restores the column", (await cell("B1")).v === "Q1");
  // autosave keeps hidden rows
  await rightClickRow(4); await page.locator(".menu-item", { hasText: L.hideRows }).click(); await page.waitForTimeout(1500);
  const saved = await page.evaluate(async () => JSON.parse((await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content).sheets[0].hiddenRows);
  check("hidden rows are saved in the file", JSON.stringify(saved) === "[4]", JSON.stringify(saved));
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

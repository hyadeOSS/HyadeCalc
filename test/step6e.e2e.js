// End-to-end check of step 6e (page setup, preview, PDF): node test/step6e.e2e.js [port] [it]
const { chromium } = require("playwright");
const cp = require("child_process"), fs = require("fs");
const port = process.argv[2] || 4173;
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 820 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error" && !/409|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForSelector(".doc-card", { timeout: 8000 });
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click();
  await page.waitForSelector("#sheet.shown");
  // a long sheet: 120 rows, with a header row
  await page.evaluate(() => {
    const M = HyadeCalcModel, wb = HyadeCalc.workbook.model, edits = [];
    for (let r = 5; r < 120; r++) { edits.push({ r, c: 0, cell: { v: "Row " + (r + 1) } }); edits.push({ r, c: 1, cell: { v: r * 3 } }); }
    wb.edit(0, edits); HyadeCalc.Grid.invalidate && HyadeCalc.Grid.invalidate();
  });
  await page.keyboard.press("Control+p");
  await page.waitForSelector(".print-dialog .print-canvas");
  await page.waitForTimeout(500);
  const pages = () => page.evaluate(() => HyadeCalc.Print.plan().pages.length);
  check("preview opens and the long sheet takes several pages", (await pages()) >= 3, await pages());
  const painted = () => page.evaluate(() => { const c = document.querySelector(".print-canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 160) ink++; return ink; });
  check("the preview page has ink (text) on it", (await painted()) > 200, await painted());
  await page.screenshot({ path: "/tmp/hc6e-preview.png" });
  const count0 = await page.locator(".print-count").innerText();
  await page.locator(".print-nav .icon-btn").last().click(); await page.waitForTimeout(300);
  check("next page moves the counter", (await page.locator(".print-count").innerText()) !== count0, count0 + " → " + await page.locator(".print-count").innerText());
  // landscape + fit to width + repeat rows
  const selects = page.locator(".print-form select");
  await selects.nth(1).selectOption("l"); await page.waitForTimeout(300);
  check("landscape changes the page shape", await page.evaluate(() => HyadeCalc.Print.plan().page.landscape === true));
  await selects.nth(2).selectOption("page"); await page.waitForTimeout(300);
  check("fit on one page gives one page", (await pages()) === 1, await pages());
  await selects.nth(2).selectOption("fixed"); await page.locator(".print-form input.num").first().fill("100"); await page.waitForTimeout(300);
  await page.locator(".print-form .print-row", { hasText: /Repeat|Ripeti/ }).locator("input").fill("1"); await page.waitForTimeout(300);
  check("repeat rows: pages after the first start with the header row", await page.evaluate(() => { const p = HyadeCalc.Print.plan().pages; return p.length > 1 && p[1].rows.length === 2 && p[1].rows[0][0] === 0; }));
  // save the PDF
  await page.locator(".dialog-foot .btn", { hasText: /PDF/ }).click();
  await page.waitForSelector(".dialog input[autofocus]"); await page.waitForTimeout(300);
  await page.locator(".dialog input[autofocus]").fill("Budget print");
  await page.locator(".dialog .btn", { hasText: /^(Save|Salva)$/ }).click();
  await page.waitForSelector(".toast.ok", { timeout: 20000 });
  const bytes = await page.evaluate(async () => Array.from(new Uint8Array(await (await fetch("/api/system/files/raw?path=%2Fhome%2FHyadeCalc&name=Budget%20print.pdf")).arrayBuffer())));
  fs.writeFileSync("/tmp/hc6e.pdf", Buffer.from(bytes));
  const info = cp.execFileSync("pdfinfo", ["/tmp/hc6e.pdf"], { encoding: "utf8" });
  const expected = await pages();
  check("the PDF has the same number of pages as the preview, landscape A4", new RegExp(`Pages:\\s+${expected}`).test(info) && /842 x 595|841.\d+ x 595/.test(info), info.replace(/\n/g, " | ").slice(0, 160));
  // settings persist in the file
  await page.waitForTimeout(1200);
  const saved = await page.evaluate(async () => JSON.parse((await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content).sheets[0].page);
  check("page setup was saved with the workbook", saved && saved.landscape === true && saved.repeatRows === 1, JSON.stringify(saved));
  // empty sheet: nothing to print, no crash
  await page.click("#btn-add-sheet"); await page.keyboard.press("Control+p"); await page.waitForSelector(".print-dialog .print-canvas"); await page.waitForTimeout(300);
  check("an empty sheet shows 'nothing to print'", (await pages()) === 0);
  await page.keyboard.press("Escape");
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

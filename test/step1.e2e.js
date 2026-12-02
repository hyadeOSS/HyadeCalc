// End-to-end check of step 1 against the dev server (node test/step1.e2e.js [port]).
const { chromium } = require("playwright");
const port = process.argv[2] || 4173;
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 860, height: 580 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`);
  check("splash shows first", await page.locator("#splash.shown").count() === 1);
  await page.waitForSelector("#home.shown", { timeout: 8000 });
  check("home shows after the splash", true);
  check("lists the 3 seeded workbooks", await page.locator(".doc-card").count() === 3);
  await page.fill(".home-search .field", "grades");
  check("search filters the list", await page.locator(".doc-card").count() === 1);
  await page.fill(".home-search .field", "");
  // new workbook
  await page.click(".btn.primary");
  await page.fill(".dialog .field", "Sales Q1");
  await page.click(".dialog .btn.primary");
  await page.waitForSelector("#sheet.shown");
  check("creating opens the workbook screen", (await page.textContent("#sheet-name")) === "Sales Q1");
  check("window title follows the workbook", (await page.title()) === "Sales Q1 · HyadeCalc");
  await page.click("#sheet-back");
  await page.waitForSelector("#home.shown .doc-card");
  check("back to home lists 4 workbooks", await page.locator(".doc-card").count() === 4);
  check("the new one is under Recent", (await page.locator(".home-section").first().textContent()) === "Recent");
  // duplicate name refused
  await page.click(".btn.primary");
  await page.fill(".dialog .field", "sales q1");
  await page.click(".dialog .btn.primary");
  check("duplicate name is refused (case-insensitive)", await page.locator(".dialog .hint.error").count() === 1);
  await page.fill(".dialog .field", "bad/name");
  await page.click(".dialog .btn.primary");
  check("invalid characters are refused", await page.locator(".dialog .hint.error").count() === 1);
  await page.keyboard.press("Escape");
  // rename
  await page.locator(".doc-card", { hasText: "Inventory" }).hover();
  await page.locator(".doc-card", { hasText: "Inventory" }).locator(".row-more").click();
  await page.click(".menu-item:has-text('Rename')");
  await page.fill(".dialog .field", "Stock");
  await page.click(".dialog .btn.primary");
  await page.waitForSelector(".doc-card:has-text('Stock')");
  check("rename works", await page.locator(".doc-card:has-text('Inventory')").count() === 0);
  // trash
  await page.locator(".doc-card", { hasText: "Stock" }).hover();
  await page.locator(".doc-card", { hasText: "Stock" }).locator(".row-more").click();
  await page.click(".menu-item:has-text('Move to trash')");
  await page.click(".dialog .btn.danger");
  await page.waitForFunction(() => document.querySelectorAll(".doc-card").length === 3);
  check("move to trash works", await page.locator(".doc-card:has-text('Stock')").count() === 0);
  // persistence of recent list across reload
  await page.reload();
  await page.waitForSelector(".doc-card", { timeout: 8000 });
  check("recent list survives a reload", (await page.locator(".home-section").first().textContent()) === "Recent");
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

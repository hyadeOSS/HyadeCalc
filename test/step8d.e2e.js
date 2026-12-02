// End-to-end check of step 8d (screen readers, keyboard focus in dialogs): node test/step8d.e2e.js [port]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173;
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 780 } })).newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForSelector(".doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  const grid = await page.evaluate(() => { const g = document.getElementById("grid-scroll"); return { role: g.getAttribute("role"), label: g.getAttribute("aria-label"), rows: g.getAttribute("aria-rowcount"), cols: g.getAttribute("aria-colcount"), active: g.getAttribute("aria-activedescendant") }; });
  check("the grid has a role, a name and its size", grid.role === "grid" && /Budget 2026/.test(grid.label || "") && grid.rows === "1048576" && grid.cols === "16384" && grid.active === "grid-active", JSON.stringify(grid));
  await go("E2"); await page.waitForTimeout(250);
  const said = await page.locator('[role=status][aria-live=polite]').first().innerText().catch(() => ""); const cellInfo = await page.locator("#grid-active").innerText();
  check("selecting a cell announces it (address, value, formula)", /E2/.test(cellInfo) && /405/.test(cellInfo) && /SUM|formula|formula/i.test(cellInfo), cellInfo + " / " + said);
  check("the active cell knows its row and column", await page.evaluate(() => { const c = document.getElementById("grid-active"); return c.getAttribute("aria-rowindex") === "2" && c.getAttribute("aria-colindex") === "5"; }));
  await page.keyboard.press("Shift+ArrowDown"); await page.keyboard.press("Shift+ArrowDown"); await page.waitForTimeout(250);
  check("a range selection is announced", /3/.test(await page.locator("#grid-active").innerText()), await page.locator("#grid-active").innerText());
  // dialogs: named, and Tab stays inside
  await page.keyboard.press("Control+p"); await page.waitForSelector(".dialog");
  const named = await page.evaluate(() => { const d = document.querySelector(".dialog"), id = d.getAttribute("aria-labelledby"); return !!id && !!document.getElementById(id) && d.getAttribute("role") === "dialog"; });
  check("a dialog is named by its title", named);
  let outside = false; for (let i = 0; i < 40; i++) { await page.keyboard.press("Tab"); if (!await page.evaluate(() => !!document.activeElement.closest(".dialog"))) { outside = true; break; } }
  check("Tab never leaves the dialog", !outside);
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  check("Escape closes it and the keyboard is back in the grid", await page.evaluate(() => !document.querySelector(".dialog") && document.activeElement.id === "grid-scroll"));
  // keyboard only: open the command search, run something
  await page.keyboard.press("Control+k"); await page.keyboard.type("freeze"); await page.waitForTimeout(150); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
  check("everything can be done from the keyboard (command search → freeze)", await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).freeze.rows === 1));
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

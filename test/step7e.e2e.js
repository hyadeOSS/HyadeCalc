// End-to-end check of step 7e (pivot tables): node test/step7e.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, it = process.argv[3] === "it";
const T = it ? { menu: "Tabella pivot…", refresh: "Aggiorna la tabella pivot", grand: "Totale complessivo", update: /Aggiorna$/ } : { menu: "Pivot table…", refresh: "Refresh pivot table", grand: "Grand Total", update: /Update$/ };
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 780 } })).newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForSelector(".doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  const at = (s, ref) => page.evaluate(([s, r]) => { const p = HyadeCalcModel.parseRef(r), c = HyadeCalc.workbook.model.sheet(s).get(p.r, p.c); return c ? c.v : null; }, [s, ref]);
  const menu = async label => { await page.evaluate(() => document.getElementById("fmt-bar").scrollTo(9999, 0)); await page.locator("#fmt-bar button", { hasText: /Data|Dati/ }).click(); await page.locator(".menu-item", { hasText: label }).click(); };
  await go("B2"); await menu(T.menu); await page.waitForSelector(".pv-dialog"); await page.waitForTimeout(250);
  await page.screenshot({ path: "/tmp/hc7e-dialog.png" });
  // rows: Item, values: Sum of Total (last column, default); put the Q1 sum as a second value
  await page.locator(".pv-dialog .dialog-foot .btn.primary").click(); await page.waitForTimeout(500);
  check("a new sheet was made with the pivot", await page.evaluate(() => HyadeCalc.workbook.model.sheets.length === 2 && HyadeCalc.workbook.model.sheet(1).pivots.length === 1));
  check("the result: labels sorted, values summed, grand total", (await at(1, "B2")) === "Item" && (await at(1, "B3")) === "Bread" && (await at(1, "C3")) === 405 && (await at(1, "B7")) === T.grand && (await at(1, "C7")) === 405 + 265 + 2700 + 370, `${await at(1, "B7")} ${await at(1, "C7")}`);
  await page.screenshot({ path: "/tmp/hc7e-result.png" });
  // change the source, refresh from the pivot
  await page.locator(".sheet-tab").first().click(); await page.waitForTimeout(200);
  await go("E2"); await page.keyboard.type("1000"); await page.keyboard.press("Enter");
  await page.locator(".sheet-tab").nth(1).click(); await page.waitForTimeout(200);
  check("the pivot doesn't change by itself", (await at(1, "C3")) === 405);
  await go("C3"); await menu(T.refresh); await page.waitForTimeout(300);
  check("refresh brings the new value", (await at(1, "C3")) === 1000 && (await at(1, "C7")) === 1000 + 265 + 2700 + 370, `${await at(1, "C3")}`);
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  check("undo puts the old numbers back", (await at(1, "C3")) === 405);
  await page.keyboard.press("Control+y"); await page.waitForTimeout(200);
  // edit the pivot: add a second value (Q1 average)
  await go("C3"); await menu(T.menu); await page.waitForSelector(".pv-dialog"); await page.waitForTimeout(250);
  const valueSelects = page.locator(".pv-dialog .val-fields > div").nth(2).locator("select");
  await valueSelects.nth(2).selectOption("1"); await page.waitForTimeout(150);
  await page.locator(".pv-dialog .dialog-foot .btn.primary").click(); await page.waitForTimeout(400);
  check("editing adds a column", (await at(1, "D2")) !== null && (await at(1, "D3")) === 120, `${await at(1, "D2")} ${await at(1, "D3")}`);
  await page.waitForTimeout(1200);
  const saved = await page.evaluate(async () => JSON.parse((await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content).sheets[1].pivots);
  check("the definition is saved with the workbook", saved && saved.length === 1 && saved[0].values.length === 2, JSON.stringify(saved).slice(0, 100));
  // delete
  await go("C3"); await menu(T.menu); await page.waitForSelector(".pv-dialog"); await page.waitForTimeout(250);
  await page.locator(".pv-dialog .dialog-foot .btn.danger").click(); await page.waitForTimeout(300);
  check("deleting removes the result", (await at(1, "B3")) === null && await page.evaluate(() => HyadeCalc.workbook.model.sheet(1).pivots.length === 0));
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

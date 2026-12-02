// End-to-end check of step 7c (data validation): node test/step7c.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, it = process.argv[3] === "it";
const T = it ? { menu: "Convalida dati…", list: "Elenco", whole: "Numero intero", ok: "OK" } : { menu: "Data validation…", list: "List", whole: "Whole number", ok: "OK" };
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 780 } })).newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForSelector(".doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  const cell = ref => page.evaluate(r => { const p = HyadeCalcModel.parseRef(r), c = HyadeCalc.workbook.model.sheet(0).get(p.r, p.c); return c ? c.v : null; }, ref);
  const openRule = async () => { await page.evaluate(() => document.getElementById("fmt-bar").scrollTo(9999, 0)); await page.locator("#fmt-bar button", { hasText: /Data|Dati/ }).click(); await page.locator(".menu-item", { hasText: T.menu }).click(); await page.waitForSelector(".val-dialog"); await page.waitForTimeout(250); };
  // a list on G2
  await go("G2"); await openRule();
  await page.locator(".val-dialog select").first().selectOption("list");
  await page.locator(".val-dialog textarea").first().fill("Low, Medium, High");
  await page.screenshot({ path: "/tmp/hc7c-dialog.png" });
  await page.locator(".dialog-foot .btn.primary").click(); await page.waitForTimeout(300);
  check("a list rule was saved on the cell", await page.evaluate(() => { const v = HyadeCalc.workbook.model.sheet(0).validations; return v.length === 1 && v[0].type === "list" && v[0].list.join() === "Low,Medium,High"; }));
  await page.keyboard.type("Nope"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  check("a value outside the list is refused (the editor stays open, with a note)", await page.evaluate(() => !!HyadeCalc.Grid.editing) && await page.locator(".edit-error:not(.hidden)").count() === 1);
  await page.keyboard.press("Control+a"); await page.keyboard.type("high"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  check("a value in the list is accepted (any case)", (await cell("G2")) === "high");
  // the drop-down arrow
  await go("G2"); await page.waitForTimeout(200);
  const lb = await page.evaluate(() => HyadeCalc.Grid.listButtonRect());
  check("the drop-down arrow is on the selected cell", !!lb);
  await page.screenshot({ path: "/tmp/hc7c-arrow.png" });
  await page.mouse.click((lb.left + lb.right) / 2, (lb.top + lb.bottom) / 2); await page.waitForSelector(".val-list .menu-item");
  check("the arrow lists the items", (await page.locator(".val-list .menu-item").allInnerTexts()).join() === "Low,Medium,High");
  await page.locator(".val-list .menu-item", { hasText: "Medium" }).click(); await page.waitForTimeout(200);
  check("picking from the list fills the cell", (await cell("G2")) === "Medium");
  // a whole-number rule with a warning on G4
  await go("G4"); await openRule();
  await page.locator(".val-dialog select").first().selectOption("whole");
  await page.locator(".val-dialog input.field").nth(0).fill("1"); await page.locator(".val-dialog input.field").nth(1).fill("10");
  await page.locator(".val-dialog .val-block").nth(1).locator("input[type=checkbox]").check();
  await page.locator(".val-dialog .val-block").nth(1).locator("select").selectOption("warning");
  await page.locator(".val-dialog .val-block").nth(1).locator("input.field").first().fill("Range");
  await page.locator(".dialog-foot .btn.primary").click(); await page.waitForTimeout(300);
  await page.keyboard.type("50"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  check("a warning asks first", await page.evaluate(() => !!HyadeCalc.Grid.editing) && /Range/.test(await page.locator(".edit-error").innerText()), await page.locator(".edit-error").innerText());
  await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  check("committing again keeps it", (await cell("G4")) === 50);
  await go("G4"); await page.keyboard.type("5.5"); await page.keyboard.press("Enter"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  check("decimals are not whole numbers (warning, confirmed)", (await cell("G4")) === 5.5);
  await page.waitForTimeout(1200);
  const saved = await page.evaluate(async () => JSON.parse((await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content).sheets[0].validations.length);
  check("the rules are saved in the workbook", saved === 2, saved);
  await go("G2"); await page.keyboard.press("Control+z"); await page.waitForTimeout(100);
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

// End-to-end check of step 7b (sort and AutoFilter): node test/step7b.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, it = process.argv[3] === "it";
const T = it ? { sortAsc: "Ordina A → Z", sortDesc: "Ordina Z → A", filter: "Filtro", data: "Strumenti dati", sort: "Ordina…", ok: "OK", clear: "Cancella filtro" } : { sortAsc: "Sort A → Z", sortDesc: "Sort Z → A", filter: "Filter", data: "Data tools", sort: "Sort…", ok: "OK", clear: "Clear filter" };
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 780 } })).newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForSelector(".doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  const col = (c, n) => page.evaluate(([c, n]) => Array.from({ length: n }, (_, r) => { const x = HyadeCalc.workbook.model.sheet(0).get(r, c); return x ? x.v : null; }), [c, n]);
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  const tb = label => page.locator(`#fmt-bar [aria-label="${label}"]`).first();
  // Budget 2026: Item | Q1 | Q2 | Q3 | Total, rows Bread, Milk, Rent, Power
  await go("B2"); await tb(T.sortDesc).click(); await page.waitForTimeout(200);
  check("Z→A on a number column sorts by it, header stays", JSON.stringify(await col(1, 5)) === JSON.stringify(["Q1", 900, 140, 120, 80]), JSON.stringify(await col(1, 5)));
  check("the rest of each row came with it", JSON.stringify(await col(0, 5)) === JSON.stringify(["Item", "Rent", "Power", "Bread", "Milk"]));
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  check("undo puts the rows back", JSON.stringify(await col(0, 5)) === JSON.stringify(["Item", "Bread", "Milk", "Rent", "Power"]));
  await go("A2"); await tb(T.sortAsc).click(); await page.waitForTimeout(200);
  check("A→Z by text", JSON.stringify(await col(0, 5)) === JSON.stringify(["Item", "Bread", "Milk", "Power", "Rent"]), JSON.stringify(await col(0, 5)));
  check("formulas in the Total column still add their own row", await page.evaluate(() => { const m = HyadeCalc.workbook.model.sheet(0); return m.get(3, 4).v === 370 && m.get(4, 4).v === 2700; }));
  // custom sort dialog
  await page.locator("#fmt-bar button", { hasText: /Data|Dati/ }).click(); await page.locator(".menu-item", { hasText: T.sort }).click(); await page.waitForSelector(".sort-keys");
  await page.screenshot({ path: "/tmp/hc7b-sort.png" });
  await page.locator(".sort-row select").nth(1).selectOption("d"); await page.locator(".dialog-foot .btn.primary").click(); await page.waitForTimeout(300);
  check("the dialog sorts descending by the chosen column", JSON.stringify(await col(0, 5)) === JSON.stringify(["Item", "Rent", "Power", "Milk", "Bread"]), JSON.stringify(await col(0, 5)));
  // filter
  await go("A1"); await tb(T.filter).click(); await page.waitForTimeout(300);
  check("the filter toggle adds buttons on the header row", await page.evaluate(() => !!HyadeCalc.workbook.model.sheet(0).filter));
  const rect = await page.evaluate(() => { const r = HyadeCalc.Grid.filterButtonRect(1); return r; });
  await page.mouse.click((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2); await page.waitForSelector(".filter-pop");
  await page.screenshot({ path: "/tmp/hc7b-filter.png" });
  const items = await page.locator(".filter-pop .filter-item:not(.all) .filter-text").allInnerTexts();
  check("the pop-over lists the column's values", items.length === 4 && items.includes("900"), items.join(","));
  await page.locator(".filter-pop .all input").uncheck();
  await page.locator(".filter-pop .filter-item", { hasText: "900" }).locator("input").check();
  await page.locator(".filter-pop .filter-foot .btn.primary").click(); await page.waitForTimeout(300);
  check("only the matching rows stay (others take no room)", await page.evaluate(() => { const r = HyadeCalc.workbook.model.sheet(0).rows; return r.size(1) === 20 && r.size(2) === 0 && r.size(3) === 0 && r.size(4) === 0; }), "rows hidden: " + await page.evaluate(() => [...HyadeCalc.workbook.model.sheet(0).rows.fil].join()));
  await page.screenshot({ path: "/tmp/hc7b-filtered.png" });
  await page.waitForTimeout(1200);
  const saved = await page.evaluate(async () => JSON.parse((await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content).sheets[0].filter);
  check("the filter is saved with the workbook", saved && saved.cols["1"] && saved.cols["1"].show[0] === "900", JSON.stringify(saved));
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  check("undo brings the rows back", await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).rows.fil.size === 0));
  await tb(T.filter).click(); await page.waitForTimeout(200);
  check("toggling again removes the filter", await page.evaluate(() => !HyadeCalc.workbook.model.sheet(0).filter));
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

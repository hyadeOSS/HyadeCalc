// End-to-end check of step 7d (conditional formatting): node test/step7d.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, it = process.argv[3] === "it";
const T = it ? { menu: "Formattazione condizionale…", add: "Nuova regola…" } : { menu: "Conditional formatting…", add: "New rule…" };
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 780 } })).newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForSelector(".doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  // the colour painted in the middle of a cell (canvas pixel under the selection-free cell)
  const pixel = ref => page.evaluate(r => { const p = HyadeCalcModel.parseRef(r), G = HyadeCalc.Grid, c = document.getElementById("grid-canvas"), dpr = c.width / c.getBoundingClientRect().width; const x = (G.geom.colX(p.c) + 4) * dpr, y = (G.geom.rowY(p.r) + 3) * dpr; const d = c.getContext("2d").getImageData(Math.round(x), Math.round(y), 1, 1).data; return [d[0], d[1], d[2]]; }, ref);
  await go("A1"); await page.waitForTimeout(100);
  await page.evaluate(() => document.getElementById("fmt-bar").scrollTo(9999, 0));
  await page.locator("#fmt-bar button", { hasText: /Data|Dati/ }).click(); await page.locator(".menu-item", { hasText: T.menu }).click(); await page.waitForSelector(".cf-dialog");
  await page.locator(".cf-dialog .btn", { hasText: T.add }).click(); await page.waitForSelector(".cf-dialog >> nth=1");
  const editor = page.locator(".cf-dialog").last();
  await editor.locator("input.field").first().fill("B2:D5");
  await editor.locator("select").first().selectOption("cell");
  await editor.locator(".val-pair select").first().selectOption("gt"); await editor.locator(".val-pair input.field").first().fill("100");
  await page.screenshot({ path: "/tmp/hc7d-editor.png" });
  await editor.locator(".dialog-foot .btn.primary").click(); await page.waitForTimeout(250);
  check("the rule appears in the list", (await page.locator(".cf-row").count()) === 1 && /100/.test(await page.locator(".cf-row").innerText()), await page.locator(".cf-row").innerText().then(x => x.replace(/\s+/g, " ")));
  await page.screenshot({ path: "/tmp/hc7d-list.png" });
  await page.locator(".cf-dialog .dialog-foot .btn.primary").first().click(); await page.waitForTimeout(400);
  check("the rule is stored on the sheet", await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).condFormats.length === 1));
  const hot = await pixel("B2"), cold = await pixel("B3");             // B2 = 120 > 100, B3 = 80
  check("a cell over 100 is painted light red", Math.abs(hot[0] - 255) < 6 && Math.abs(hot[1] - 199) < 8 && Math.abs(hot[2] - 206) < 8, JSON.stringify(hot));
  check("a cell under 100 is left alone", !(Math.abs(cold[1] - 199) < 8 && Math.abs(cold[0] - 255) < 6), JSON.stringify(cold));
  // change a value: the format follows
  await go("B3"); await page.keyboard.type("500"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  const now = await pixel("B3"); check("editing a value updates the colour", Math.abs(now[1] - 199) < 8 && Math.abs(now[0] - 255) < 6, JSON.stringify(now));
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200); await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  check("undo can take the rule away", await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).condFormats.length === 0));
  await page.keyboard.press("Control+y"); await page.waitForTimeout(200);
  // colour scale and data bars through the model, painted by the grid
  await page.evaluate(() => HyadeCalc.workbook.model.setCondFormats(0, [{ type: "scale", ranges: [{ r1: 1, c1: 1, r2: 4, c2: 1 }], points: [{ type: "min", color: "#ff0000" }, { type: "max", color: "#00ff00" }] }]));
  await page.evaluate(() => HyadeCalc.Grid.invalidate()); await page.waitForTimeout(200);
  const lo = await pixel("B3"), hi = await pixel("B4");
  check("a colour scale paints low and high differently", lo[0] > lo[1] && hi[1] > hi[0], JSON.stringify([lo, hi]));
  await page.evaluate(() => { HyadeCalc.workbook.model.setCondFormats(0, [{ type: "icons", set: "3arrows", ranges: [{ r1: 1, c1: 1, r2: 4, c2: 1 }] }]); HyadeCalc.Grid.invalidate(); }); await page.waitForTimeout(200);
  await page.screenshot({ path: "/tmp/hc7d-icons.png" });
  await page.waitForTimeout(1200);
  const saved = await page.evaluate(async () => JSON.parse((await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content).sheets[0].condFormats);
  check("the rules are saved in the workbook", saved && saved.length === 1 && saved[0].type === "icons", JSON.stringify(saved).slice(0, 80));
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

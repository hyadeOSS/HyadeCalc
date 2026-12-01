// End-to-end check of step 4 (formatting) against the dev server: node test/step4.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, italian = process.argv[3] === "it";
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
  const type = async (ref, text) => { await go(ref); await page.keyboard.type(text); await page.keyboard.press("Enter"); };
  const press = k => page.keyboard.press(k);
  const styleOf = ref => page.evaluate(r => { const M = HyadeCalcModel, p = M.parseRef(r), wb = HyadeCalc.workbook.model, sh = wb.sheet(HyadeCalc.Grid.sheetIndex), c = sh.get(p.r, p.c); return JSON.parse(JSON.stringify(wb.style(c ? c.s : sh.defaultStyle(p.r, p.c)))); }, ref);
  const cell = ref => page.evaluate(r => { const M = HyadeCalcModel, p = M.parseRef(r), x = HyadeCalc.workbook.model.sheet(HyadeCalc.Grid.sheetIndex).get(p.r, p.c); return x ? JSON.parse(JSON.stringify(x)) : null; }, ref);
  const shown = ref => page.evaluate(r => { const M = HyadeCalcModel, p = M.parseRef(r), x = HyadeCalc.workbook.model.sheet(HyadeCalc.Grid.sheetIndex).get(p.r, p.c); return HyadeCalc.Grid.shownText(x).text; }, ref);
  const tb = label => page.locator(`#fmt-bar [aria-label="${label}"], #fmt-bar [title="${label}"]`).first();
  const L = italian ? { bold: "Grassetto (Ctrl+B)", fill: "Colore di riempimento ▾", wrap: "A capo automatico", center: "Centra", borders: "Bordi", pct: "Percentuale", more: "Più decimali", clear: "Cancella formattazione", nf: "Formato numero", cur: "Valuta" }
    : { bold: "Bold (Ctrl+B)", fill: "Fill colour ▾", wrap: "Wrap text", center: "Center", borders: "Borders", pct: "Percent", more: "More decimals", clear: "Clear formatting", nf: "Number format", cur: "Currency" };

  check("the toolbar is there", await page.locator("#fmt-bar .tb-btn").count() > 20);
  await go("B2:D4"); await tb(L.bold).click();
  check("Bold applies to the whole selection", (await styleOf("B2")).b === true && (await styleOf("D4")).b === true && (await styleOf("E4")).b === undefined);
  check("and shows as active on the button", await tb(L.bold).evaluate(b => b.classList.contains("on")));
  await tb(L.bold).click();
  check("Bold again turns it off", (await styleOf("C3")).b === undefined);
  await press("Control+z"); check("undo brings bold back", (await styleOf("C3")).b === true); await press("Control+y");
  await go("B2"); await press("Control+b"); check("Ctrl+B toggles on the active cell", (await styleOf("B2")).b === true); await press("Control+b");
  // fill colour from the palette
  await go("A1:E1"); await tb(L.fill).click(); await page.locator(`.pal-swatch[title="#30a46c"]`).click();
  check("a fill colour from the palette", (await styleOf("A1")).fl === "#30a46c" && (await styleOf("E1")).fl === "#30a46c");
  await page.waitForTimeout(150);
  const px = await page.evaluate(() => { const c = document.getElementById("grid-canvas"), ctx = c.getContext("2d"), d = ctx.getImageData(Math.round(125 * devicePixelRatio), Math.round(30 * devicePixelRatio), 1, 1).data; return [d[0], d[1], d[2]]; });
  check("and it is drawn", px[1] > px[0] + 40 && px[1] > px[2] + 20, px.join(","));
  // number formats
  await go("B2:B5"); await tb(L.cur).click();
  check("the currency button sets a format", (await styleOf("B2")).nf === (italian ? '#,##0.00\\ "€"' : '"$"#,##0.00'));
  check("and the cell shows it", (await shown("B2")) === (italian ? "120,00 €" : "$120.00"), await shown("B2"));
  await go("C2:C5"); await tb(L.pct).click();
  check("the percent button", (await styleOf("C2")).nf === "0%" && (await shown("C2")) === "13500%", await shown("C2"));
  await go("D2"); await tb(L.more).click();
  check("more decimals turns General into 0.0", (await styleOf("D2")).nf === "0.0" && (await shown("D2")) === (italian ? "150,0" : "150.0"), await shown("D2"));
  await tb(L.more).click(); check("and again, 0.00", (await styleOf("D2")).nf === "0.00");
  await go("D3"); await tb(L.nf).click(); await page.locator(".menu-item", { hasText: italian ? "Data ISO" : "Date ISO" }).click();
  check("a format picked from the menu", (await styleOf("D3")).nf === "yyyy-mm-dd" && (await shown("D3")) === "1900-03-30", await shown("D3"));
  // typed dates, times and percentages
  await type("G1", "2026-12-01");
  check("a typed date becomes a date", (await cell("G1")).v === 46357 && (await styleOf("G1")).nf === "yyyy-mm-dd" && (await shown("G1")) === "2026-12-01");
  await type("G2", italian ? "01/12/2026" : "12/01/2026");
  check("a typed date in the language's order", (await cell("G2")).v === 46357 && (await shown("G2")) === (italian ? "01/12/2026" : "12/01/2026"), await shown("G2"));
  await type("G3", "12:30"); check("a typed time", Math.abs((await cell("G3")).v - 0.5208333333) < 1e-9 && (await shown("G3")) === "12:30");
  await type("G4", italian ? "12,5%" : "12.5%"); check("a typed percentage", (await cell("G4")).v === 0.125 && (await styleOf("G4")).nf === "0.0%" && (await shown("G4")) === (italian ? "12,5%" : "12.5%"), await shown("G4"));
  await type("G5", "1234.5"); await go("G5"); await press("Control+1");
  check("Ctrl+1 opens Format cells", await page.locator(".dialog .nf-body").count() === 1);
  await page.locator(".nf-cat", { hasText: italian ? "Percentuale" : "Percentage" }).click();
  check("the dialog previews the format", (await page.textContent(".nf-preview")).includes("%"), await page.textContent(".nf-preview"));
  await page.locator(".dialog .btn.primary").click();
  check("and applies it", (await styleOf("G5")).nf === "0.00%" && (await shown("G5")).includes("123450"), await shown("G5"));
  // custom code typed in the dialog
  await page.waitForSelector(".scrim", { state: "detached" });
  await go("G5"); await press("Control+1"); await page.fill(".nf-main input.field:not(.short)", '0.0" units"'); await page.locator(".dialog .btn.primary").click();
  check("a custom code", (await styleOf("G5")).nf === '0.0" units"' && (await shown("G5")) === (italian ? "1234,5 units" : "1234.5 units"), await shown("G5"));
  // text style
  await go("A2"); await tb(italian ? "Centra" : "Center").click(); check("alignment", (await styleOf("A2")).al === "c");
  await tb(L.wrap).click(); check("wrap text", (await styleOf("A2")).w === true);
  await type("A8", "A long text that has to wrap onto several lines in this narrow column"); await go("A8"); const h0 = await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).rows.size(7));
  await tb(L.wrap).click(); const h1 = await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).rows.size(7));
  check("the row grows to fit wrapped text", h1 > h0 + 15, `${h0} → ${h1}`);
  await press("Control+z"); check("one undo takes both the wrap and the height back", (await styleOf("A8")).w === undefined && (await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).rows.size(7))) === h0);
  // borders
  await go("A2:B3"); await tb(L.borders).click(); await page.locator(".menu-item", { hasText: italian ? "Tutti i bordi" : "All borders" }).click();
  const bd = (await styleOf("A2")).bd; check("all borders", bd && bd.t && bd.r && bd.b && bd.l);
  await go("A2:B3"); await tb(L.borders).click(); await page.locator(".menu-item", { hasText: italian ? "Nessun bordo" : "No borders" }).click();
  check("no borders", (await styleOf("A2")).bd === undefined);
  await go("D1:E1"); await tb(L.borders).click(); await page.locator(".menu-item", { hasText: italian ? "Bordo esterno" : "Outside borders" }).click();
  check("outside borders only on the edge", (await styleOf("D1")).bd.l && !(await styleOf("D1")).bd.r && (await styleOf("E1")).bd.r && !(await styleOf("E1")).bd.l);
  // whole column
  await page.mouse.click(...(await (async () => { const b = await page.locator("#grid-scroll").boundingBox(); return [b.x + 52 + 88 * 7 + 40, b.y + 12]; })()));
  check("a column header selects the column", (await page.inputValue("#name-box")) === "H:H");
  await tb(L.fill).click(); await page.locator(`.pal-swatch[title="#ffb224"]`).click();
  const cells = await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).cells.size), cs = await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).colStyles.size);
  check("formatting a whole column makes no million cells", cs === 1 && cells < 200, `${cells} cells, ${cs} column style`);
  await type("H5", "7"); check("typing in a formatted column takes its format", (await styleOf("H5")).fl === "#ffb224");
  // clear formatting keeps values
  await go("B2:B5"); await tb(L.clear).click(); check("clear formatting keeps the content", (await styleOf("B2")).nf === undefined && (await cell("B2")).v === 120);
  // Delete keeps formatting
  await go("A1"); await press("Delete"); check("Delete clears the content but keeps the formatting", (await cell("A1")).v === undefined && (await styleOf("A1")).fl === "#30a46c");
  // saved
  await page.waitForTimeout(1200);
  const saved = JSON.parse(await page.evaluate(async () => (await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content));
  check("the file keeps the styles", Array.isArray(saved.styles) && saved.styles.length > 3 && saved.sheets[0].colStyles && saved.sheets[0].cells.A1.s > 0, `${(saved.styles || []).length} styles`);
  await page.click("#sheet-back"); await page.waitForSelector("#home.shown .doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  check("and they are back after reopening", (await styleOf("G1")).nf === "yyyy-mm-dd" && (await styleOf("H9")).fl === "#ffb224" && (await shown("G1")) === "2026-12-01");
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

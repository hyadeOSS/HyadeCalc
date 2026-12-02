// End-to-end check of step 3 (formulas) against the dev server: node test/step3.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, italian = process.argv[3] === "it";
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForSelector(".doc-card", { timeout: 8000 });
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click();
  await page.waitForSelector("#sheet.shown");
  const cell = ref => page.evaluate(r => { const M = HyadeCalcModel, p = M.parseRef(r), x = HyadeCalc.workbook.model.sheet(HyadeCalc.Grid.sheetIndex).get(p.r, p.c); return x ? JSON.parse(JSON.stringify(x)) : null; }, ref);
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  const type = async (ref, text) => { await go(ref); await page.keyboard.type(text); await page.keyboard.press("Enter"); };
  const fx = () => page.inputValue("#fx-input");
  const press = k => page.keyboard.press(k);
  const SUM = italian ? "SOMMA" : "SUM", sep = italian ? ";" : ",";

  // formulas from the file are calculated on open
  await go("E2");
  check("a formula in the file is calculated and its text shows in the bar", (await cell("E2")).v === 405 && (await fx()) === `=${SUM}(B2:D2)`, await fx());
  // typing a formula
  await type("G1", `=${SUM}(B2:B5)`);
  check("typing a formula gives its value", (await cell("G1")).v === 1240 && (await cell("G1")).f === "SUM(B2:B5)");
  await type("B2", "0");
  check("changing an input updates the formula", (await cell("G1")).v === 1120);
  await type("G2", "=1/0");
  check("an error is a value, shown as such", (await cell("G2")).v.err === "#DIV/0!");
  await type("G3", `=IF(G1>1000${sep}"big"${sep}"small")`);
  check("IF with text works", (await cell("G3")).v === "big" && (await cell("G3")).f === 'IF(G1>1000,"big","small")', JSON.stringify(await cell("G3")));
  await type("G4", `=${SUM}(1${sep}2.5)`.replace("2.5", italian ? "2,5" : "2.5"));
  check("decimals follow the language", (await cell("G4")).v === 3.5 && (await cell("G4")).f === "SUM(1,2.5)", JSON.stringify(await cell("G4")));
  if (italian) {
    await type("G5", "2,5");
    check("a number typed with a comma is a number", (await cell("G5")).v === 2.5);
    await go("G5"); check("and is shown with a comma in the bar", (await fx()) === "2,5");
    await go("G4"); check("a formula is shown in Italian in the bar", (await fx()) === "=SOMMA(1;2,5)", await fx());
    await type("G6", "=sum(1;2)");
    check("English names are accepted too", (await cell("G6")).v === 3 && (await cell("G6")).f === "SUM(1,2)");
  }
  // a formula that can't be read keeps the editor open
  await go("H1"); await page.keyboard.type(`=${SUM}(`); await press("Enter");
  check("an unreadable formula keeps the editor open with a reason", await page.locator(".edit-error:not(.hidden)").count() === 1 && await page.locator("#cell-editor:not(.hidden)").count() === 1);
  check("and writes nothing", (await cell("H1")) === null);
  await press("Escape");
  check("Esc cancels", await page.locator("#cell-editor.hidden").count() === 1);
  // suggestions
  await go("H2"); await page.keyboard.type("=" + (italian ? "SOMMA.S" : "SUMI"));
  const labels = await page.locator(".suggest-item").allTextContents();
  check("suggestions list the matching functions", labels.length >= 1 && labels.some(l => l.startsWith(italian ? "SOMMA.SE" : "SUMIF")), labels.join(" | "));
  await press("Tab");
  check("Tab accepts a suggestion", (await page.inputValue("#cell-editor")).startsWith("=" + (italian ? "SOMMA.SE(" : "SUMIF(")), await page.inputValue("#cell-editor"));
  await press("Escape"); await press("Escape");
  // F4
  await go("H3"); await page.keyboard.type("=A1+B2");
  await page.evaluate(() => document.getElementById("cell-editor").setSelectionRange(3, 3));
  await press("F4");
  check("F4 makes a reference absolute", (await page.inputValue("#cell-editor")) === "=$A$1+B2", await page.inputValue("#cell-editor"));
  await press("F4"); await press("F4"); await press("F4");
  check("and cycles back", (await page.inputValue("#cell-editor")) === "=A1+B2");
  await press("Escape");
  // references coloured
  await go("H3"); await page.keyboard.type("=B2+C3:D4");
  const refs = await page.evaluate(() => HyadeCalc.Grid.editRefs.map(r => `${r.r1},${r.c1}-${r.r2},${r.c2}`));
  check("the references of the formula being edited are known to the grid", refs.join("|") === "1,1-1,1|2,2-3,3", refs.join("|"));
  await press("Escape");
  // pointing with the mouse
  await go("H4"); await page.keyboard.type("=" + SUM + "(");
  const box = await page.locator("#grid-scroll").boundingBox();
  const cellXY = (c, r) => [box.x + 52 + (c + 0.5) * 88, box.y + 24 + (r + 0.5) * 20];     // columns are 88 wide and rows 20 high (nothing resized in this file)
  const [x1, y1] = cellXY(1, 2), [x2, y2] = cellXY(3, 3);
  await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 3 }); await page.mouse.up();
  check("clicking and dragging while writing a formula adds a range", (await page.inputValue("#cell-editor")) === `=${SUM}(B3:D4`, await page.inputValue("#cell-editor"));
  await page.keyboard.type(")"); await press("Enter");
  check("and the formula works", (await cell("H4")).v === 80 + 95 + 90 + 900 + 900 + 900 && (await cell("H4")).f === "SUM(B3:D4)", JSON.stringify(await cell("H4")));
  // copy and paste a formula: the references move
  const tsv = await (async () => { await go("E2"); return page.evaluate(() => { const dt = new DataTransfer(); document.getElementById("grid-scroll").dispatchEvent(new ClipboardEvent("copy", { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData("text/plain"); }); })();
  await go("F3");
  await page.evaluate(t => { const dt = new DataTransfer(); dt.setData("text/plain", t); document.getElementById("grid-scroll").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, tsv);
  check("a pasted formula moves its references", (await cell("F3")).f === "SUM(C3:E3)", JSON.stringify(await cell("F3")));
  // cut keeps them
  await go("E2");
  await page.evaluate(() => { const dt = new DataTransfer(); document.getElementById("grid-scroll").dispatchEvent(new ClipboardEvent("cut", { clipboardData: dt, bubbles: true, cancelable: true })); window.__tsv = dt.getData("text/plain"); });
  await go("J9");
  await page.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", window.__tsv); document.getElementById("grid-scroll").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  check("cut and paste keeps the references (the formula moved)", (await cell("J9")).f === "SUM(B2:D2)" && (await cell("E2")) === null, JSON.stringify(await cell("J9")));
  await press("Control+z"); await press("Control+z");
  // fill down / right
  await type("K1", "=A1&\"x\""); await go("K1:K3"); await press("Control+d");
  check("Ctrl+D fills a formula down, adjusting it", (await cell("K3")).f === 'A3&"x"', JSON.stringify(await cell("K3")));
  await type("L1", "=B1"); await go("L1:N1"); await press("Control+r");
  check("Ctrl+R fills right", (await cell("N1")).f === "D1");
  // a loop
  await type("P1", "=P1+1");
  check("a cell that reads itself is #CIRC!", (await cell("P1")).v.err === "#CIRC!");
  check("the status bar warns about it", (await page.textContent("#stats")).includes(italian ? "Riferimento circolare" : "Circular reference"));
  await type("P1", "5");
  check("the warning goes when it is fixed", !(await page.textContent("#stats")).includes(italian ? "circolare" : "Circular"));
  // undo restores values
  await type("B3", "1000"); const before = (await cell("E3")).v; await press("Control+z");
  check("undo recalculates", (await cell("E3")).v !== before);
  // saved with values
  await page.waitForFunction(() => document.getElementById("save-state").textContent !== "Unsaved changes" && document.getElementById("save-state").textContent !== "Saving…", null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const saved = JSON.parse(await page.evaluate(async () => (await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content));
  check("the file keeps formulas in English and their values", saved.sheets[0].cells.G1.f === "SUM(B2:B5)" && saved.sheets[0].cells.G1.v !== undefined && saved.sheets[0].cells.G2.v.err === "#DIV/0!", JSON.stringify(saved.sheets[0].cells.G1));
  // reopen
  await page.click("#sheet-back"); await page.waitForSelector("#home.shown .doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  check("reopening calculates again", (await cell("G1")).v === saved.sheets[0].cells.G1.v && (await cell("G2")).v.err === "#DIV/0!");
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

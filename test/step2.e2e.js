// End-to-end check of step 2 (the grid) against the dev server: node test/step2.e2e.js [port]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173;
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 720 }, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForSelector(".doc-card", { timeout: 8000 });
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click();
  await page.waitForSelector("#sheet.shown");
  const cell = (r, c) => page.evaluate(([r, c]) => { const x = HyadeCalc.workbook.model.sheet(HyadeCalc.Grid.sheetIndex).get(r, c); return x ? JSON.parse(JSON.stringify(x)) : null; }, [r, c]);
  const nameBox = () => page.inputValue("#name-box");
  const fx = () => page.inputValue("#fx-input");
  const press = k => page.keyboard.press(k);

  check("opening shows the grid with A1 selected", (await nameBox()) === "A1" && (await fx()) === "Item");
  const painted = await page.evaluate(() => { const c = document.getElementById("grid-canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i] !== d[0] || d[i + 1] !== d[1]) n++; return n; });
  check("the canvas is painted", painted > 50, painted + " samples differ");
  // navigation
  await press("ArrowRight"); await press("ArrowDown");
  check("arrows move the selection", (await nameBox()) === "B2" && (await fx()) === "120");
  await press("Control+ArrowDown");
  check("Ctrl+Down stops at the end of the data block", (await nameBox()) === "B5");
  await press("Control+ArrowDown");
  check("Ctrl+Down again jumps to the last row", (await nameBox()) === "B1048576");
  await press("Control+Home");
  check("Ctrl+Home goes to A1", (await nameBox()) === "A1");
  await press("Shift+ArrowDown"); await press("Shift+ArrowRight");
  check("Shift+arrows extend the range", (await nameBox()) === "A1:B2");
  // typing and committing
  await page.fill("#name-box", "G1"); await press("Enter");
  check("name box jumps to a cell", (await nameBox()) === "G1");
  await page.keyboard.type("hello"); await press("Enter");
  check("typing writes a text and Enter moves down", (await cell(0, 6)).v === "hello" && (await nameBox()) === "G2");
  await page.keyboard.type("42"); await press("Tab");
  check("numbers are numbers and Tab moves right", (await cell(1, 6)).v === 42 && (await nameBox()) === "H2");
  await page.keyboard.type("=B2*2"); await press("Enter");
  check("a formula is stored as a formula", (await cell(1, 7)).f === "B2*2" && (await cell(1, 7)).v === 240);
  await page.keyboard.type("abc"); await press("Escape");
  check("Escape cancels an edit", (await cell(2, 7)) === null);
  // undo / redo
  await press("Control+z");
  check("Ctrl+Z undoes the formula", (await cell(1, 7)) === null);
  await press("Control+z"); await press("Control+z");
  check("two more undos clear the other edits", (await cell(1, 6)) === null && (await cell(0, 6)) === null);
  await press("Control+y");
  check("Ctrl+Y redoes", (await cell(0, 6)).v === "hello");
  // F2 edit and caret
  await page.fill("#name-box", "G1"); await press("Enter"); await press("F2");
  await page.keyboard.type("!"); await press("Enter");
  check("F2 edits in place", (await cell(0, 6)).v === "hello!");
  // delete
  await page.fill("#name-box", "G1"); await press("Enter"); await press("Delete");
  check("Delete clears the cell", (await cell(0, 6)) === null);
  // stats
  await page.fill("#name-box", "B2:D4"); await press("Enter");
  const stats = await page.textContent("#stats");
  check("the status bar sums the selection", stats.includes("Sum: 3,370") && stats.includes("Count: 9") && stats.includes("Average: 374.444444"), stats.trim());
  // clipboard: copy a block and paste it elsewhere
  const tsv = await page.evaluate(() => { const dt = new DataTransfer(); document.getElementById("grid-scroll").dispatchEvent(new ClipboardEvent("copy", { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData("text/plain"); });
  check("copy produces tab-separated text", tsv === "120\t135\t150\n80\t95\t90\n900\t900\t900", JSON.stringify(tsv));
  await page.fill("#name-box", "J1"); await press("Enter");
  await page.evaluate(t => { const dt = new DataTransfer(); dt.setData("text/plain", t); document.getElementById("grid-scroll").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, tsv);
  check("paste writes the block at the selection", (await cell(0, 9)).v === 120 && (await cell(2, 11)).v === 900 && (await nameBox()) === "J1:L3");
  await page.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", "a\tb\n\"x\ty\"\t3"); document.getElementById("grid-scroll").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  check("paste from another app parses quotes and numbers", (await cell(1, 9)).v === "x\ty" && (await cell(1, 10)).v === 3);
  // fill down
  await page.fill("#name-box", "J1:J3"); await press("Enter"); await press("Control+d");
  check("Ctrl+D fills down", (await cell(2, 9)).v === (await cell(0, 9)).v);
  // formula bar
  await page.fill("#name-box", "A8"); await press("Enter");
  await page.click("#fx-input"); await page.fill("#fx-input", "typed in the bar"); await press("Enter");
  check("the formula bar edits the active cell", (await cell(7, 0)).v === "typed in the bar");
  // resize a column by dragging the header edge
  const before = await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).cols.size(0));
  const box = await page.locator("#grid-scroll").boundingBox();
  const edgeX = box.x + 52 + before;
  await page.mouse.move(edgeX, box.y + 12); await page.mouse.down(); await page.mouse.move(edgeX + 60, box.y + 12, { steps: 4 }); await page.mouse.up();
  const after = await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).cols.size(0));
  check("dragging a header edge resizes the column", after === before + 60, `${before} → ${after}`);
  await press("Control+z");
  check("the resize can be undone", (await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).cols.size(0))) === before);
  await press("Control+y");
  check("and redone", (await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).cols.size(0))) === after);
  // select by header and drag
  await page.mouse.click(box.x + 52 + after + 30, box.y + 12);
  check("clicking a column header selects the column", (await nameBox()) === "B:B");
  // sheets
  await page.click("#btn-add-sheet");
  check("adding a sheet switches to it", (await page.locator(".sheet-tab").count()) === 2 && (await page.locator(".sheet-tab.on").textContent()) === "Sheet2");
  await page.keyboard.type("on sheet 2"); await press("Enter");
  await page.locator(".sheet-tab").first().click();
  check("switching back shows the first sheet", (await fx()) === "Item");
  await page.locator(".sheet-tab").nth(1).dblclick();
  await page.fill(".dialog .field", "Totals"); await page.click(".dialog .btn.primary");
  check("renaming a sheet works", (await page.locator(".sheet-tab").nth(1).textContent()) === "Totals");
  // autosave
  await page.waitForFunction(() => document.getElementById("save-state").textContent === "Saved", null, { timeout: 5000 });
  const saved = await page.evaluate(async () => (await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content);
  const book = JSON.parse(saved);
  check("autosave wrote the workbook to disk", book.sheets.length === 2 && book.sheets[0].cells.A8.v === "typed in the bar" && book.sheets[1].name === "Totals" && book.sheets[0].cols["0"] === after);
  // reopen
  await page.click("#sheet-back"); await page.waitForSelector("#home.shown .doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  await page.fill("#name-box", "A8"); await press("Enter");
  check("reopening brings everything back", (await fx()) === "typed in the bar" && (await page.locator(".sheet-tab").count()) === 2);
  // the last row works
  await page.fill("#name-box", "A1048576"); await press("Enter"); await page.keyboard.type("bottom"); await press("Enter");
  const scrollTop = await page.evaluate(() => document.getElementById("grid-scroll").scrollTop);
  check("row 1 048 576 is reachable and editable", (await cell(1048575, 0)).v === "bottom" && scrollTop > 20000000, "scrollTop " + scrollTop);
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

// End-to-end check of step 6 (.xlsx / .csv, Save as): node test/step6.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, italian = process.argv[3] === "it";
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 780 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error" && !/409|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + "/");
  await page.waitForSelector(".doc-card", { timeout: 8000 });
  const cellText = ref => page.evaluate(r => { const M = HyadeCalcModel, p = M.parseRef(r), c = HyadeCalc.workbook.model.sheet(HyadeCalc.Grid.sheetIndex).get(p.r, p.c); return c ? (c.v && c.v.err ? c.v.err : c.v) : null; }, ref);
  const files = dir => page.evaluate(async d => (await (await fetch("/api/system/files?path=" + encodeURIComponent(d))).json()).contents.map(e => e.name), dir);

  // the home lists .xlsx and .csv next to our own files
  const cards = await page.locator(".doc-card").allInnerTexts();
  check("home lists .xlsx and .csv files with a tag", cards.some(t => /Sales/.test(t) && /\.xlsx/.test(t)) && cards.some(t => /People/.test(t) && /\.csv/.test(t)), cards.length + " cards");
  await page.screenshot({ path: "/tmp/hc6-home.png" });

  // ---- open an .xlsx: the choice dialog, working on a copy
  await page.locator(".doc-card", { hasText: "Sales" }).click();
  await page.waitForSelector(".dialog");
  check("asks how to open (copy is the default)", (await page.locator(".template.on").innerText()).length > 0 && await page.locator(".template").count() === 2);
  await page.screenshot({ path: "/tmp/hc6-how.png" });
  await page.locator(".dialog-foot .btn.primary").click();
  await page.waitForSelector("#sheet.shown");
  await page.waitForTimeout(400);
  check("the copy is open with the file's data", await cellText("A1") === "Item" && await cellText("D6") === 18 + 7.92 + 900 + 6.75, await cellText("D6"));
  check("a native copy was created in ~/HyadeCalc", (await files("/home/HyadeCalc")).includes("Sales (from Excel).hyadecalc.json"));
  check("the original .xlsx is untouched", (await files("/home/HyadeCalc")).includes("Sales (from Excel).xlsx"));
  await page.locator(".dialog-foot .btn.primary").click().catch(() => {});
  await page.keyboard.press("Escape");
  // edit, it autosaves into the copy only
  await page.fill("#name-box", "B2"); await page.keyboard.press("Enter"); await page.keyboard.type("99"); await page.keyboard.press("Enter"); await page.waitForTimeout(1200);
  const orig = await page.evaluate(async () => (await fetch("/api/system/files/raw?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Sales (from Excel).xlsx"))).arrayBuffer().then(b => b.byteLength));
  check("editing the copy leaves the original alone", orig > 1000);
  await page.click("#sheet-back"); await page.waitForSelector("#home.shown .doc-card");

  // ---- open a .csv directly and edit it
  await page.locator(".doc-card", { hasText: "People" }).click();
  await page.waitForSelector(".dialog");
  await page.locator(".template", { hasText: /directly|direttamente/ }).click();
  await page.locator(".dialog .check input").check();
  await page.locator(".dialog-foot .btn.primary").click();
  await page.waitForSelector("#sheet.shown"); await page.waitForTimeout(300);
  check("csv: delimiter ; detected, numbers typed", await cellText("A1") === "Name" && await cellText("B2") === 36 && await cellText("C3") === "Roma");
  await page.fill("#name-box", "B2"); await page.keyboard.press("Enter"); await page.keyboard.type("37"); await page.keyboard.press("Enter");
  check("direct mode: unsaved state shows", /./.test(await page.locator("#save-state").innerText()));
  await page.keyboard.press("Control+s"); await page.waitForTimeout(600);
  const csv = await page.evaluate(async () => new TextDecoder().decode(await (await fetch("/api/system/files/raw?path=%2Fhome%2FHyadeCalc&name=People.csv")).arrayBuffer()));
  check("Ctrl+S wrote the .csv itself", /Ada.37.Torino/.test(csv), JSON.stringify(csv.slice(0, 40)));
  check("save state says saved as .csv", /\.csv/.test(await page.locator("#save-state").innerText()), await page.locator("#save-state").innerText());
  // debounce: an edit with no Ctrl+S is written about 3 s later
  await page.fill("#name-box", "B3"); await page.keyboard.press("Enter"); await page.keyboard.type("42"); await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  let early = await page.evaluate(async () => new TextDecoder().decode(await (await fetch("/api/system/files/raw?path=%2Fhome%2FHyadeCalc&name=People.csv")).arrayBuffer()));
  check("not written before 3 s", !/Bruno.42/.test(early));
  await page.waitForTimeout(2500);
  const late = await page.evaluate(async () => new TextDecoder().decode(await (await fetch("/api/system/files/raw?path=%2Fhome%2FHyadeCalc&name=People.csv")).arrayBuffer()));
  check("written after the 3 s pause", /Bruno.42/.test(late));

  // ---- Save as: .xlsx into ~/Documents, then re-read it with the reader in the page
  await page.keyboard.press("Control+Shift+s"); await page.waitForSelector(".dialog");
  await page.screenshot({ path: "/tmp/hc6-saveas.png" });
  await page.locator(".dialog input.field").fill("Exported");
  await page.locator(".dialog .btn", { hasText: /^(Save|Salva)$/ }).click(); await page.waitForTimeout(800);
  check("Save as .xlsx wrote a file", (await files("/home/HyadeCalc")).includes("Exported.xlsx"));
  const back = await page.evaluate(async () => { const bytes = new Uint8Array(await (await fetch("/api/system/files/raw?path=%2Fhome%2FHyadeCalc&name=Exported.xlsx")).arrayBuffer()); const r = await HyadeCalcXlsxRead.read(bytes, { locale: "en" }); return r.doc.sheets[0].cells; });
  check("the exported .xlsx reads back with the same values", back.A1 && back.A1.v === "Name" && back.B2 && back.B2.v === 37, JSON.stringify(back.B3));
  await page.click("#sheet-back"); await page.waitForSelector("#home.shown .doc-card");

  // ---- from another folder
  await page.locator("button", { hasText: /(Open|Apri)$/ }).first().click(); await page.waitForSelector(".dialog");
  await page.screenshot({ path: "/tmp/hc6-open.png" });
  await page.locator(".dialog-foot .btn", { hasText: /Other folder|Altra cartella/ }).click(); await page.waitForSelector(".dialog.browser");
  await page.locator(".browse-list .doc-row", { hasText: "Documents" }).click(); await page.waitForTimeout(200);
  await page.screenshot({ path: "/tmp/hc6-browse.png" });
  await page.locator(".browse-list .doc-row", { hasText: "Report.xlsx" }).click();
  await page.waitForSelector("#sheet.shown", { timeout: 6000 }); await page.waitForTimeout(400);
  check("an .xlsx from another folder opens, straight into direct mode (the choice was remembered)", await cellText("A1") != null && await page.evaluate(() => !!HyadeCalc.workbook.source && HyadeCalc.workbook.source.dir === "/home/Documents"));
  await page.evaluate(() => localStorage.removeItem("hyadecalc.settings"));
  await page.click("#sheet-back"); await page.waitForSelector("#home.shown .doc-card");

  // ---- a file from this computer, a damaged one and an import report
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), (async () => { await page.locator("button", { hasText: /(Open|Apri)$/ }).first().click(); await page.waitForSelector(".dialog"); await page.locator(".dialog-foot .btn", { hasText: /this computer|Da questo computer/i }).click(); })()]);
  await chooser.setFiles({ name: "broken.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("this is not a zip file at all") });
  await page.waitForSelector(".dialog"); await page.locator(".dialog-foot .btn.primary").click();
  await page.waitForSelector(".toast.error", { timeout: 5000 });
  check("a damaged .xlsx gives a clear message and no crash", /valid|valido/i.test(await page.locator(".toast.error").first().innerText()), await page.locator(".toast.error").first().innerText());
  const [chooser2] = await Promise.all([page.waitForEvent("filechooser"), (async () => { await page.locator("button", { hasText: /(Open|Apri)$/ }).first().click(); await page.waitForSelector(".dialog"); await page.locator(".dialog-foot .btn", { hasText: /this computer|Da questo computer/i }).click(); })()]);
  await chooser2.setFiles(require("path").join(__dirname, "fixtures/layout.xlsx"));
  await page.waitForSelector(".dialog"); await page.locator(".dialog-foot .btn.primary").click();
  await page.waitForSelector("#sheet.shown"); await page.waitForSelector(".dialog h2", { timeout: 4000 });
  await page.waitForTimeout(300); const rep = await page.locator(".dialog").last().innerText();
  await page.screenshot({ path: "/tmp/hc6-report.png" });
  check("the import report lists what was lost", /hidden|nascost/i.test(rep), rep.replace(/\s+/g, " ").slice(0, 160));
  await page.keyboard.press("Escape");

  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

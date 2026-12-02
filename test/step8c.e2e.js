// End-to-end check of step 8c (find and replace, command search, toolbar overflow, shortcuts): node test/step8c.e2e.js [port] [it]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173, it = process.argv[3] === "it";
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 780 } })).newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForSelector(".doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown");
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  const at = ref => page.evaluate(r => { const p = HyadeCalcModel.parseRef(r), c = HyadeCalc.workbook.model.sheet(0).get(p.r, p.c); return c ? { v: c.v, nf: c.s ? HyadeCalc.workbook.model.style(c.s).nf : null } : null; }, ref);
  const active = () => page.evaluate(() => { const a = HyadeCalc.Grid.active(); return HyadeCalcModel.formatRef(a.r, a.c); });
  // ---- find
  await go("A1"); await page.keyboard.press("Control+f"); await page.waitForSelector(".find-panel:not(.hidden)");
  await page.locator(".find-panel input.field").first().fill("o");
  await page.waitForTimeout(150);
  check("find counts the matches", /\d/.test(await page.locator(".find-count").innerText()), await page.locator(".find-count").innerText());
  await page.keyboard.press("Enter"); const first = await active(); await page.keyboard.press("Enter"); const second = await active();
  check("Enter steps from one match to the next", first !== second, first + " → " + second);
  await page.screenshot({ path: "/tmp/hc8c-find.png" });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+h"); await page.waitForSelector(".find-panel:not(.hidden) .find-row:nth-child(2):not(.hidden)");
  const inputs = page.locator(".find-panel input.field"); await inputs.nth(0).fill("Milk"); await inputs.nth(1).fill("Cheese");
  await page.locator(".find-panel .btn", { hasText: /Replace all|Sostituisci tutto/ }).click(); await page.waitForTimeout(250);
  check("replace all changes the cells (one undo step)", (await at("A3")).v === "Cheese");
  await page.keyboard.press("Escape"); await page.waitForTimeout(100); await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  check("undo puts Milk back", (await at("A3")).v === "Milk");
  // ---- command search
  await go("B2"); await page.keyboard.press("Control+k"); await page.waitForSelector(".cmd-box input");
  await page.locator(".cmd-box input").fill(it ? "ordina" : "sort"); await page.waitForTimeout(150);
  check("command search lists matching commands", (await page.locator(".cmd-item").count()) >= 2, (await page.locator(".cmd-item .cmd-label").allInnerTexts()).join(" | "));
  await page.screenshot({ path: "/tmp/hc8c-commands.png" });
  await page.keyboard.press("Enter"); await page.waitForTimeout(400);
  check("Enter runs the first one (sorted by Q1)", await page.evaluate(() => { const m = HyadeCalc.workbook.model.sheet(0); return m.get(1, 1).v <= m.get(2, 1).v; }));
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200);
  await page.keyboard.press("Shift"); await page.keyboard.press("Shift"); await page.waitForTimeout(200);
  check("tapping Shift twice opens it too", await page.locator(".cmd-box").count() === 1); await page.keyboard.press("Escape");
  // ---- shortcuts
  await go("G10"); await page.keyboard.press("Control+;"); await page.waitForTimeout(200);
  const d = await at("G10"); check("Ctrl+; enters today's date", d && typeof d.v === "number" && d.v > 40000, JSON.stringify(d));
  await go("C3"); await page.keyboard.press("Control+Space"); await page.waitForTimeout(150);
  check("Ctrl+Space selects the column", await page.evaluate(() => { const w = HyadeCalc.Grid.wholeSelection(); return w && w.axis === "cols" && w.a === 2; }));
  await page.keyboard.press("Shift+Space"); await page.waitForTimeout(150);
  check("Shift+Space selects the row", await page.evaluate(() => { const w = HyadeCalc.Grid.wholeSelection(); return w && w.axis === "rows"; }));
  // ---- the toolbar when the window is narrow
  await page.setViewportSize({ width: 900, height: 700 }); await page.waitForTimeout(500);
  const bar = await page.evaluate(() => { const b = document.getElementById("fmt-bar"); const more = b.querySelector(".more"); return { over: b.scrollWidth > b.clientWidth + 1, more: !!more && !more.classList.contains("hidden") }; });
  check("a narrow window moves controls into a 'more' button, with no sideways scrolling", !bar.over && bar.more, JSON.stringify(bar));
  await page.locator("#fmt-bar .more").click(); await page.waitForSelector(".tb-overflow"); await page.screenshot({ path: "/tmp/hc8c-overflow.png" });
  check("the hidden controls are in the menu", (await page.locator(".tb-overflow > *").count()) >= 3);
  await page.keyboard.press("Escape"); await page.mouse.click(600, 400); await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1500, height: 780 }); await page.waitForTimeout(500);
  check("a wide window shows everything again", await page.evaluate(() => { const b = document.getElementById("fmt-bar"); return b.querySelector(".more").classList.contains("hidden") && !b.querySelector(".tb-hidden"); }));
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

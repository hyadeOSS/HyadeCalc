// screenshots of step 6: node dev/shots6.js [port] (server started with SEED_FILES=1)
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 780 }, deviceScaleFactor: 2 }); const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${process.argv[2] || 4173}/`); await p.waitForSelector(".doc-card");
  await p.screenshot({ path: "/tmp/s6-home.png" });
  await p.locator(".doc-card", { hasText: "Sales" }).click(); await p.waitForSelector(".dialog .template"); await p.waitForTimeout(500);
  await p.screenshot({ path: "/tmp/s6-how.png" });
  await p.locator(".dialog-foot .btn.primary").click(); await p.waitForSelector("#sheet.shown"); await p.waitForTimeout(700);
  await p.keyboard.press("Control+Shift+s"); await p.waitForSelector(".dialog input[autofocus]"); await p.waitForTimeout(500);
  await p.screenshot({ path: "/tmp/s6-saveas.png" }); await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  await p.keyboard.press("Control+p"); await p.waitForSelector(".print-canvas"); await p.waitForTimeout(800);
  await p.screenshot({ path: "/tmp/s6-print.png" }); await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  await p.click("#sheet-back"); await p.waitForSelector("#home.shown .doc-card");
  const [ch] = await Promise.all([p.waitForEvent("filechooser"), (async () => { await p.locator("button", { hasText: /(Open|Apri)$/ }).first().click(); await p.waitForSelector(".dialog"); await p.waitForTimeout(400); await p.screenshot({ path: "/tmp/s6-open.png" }); await p.locator(".dialog-foot .btn", { hasText: /this computer/i }).click(); })()]);
  await ch.setFiles("/home/user/hyadecalc/test/fixtures/layout.xlsx"); await p.waitForSelector(".dialog .template"); await p.waitForTimeout(300); await p.locator(".dialog-foot .btn.primary").click();
  await p.waitForSelector("#sheet.shown"); await p.waitForTimeout(1500); await p.screenshot({ path: "/tmp/s6-report.png" });
  await b.close();
})();

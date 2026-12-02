const { chromium } = require("playwright");
const out = process.argv[2], port = process.env.PORT || 4173;
(async () => {
  const browser = await chromium.launch();
  const shoot = async (theme, name, fn) => {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 720 }, deviceScaleFactor: 2, colorScheme: theme });
    await ctx.addInitScript(t => { try { localStorage.setItem("mwTheme", t); } catch (e) {} }, theme);
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.addStyleTag({ content: `html{background:${theme === "dark" ? "linear-gradient(135deg,#1c2b3a,#2a1f3d)" : "linear-gradient(135deg,#dfe9f3,#f1e6f5)"}}` });
    await page.waitForSelector(".doc-card"); await page.locator(".doc-card", { hasText: "Budget" }).click(); await page.waitForSelector("#sheet.shown"); await page.waitForTimeout(500);
    await fn(page); await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/${name}.png` }); await ctx.close();
  };
  const goto = async (p, ref) => { await p.fill("#name-box", ref); await p.keyboard.press("Enter"); };
  await shoot("dark", "1-grid-dark", async p => { await goto(p, "B2:D4"); });
  await shoot("light", "2-grid-light", async p => { await goto(p, "B2:E5"); });
  await shoot("dark", "3-editing", async p => { await goto(p, "F1"); await p.keyboard.type("Notes about this budget, which are long"); });
  await shoot("dark", "4-two-sheets", async p => { await p.click("#btn-add-sheet"); await p.keyboard.type("hello"); await p.keyboard.press("Enter"); await p.locator(".sheet-tab").first().click(); await goto(p, "A1:E1"); });
  await browser.close();
})();

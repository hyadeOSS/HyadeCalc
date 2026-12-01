const { chromium } = require("playwright");
const out = process.argv[2], port = process.env.PORT || 4173;
(async () => {
  const browser = await chromium.launch();
  const shoot = async (theme, name, fn) => {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 640 }, deviceScaleFactor: 2, colorScheme: theme });
    await ctx.addInitScript(t => { try { localStorage.setItem("mwTheme", t); } catch (e) {} }, theme);
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.addStyleTag({ content: `html{background:${theme === "dark" ? "linear-gradient(135deg,#1c2b3a,#2a1f3d)" : "linear-gradient(135deg,#dfe9f3,#f1e6f5)"}}` });
    await page.waitForSelector(".doc-card"); await page.locator(".doc-card", { hasText: "Budget" }).click(); await page.waitForSelector("#sheet.shown"); await page.waitForTimeout(500);
    await fn(page); await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/${name}.png` }); await ctx.close();
  };
  const go = async (p, ref) => { await p.fill("#name-box", ref); await p.keyboard.press("Enter"); };
  const type = async (p, ref, t) => { await go(p, ref); await p.keyboard.type(t); await p.keyboard.press("Enter"); };
  const IT = port === "4174";
  const S = IT ? "SOMMA" : "SUM", sep = IT ? ";" : ",";
  await shoot("dark", "1-formulas", async p => {
    await type(p, "A7", IT ? "Totale" : "Total"); await type(p, "B7", `=${S}(B2:B5)`); await type(p, "C7", `=${S}(C2:C5)`); await type(p, "D7", `=${S}(D2:D5)`); await type(p, "E7", `=${S}(E2:E5)`);
    await type(p, "A8", IT ? "Media" : "Average"); await type(p, "B8", `=${IT ? "MEDIA" : "AVERAGE"}(B2:B5)`); await type(p, "G2", "=1/0"); await type(p, "G3", "=G3+1");
    await type(p, "A9", IT ? "Stato" : "Status"); await type(p, "B9", `=${IT ? "SE" : "IF"}(E7>4000${sep}"${IT ? "oltre" : "over"}"${sep}"${IT ? "sotto" : "under"}")`);
    await go(p, "E7");
  });
  await shoot("dark", "2-suggestions", async p => { await go(p, "A11"); await p.keyboard.type(IT ? "=SOMMA" : "=SUM"); });
  await shoot("dark", "3-editing-refs", async p => { await go(p, "G6"); await p.keyboard.type(`=${S}(B2:B5)*C2+D4`); });
  await shoot("light", "4-light", async p => { await type(p, "B7", `=${S}(B2:B5)`); await type(p, "B8", `=B7/0`); await go(p, "B7"); });
  await browser.close();
})();

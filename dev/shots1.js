const { chromium } = require("playwright");
const out = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const shot = async (theme, w, h, name, fn) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme });
    await ctx.addInitScript(t => { try { localStorage.setItem("mwTheme", t); } catch (e) {} }, theme);
    const page = await ctx.newPage();
    page.on("console", m => { if (m.type() === "error") errors.push(name + ": " + m.text()); });
    page.on("pageerror", e => errors.push(name + ": " + e.message));
    await page.goto(`http://127.0.0.1:${process.env.PORT || 4173}/`);
    // a dark wallpaper behind the transparent body, as hyadeOS's glass would show
    await page.addStyleTag({ content: `html{background:${theme === "dark" ? "linear-gradient(135deg,#1c2b3a,#2a1f3d)" : "linear-gradient(135deg,#dfe9f3,#f1e6f5)"}}` });
    await fn(page);
    await page.screenshot({ path: `${out}/${name}.png` });
    await ctx.close();
  };
  await shot("dark", 600, 360, "1-splash", async p => { await p.waitForTimeout(700); });
  await shot("dark", 860, 580, "2-home-dark", async p => { await p.waitForSelector(".doc-card", { timeout: 8000 }); await p.waitForTimeout(900); });
  await shot("light", 860, 580, "3-home-light", async p => { await p.waitForSelector(".doc-card", { timeout: 8000 }); await p.waitForTimeout(900); });
  await shot("dark", 860, 580, "4-new-dialog", async p => { await p.waitForSelector(".doc-card"); await p.click(".btn.primary"); await p.fill(".dialog .field", "Sales Q1"); await p.waitForTimeout(500); });
  await shot("dark", 860, 580, "5-row-menu", async p => { await p.waitForSelector(".doc-card"); await p.hover(".doc-card"); await p.click(".doc-card .row-more"); await p.waitForTimeout(400); });
  await shot("dark", 860, 580, "6-guide", async p => { await p.waitForSelector(".doc-card"); await p.click("[data-home-tab=learn]"); await p.waitForTimeout(400); });
  await shot("dark", 860, 580, "7-sheet-placeholder", async p => { await p.waitForSelector(".doc-card"); await p.click(".doc-card"); await p.waitForTimeout(700); });
  await shot("dark", 860, 580, "8-validation", async p => { await p.waitForSelector(".doc-card"); await p.click(".btn.primary"); await p.fill(".dialog .field", "Budget 2026"); await p.click(".dialog .btn.primary"); await p.waitForTimeout(300); });
  await browser.close();
  console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no console errors");
})();

const { chromium } = require("playwright");
const out = process.argv[2], port = process.env.PORT || 4173;
(async () => {
  const browser = await chromium.launch();
  const IT = port === "4174";
  const shoot = async (theme, name, fn) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 700 }, deviceScaleFactor: 2, colorScheme: theme });
    await ctx.addInitScript(t => { try { localStorage.setItem("mwTheme", t); } catch (e) {} }, theme);
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.addStyleTag({ content: `html{background:${theme === "dark" ? "linear-gradient(135deg,#1c2b3a,#2a1f3d)" : "linear-gradient(135deg,#dfe9f3,#f1e6f5)"}}` });
    await page.waitForSelector(".doc-card"); await page.locator(".doc-card", { hasText: "Budget" }).click(); await page.waitForSelector("#sheet.shown"); await page.waitForTimeout(500);
    await fn(page); await page.waitForTimeout(350);
    await page.screenshot({ path: `${out}/${name}.png` }); await ctx.close();
  };
  const go = async (p, ref) => { await p.fill("#name-box", ref); await p.keyboard.press("Enter"); };
  const type = async (p, ref, t) => { await go(p, ref); await p.keyboard.type(t); await p.keyboard.press("Enter"); };
  const tb = (p, label) => p.locator(`#fmt-bar [aria-label="${label}"], #fmt-bar [title="${label}"]`).first();
  const L = IT ? { fill: "Colore di riempimento ▾", text: "Colore del testo ▾", bold: "Grassetto (Ctrl+B)", cur: "Valuta", pct: "Percentuale", merge: "Unisci celle", mc: "Unisci e centra", wrap: "A capo automatico", borders: "Bordi", all: "Tutti i bordi", freeze: "Blocca riquadri", row: "Blocca la prima riga", nf: "Formato numero", size: "Dimensione" }
    : { fill: "Fill colour ▾", text: "Text colour ▾", bold: "Bold (Ctrl+B)", cur: "Currency", pct: "Percent", merge: "Merge cells", mc: "Merge and center", wrap: "Wrap text", borders: "Borders", all: "All borders", freeze: "Freeze panes", row: "Freeze first row", nf: "Number format", size: "Font size" };
  const build = async p => {
    await type(p, "A8", IT ? "Riepilogo trimestrale 2026" : "Quarterly summary 2026");
    await go(p, "A8:E8"); await tb(p, L.merge).click(); await p.locator(".menu-item", { hasText: L.mc }).click();
    await tb(p, L.bold).click(); await tb(p, L.size).click(); await p.locator(".menu-item", { hasText: /^18/ }).click();
    await tb(p, L.fill).click(); await p.locator('.pal-swatch[title="#30a46c"]').click();
    await tb(p, L.text).click(); await p.locator('.pal-swatch[title="#ffffff"]').click();
    await go(p, "A1:E1"); await tb(p, L.bold).click(); await tb(p, L.fill).click(); await p.locator('.pal-swatch[title="#12a594"]').click(); await tb(p, L.text).click(); await p.locator('.pal-swatch[title="#ffffff"]').click();
    await go(p, "B2:E5"); await tb(p, L.cur).click();
    await go(p, "A1:E5"); await tb(p, L.borders).click(); await p.locator(".menu-item", { hasText: L.all }).click();
    await go(p, "A6"); await p.keyboard.type(IT ? "Totale" : "Total"); await p.keyboard.press("Tab");
    for (const c of ["B", "C", "D", "E"]) { await type(p, c + "6", `=${IT ? "SOMMA" : "SUM"}(${c}2:${c}5)`); }
    await go(p, "A6:E6"); await tb(p, L.bold).click(); await tb(p, L.borders).click(); await p.locator(".menu-item", { hasText: IT ? "Bordo superiore" : "Top border" }).click();
    await go(p, "B6:E6"); await tb(p, L.cur).click();
    await type(p, "G1", "2026-12-01"); await type(p, "G2", "0.256"); await go(p, "G2"); await tb(p, L.pct).click();
    await type(p, "G3", IT ? "Nota: in euro" : "Note: in dollars");
    await go(p, "G3"); await tb(p, L.wrap).click();
    await go(p, "A1"); await tb(p, L.freeze).click(); await p.locator(".menu-item", { hasText: L.row }).click();
    await go(p, "B2");
  };
  await shoot("dark", "1-formatted-dark", build);
  await shoot("light", "2-formatted-light", build);
  await shoot("dark", "3-number-menu", async p => { await build(p); await go(p, "C3"); await tb(p, L.nf).click(); });
  await shoot("dark", "4-format-dialog", async p => { await build(p); await go(p, "G1"); await p.keyboard.press("Control+1"); });
  await shoot("dark", "5-palette", async p => { await build(p); await go(p, "B3:D4"); await tb(p, L.fill).click(); });
  await browser.close();
})();

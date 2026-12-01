const { chromium } = require("playwright");
const fs = require("fs");
const out = process.argv[2], port = process.env.PORT || 4173;
(async () => {
  const browser = await chromium.launch();
  const IT = port === "4174";
  const shoot = async (theme, name, fn) => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 740 }, deviceScaleFactor: 2, colorScheme: theme });
    await ctx.addInitScript(t => { try { localStorage.setItem("mwTheme", t); } catch (e) {} }, theme);
    const page = await ctx.newPage();
    await ctx.request.get(`http://127.0.0.1:${port}/__reset`);
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.addStyleTag({ content: `html{background:${theme === "dark" ? "linear-gradient(135deg,#1c2b3a,#2a1f3d)" : "linear-gradient(135deg,#dfe9f3,#f1e6f5)"}}` });
    await page.waitForSelector(".doc-card"); await page.locator(".doc-card", { hasText: "Budget" }).click(); await page.waitForSelector("#sheet.shown"); await page.waitForTimeout(500);
    await fn(page); await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}.png` }); await ctx.close();
  };
  const go = async (p, ref) => { await p.fill("#name-box", ref); await p.keyboard.press("Enter"); };
  const tb = (p, label) => p.locator(`#fmt-bar [aria-label="${label}"], #fmt-bar [title="${label}"]`).first();
  const L = IT ? { chart: "Inserisci grafico", image: "Inserisci immagine", col: "Colonne", line: "Linee", pie: "Torta" } : { chart: "Insert chart", image: "Insert picture", col: "Column", line: "Line", pie: "Pie" };
  const upd = (p, patch) => p.evaluate(patch => { const wb = HyadeCalc.workbook.model, l = wb.sheet(0).objects; wb.updateObject(0, l[l.length - 1].id, patch); HyadeCalc.Grid.onChange(); }, patch);
  const logo = fs.readFileSync("/tmp/hc-logo.png");
  const build = async p => {
    await go(p, "B3"); await tb(p, L.chart).click(); await p.locator(".menu-item", { hasText: new RegExp(L.col + "$") }).click(); await upd(p, { w: 430, h: 262, title: IT ? "Spesa per trimestre" : "Quarterly spend" });
    await go(p, "A1:D4"); await tb(p, L.chart).click(); await p.locator(".menu-item", { hasText: new RegExp(L.line + "$") }).click(); await upd(p, { r: 14, c: 6, w: 430, h: 262, title: IT ? "Andamento" : "Trend", smooth: true, labels: false });
    await go(p, "A1:B5"); await tb(p, L.chart).click(); await p.locator(".menu-item", { hasText: new RegExp(L.pie + "$") }).click(); await upd(p, { r: 8, c: 0, dx: 6, dy: 4, w: 330, h: 262, title: IT ? "Quota Q1" : "Share of Q1", labels: true, legend: "right" });
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), tb(p, L.image).click()]); await fc.setFiles("/tmp/hc-logo.png"); await p.waitForSelector(".obj.image");
    await upd(p, { r: 8, c: 4, dx: 4, dy: 4, w: 236, h: 148, alt: "HyadeCalc" });
    await go(p, "A1");
  };
  await shoot("dark", "1-charts-dark", build);
  await shoot("light", "2-charts-light", build);
  await shoot("dark", "3-tooltip", async p => { await build(p); const h = await p.evaluate(() => { const b = document.querySelector(".obj.chart"), r = b.getBoundingClientRect(), s = b._shapes.filter(x => x.k === "rect")[5]; return { x: r.left + s.x + s.w / 2, y: r.top + s.y + 4 }; }); await p.mouse.move(h.x, h.y); });
  await shoot("dark", "4-chart-dialog", async p => { await build(p); await p.locator(".obj.chart").first().dblclick({ position: { x: 200, y: 120 } }); await p.waitForTimeout(400); });
  await browser.close();
})();

// Colour contrast (WCAG AA) of the main texts in the light and the dark theme: node test/contrast.e2e.js [port]
const { chromium } = require("playwright");
const port = process.argv[2] || 4173;
let failed = 0;
const measure = (selector) => {
  const parse = s => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const out = [];
  for (const node of document.querySelectorAll(selector)) {
    const r = node.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(node).visibility === "hidden") continue;
    const chain = []; for (let n = node; n; n = n.parentElement) chain.push(n);
    let bg = { r: 255, g: 255, b: 255, a: 1 }; const layers = chain.map(n => parse(getComputedStyle(n).backgroundColor)).filter(c => c && c.a > 0).reverse();
    for (const l of layers) bg = over(l, bg);
    let fg = parse(getComputedStyle(node).color); if (!fg) continue; const op = Number(getComputedStyle(node).opacity); fg = over({ ...fg, a: fg.a * op }, bg);
    const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    out.push({ text: (node.textContent || node.className || "").trim().slice(0, 28), ratio: Math.round(ratio * 100) / 100, size: parseFloat(getComputedStyle(node).fontSize) });
  }
  return out;
};
(async () => {
  const browser = await chromium.launch();
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 780 }, colorScheme: scheme }), page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/`); await page.waitForSelector(".doc-card"); await page.waitForTimeout(600);
    await page.evaluate(s => { document.documentElement.style.background = s === "dark" ? "#0b0f0e" : "#eef3f1"; }, scheme);       // the desktop's backdrop, which hyadeOS puts behind the window
    const home = await page.evaluate(`(${measure})(".home-head h1, .doc-card .card-text b, .doc-card .card-text span, .home-section, .btn, .home-foot span, .type-tag, [data-home-tab]")`);
    await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown"); await page.waitForTimeout(500);
    const sheet = await page.evaluate(`(${measure})("#sheet-name, #sheet-back, .name-box, .fx-input, .sheet-tab, .stats, .save-state, .tb-select, .tb-btn .ms")`);
    for (const [where, list] of [["home", home], ["sheet", sheet]]) for (const m of list) {
      const need = m.size >= 18.66 ? 3 : 4.5, icon = m.text === "" || m.text.length <= 2 && /^[a-z_]+$/.test(m.text);
      if (m.ratio < (icon ? 3 : need)) { failed++; console.log(`FAIL  ${scheme} ${where}: "${m.text}" ${m.ratio}:1 (needs ${icon ? 3 : need})`); }
    }
    console.log(`checked ${home.length + sheet.length} texts in the ${scheme} theme`);
    await ctx.close();
  }
  await browser.close();
  console.log(failed ? `\n${failed} below AA` : "\nall passed"); process.exit(failed ? 1 : 0);
})();

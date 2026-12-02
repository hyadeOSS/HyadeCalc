// Draws icon.png (512x512): a green rounded square with a grid and rising bars.
const { chromium } = require("playwright");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2fd39a"/><stop offset="1" stop-color="#0f8a86"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<rect width="512" height="512" rx="116" fill="url(#g)"/><rect width="512" height="512" rx="116" fill="url(#s)"/>
<g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" opacity=".95">
<rect x="96" y="104" width="320" height="304" rx="34"/><path d="M96 190H416M96 300H416M202 104V408"/></g>
<g fill="#fff"><rect x="236" y="336" width="34" height="46" rx="9"/><rect x="288" y="306" width="34" height="76" rx="9"/><rect x="340" y="270" width="34" height="112" rx="9"/></g>
<rect x="116" y="212" width="66" height="66" rx="14" fill="#fff" opacity=".32"/>
</svg>`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
  await page.screenshot({ path: process.argv[2] || "icon.png", omitBackground: true });
  await browser.close();
})();

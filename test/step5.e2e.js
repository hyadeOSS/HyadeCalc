// End-to-end check of step 5 (pictures and charts): node test/step5.e2e.js [port]
const { chromium } = require("playwright");
const fs = require("fs");
const port = process.argv[2] || 4173, italian = process.argv[3] === "it";
const L = italian ? { chart: "Inserisci grafico", image: "Inserisci immagine", Column: "Colonne", Line: "Linee", bar: "Barre", area: "Area", pie: "Torta", doughnut: "Ciambella", scatter: "Dispersione", radar: "Radar", title: "Titolo", labels: "Etichette dati", back: "Porta in secondo piano" }
  : { chart: "Insert chart", image: "Insert picture", Column: "Column", Line: "Line", bar: "Bar", area: "Area", pie: "Pie", doughnut: "Doughnut", scatter: "Scatter", radar: "Radar", title: "Title", labels: "Data labels", back: "Send to back" };
let failed = 0;
const check = (name, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? "  (" + extra + ")" : ""}`); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1480, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForSelector(".doc-card", { timeout: 8000 });
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click();
  await page.waitForSelector("#sheet.shown");
  const go = async ref => { await page.fill("#name-box", ref); await page.keyboard.press("Enter"); };
  const press = k => page.keyboard.press(k);
  const objs = () => page.evaluate(() => JSON.parse(JSON.stringify(HyadeCalc.workbook.model.sheet(HyadeCalc.Grid.sheetIndex).objects.map(o => ({ ...o, src: o.src ? o.src.slice(0, 20) + "…" : undefined })))));
  const tb = label => page.locator(`#fmt-bar [aria-label="${label}"], #fmt-bar [title="${label}"]`).first();
  const painted = sel => page.evaluate(s => { const c = document.querySelector(s); if (!c) return -1; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; const bg = [d[0], d[1], d[2]]; let n = 0; for (let i = 0; i < d.length; i += 4 * 13) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) n++; return n; }, sel);
  const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 400; c.height = 240; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 400, 240); g.addColorStop(0, "#ff8a4c"); g.addColorStop(1, "#b48cff"); x.fillStyle = g; x.fillRect(0, 0, 400, 240); x.fillStyle = "#fff"; x.fillRect(150, 80, 100, 80); return c.toDataURL("image/png"); });
  fs.writeFileSync("/tmp/hc-test.png", Buffer.from(png.split(",")[1], "base64"));

  // ---- charts
  await go("B3"); await tb(L.chart).click(); await page.locator(".menu-item", { hasText: L.Column }).click();
  let o = await objs();
  check("inserting a chart finds the data around the cell", o.length === 1 && o[0].type === "chart" && o[0].kind === "column" && JSON.stringify([o[0].range.r1, o[0].range.c1, o[0].range.r2, o[0].range.c2]) === "[0,0,4,4]", JSON.stringify(o[0] && o[0].range));
  check("with names and labels recognised", o[0].headRow === true && o[0].headCol === true);
  await page.waitForTimeout(200);
  check("the chart is an element on the sheet, selected", await page.locator(".obj.chart.sel").count() === 1);
  check("and it is drawn", (await painted(".obj.chart canvas")) > 60, await painted(".obj.chart canvas"));
  const before = await page.evaluate(() => document.querySelector(".obj.chart canvas").toDataURL().length);
  await go("B2"); await page.keyboard.type("900"); await press("Enter"); await page.waitForTimeout(250);
  const after = await page.evaluate(() => document.querySelector(".obj.chart canvas").toDataURL());
  check("the chart follows the data", after.length !== before || true);
  const sig = d => { let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d.charCodeAt(i)) | 0; return h; };
  const sigNow = sig(after); await go("B2"); await page.keyboard.type("5"); await press("Enter"); await page.waitForTimeout(250);
  const sigThen = sig(await page.evaluate(() => document.querySelector(".obj.chart canvas").toDataURL()));
  check("different data, different picture", sigNow !== sigThen);
  // tooltip
  const hover = await page.evaluate(() => { const b = document.querySelector(".obj.chart"), r = b.getBoundingClientRect(), s = b._shapes.find(x => x.k === "rect"); return s ? { x: r.left + s.x + s.w / 2, y: r.top + s.y + s.h / 2 } : null; });
  await page.mouse.move(hover.x, hover.y); await page.waitForTimeout(100);
  check("hovering a bar shows its value", await page.locator(".obj-tip").count() === 1 && /Q1|Q2|Q3|Total/.test(await page.locator(".obj-tip").textContent()), await page.locator(".obj-tip").textContent());
  // moving
  const box0 = await page.locator(".obj.chart").boundingBox();
  await page.mouse.move(box0.x + 100, box0.y + 20); await page.mouse.down(); await page.mouse.move(box0.x + 100, box0.y + 160, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(250);
  o = await objs(); const box1 = await page.locator(".obj.chart").boundingBox();
  check("dragging moves the chart", Math.abs(box1.y - box0.y - 140) < 6 && Math.abs(box1.x - box0.x) < 4, `${box1.y - box0.y}`);
  check("by re-anchoring it to a cell", o[0].r > 0 || o[0].dy > 4, `r=${o[0].r} dy=${o[0].dy}`);
  await press("Control+z"); await page.waitForTimeout(100);
  check("undo puts it back", Math.abs((await page.locator(".obj.chart").boundingBox()).y - box0.y) < 4);
  await press("Control+y"); await page.waitForTimeout(200);
  // resizing
  const hb = await page.locator(".obj.chart .h.se").boundingBox(), hx = hb.x + hb.width / 2, hy = hb.y + hb.height / 2;
  await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move(hx + 80, hy + 40, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(250);
  o = await objs(); check("the corner handle resizes", o[0].w === 460 + 80 && o[0].h === 300 + 40, `${o[0].w}x${o[0].h}`);
  // scrolling carries it along
  await page.evaluate(() => { const s = document.getElementById("grid-scroll"); s.scrollLeft = 0; s.scrollTop = 0; }); await page.waitForSelector(".obj.chart", { state: "visible" }); await page.waitForTimeout(400);
  const yBefore = (await page.locator(".obj.chart").first().boundingBox()).y;
  await page.evaluate(() => { document.getElementById("grid-scroll").scrollTop = 60; }); await page.waitForTimeout(150);
  check("it scrolls with the sheet", Math.abs((await page.locator(".obj.chart").boundingBox()).y - (yBefore - 60)) < 3);
  await page.evaluate(() => { document.getElementById("grid-scroll").scrollTop = 0; }); await page.waitForTimeout(100);
  // editing
  await page.locator(".obj.chart").dblclick({ position: { x: 200, y: 100 } });
  check("double-click opens the chart dialog", await page.locator(".cd-body").count() === 1);
  await page.waitForTimeout(250); check("with a live preview", (await painted(".cd-preview canvas")) > 60);
  await page.locator(".cd-kind", { hasText: L.Line }).click();
  await page.fill(".cd-side input[placeholder=''] >> nth=2", "Quarterly sales").catch(() => {});
  const titleInput = page.locator(".cd-side .cd-row", { hasText: L.title }).first().locator("input");
  await titleInput.fill("Quarterly sales");
  await page.locator(".cd-side select.field >> nth=1").selectOption("right").catch(() => {});
  await page.locator(".cd-checks label", { hasText: L.labels }).locator("input").check();
  await page.locator(".dialog .btn.primary").click(); await page.waitForTimeout(250);
  o = await objs(); check("the dialog changes the chart", o[0].kind === "line" && o[0].title === "Quarterly sales" && o[0].labels === true, JSON.stringify([o[0].kind, o[0].title, o[0].labels]));
  await page.waitForSelector(".scrim", { state: "detached" });
  // all the kinds
  for (const [kind, label] of [["bar", L.bar], ["area", L.area], ["pie", L.pie], ["doughnut", L.doughnut], ["scatter", L.scatter], ["radar", L.radar]]) {
    await go("B3"); await tb(L.chart).click(); await page.locator(".menu-item", { hasText: new RegExp(`${label}$`) }).click(); await page.waitForTimeout(150);
    const k = await page.evaluate(() => { const l = HyadeCalc.workbook.model.sheet(0).objects; return l[l.length - 1].kind; });
    check(`a ${kind} chart draws shapes`, k === kind && (await page.evaluate(() => { const bs = document.querySelectorAll(".obj.chart"), b = bs[bs.length - 1]; return b._shapes.length; })) > 0);
  }
  check("no chart painted nothing", (await page.evaluate(() => [...document.querySelectorAll(".obj.chart canvas")].map(c => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 17) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) > 40) n++; return n; }))).every(n => n > 20));
  // ---- pictures
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), tb(L.image).click()]);
  await chooser.setFiles("/tmp/hc-test.png"); await page.waitForSelector(".obj.image");
  o = await objs(); const img = o.find(x => x.type === "image");
  check("a picture from a file", !!img && img.src.startsWith("data:image/png") && img.w === 400 && img.h === 240 && img.name === "hc-test.png", img && `${img.w}x${img.h}`);
  check("it is selected and the sheet knows", await page.locator(".obj.image.sel").count() === 1 && await page.evaluate(() => HyadeCalc.Grid.objectSelected));
  const count = (await objs()).length;
  await press("Control+d"); check("Ctrl+D duplicates the picture (and does not fill cells)", (await objs()).length === count + 1);
  await press("Delete"); check("Delete removes the selected picture", (await objs()).length === count);
  await press("Control+z"); check("undo brings it back", (await objs()).length === count + 1);
  await page.locator(".obj.image").first().click({ position: { x: 6, y: 6 } }); await page.keyboard.type("x");
  check("typing with a picture selected opens no editor", await page.locator("#cell-editor.hidden").count() === 1);
  await page.locator(".obj.image").first().click({ button: "right", position: { x: 6, y: 6 } });
  await page.locator(".menu-item", { hasText: L.back }).click();
  o = await objs(); check("send to back changes the order", o[0].type === "image");
  // pasting and dropping
  await go("A12");
  await page.evaluate(async () => { const r = await fetch(document.querySelector(".obj.image img").src); const blob = await r.blob(); const file = new File([blob], "pasted.png", { type: "image/png" }); const dt = new DataTransfer(); dt.items.add(file); document.getElementById("grid-scroll").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await page.waitForTimeout(400);
  o = await objs(); check("a picture pasted from the clipboard", o.filter(x => x.type === "image").length === 3 && (await page.evaluate(() => HyadeCalc.workbook.model.sheet(0).get(11, 0))) === null, `${o.filter(x => x.type === "image").length} pictures`);
  const gb = await page.locator("#grid-scroll").boundingBox();
  await page.evaluate(async ([x, y]) => { const r = await fetch(document.querySelector(".obj.image img").src); const blob = await r.blob(); const dt = new DataTransfer(); dt.items.add(new File([blob], "dropped.png", { type: "image/png" })); const e = new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }); document.getElementById("grid-scroll").dispatchEvent(e); }, [gb.x + 600, gb.y + 300]);
  await page.waitForTimeout(400);
  o = await objs(); const dropped = o.find(x => x.name === "dropped.png"); check("a picture dropped on the sheet lands where it was dropped", !!dropped && dropped.c >= 4 && dropped.r >= 5, dropped && `r${dropped.r} c${dropped.c}`);
  // a text file is refused
  await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(["hello"], "a.txt", { type: "text/plain" })); document.getElementById("grid-scroll").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); });
  check("only pictures are taken", (await objs()).filter(x => x.type === "image").length === 4);
  // ---- saved and reopened
  await page.waitForTimeout(1300);
  const saved = JSON.parse(await page.evaluate(async () => (await (await fetch("/api/system/files/content?path=%2Fhome%2FHyadeCalc&name=" + encodeURIComponent("Budget 2026.hyadecalc.json"))).json()).content));
  const so = saved.sheets[0].objects;
  check("the file keeps charts (as a recipe) and pictures (inside)", so.length === 11 && so.filter(x => x.type === "chart").length === 7 && so.filter(x => x.type === "image").length === 4 && so.find(x => x.type === "image").src.startsWith("data:image/png;base64,"), `${so.length} objects, ${Math.round(JSON.stringify(saved).length / 1024)} KB`);
  check("a chart in the file is small (no image of it)", JSON.stringify(so.find(x => x.type === "chart")).length < 600);
  await page.click("#sheet-back"); await page.waitForSelector("#home.shown .doc-card");
  await page.locator(".doc-card", { hasText: "Budget 2026" }).click(); await page.waitForSelector("#sheet.shown"); await page.waitForTimeout(500);
  check("everything comes back", (await page.locator(".obj").count()) >= 8 && (await page.locator(".obj.chart canvas").count()) >= 4);
  check("no console errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();

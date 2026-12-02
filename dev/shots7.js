// screenshots of step 7: node dev/shots7.js [port]
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }); const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${process.argv[2] || 4173}/`); await p.waitForSelector(".doc-card");
  await p.locator(".doc-card", { hasText: "Budget 2026" }).click(); await p.waitForSelector("#sheet.shown");
  await p.evaluate(() => {
    const wb = HyadeCalc.workbook.model, rows = [["Region", "Product", "Units", "Revenue", "Status"], ["North", "Apple", 120, 340, "Open"], ["South", "Pear", 80, 150, "Open"], ["North", "Pear", 45, 98, "Closed"], ["East", "Apple", 210, 610, "Open"], ["South", "Apple", 95, 260, "Closed"], ["East", "Pear", 30, 70, "Open"], ["North", "Fig", 150, 520, "Closed"], ["West", "Fig", 60, 180, "Open"]];
    const edits = []; for (let r = 0; r < 12; r++) for (let c = 0; c < 6; c++) edits.push({ r, c, cell: null });
    rows.forEach((row, r) => row.forEach((v, c) => edits.push({ r, c, cell: { v } }))); wb.edit(0, edits);
    wb.createTable(0, { name: "Sales", range: { r1: 0, c1: 0, r2: 8, c2: 4 }, style: "blue" }); wb.setFilter(0, { r1: 0, c1: 0, r2: 8, c2: 4, cols: {} });
    wb.setCondFormats(0, [{ type: "bar", color: "#4c8dff", ranges: [{ r1: 1, c1: 2, r2: 8, c2: 2 }] }, { type: "scale", ranges: [{ r1: 1, c1: 3, r2: 8, c2: 3 }], points: [{ type: "min", color: "#f8696b" }, { type: "percentile", val: 50, color: "#ffeb84" }, { type: "max", color: "#63be7b" }] }, { type: "text", op: "contains", text: "Closed", style: { fl: "#c6efce", c: "#006100" }, ranges: [{ r1: 1, c1: 4, r2: 8, c2: 4 }] }]);
    wb.setValidations(0, [{ type: "list", list: ["Open", "Closed", "Waiting"], range: { r1: 1, c1: 4, r2: 20, c2: 4 }, alert: { style: "stop", title: "", msg: "" } }]);
    HyadeCalc.Grid.layout(); HyadeCalc.Grid.invalidate();
  });
  await p.fill("#name-box", "E3"); await p.keyboard.press("Enter"); await p.waitForTimeout(500); await p.screenshot({ path: "/tmp/s7-table.png" });
  const rect = await p.evaluate(() => HyadeCalc.Grid.filterButtonRect(1)); await p.mouse.click((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2); await p.waitForSelector(".filter-pop"); await p.waitForTimeout(500); await p.screenshot({ path: "/tmp/s7-filter.png" }); await p.keyboard.press("Escape");
  await p.mouse.click(900, 500); await p.fill("#name-box", "C3"); await p.keyboard.press("Enter");
  await p.evaluate(() => document.getElementById("fmt-bar").scrollTo(9999, 0)); await p.locator("#fmt-bar button", { hasText: /Data/ }).click(); await p.locator(".menu-item", { hasText: /Pivot table/ }).click(); await p.waitForSelector(".pv-dialog"); await p.waitForTimeout(400);
  await p.locator(".pv-dialog .val-fields > div").nth(1).locator("select").nth(0).selectOption("0"); await p.locator(".pv-dialog .val-fields > div").nth(1).locator("select").nth(1).selectOption("-1");
  await p.locator(".pv-dialog .val-fields > div").nth(1).locator("select").last().selectOption("1");
  await p.locator(".pv-dialog .val-fields > div").nth(2).locator("select").nth(0).selectOption("3");
  await p.waitForTimeout(300); await p.screenshot({ path: "/tmp/s7-pivot-dialog.png" });
  await p.locator(".pv-dialog .dialog-foot .btn.primary").click(); await p.waitForTimeout(700); await p.screenshot({ path: "/tmp/s7-pivot.png" });
  await b.close();
})();

// Screen readers: the grid says where it is. A hidden status line announces the active cell, and the grid names its size and active cell.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, { el, t } = HC;
  const scroll = document.getElementById("grid-scroll");
  if (!scroll) return;
  scroll.setAttribute("aria-rowcount", String(M.MAX_ROWS)); scroll.setAttribute("aria-colcount", String(M.MAX_COLS)); scroll.setAttribute("aria-readonly", "false");
  const live = el("div.sr-only", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
  const row = el("div.sr-only", { role: "row", id: "grid-active-row" }), cell = el("div.sr-only", { role: "gridcell", id: "grid-active" });
  row.append(cell); scroll.append(row); scroll.setAttribute("aria-activedescendant", "grid-active");
  document.body.append(live);
  let timer = 0;
  function describe() {
    if (!G.wb || HC.screen !== "sheet") return;
    const a = G.active(), sh = G.wb.sheet(G.sheetIndex), c = sh.get(a.r, a.c), ref = M.formatRef(a.r, a.c);
    const value = c ? G.shownText(c).text : "", parts = [ref + (sh.mergeAt(a.r, a.c) ? " " + t("hc.a11y.merged", "merged") : ""), value === "" ? t("hc.a11y.empty", "empty") : value];
    if (c && c.f != null) parts.push(t("hc.a11y.formula", "formula") + " " + G.cellText(c));
    const sel = G.range(); if (sel.r1 !== sel.r2 || sel.c1 !== sel.c2) parts.push(t("hc.a11y.selected", "{n} cells selected", { n: ((sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1)).toLocaleString() }));
    const text = parts.join(", ");
    cell.textContent = text; cell.setAttribute("aria-rowindex", String(a.r + 1)); cell.setAttribute("aria-colindex", String(a.c + 1));
    clearTimeout(timer); timer = setTimeout(() => { live.textContent = ""; live.textContent = text; }, 60);
  }
  HC.on("selection", describe);
  HC.on("workbook", () => { scroll.setAttribute("aria-label", t("hc.a11y.grid", "Sheet {name}", { name: HC.workbook ? HC.workbook.name : "" })); describe(); });
})();

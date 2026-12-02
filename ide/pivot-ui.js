// Pivot tables in the interface: the field dialog, refresh and delete.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, P = window.HyadeCalcPivot, D = HC.Data, { el, icon, t } = HC;
  const wb = () => G.wb, si = () => G.sheetIndex, sheet = () => G.wb.sheet(G.sheetIndex);
  const AGG = () => ({ sum: t("hc.pv.sum", "Sum"), count: t("hc.pv.count", "Count of numbers"), counta: t("hc.pv.counta", "Count of values"), average: t("hc.pv.average", "Average"), min: t("hc.pv.min", "Min"), max: t("hc.pv.max", "Max"), product: t("hc.pv.product", "Product"), distinct: t("hc.pv.distinct", "Distinct count") });
  const names = () => ({ sum: t("hc.pv.n-sum", "Sum"), count: t("hc.pv.n-count", "Count"), counta: t("hc.pv.n-count", "Count"), average: t("hc.pv.n-average", "Average"), min: t("hc.pv.n-min", "Min"), max: t("hc.pv.n-max", "Max"), product: t("hc.pv.n-product", "Product"), distinct: t("hc.pv.n-distinct", "Distinct count"), of: t("hc.pv.of", "of"), grand: t("hc.pv.grand", "Grand Total") });
  const ERR = { overlap: () => t("hc.pv.err-overlap", "The result would cover the source data. Pick another place."), values: () => t("hc.pv.err-values", "Add at least one value field."), source: () => t("hc.pv.err-source", "The source range can't be read."), space: () => t("hc.pv.err-space", "The result doesn't fit on the sheet there.") };

  const headersOf = src => { const sh = src.sheet ? wb().sheets.find(x => x.name.toLowerCase() === src.sheet.toLowerCase()) : sheet(); const out = []; for (let c = src.c1; c <= src.c2; c++) { const x = sh && sh.get(src.r1, c); out.push(x && x.v != null && x.v !== "" ? String(x.v) : t("hc.sort.column", "Column {name}", { name: M.colName(c) })); } return out; };
  const afterWrite = () => { G.onChange(); G.layout(); G.invalidate(); setTimeout(() => G.focus(), 30); };

  async function dialog() {
    const a = G.active(), existing = wb().pivotAt(si(), a.r, a.c), sel = G.range();
    let src = existing ? { ...existing.source } : (sel.r1 !== sel.r2 || sel.c1 !== sel.c2 ? { r1: sel.r1, c1: sel.c1, r2: Math.min(sel.r2, (sheet().usedRange() || sel).r2), c2: sel.c2 } : M.regionAround(sheet(), a.r, a.c));
    if (!existing && src.r1 === src.r2 && src.c1 === src.c2) return HC.toast("info", t("hc.pv.nothing", "Click inside your data (with a header row) first."));
    const st = existing ? { rows: [...existing.rows], col: existing.cols[0] === undefined ? -1 : existing.cols[0], values: existing.values.map(v => ({ ...v })), totalsRows: existing.totals.rows, totalsCols: existing.totals.cols, name: existing.name }
      : { rows: [0], col: -1, values: [], totalsRows: true, totalsCols: true, name: "PivotTable" };
    if (!existing) { const heads = headersOf(src), last = heads.length - 1; st.values = [{ c: Math.max(0, last), agg: "sum" }]; if (last === 0) st.rows = []; else st.rows = [0 === last ? -1 : 0]; }
    st.dest = "new"; st.here = M.formatRef(src.r1, src.c2 + 2); st.srcText = M.formatRange(src);
    const result = await HC.dialog({
      title: existing ? t("hc.pv.edit", "Pivot table") : t("hc.pv.title", "New pivot table"), cls: "pv-dialog",
      body: close => {
        const box = el("div.val-fields"), hint = el("div.hint.error");
        const select = (value, options, apply) => el("select.field", { onchange: e => { apply(e.target.value); } }, options.map(([v, label]) => el("option", { value: v, selected: String(v) === String(value) || null }, label)));
        const draw = () => {
          box.innerHTML = "";
          const heads = headersOf(src), fieldOpts = [["-1", t("hc.pv.none", "(none)")], ...heads.map((h, i) => [String(i), h])];
          box.append(el("div", {}, el("label.label", {}, t("hc.pv.source", "Data")), el("input.field", { value: st.srcText, spellcheck: "false", onchange: e => { const g = M.parseRange(e.target.value.split("$").join("")); if (g && g.r2 > g.r1) { src = { ...g, ...(existing && existing.source.sheet ? { sheet: existing.source.sheet } : {}) }; st.srcText = M.formatRange(g); st.rows = st.rows.filter(i => i < heads.length); } draw(); } })));
          box.append(el("div.val-pair", {}, el("div", {}, el("label.label", {}, t("hc.pv.rows", "Rows")), ...[0, 1].map(k => select(st.rows[k] === undefined ? -1 : st.rows[k], fieldOpts, v => { st.rows[k] = Number(v); }))), el("div", {}, el("label.label", {}, t("hc.pv.cols", "Columns")), select(st.col, fieldOpts, v => { st.col = Number(v); }))));
          box.append(el("div", {}, el("label.label", {}, t("hc.pv.values", "Values")), ...[0, 1, 2].map(k => el("div.val-pair", {}, select(st.values[k] ? st.values[k].c : -1, fieldOpts, v => { if (Number(v) < 0) { st.values.splice(k, 1); } else { st.values[k] = { c: Number(v), agg: st.values[k] ? st.values[k].agg : "sum" }; } draw(); }), st.values[k] ? select(st.values[k].agg, Object.entries(AGG()), v => { st.values[k].agg = v; }) : el("span")))));
          box.append(el("div.pv-checks", {}, el("label.check", {}, el("input", { type: "checkbox", checked: st.totalsRows || null, onchange: e => { st.totalsRows = e.target.checked; } }), t("hc.pv.total-rows", "Grand total row")), el("label.check", {}, el("input", { type: "checkbox", checked: st.totalsCols || null, onchange: e => { st.totalsCols = e.target.checked; } }), t("hc.pv.total-cols", "Grand total column"))));
          if (!existing) box.append(el("div", {}, el("label.label", {}, t("hc.pv.where", "Put it")), select(st.dest, [["new", t("hc.pv.new-sheet", "On a new sheet")], ["here", t("hc.pv.this-sheet", "On this sheet, at")]], v => { st.dest = v; draw(); }), st.dest === "here" ? el("input.field", { value: st.here, spellcheck: "false", oninput: e => { st.here = e.target.value; } }) : null));
          box.append(hint);
        };
        draw(); dialog.fail = msg => { hint.textContent = msg || ""; };
        return el("div.dialog-body", {}, box);
      },
      buttons: [
        existing ? { label: t("hc.pv.delete", "Delete"), danger: true, onClick: close => close("delete") } : null,
        { label: t("hc.common.cancel", "Cancel"), value: null },
        { label: existing ? t("hc.pv.update", "Update") : t("hc.pv.create", "Create"), primary: true, onClick: close => { if (!st.values.length) { dialog.fail(ERR.values()); return; } close("ok"); } }
      ].filter(Boolean)
    });
    setTimeout(() => G.focus(), 30);
    if (!result) return;
    if (result === "delete") { wb().removePivot(si(), existing.id); afterWrite(); return; }
    const rowsSel = [...new Set(st.rows.filter(i => i >= 0))], def = { id: existing ? existing.id : wb().nextPivotId(), name: st.name, source: { ...src, ...(existing ? {} : {}) }, rows: rowsSel, cols: st.col >= 0 ? [st.col] : [], values: st.values.filter(v => v && v.c >= 0), totals: { rows: st.totalsRows, cols: st.totalsCols } };
    if (src.sheet === undefined && !existing && st.dest === "new") def.source.sheet = sheet().name;
    // the field numbers are relative to the source block
    let target = si(), at;
    if (existing) at = undefined;
    else if (st.dest === "here") { const p = M.parseRef(String(st.here).trim().toUpperCase()); if (!p) return HC.toast("warn", t("hc.pv.err-here", "Write the place as a cell, for example H2.")); at = { r: p.r, c: p.c }; }
    else { target = HC.Sheet.newSheet(t("hc.pv.sheet-name", "Pivot")); at = { r: 1, c: 1 }; }
    const res = wb().writePivot(target, def, at, names());
    if (!res.ok) { HC.toast("warn", (ERR[res.error] || ERR.values)()); return; }
    // wide enough for the labels
    { const out = res.def.out, sh = wb().sheet(target); for (let c = out.c1; c <= out.c2; c++) { let len = 0; for (let r = out.r1; r <= Math.min(out.r2, out.r1 + 300); r++) { const x = sh.get(r, c); if (x && x.v != null) len = Math.max(len, (typeof x.v === "number" ? String(Math.round(x.v * 100) / 100) : String(x.v)).length); } const w = Math.min(280, Math.max(88, len * 8 + 22)); if (w > sh.cols.size(c)) wb().resize(target, "cols", c, w); } }
    afterWrite(); const out = res.def.out; G.select(out.r1, out.c1, out.r1, out.c1);
  }
  function refresh() {
    const a = G.active(), pv = wb().pivotAt(si(), a.r, a.c); if (!pv) return;
    const res = wb().writePivot(si(), pv, undefined, names()); if (!res.ok) return HC.toast("warn", (ERR[res.error] || ERR.values)());
    afterWrite();
  }
  D.pivotDialog = dialog; D.pivotRefresh = refresh;
  D.items.push({ icon: "pivot_table_chart", label: t("hc.pv.menu", "Pivot table…"), action: dialog, order: 30 });
  D.items.push({ icon: "refresh", label: t("hc.pv.refresh", "Refresh pivot table"), action: refresh, order: 31, enabled: () => { const a = G.active(); return !!wb().pivotAt(si(), a.r, a.c); } });
})();

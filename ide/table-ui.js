// Tables in the interface: "Format as table" and the options of a table.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, D = HC.Data, { el, icon, t } = HC;
  const wb = () => G.wb, si = () => G.sheetIndex, sheet = () => G.wb.sheet(G.sheetIndex);
  const PAL = { blue: "#2f5597", green: "#548235", orange: "#c55a11", gray: "#595959", none: "transparent" };
  const STYLE_NAMES = () => ({ blue: t("hc.tb.blue", "Blue"), green: t("hc.tb.green", "Green"), orange: t("hc.tb.orange", "Orange"), gray: t("hc.tb.gray", "Gray"), none: t("hc.tb.none", "No colours") });
  const ERR = { overlap: () => t("hc.tb.err-overlap", "There's already a table there."), name: () => t("hc.tb.err-name", "Use a name that starts with a letter, has no spaces, isn't a cell address and isn't used by another table."), space: () => t("hc.tb.err-space", "There's no room above to add a header row."), range: () => t("hc.tb.err-range", "That block can't be a table (it needs a header and at least one row).") };
  const here = () => { const a = G.active(); return wb().tableAt(si(), a.r, a.c); };
  const done = () => { G.onChange(); G.layout(); G.invalidate(); setTimeout(() => G.focus(), 30); };

  const swatches = (get, set) => {
    const box = el("div.tb-sw");
    const draw = () => { box.innerHTML = ""; for (const [k, name] of Object.entries(STYLE_NAMES())) box.append(el("button.tb-chip" + (get() === k ? ".on" : ""), { type: "button", title: name, "aria-label": name, onclick: () => { set(k); draw(); } }, el("i", { style: { background: PAL[k] } }), name)); };
    draw(); return box;
  };

  async function format() {
    const a = G.active(), sel = G.range(), existing = here();
    if (existing) return options();
    const block = sel.r1 !== sel.r2 || sel.c1 !== sel.c2 ? { r1: sel.r1, c1: sel.c1, r2: Math.min(sel.r2, (sheet().usedRange() || sel).r2), c2: sel.c2 } : M.regionAround(sheet(), a.r, a.c);
    if (block.r1 === block.r2 && block.c1 === block.c2) return HC.toast("info", t("hc.tb.nothing", "Click inside your data first."));
    const m = { range: M.formatRange(block), header: true, style: "blue", name: wb().nextTableName(), filter: true, banded: true };
    // a first row that is all text is probably the header
    { let texts = 0, filled = 0; for (let c = block.c1; c <= block.c2; c++) { const x = sheet().get(block.r1, c); if (x && x.v != null && x.v !== "") { filled++; if (typeof x.v === "string") texts++; } } m.header = filled > 0 && texts === filled; }
    const ok = await HC.dialog({
      title: t("hc.tb.title", "Format as table"),
      body: close => {
        const hint = el("div.hint.error");
        format.fail = msg => { hint.textContent = msg || ""; };
        const input = (k, ph) => el("input.field", { value: m[k], placeholder: ph || "", spellcheck: "false", oninput: e => { m[k] = e.target.value; } });
        const check = (k, label) => el("label.check", {}, el("input", { type: "checkbox", checked: m[k] || null, onchange: e => { m[k] = e.target.checked; } }), label);
        return el("div.dialog-body", {}, el("div", {}, el("label.label", {}, t("hc.tb.where", "Cells")), input("range", "A1:D20")), check("header", t("hc.tb.has-header", "My table has headers")),
          el("div", {}, el("label.label", {}, t("hc.tb.name", "Table name")), input("name", "Table1")), el("div", {}, el("label.label", {}, t("hc.tb.style", "Style")), swatches(() => m.style, v => { m.style = v; })),
          check("banded", t("hc.tb.banded", "Banded rows")), check("filter", t("hc.tb.filter", "Filter buttons")), hint);
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.common.ok", "OK"), primary: true, onClick: close => { const g = M.parseRange(m.range.split("$").join("")); if (!g || g.r2 <= g.r1 && m.header) { format.fail(t("hc.tb.err-range", "That block can't be a table (it needs a header and at least one row).")); return; } close(g); } }]
    });
    setTimeout(() => G.focus(), 30);
    if (!ok) return;
    const res = wb().createTable(si(), { name: m.name.trim(), range: ok, header: m.header, style: m.style, banded: m.banded });
    if (!res.ok) return HC.toast("warn", (ERR[res.error] || ERR.range)());
    if (m.filter && !sheet().filter) { const g = res.table.range; wb().setFilter(si(), { r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2, cols: {} }); }
    done();
  }

  async function options() {
    const tb = here(); if (!tb) return;
    const m = { name: tb.name, style: tb.style, banded: tb.banded, total: tb.total };
    const result = await HC.dialog({
      title: t("hc.tb.options", "Table options"),
      body: close => {
        const hint = el("div.hint.error"); options.fail = msg => { hint.textContent = msg || ""; };
        const check = (k, label) => el("label.check", {}, el("input", { type: "checkbox", checked: m[k] || null, onchange: e => { m[k] = e.target.checked; } }), label);
        return el("div.dialog-body", {}, el("div", {}, el("label.label", {}, t("hc.tb.name", "Table name")), el("input.field", { value: m.name, spellcheck: "false", oninput: e => { m.name = e.target.value; } })),
          el("div", {}, el("label.label", {}, t("hc.tb.style", "Style")), swatches(() => m.style, v => { m.style = v; })), check("banded", t("hc.tb.banded", "Banded rows")), check("total", t("hc.tb.total", "Total row")),
          el("p.dialog-text.small", {}, t("hc.tb.range-note", "The table covers {range}. Type right under it to add a row.", { range: M.formatRange(tb.range) })), hint);
      },
      buttons: [{ label: t("hc.tb.convert", "Convert to range"), danger: true, onClick: close => close("convert") }, { label: t("hc.common.cancel", "Cancel"), value: null },
        { label: t("hc.common.ok", "OK"), primary: true, onClick: close => { if (m.name !== tb.name && !wb().tableNameOk(m.name.trim(), tb.id)) { options.fail(ERR.name()); return; } close("ok"); } }]
    });
    setTimeout(() => G.focus(), 30);
    if (!result) return;
    if (result === "convert") { wb().removeTable(si(), tb.id); if (sheet().filter && sheet().filter.r1 === tb.range.r1 && sheet().filter.c1 === tb.range.c1) wb().setFilter(si(), null); done(); return; }
    wb().updateTable(si(), tb.id, { name: m.name.trim(), style: m.style, banded: m.banded, total: m.total });
    done();
  }
  D.tableDialog = format;
  D.items.push({ icon: "table_view", label: () => here() ? t("hc.tb.menu-options", "Table options…") : t("hc.tb.menu-format", "Format as table…"), action: format, order: 5 });
})();

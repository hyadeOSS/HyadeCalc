// Sparklines in the interface: the dialog that adds them to cells, and removing them.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, SP = window.HyadeCalcSparkline, D = HC.Data, { el, t } = HC;
  const wb = () => G.wb, si = () => G.sheetIndex, sheet = () => G.wb.sheet(G.sheetIndex);
  const KIND = () => ({ line: t("hc.sp.line", "Line"), column: t("hc.sp.column", "Columns"), winloss: t("hc.sp.winloss", "Win / loss") });
  const done = () => { G.onChange(); G.invalidate(); setTimeout(() => G.focus(), 30); };
  const at = (r, c) => sheet().sparklines.find(s => s.cell.r === r && s.cell.c === c);

  async function dialog() {
    const sel = G.range(), a = G.active(), existing = at(a.r, a.c);
    const m = { kind: existing ? existing.kind : "line", color: existing ? existing.color : "#4c8dff", negColor: existing ? existing.negColor : "#e5484d", markers: !!(existing && existing.markers), axis: existing && existing.axis === "zero",
      data: existing ? M.formatRange(existing.range) : "", where: existing ? M.formatRef(a.r, a.c) : M.formatRange(sel) };
    const ok = await HC.dialog({
      title: t("hc.sp.title", "Sparklines"),
      body: close => {
        const hint = el("div.hint.error"); dialog.fail = msg => { hint.textContent = msg || ""; };
        const input = (k, ph) => el("input.field", { value: m[k], placeholder: ph || "", spellcheck: "false", oninput: e => { m[k] = e.target.value; } });
        const check = (k, label) => el("label.check", {}, el("input", { type: "checkbox", checked: m[k] || null, onchange: e => { m[k] = e.target.checked; } }), label);
        const color = (k, label) => el("label.cf-color", {}, el("span", {}, label), el("input", { type: "color", value: m[k], oninput: e => { m[k] = e.target.value; } }));
        return el("div.dialog-body", {}, el("div", {}, el("label.label", {}, t("hc.sp.data", "Data (cells to chart)")), input("data", "A2:E5")), el("div", {}, el("label.label", {}, t("hc.sp.where", "Put them in")), input("where", "F2:F5")),
          el("p.dialog-text.small", {}, t("hc.sp.note", "One sparkline per row or column of the data, in the cells you give.")),
          el("div", {}, el("label.label", {}, t("hc.sp.kind", "Type")), el("select.field", { onchange: e => { m.kind = e.target.value; } }, Object.entries(KIND()).map(([v, l]) => el("option", { value: v, selected: v === m.kind || null }, l)))),
          color("color", t("hc.sp.color", "Colour")), color("negColor", t("hc.sp.neg", "Negative values")), check("markers", t("hc.sp.markers", "Mark the lowest and highest points (lines)")), check("axis", t("hc.sp.zero", "Include zero (lines)")), hint);
      },
      buttons: [existing ? { label: t("hc.sp.remove", "Remove"), danger: true, onClick: close => close("remove") } : { label: t("hc.sp.remove-sel", "Remove from selection"), onClick: close => close("remove-sel") },
        { label: t("hc.common.cancel", "Cancel"), value: null },
        { label: t("hc.common.ok", "OK"), primary: true, onClick: close => { const r = build(m); if (r.error) { dialog.fail(r.error); return; } close(r.list); } }]
    });
    setTimeout(() => G.focus(), 30);
    if (!ok) return;
    if (ok === "remove") { wb().setSparklines(si(), sheet().sparklines.filter(s => !(s.cell.r === a.r && s.cell.c === a.c))); return done(); }
    if (ok === "remove-sel") { wb().setSparklines(si(), sheet().sparklines.filter(s => !(s.cell.r >= sel.r1 && s.cell.r <= sel.r2 && s.cell.c >= sel.c1 && s.cell.c <= sel.c2))); return done(); }
    const taken = new Set(ok.map(s => s.cell.r + ":" + s.cell.c));
    wb().setSparklines(si(), [...sheet().sparklines.filter(s => !taken.has(s.cell.r + ":" + s.cell.c)), ...ok]); done();
  }
  // the dialog's fields -> one sparkline per row (or column) of the data
  function build(m) {
    const data = M.parseRange(m.data.split("$").join("")), where = M.parseRange(m.where.split("$").join(""));
    if (!data) return { error: t("hc.sp.bad-data", "Write the data as a range, for example A2:E5.") };
    if (!where) return { error: t("hc.sp.bad-where", "Write where they go as a cell or range, for example F2:F5.") };
    const rows = data.r2 - data.r1 + 1, cols = data.c2 - data.c1 + 1, wr = where.r2 - where.r1 + 1, wc = where.c2 - where.c1 + 1, list = [], base = { kind: m.kind, color: m.color, negColor: m.negColor, markers: m.markers, axis: m.axis ? "zero" : undefined };
    if (wr * wc === 1) list.push({ ...base, cell: { r: where.r1, c: where.c1 }, range: data });
    else if (wc === 1 && wr === rows) for (let i = 0; i < rows; i++) list.push({ ...base, cell: { r: where.r1 + i, c: where.c1 }, range: { r1: data.r1 + i, c1: data.c1, r2: data.r1 + i, c2: data.c2 } });
    else if (wr === 1 && wc === cols) for (let j = 0; j < cols; j++) list.push({ ...base, cell: { r: where.r1, c: where.c1 + j }, range: { r1: data.r1, c1: data.c1 + j, r2: data.r2, c2: data.c1 + j } });
    else return { error: t("hc.sp.mismatch", "The cells must match the data: one per row ({rows}) or one per column ({cols}).", { rows, cols }) };
    const out = list.map((s, i) => SP.clean({ ...s, id: "sp" + Date.now().toString(36) + i }, M.MAX_ROWS, M.MAX_COLS)).filter(Boolean);
    return out.length ? { list: out } : { error: t("hc.sp.invalid", "That can't be used.") };
  }
  D.sparklineDialog = dialog;
  D.items.push({ icon: "show_chart", label: t("hc.sp.menu", "Sparklines…"), action: dialog, order: 40 });
})();

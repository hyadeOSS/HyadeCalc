// Conditional formatting in the interface: the rule list and the rule editor.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, CF = window.HyadeCalcCondFmt, D = HC.Data, { el, icon, t } = HC;
  const wb = () => G.wb, si = () => G.sheetIndex, sheet = () => G.wb.sheet(G.sheetIndex);

  const KINDS = () => [
    ["cell", t("hc.cf.k-cell", "Cell value…")], ["text", t("hc.cf.k-text", "Text…")], ["top", t("hc.cf.k-top", "Top N")], ["bottom", t("hc.cf.k-bottom", "Bottom N")], ["average", t("hc.cf.k-avg", "Above / below average")],
    ["duplicate", t("hc.cf.k-dup", "Duplicate values")], ["unique", t("hc.cf.k-uniq", "Unique values")], ["blank", t("hc.cf.k-blank", "Blank cells")], ["notBlank", t("hc.cf.k-notblank", "Cells with a value")], ["error", t("hc.cf.k-err", "Errors")],
    ["formula", t("hc.cf.k-formula", "Formula…")], ["scale", t("hc.cf.k-scale", "Colour scale")], ["bar", t("hc.cf.k-bar", "Data bar")], ["icons", t("hc.cf.k-icons", "Icon set")]
  ];
  const OPN = () => ({ gt: t("hc.val.gt", "greater than"), lt: t("hc.val.lt", "less than"), gte: t("hc.val.gte", "greater than or equal to"), lte: t("hc.val.lte", "less than or equal to"), equal: t("hc.val.equal", "equal to"), notEqual: t("hc.val.not-equal", "not equal to"), between: t("hc.val.between", "between"), notBetween: t("hc.val.not-between", "not between") });
  const TXT = () => ({ contains: t("hc.cf.contains", "contains"), notContains: t("hc.cf.not-contains", "does not contain"), begins: t("hc.cf.begins", "begins with"), ends: t("hc.cf.ends", "ends with") });
  const AVG = () => ({ above: t("hc.cf.above", "above average"), below: t("hc.cf.below", "below average"), aboveEq: t("hc.cf.above-eq", "at or above average"), belowEq: t("hc.cf.below-eq", "at or below average") });
  const SET_NAMES = () => ({ "3arrows": t("hc.cf.s-3arrows", "3 arrows"), "3traffic": t("hc.cf.s-3traffic", "3 traffic lights"), "3symbols": t("hc.cf.s-3symbols", "3 symbols"), "4arrows": t("hc.cf.s-4arrows", "4 arrows"), "4traffic": t("hc.cf.s-4traffic", "4 traffic lights"), "5arrows": t("hc.cf.s-5arrows", "5 arrows"), "5rating": t("hc.cf.s-5rating", "Rating bars") });
  const SCALE_NAMES = () => ({ "green-yellow-red": t("hc.cf.sc-gyr", "Green – Yellow – Red"), "red-yellow-green": t("hc.cf.sc-ryg", "Red – Yellow – Green"), "white-green": t("hc.cf.sc-wg", "White – Green"), "white-red": t("hc.cf.sc-wr", "White – Red"), "blue-white-red": t("hc.cf.sc-bwr", "Blue – White – Red") });
  const PRESET_NAMES = () => [["redFill", t("hc.cf.p-red", "Light red fill, dark red text")], ["yellowFill", t("hc.cf.p-yellow", "Yellow fill, dark yellow text")], ["greenFill", t("hc.cf.p-green", "Green fill, dark green text")], ["redText", t("hc.cf.p-redtext", "Dark red text")], ["bold", t("hc.cf.p-bold", "Bold")]];

  const rangesText = list => list.map(g => M.formatRange(g)).join(", ");
  const parseRanges = text => { const out = []; for (const part of String(text).split(/[,;]/)) { const g = part.trim() ? M.parseRange(part.trim().split("$").join("")) : null; if (!g) return null; out.push(g); } return out.length ? out : null; };
  function describe(rule) {
    const k = rule.type;
    if (k === "cell") return `${OPN()[rule.op]} ${rule.v1}${rule.v2 !== undefined ? " – " + rule.v2 : ""}`;
    if (k === "text") return `${TXT()[rule.op]} “${rule.text}”`;
    if (k === "top" || k === "bottom") return `${k === "top" ? t("hc.cf.top", "Top") : t("hc.cf.bottom", "Bottom")} ${rule.n}${rule.percent ? "%" : ""}`;
    if (k === "average") return AVG()[rule.op];
    if (k === "formula") return "= " + rule.f;
    if (k === "scale") return t("hc.cf.k-scale", "Colour scale"); if (k === "bar") return t("hc.cf.k-bar", "Data bar"); if (k === "icons") return SET_NAMES()[rule.set];
    return (KINDS().find(x => x[0] === k) || [k, k])[1];
  }
  const swatch = rule => {
    if (rule.type === "scale") return el("i.cf-sw", { style: { background: `linear-gradient(90deg, ${rule.points.map(p => p.color).join(",")})` } });
    if (rule.type === "bar") return el("i.cf-sw", { style: { background: `linear-gradient(90deg, ${rule.color}, ${rule.color}55)` } });
    if (rule.type === "icons") return icon("stars");
    const st = rule.style || {}; return el("i.cf-sw.txt", { style: { background: st.fl || "transparent", color: st.c || "inherit", fontWeight: st.b ? "700" : "400", fontStyle: st.i ? "italic" : "normal" } }, "Ab");
  };

  // ---------------------------------------------------------------- the rule editor
  async function editRule(rule, defaultRange) {
    const m = {
      kind: rule ? rule.type : "cell", ranges: rule ? rangesText(rule.ranges) : defaultRange, op: rule ? (rule.op || "gt") : "gt", v1: rule && rule.v1 !== undefined ? String(rule.v1) : "", v2: rule && rule.v2 !== undefined ? String(rule.v2) : "",
      text: rule && rule.text || "", n: rule && rule.n || 10, percent: !!(rule && rule.percent), avg: rule && rule.type === "average" ? rule.op : "above", f: rule && rule.f ? "=" + rule.f : "",
      preset: "redFill", fl: rule && rule.style && rule.style.fl || "", c: rule && rule.style && rule.style.c || "", b: !!(rule && rule.style && rule.style.b), i: !!(rule && rule.style && rule.style.i), custom: !!(rule && rule.style && Object.keys(rule.style).length), stop: !!(rule && rule.stop),
      scale: "green-yellow-red", barColor: rule && rule.color || "#4c8dff", set: rule && rule.set || "3arrows", reverse: !!(rule && rule.reverse), hide: !!(rule && rule.hideValue)
    };
    if (rule && rule.type === "scale") { const names = Object.entries(CF.SCALES).find(([, cols]) => cols.join() === rule.points.map(p => p.color).join()); if (names) m.scale = names[0]; }
    const result = await HC.dialog({
      title: rule ? t("hc.cf.edit", "Edit rule") : t("hc.cf.new", "New rule"), cls: "cf-dialog",
      body: close => {
        const hint = el("div.hint.error"), fields = el("div.val-fields");
        const select = (value, options, apply) => el("select.field", { onchange: e => { apply(e.target.value); paint(); } }, options.map(([v, label]) => el("option", { value: v, selected: v === value || null }, label)));
        const input = (key, ph, type) => el("input.field", { type: type || "text", value: m[key], placeholder: ph || "", spellcheck: "false", oninput: e => { m[key] = e.target.value; } });
        const check = (key, label) => el("label.check", {}, el("input", { type: "checkbox", checked: m[key] || null, onchange: e => { m[key] = e.target.checked; paint(); } }), label);
        const color = (key, label) => el("label.cf-color", {}, el("span", {}, label), el("input", { type: "color", value: m[key] || "#ffffff", oninput: e => { m[key] = e.target.value; } }), el("button.btn", { type: "button", onclick: () => { m[key] = ""; paint(); } }, t("hc.cf.none", "None")));
        function paint() {
          fields.innerHTML = "";
          fields.append(el("div", {}, el("label.label", {}, t("hc.cf.applies", "Applies to")), input("ranges", "A1:B20")),
            el("div", {}, el("label.label", {}, t("hc.cf.format-when", "Format cells when")), select(m.kind, KINDS(), v => { m.kind = v; })));
          const k = m.kind;
          if (k === "cell") { const two = m.op === "between" || m.op === "notBetween"; fields.append(el("div.val-pair", {}, select(m.op, Object.entries(OPN()), v => { m.op = v; }), input("v1", "10")), two ? el("div", {}, input("v2", "20")) : null); }
          if (k === "text") fields.append(el("div.val-pair", {}, select(m.op in TXT() ? m.op : "contains", Object.entries(TXT()), v => { m.op = v; }), input("text", t("hc.cf.text-ph", "text"))));
          if (k === "top" || k === "bottom") fields.append(el("div.val-pair", {}, input("n", "10", "number"), check("percent", t("hc.cf.percent", "% of the cells"))));
          if (k === "average") fields.append(select(m.avg, Object.entries(AVG()), v => { m.avg = v; }));
          if (k === "formula") fields.append(el("div", {}, input("f", "=$B2>100"), el("p.dialog-text.small", {}, t("hc.cf.formula-note", "Write it for the first cell of the range; it adjusts for the others."))));
          if (k === "scale") fields.append(el("div", {}, el("label.label", {}, t("hc.cf.colours", "Colours")), select(m.scale, Object.entries(SCALE_NAMES()), v => { m.scale = v; }), el("div.cf-scale", { style: { background: `linear-gradient(90deg, ${CF.SCALES[m.scale].join(",")})` } })));
          if (k === "bar") fields.append(color("barColor", t("hc.cf.bar-colour", "Bar colour")));
          if (k === "icons") fields.append(el("div", {}, select(m.set, Object.entries(SET_NAMES()), v => { m.set = v; }), check("reverse", t("hc.cf.reverse", "Reverse the order")), check("hide", t("hc.cf.hide-values", "Show the icon only"))));
          if (!["scale", "bar", "icons"].includes(k)) {
            fields.append(el("div.val-block", {}, el("label.label", {}, t("hc.cf.format", "Format")), select(m.custom ? "custom" : m.preset, [...PRESET_NAMES(), ["custom", t("hc.cf.custom", "Custom…")]], v => { if (v === "custom") m.custom = true; else { m.custom = false; m.preset = v; } }),
              m.custom ? el("div", {}, color("fl", t("hc.cf.fill", "Fill")), color("c", t("hc.cf.text", "Text colour")), check("b", t("hc.cf.bold", "Bold")), check("i", t("hc.cf.italic", "Italic"))) : null,
              check("stop", t("hc.cf.stop", "Stop if true (skip the rules below)"))));
          }
          fields.append(hint);
        }
        paint(); editRule.fail = msg => { hint.textContent = msg || ""; };
        return el("div.dialog-body", {}, fields);
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.common.ok", "OK"), primary: true, onClick: close => { const r = buildRule(m, rule); if (r.error) { editRule.fail(r.error); return; } close(r.rule); } }]
    });
    return result;
  }
  function buildRule(m, old) {
    const ranges = parseRanges(m.ranges); if (!ranges) return { error: t("hc.cf.bad-range", "Enter the cells as A1:B20 (several ranges separated by commas).") };
    const rule = { id: old ? old.id : "", ranges, type: m.kind };
    const bound = s => { s = String(s).trim(); if (!s) return null; if (s.startsWith("=")) return s; const p = G.inputToCell(s); return p && p.cell && typeof p.cell.v === "number" ? p.cell.v : s; };
    if (m.kind === "cell") { rule.op = m.op; rule.v1 = bound(m.v1); if (rule.v1 === null) return { error: t("hc.val.need-value", "Enter a value.") }; if (m.op === "between" || m.op === "notBetween") { rule.v2 = bound(m.v2); if (rule.v2 === null) return { error: t("hc.val.need-value", "Enter a value.") }; } }
    if (m.kind === "text") { rule.op = m.op in TXT() ? m.op : "contains"; rule.text = m.text; if (!m.text) return { error: t("hc.cf.need-text", "Enter the text to look for.") }; }
    if (m.kind === "top" || m.kind === "bottom") { rule.n = Number(m.n); rule.percent = m.percent; if (!(rule.n >= 1)) return { error: t("hc.cf.need-n", "Enter how many.") }; }
    if (m.kind === "average") rule.op = m.avg;
    if (m.kind === "formula") { rule.f = m.f; if (!String(m.f).replace("=", "").trim()) return { error: t("hc.val.need-formula", "Enter a formula.") }; }
    if (m.kind === "scale") { const cols = CF.SCALES[m.scale]; rule.points = cols.length === 3 ? [{ type: "min", color: cols[0] }, { type: "percentile", val: 50, color: cols[1] }, { type: "max", color: cols[2] }] : [{ type: "min", color: cols[0] }, { type: "max", color: cols[1] }]; }
    if (m.kind === "bar") rule.color = m.barColor;
    if (m.kind === "icons") { rule.set = m.set; rule.reverse = m.reverse; rule.hideValue = m.hide; }
    if (!["scale", "bar", "icons"].includes(m.kind)) { rule.style = m.custom ? { fl: m.fl || undefined, c: m.c || undefined, b: m.b, i: m.i } : CF.PRESETS[m.preset]; if (m.stop) rule.stop = true; if (!Object.keys(CF.cleanStyle(rule.style)).length) return { error: t("hc.cf.need-format", "Pick a format.") }; }
    const clean = CF.clean(rule, M.MAX_ROWS, M.MAX_COLS);
    return clean ? { rule: clean } : { error: t("hc.cf.invalid", "That rule can't be used.") };
  }

  // ---------------------------------------------------------------- the rule list
  async function manager() {
    const list = sheet().condFormats.map(x => JSON.parse(JSON.stringify(x))), sel = G.range();
    const defaultRange = M.formatRange(sel);
    let nextId = list.reduce((n, r) => Math.max(n, Number(String(r.id).replace(/\D/g, "")) || 0), 0) + 1;
    const ok = await HC.dialog({
      title: t("hc.cf.title", "Conditional formatting"), cls: "cf-dialog",
      body: close => {
        const box = el("div.cf-list");
        const paint = () => {
          box.innerHTML = "";
          if (!list.length) box.append(el("div.tool-empty", {}, t("hc.cf.empty", "No rules on this sheet yet.")));
          list.forEach((rule, i) => box.append(el("div.cf-row", {}, swatch(rule), el("div.cf-text", {}, el("b", {}, describe(rule)), el("span", {}, rangesText(rule.ranges))),
            el("button.icon-btn", { "aria-label": t("hc.cf.up", "Higher priority"), disabled: i === 0 || null, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; paint(); } }, icon("arrow_upward")),
            el("button.icon-btn", { "aria-label": t("hc.cf.down", "Lower priority"), disabled: i === list.length - 1 || null, onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; paint(); } }, icon("arrow_downward")),
            el("button.icon-btn", { "aria-label": t("hc.cf.edit", "Edit rule"), onclick: async () => { const r = await editRule(rule, defaultRange); if (r) { list[i] = r; paint(); } } }, icon("edit")),
            el("button.icon-btn", { "aria-label": t("hc.cf.delete", "Delete rule"), onclick: () => { list.splice(i, 1); paint(); } }, icon("delete")))));
        };
        paint();
        return el("div.dialog-body", {}, el("p.dialog-text.small", {}, t("hc.cf.order-note", "Rules higher in the list win when they set the same thing.")), box,
          el("button.btn", { onclick: async () => { const r = await editRule(null, defaultRange); if (r) { r.id = "cf" + nextId++; list.push(r); paint(); } } }, icon("add"), t("hc.cf.add", "New rule…")));
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: false }, { label: t("hc.common.ok", "OK"), primary: true, value: true }]
    });
    if (ok && wb().setCondFormats(si(), list)) { G.onChange(); G.invalidate(); }
    setTimeout(() => G.focus(), 30);
  }
  D.condFormatDialog = manager;
  D.items.push({ icon: "format_color_fill", label: t("hc.cf.menu", "Conditional formatting…"), action: manager, order: 20 });
})();

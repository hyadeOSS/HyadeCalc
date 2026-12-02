// Data validation in the interface: the rule dialog, checking what is typed, drop-down lists and input messages.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, V = window.HyadeCalcValidation, D = HC.Data, { el, icon, t } = HC;
  const wb = () => G.wb, si = () => G.sheetIndex, sheet = () => G.wb.sheet(G.sheetIndex);
  const ruleAt = (r, c) => V.ruleAt(sheet().validations, r, c);

  // ---------------------------------------------------------------- values a rule works with
  // "A1:A10" or "Sheet2!$A$1:$A$10" -> the cells' shown text
  function rangeValues(text) {
    const m = /^(?:'?([^'!]+)'?!)?(.+)$/.exec(String(text).replace(/^=/, "").trim()); if (!m) return [];
    const sh = m[1] ? wb().sheets.find(s => s.name.toLowerCase() === m[1].toLowerCase()) : sheet(), rg = M.parseRange(m[2].split("$").join(""));
    if (!sh || !rg) return [];
    const out = [];
    for (let r = rg.r1; r <= Math.min(rg.r2, rg.r1 + 2000); r++) for (let c = rg.c1; c <= Math.min(rg.c2, rg.c1 + 50); c++) { const x = sh.get(r, c); if (x && x.v != null && x.v !== "") out.push(sh === sheet() ? G.shownText(x).text : M.display(x)); }
    return out;
  }
  const itemsOf = rule => V.items(rule, { rangeValues });
  const ctxFor = (r, c, over) => ({
    listValues: rule => itemsOf(rule), rangeValues,
    evalFormula: text => { const e = wb().engine; return e ? e.evalWith(text, si(), r, c, over) : null; },
    number: v => { if (typeof v === "number") return v; const p = G.inputToCell(String(v)); return p && p.cell && typeof p.cell.v === "number" ? p.cell.v : null; }
  });
  const defaultMsg = rule => rule.type === "list" ? t("hc.val.msg-list", "Pick a value from the list.") : t("hc.val.msg-generic", "This value isn't allowed here.");

  // ---------------------------------------------------------------- checking what is typed
  // Returns a message when the value is refused, else null. A "warning" or "information" rule lets you confirm by committing again.
  let confirmed = null;
  G.validate = (r, c, parsed, text) => {
    const rule = ruleAt(r, c); if (!rule || !rule.alert) return null;
    const pc = parsed.cell || {};
    let value = pc.f !== undefined && pc.f !== null ? (wb().engine ? wb().engine.evalWith(pc.f, si(), r, c, undefined) : null) : pc.v;
    if (value && typeof value === "object" && value.err) value = null;
    if (V.check(rule, value, ctxFor(r, c, value)).ok) { confirmed = null; return null; }
    const key = `${si()}:${r}:${c}:${text}`;
    if (rule.alert.style !== "stop" && confirmed === key) { confirmed = null; return null; }
    const msg = (rule.alert.title ? rule.alert.title + ": " : "") + (rule.alert.msg || defaultMsg(rule));
    if (rule.alert.style !== "stop") { confirmed = key; return msg + " " + (rule.alert.style === "warning" ? t("hc.val.confirm-warn", "Press Enter again to keep it anyway.") : t("hc.val.confirm-info", "Press Enter again to continue.")); }
    return msg;
  };

  // ---------------------------------------------------------------- the drop-down of a list rule
  G.listRuleAt = (r, c) => { const rule = ruleAt(r, c); return rule && rule.type === "list" && rule.dropdown !== false ? rule : null; };
  G.onListButton = () => {
    const a = G.active(), rule = G.listRuleAt(a.r, a.c), rect = G.cellClientRect(a.r, a.c); if (!rule) return;
    const items = itemsOf(rule), current = G.cellText(sheet().get(a.r, a.c));
    const list = el("div.filter-list.val-list", {}, items.length ? items.map(v => el("button.menu-item" + (String(v) === current ? ".active" : ""), { onclick: () => { HC.closeMenu(); G.setCellText(String(v)); G.focus(); } }, el("span", {}, String(v)))) : el("div.hint", {}, t("hc.val.empty-list", "The list is empty.")));
    HC.popover({ getBoundingClientRect: () => ({ left: rect.left, bottom: rect.bottom, top: rect.top }) }, el("div.filter-pop", {}, list));
  };
  window.addEventListener("keydown", event => {
    if (HC.screen !== "sheet" || !event.altKey || event.key !== "ArrowDown" || G.editing || document.querySelector(".scrim")) return;
    const a = G.active(); if (G.listRuleAt(a.r, a.c)) { event.preventDefault(); G.onListButton(); }
  });

  // ---------------------------------------------------------------- the input message under the selected cell
  const tip = el("div.val-tip.hidden", { role: "status" }); document.body.append(tip);
  const showTip = () => {
    if (!G.wb || HC.screen !== "sheet") return tip.classList.add("hidden");
    const a = G.active(), rule = ruleAt(a.r, a.c);
    if (!rule || !rule.input) return tip.classList.add("hidden");
    const rc = G.cellClientRect(a.r, a.c);
    tip.innerHTML = ""; tip.append(rule.input.title ? el("b", {}, rule.input.title) : null, el("span", {}, rule.input.msg));
    tip.style.left = Math.min(innerWidth - 270, Math.max(8, rc.left)) + "px"; tip.style.top = (rc.bottom + 6) + "px"; tip.classList.remove("hidden");
  };
  HC.on("selection", showTip); window.addEventListener("blur", () => tip.classList.add("hidden"));
  scrollHide();
  function scrollHide() { const sc = document.getElementById("grid-scroll"); if (sc) sc.addEventListener("scroll", () => tip.classList.add("hidden"), { passive: true }); }

  // ---------------------------------------------------------------- the rule dialog
  const NAMES = () => ({ any: t("hc.val.any", "Any value"), list: t("hc.val.list", "List"), whole: t("hc.val.whole", "Whole number"), decimal: t("hc.val.decimal", "Decimal number"), date: t("hc.val.date", "Date"), textLength: t("hc.val.length", "Text length"), custom: t("hc.val.custom", "Custom formula") });
  const OPNAMES = () => ({ between: t("hc.val.between", "between"), notBetween: t("hc.val.not-between", "not between"), equal: t("hc.val.equal", "equal to"), notEqual: t("hc.val.not-equal", "not equal to"), gt: t("hc.val.gt", "greater than"), lt: t("hc.val.lt", "less than"), gte: t("hc.val.gte", "greater than or equal to"), lte: t("hc.val.lte", "less than or equal to") });
  const shownBound = v => v === undefined ? "" : typeof v === "string" ? v : String(v);

  async function dialog() {
    const sel = G.range(), a = G.active(), existing = ruleAt(a.r, a.c);
    const st = existing ? JSON.parse(JSON.stringify(existing)) : { type: "any", op: "between", v1: "", v2: "", list: null, source: null, blank: true, dropdown: true, alert: { style: "stop", title: "", msg: "" }, input: null };
    const model = {
      type: st.type, op: st.op || "between", v1: shownBound(st.v1), v2: shownBound(st.v2), listText: st.list ? st.list.join(", ") : st.source || "", blank: st.blank !== false, dropdown: st.dropdown !== false,
      showInput: !!st.input, inTitle: st.input ? st.input.title : "", inMsg: st.input ? st.input.msg : "", showAlert: !!st.alert, alStyle: st.alert ? st.alert.style : "stop", alTitle: st.alert ? st.alert.title : "", alMsg: st.alert ? st.alert.msg : ""
    };
    let problem = null;
    const result = await HC.dialog({
      title: t("hc.val.title", "Data validation"), cls: "val-dialog",
      body: close => {
        const fields = el("div.val-fields"), hint = el("div.hint.error");
        const select = (value, options, apply) => el("select.field", { onchange: e => { apply(e.target.value); paint(); } }, options.map(([v, label]) => el("option", { value: v, selected: v === value || null }, label)));
        const input = (key, ph, area) => el(area ? "textarea.field" : "input.field", { value: model[key], placeholder: ph || "", spellcheck: "false", oninput: e => { model[key] = e.target.value; } });
        const check = (key, label) => el("label.check", {}, el("input", { type: "checkbox", checked: model[key] || null, onchange: e => { model[key] = e.target.checked; paint(); } }), label);
        function paint() {
          fields.innerHTML = "";
          const names = NAMES(), ops = OPNAMES();
          fields.append(el("div", {}, el("label.label", {}, t("hc.val.allow", "Allow")), select(model.type, Object.entries(names), v => { model.type = v; })));
          if (["whole", "decimal", "date", "textLength"].includes(model.type)) {
            fields.append(el("div", {}, el("label.label", {}, t("hc.val.data", "Data")), select(model.op, Object.entries(ops), v => { model.op = v; })));
            const two = model.op === "between" || model.op === "notBetween";
            fields.append(el("div.val-pair", {}, el("div", {}, el("label.label", {}, two ? t("hc.val.minimum", "Minimum") : t("hc.val.value", "Value")), input("v1", model.type === "date" ? "2026-01-31" : "0")), two ? el("div", {}, el("label.label", {}, t("hc.val.maximum", "Maximum")), input("v2", model.type === "date" ? "2026-12-31" : "100")) : null),
              el("p.dialog-text.small", {}, t("hc.val.bound-note", "Type a value, or a formula starting with = (for example =B1).")));
          } else if (model.type === "list") {
            fields.append(el("div", {}, el("label.label", {}, t("hc.val.source", "Items")), input("listText", t("hc.val.source-ph", "Yes, No, Maybe   or   A1:A10"), true), el("p.dialog-text.small", {}, t("hc.val.source-note", "Separate the items with commas, or give a range of cells.")), check("dropdown", t("hc.val.dropdown", "Show a drop-down arrow in the cell"))));
          } else if (model.type === "custom") {
            fields.append(el("div", {}, el("label.label", {}, t("hc.val.formula", "Formula")), input("v1", "=COUNTIF(A:A,A1)=1"), el("p.dialog-text.small", {}, t("hc.val.formula-note", "The cell is accepted when the formula gives TRUE. Write it for the first selected cell."))));
          }
          if (model.type !== "any") fields.append(check("blank", t("hc.val.blank", "Ignore blank cells")),
            el("div.val-block", {}, check("showInput", t("hc.val.show-input", "Show a message when the cell is selected")), model.showInput ? el("div", {}, input("inTitle", t("hc.val.title-ph", "Title")), input("inMsg", t("hc.val.message-ph", "Message"), true)) : null),
            el("div.val-block", {}, check("showAlert", t("hc.val.show-alert", "Refuse invalid data and show an alert")), model.showAlert ? el("div", {}, select(model.alStyle, [["stop", t("hc.val.stop", "Stop (not allowed)")], ["warning", t("hc.val.warning", "Warning (can be kept)")], ["information", t("hc.val.information", "Information (can be kept)")]], v => { model.alStyle = v; }), input("alTitle", t("hc.val.title-ph", "Title")), input("alMsg", t("hc.val.message-ph", "Message"), true)) : null));
          fields.append(hint);
        }
        paint();
        build.fail = msg => { hint.textContent = msg || ""; };
        return el("div.dialog-body", {}, el("p.dialog-text.small", {}, t("hc.val.applies", "Applies to {range}", { range: M.formatRange(sel) })), fields);
      },
      buttons: [
        { label: t("hc.val.clear", "Clear all"), danger: true, onClick: close => close("clear") },
        { label: t("hc.common.cancel", "Cancel"), value: null },
        { label: t("hc.common.ok", "OK"), primary: true, onClick: close => { const r = build(model, sel); if (r.error) { build.fail(r.error); return; } close(r.rule || "none"); } }
      ]
    });
    void problem;
    if (!result) return;
    const others = sheet().validations.filter(v => !(v.range.r1 >= sel.r1 && v.range.r2 <= sel.r2 && v.range.c1 >= sel.c1 && v.range.c2 <= sel.c2));
    const next = result === "clear" || result === "none" ? others : [result, ...others];
    if (wb().setValidations(si(), next)) { G.onChange(); G.invalidate(); showTip(); }
    setTimeout(() => G.focus(), 30);
  }
  // the dialog's fields -> a rule
  function build(model, sel) {
    if (model.type === "any") return { rule: null };
    const rule = { range: { r1: sel.r1, c1: sel.c1, r2: sel.r2, c2: sel.c2 }, type: model.type, blank: model.blank, dropdown: model.dropdown };
    const bound = text => {
      const s = String(text).trim(); if (!s) return { error: t("hc.val.need-value", "Enter a value.") };
      if (s.startsWith("=")) return { v: s };
      const p = G.inputToCell(s); if (p && !p.error && p.cell && typeof p.cell.v === "number") return { v: p.cell.v };
      return { error: t("hc.val.need-number", "“{text}” isn't a number or date.", { text: s }) };
    };
    if (model.type === "list") {
      const text = model.listText.trim(); if (!text) return { error: t("hc.val.need-list", "Enter the items or a range.") };
      if (M.parseRange(text.replace(/^=/, "").replace(/^'?[^'!]+'?!/, "").split("$").join("")) && /^=?(?:'?[^'!]+'?!)?\$?[A-Za-z]{1,3}\$?\d+(:\$?[A-Za-z]{1,3}\$?\d+)?$/.test(text)) rule.source = text.replace(/^=/, "");
      else rule.list = text.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
    } else if (model.type === "custom") {
      const s = model.v1.trim(); if (!s) return { error: t("hc.val.need-formula", "Enter a formula.") };
      rule.v1 = s.startsWith("=") ? s : "=" + s;
    } else {
      rule.op = model.op;
      const a = bound(model.v1); if (a.error) return a; rule.v1 = a.v;
      if (model.op === "between" || model.op === "notBetween") { const b = bound(model.v2); if (b.error) return b; rule.v2 = b.v; }
    }
    if (model.showAlert) rule.alert = { style: model.alStyle, title: model.alTitle, msg: model.alMsg };
    if (model.showInput) rule.input = { title: model.inTitle, msg: model.inMsg };
    const clean = V.clean(rule, M.MAX_ROWS, M.MAX_COLS);
    return clean ? { rule: clean } : { error: t("hc.val.invalid", "That rule can't be used.") };
  }
  D.validationDialog = dialog;
  D.items.push({ icon: "rule", label: t("hc.val.menu", "Data validation…"), action: dialog, order: 10 });
})();

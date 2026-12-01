// "Format cells": the number format, chosen from a category or written as a code, with a live preview.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, E = window.HyadeCalcEngine, { el, t } = HC;
  if (!E || !E.numfmt) return;
  const F = E.numfmt;

  const CATEGORIES = [
    ["general", () => t("hc.nf.general", "General")], ["number", () => t("hc.nf.number", "Number")], ["currency", () => t("hc.nf.currency", "Currency")], ["percent", () => t("hc.nf.percent", "Percentage")],
    ["date", () => t("hc.nf.date", "Date")], ["time", () => t("hc.nf.time", "Time")], ["scientific", () => t("hc.nf.scientific", "Scientific")], ["fraction", () => t("hc.nf.fraction", "Fraction")], ["text", () => t("hc.nf.text", "Text")], ["custom", () => t("hc.nf.custom", "Custom")]
  ];
  // the category a code belongs to
  function categoryOf(code) {
    if (!code || code === "General") return "general";
    const hit = F.PRESETS.find(p => p[2] === code);
    if (hit) return hit[1] === "number" ? "number" : hit[1];
    if (F.isDateFormat(code)) return /[hmsHMS]/.test(code.replace(/mmm?m?|\[.*?\]|"[^"]*"/g, "")) && !/[ydYD]/.test(code) ? "time" : "date";
    if (/^0(\.0+)?$/.test(code) || /^#,##0(\.0+)?$/.test(code)) return "number";
    if (/^0(\.0+)?%$/.test(code)) return "percent";
    if (/E[+-]0+$/.test(code)) return "scientific";
    return "custom";
  }
  G.categoryOf = categoryOf;
  const decimals = n => n > 0 ? "." + "0".repeat(n) : "";
  const SYMBOLS = [["$", "$"], ["€", "€"], ["£", "£"], ["¥", "¥"], ["", "—"]];

  G.openFormatDialog = () => {
    const cell = G.activeCell(), st = G.activeStyle();
    const current = st.nf || "General";
    const sample = cell && typeof cell.v === "number" ? cell.v : null;
    let category = categoryOf(current), code = current;
    const state = { decimals: 2, thousands: true, symbol: HC.i18n.language === "it" ? "€" : "$", after: HC.i18n.language === "it" };
    const m = /\.(0+)/.exec(current); if (m) state.decimals = m[1].length; state.thousands = !/^0/.test(current) || category !== "number";

    HC.dialog({
      title: t("hc.nf.title", "Format cells"), cls: "wide",
      body: close => {
        const preview = el("div.nf-preview"), codeInput = el("input.field", { spellcheck: "false", "aria-label": t("hc.nf.code", "Format code") });
        const list = el("div.nf-list", { role: "listbox" }), options = el("div.nf-options");
        const show = () => {
          const value = sample !== null ? sample : category === "date" ? 46357 : category === "time" ? 0.75 : category === "percent" ? 0.256 : 1234.5678;
          const r = F.format(value, code, { decimal: HC.i18n.language === "it" ? "," : ".", thousands: HC.i18n.language === "it" ? "." : ",", locale: HC.i18n.language === "it" ? "it" : "en" });
          preview.textContent = r.text; preview.style.color = r.color || "";
          codeInput.value = code;
        };
        const setCode = c => { code = c; show(); };
        const build = () => {
          // codes from the options of the category
          if (category === "general") code = "General";
          else if (category === "number") code = (state.thousands ? "#,##0" : "0") + decimals(state.decimals);
          else if (category === "currency") code = state.after ? `#,##0${decimals(state.decimals)}${state.symbol ? '\\ "' + state.symbol + '"' : ""}` : `${state.symbol ? '"' + state.symbol + '"' : ""}#,##0${decimals(state.decimals)}`;
          else if (category === "percent") code = "0" + decimals(state.decimals) + "%";
          else if (category === "scientific") code = "0" + decimals(state.decimals) + "E+00";
          else if (category === "text") code = "@";
          options.innerHTML = "";
          const num = (label, key) => el("label.nf-row", {}, el("span", {}, label), el("input.field.short", { type: "number", min: "0", max: "10", value: String(state[key]), oninput: e => { state[key] = Math.max(0, Math.min(10, Number(e.target.value) || 0)); build2(); } }));
          const check = (label, key) => el("label.nf-row", {}, el("span", {}, label), el("input", { type: "checkbox", checked: state[key] ? "" : null, onchange: e => { state[key] = e.target.checked; build2(); } }));
          if (category === "number") options.append(num(t("hc.nf.decimals", "Decimal places"), "decimals"), check(t("hc.nf.thousands", "Use thousands separator"), "thousands"));
          else if (category === "currency") {
            const sym = el("select.field", { onchange: e => { state.symbol = e.target.value; build2(); } }, SYMBOLS.map(([v, label]) => el("option", { value: v, selected: v === state.symbol ? "" : null }, label)));
            options.append(num(t("hc.nf.decimals", "Decimal places"), "decimals"), el("label.nf-row", {}, el("span", {}, t("hc.nf.symbol", "Symbol")), sym), check(t("hc.nf.after", "Symbol after the number"), "after"));
          } else if (category === "percent" || category === "scientific") options.append(num(t("hc.nf.decimals", "Decimal places"), "decimals"));
          else if (["date", "time", "fraction", "custom"].includes(category)) {
            const group = category === "custom" ? null : category;
            options.append(el("div.nf-presets", {}, F.PRESETS.filter(p => !group || p[1] === group).map(p => el("button.nf-preset" + (code === p[2] ? ".on" : ""), { onclick: () => { code = p[2]; build2(); } },
              el("span", {}, F.format(p[3], p[2], { locale: HC.i18n.language === "it" ? "it" : "en", decimal: HC.i18n.language === "it" ? "," : ".", thousands: HC.i18n.language === "it" ? "." : "," }).text), el("span.nf-code", {}, p[2])))));
          } else options.append(el("p.dialog-text", {}, category === "text" ? t("hc.nf.text-help", "Cells are shown exactly as typed.") : t("hc.nf.general-help", "No specific format: numbers show as they are.")));
          show();
        };
        const build2 = () => { const keep = code; if (["date", "time", "fraction", "custom"].includes(category)) { build(); code = keep; show(); } else build(); };
        const drawList = () => { list.innerHTML = ""; CATEGORIES.forEach(([id, label]) => list.append(el("button.nf-cat" + (id === category ? ".on" : ""), { role: "option", onclick: () => { category = id; if (["date", "time", "fraction"].includes(id)) code = (F.PRESETS.find(p => p[1] === id) || [])[2] || code; build(); drawList(); } }, label()))); };
        codeInput.addEventListener("input", () => { code = codeInput.value || "General"; category = categoryOf(code) === "custom" ? "custom" : category; show(); });
        drawList(); build();
        if (category === "date" || category === "time" || category === "fraction" || category === "custom") code = current;
        show();
        close.getCode = () => code;
        return el("div.dialog-body.nf-body", {}, list, el("div.nf-main", {}, el("div", {}, el("label.label", {}, t("hc.nf.sample", "Sample")), preview), options, el("div", {}, el("label.label", {}, t("hc.nf.code", "Format code")), codeInput)));
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.common.ok", "OK"), primary: true, onClick: close => close({ code: document.querySelector(".nf-main input.field:not(.short)").value }) }]
    }).then(result => {
      if (!result) return;
      const nf = result.code.trim();
      G.applyFormat({ nf: !nf || nf === "General" ? null : nf });
      G.focus();
    });
  };
})();

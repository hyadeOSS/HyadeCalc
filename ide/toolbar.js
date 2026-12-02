// The formatting toolbar: fonts, colours, borders, alignment, number formats.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, E = window.HyadeCalcEngine, { el, icon, t } = HC;
  const bar = document.getElementById("fmt-bar");
  const S = {};                                           // the controls, to show the state of the active cell
  const apply = patch => { G.applyFormat(patch); G.focus(); };
  const mk = (iconName, title, onclick, cls) => el("button.tb-btn" + (cls ? "." + cls : ""), { title, "aria-label": title, onmousedown: e => e.preventDefault(), onclick }, icon(iconName));
  const sep = () => el("span.tb-sep");

  // ------------------------------------------------------------------ colours
  const mix = (hex, to, amount) => { const n = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), a = n(hex), b = n(to); return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, "0")).join(""); };
  const GRAYS = ["#000000", "#3a3f45", "#6b7280", "#9aa1a9", "#c7ccd1", "#e5e7eb", "#f3f4f6", "#ffffff"];
  const HUES = ["#e5484d", "#f76808", "#ffb224", "#30a46c", "#12a594", "#0091ff", "#6e56cf", "#e93d82"];
  function palette(onPick, noneLabel) {
    const rows = [GRAYS, HUES, ...[0.8, 0.6, 0.4].map(a => HUES.map(h => mix(h, "#ffffff", a))), ...[0.25, 0.5].map(a => HUES.map(h => mix(h, "#000000", a)))];
    const pick = c => { HC.closeMenu(); onPick(c); };
    const custom = el("input", { type: "color", value: "#22b07d", onchange: e => pick(e.target.value) });
    return el("div.palette", {},
      el("div.pal-grid", {}, rows.flat().map(c => el("button.pal-swatch", { style: { background: c }, title: c, "aria-label": c, onclick: () => pick(c) }))),
      el("div.pal-foot", {}, el("button.btn", { onclick: () => pick(null) }, noneLabel), el("label.btn", {}, icon("palette"), t("hc.fmt.custom-color", "Custom"), custom)));
  }
  const colorButton = (key, iconName, title, noneLabel, fallback) => {
    S[key] = fallback;
    const bar2 = el("i.swbar"), main = el("button.tb-btn.split", { title, "aria-label": title, onmousedown: e => e.preventDefault(), onclick: () => apply({ [key]: S[key] }) }, icon(iconName), bar2);
    const caret = el("button.tb-btn.caret", { title, "aria-label": title + " ▾", onmousedown: e => e.preventDefault(), onclick: () => HC.popover(caret, palette(c => { if (c) S[key] = c; paint(); apply({ [key]: c }); }, noneLabel)) }, icon("expand_more"));
    const paint = () => { bar2.style.background = S[key] || "transparent"; };
    paint();
    return el("span.tb-group", {}, main, caret);
  };

  // ------------------------------------------------------------------ the controls
  const fontBtn = el("button.tb-btn.tb-select.font", { title: t("hc.fmt.font", "Font"), onmousedown: e => e.preventDefault(), onclick: () => {
    const cur = G.activeStyle().f || "inter";
    HC.menu(fontBtn, G.FONTS.map(([id, name]) => ({ label: name, check: id === cur, action: () => apply({ f: id === "inter" ? null : id }) })));
  } }, el("span.sel-label", {}), icon("expand_more"));
  const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];
  const sizeNow = () => G.activeStyle().z || G.DEFAULT_PT;
  const sizeBtn = el("button.tb-btn.tb-select.size", { title: t("hc.fmt.size", "Font size"), onmousedown: e => e.preventDefault(), onclick: () => HC.menu(sizeBtn, SIZES.map(n => ({ label: String(n), check: n === sizeNow(), action: () => apply({ z: n === G.DEFAULT_PT ? null : n }) }))) }, el("span.sel-label", {}), icon("expand_more"));
  const step = d => { const i = SIZES.findIndex(n => n >= sizeNow() - 1e-9); const cur = SIZES.indexOf(sizeNow()); const next = cur >= 0 ? SIZES[Math.max(0, Math.min(SIZES.length - 1, cur + d))] : SIZES[Math.max(0, Math.min(SIZES.length - 1, (d > 0 ? i : i - 1)))]; apply({ z: next === G.DEFAULT_PT ? null : next }); };

  const toggles = {
    b: mk("format_bold", t("hc.fmt.bold", "Bold (Ctrl+B)"), () => toggle("b")), i: mk("format_italic", t("hc.fmt.italic", "Italic (Ctrl+I)"), () => toggle("i")),
    u: mk("format_underlined", t("hc.fmt.underline", "Underline (Ctrl+U)"), () => toggle("u")), st: mk("strikethrough_s", t("hc.fmt.strike", "Strikethrough"), () => toggle("st"))
  };
  function toggle(key) { apply({ [key]: !G.activeStyle()[key] }); }

  // borders
  let borderKind = 1, borderColor = null;
  const bordersBtn = mk("border_all", t("hc.fmt.borders", "Borders"), () => {
    const set = mode => () => { G.applyBorders(mode, mode === "none" ? null : [borderKind, borderColor]); G.focus(); };
    const kind = (k, label) => ({ label, check: borderKind === k, action: () => { borderKind = k; } });
    HC.menu(bordersBtn, [
      { icon: "border_all", label: t("hc.fmt.b-all", "All borders"), action: set("all") }, { icon: "border_outer", label: t("hc.fmt.b-outside", "Outside borders"), action: set("outside") }, { icon: "border_inner", label: t("hc.fmt.b-inside", "Inside borders"), action: set("inside") },
      { icon: "border_top", label: t("hc.fmt.b-top", "Top border"), action: set("top") }, { icon: "border_bottom", label: t("hc.fmt.b-bottom", "Bottom border"), action: set("bottom") }, { icon: "border_left", label: t("hc.fmt.b-left", "Left border"), action: set("left") }, { icon: "border_right", label: t("hc.fmt.b-right", "Right border"), action: set("right") },
      { icon: "border_clear", label: t("hc.fmt.b-none", "No borders"), action: set("none") }, "-",
      { section: t("hc.fmt.b-style", "Line") }, kind(1, t("hc.fmt.b-thin", "Thin")), kind(2, t("hc.fmt.b-medium", "Medium")), kind(3, t("hc.fmt.b-thick", "Thick")), kind(4, t("hc.fmt.b-dashed", "Dashed")), kind(5, t("hc.fmt.b-dotted", "Dotted")),
      { icon: "palette", label: t("hc.fmt.b-color", "Line colour…"), action: () => setTimeout(() => HC.popover(bordersBtn, palette(c => { borderColor = c; }, t("hc.fmt.automatic", "Automatic")))) }
    ]);
  });

  // alignment
  const alignBtn = (key, iconName, title) => mk(iconName, title, () => apply({ al: G.activeStyle().al === key ? null : key }));
  const alignB = { l: alignBtn("l", "format_align_left", t("hc.fmt.al-left", "Align left")), c: alignBtn("c", "format_align_center", t("hc.fmt.al-center", "Center")), r: alignBtn("r", "format_align_right", t("hc.fmt.al-right", "Align right")) };
  const vBtn = mk("vertical_align_bottom", t("hc.fmt.vertical", "Vertical alignment"), () => HC.menu(vBtn, [
    { icon: "vertical_align_top", label: t("hc.fmt.va-top", "Top"), check: G.activeStyle().va === "t", action: () => apply({ va: "t" }) },
    { icon: "vertical_align_center", label: t("hc.fmt.va-middle", "Middle"), check: G.activeStyle().va === "m", action: () => apply({ va: "m" }) },
    { icon: "vertical_align_bottom", label: t("hc.fmt.va-bottom", "Bottom"), check: !G.activeStyle().va || G.activeStyle().va === "b", action: () => apply({ va: null }) }]));
  const wrapB = mk("wrap_text", t("hc.fmt.wrap", "Wrap text"), () => apply({ w: !G.activeStyle().w }));
  const indentUp = mk("format_indent_increase", t("hc.fmt.indent-up", "Increase indent"), () => apply({ ind: Math.min(15, (G.activeStyle().ind || 0) + 1), al: G.activeStyle().al || "l" }));
  const indentDown = mk("format_indent_decrease", t("hc.fmt.indent-down", "Decrease indent"), () => apply({ ind: Math.max(0, (G.activeStyle().ind || 0) - 1) || null }));

  // number formats
  const nfLabel = () => { const code = G.activeStyle().nf || "General", cat = G.categoryOf ? G.categoryOf(code) : "general"; return ({ general: t("hc.nf.general", "General"), number: t("hc.nf.number", "Number"), currency: t("hc.nf.currency", "Currency"), percent: t("hc.nf.percent", "Percentage"), date: t("hc.nf.date", "Date"), time: t("hc.nf.time", "Time"), scientific: t("hc.nf.scientific", "Scientific"), fraction: t("hc.nf.fraction", "Fraction"), text: t("hc.nf.text", "Text"), custom: t("hc.nf.custom", "Custom") })[cat]; };
  const nfBtn = el("button.tb-btn.tb-select.nf", { title: t("hc.fmt.number-format", "Number format"), onmousedown: e => e.preventDefault(), onclick: () => {
    const cur = G.activeStyle().nf || "General", it = HC.i18n.language === "it", loc = { decimal: it ? "," : ".", thousands: it ? "." : ",", locale: it ? "it" : "en" };
    const items = E.numfmt.PRESETS.filter(p => p[0] !== "accounting" && p[0] !== "currency-red").map(p => ({ label: `${nameOf(p)}   ${E.numfmt.format(p[3], p[2], loc).text}`, check: p[2] === cur, action: () => apply({ nf: p[2] === "General" ? null : p[2] }) }));
    items.push("-", { icon: "tune", label: t("hc.fmt.more-formats", "More formats…"), kbd: "Ctrl+1", action: () => G.openFormatDialog() });
    HC.menu(nfBtn, items);
  } }, el("span.sel-label", {}), icon("expand_more"));
  const NAMES = { general: "General", number: "Number", thousands: "Thousands", integer: "Integer", "currency-usd": "Currency $", "currency-eur": "Currency €", percent: "Percent", percent2: "Percent 0.00", "date-it": "Date dd/mm/yyyy", "date-us": "Date mm/dd/yyyy", "date-iso": "Date ISO", "date-long": "Long date", "date-full": "Full date", "date-short": "Short date", time: "Time", "time-s": "Time with seconds", "time-ampm": "Time AM/PM", datetime: "Date and time", elapsed: "Elapsed time", scientific: "Scientific", fraction: "Fraction", fraction2: "Fraction (2 digits)", text: "Text" };
  const nameOf = p => t("hc.nf.p." + p[0], NAMES[p[0]] || p[0]);
  const currencyCode = () => HC.i18n.language === "it" ? '#,##0.00\\ "€"' : '"$"#,##0.00';
  // more or fewer decimals in the current format (General becomes 0.0, 0.00...)
  function decimals(delta) {
    const nf = G.activeStyle().nf;
    if (!nf || nf === "General") return apply({ nf: delta > 0 ? "0.0" : "0" });
    const m = /^([^;]*?)(0|#)(\.(0*))?([^;]*)(;.*)?$/.exec(nf.replace(/\\ /g, "\u0001"));
    const hit = /([0#])(\.(0*))?(?![0#.])/.exec(nf);
    if (!hit) return;
    const n = Math.max(0, (hit[3] ? hit[3].length : 0) + delta), at = hit.index + 1;
    const next = nf.slice(0, hit.index) + hit[1] + (n ? "." + "0".repeat(n) : "") + nf.slice(hit.index + hit[0].length);
    void m; void at;
    apply({ nf: next });
  }

  // merging cells, and freezing panes
  const mergeBtn = mk("call_merge", t("hc.fmt.merge", "Merge cells"), () => {
    const m = G.activeMerged && G.activeMerged();
    HC.menu(mergeBtn, [
      { icon: "call_merge", label: t("hc.fmt.merge-center", "Merge and center"), action: () => { if (G.mergeSelection("merge")) G.applyFormat({ al: "c" }); G.focus(); } },
      { icon: "call_merge", label: t("hc.fmt.merge-cells", "Merge cells"), action: () => { G.mergeSelection("merge"); G.focus(); } },
      { icon: "table_rows", label: t("hc.fmt.merge-across", "Merge across"), action: () => { G.mergeSelection("across"); G.focus(); } },
      { icon: "call_split", label: t("hc.fmt.unmerge", "Unmerge cells"), disabled: !m, action: () => { G.mergeSelection("unmerge"); G.focus(); } }]);
  });
  const freezeBtn = mk("ac_unit", t("hc.fmt.freeze", "Freeze panes"), () => {
    const a = G.active(), f = G.freeze(), on = f.rows || f.cols;
    HC.menu(freezeBtn, [
      { icon: "ac_unit", label: t("hc.fmt.freeze-here", "Freeze panes at the selected cell"), disabled: !a.r && !a.c, action: () => { G.setFreeze(a.r, a.c); G.focus(); } },
      { icon: "table_rows", label: t("hc.fmt.freeze-row", "Freeze first row"), check: f.rows === 1 && !f.cols, action: () => { G.setFreeze(1, 0); G.focus(); } },
      { icon: "view_column", label: t("hc.fmt.freeze-col", "Freeze first column"), check: f.cols === 1 && !f.rows, action: () => { G.setFreeze(0, 1); G.focus(); } },
      { icon: "lock_open", label: t("hc.fmt.unfreeze", "Unfreeze panes"), disabled: !on, action: () => { G.setFreeze(0, 0); G.focus(); } }]);
  });

  // inserting charts and pictures
  const chartBtn = mk("bar_chart", t("hc.chart.insert", "Insert chart"), () => {
    const O = HC.Objects; if (!O || !O.KINDS) return;
    HC.menu(chartBtn, O.KINDS.map(([k, ic, name]) => ({ icon: ic, label: name(), action: () => { O.insertChart(k); } })));
  });
  const imageBtn = mk("add_photo_alternate", t("hc.obj.insert-image", "Insert picture"), () => HC.Objects.pickImage());
  const chartSettings = mk("tune", t("hc.chart.edit", "Edit chart"), () => { const o = HC.Objects && HC.Objects.selected && G.wb.sheet(G.sheetIndex).objects.find(x => x.id === HC.Objects.selected); if (o && o.type === "chart") G.openChartDialog(o); });
  chartSettings.style.display = "none";
  HC.on("objectselect", id => { const o = id && G.wb.sheet(G.sheetIndex).objects.find(x => x.id === id); chartSettings.style.display = o && o.type === "chart" ? "" : "none"; });

  // painting a format from one cell onto others
  let painter = null;
  const paintB = mk("format_paint", t("hc.fmt.painter", "Copy formatting"), () => { painter = painter === null ? (G.activeCell() ? G.activeCell().s || 0 : 0) : null; show(); });
  G.onSelectionDone = () => { if (painter !== null) { G.applyFormat({ __style: painter }); painter = null; show(); } };

  bar.append(
    fontBtn, sizeBtn, mk("text_decrease", t("hc.fmt.smaller", "Smaller"), () => step(-1)), mk("text_increase", t("hc.fmt.bigger", "Bigger"), () => step(1)), sep(),
    toggles.b, toggles.i, toggles.u, toggles.st, sep(),
    colorButton("c", "format_color_text", t("hc.fmt.text-color", "Text colour"), t("hc.fmt.automatic", "Automatic"), "#e5484d"), colorButton("fl", "format_color_fill", t("hc.fmt.fill-color", "Fill colour"), t("hc.fmt.no-fill", "No fill"), "#ffb224"), bordersBtn, sep(),
    alignB.l, alignB.c, alignB.r, vBtn, wrapB, indentDown, indentUp, mergeBtn, freezeBtn, sep(),
    nfBtn,
    mk(HC.i18n.language === "it" ? "euro" : "attach_money", t("hc.fmt.currency", "Currency"), () => apply({ nf: currencyCode() })), mk("percent", t("hc.fmt.percent", "Percent"), () => apply({ nf: "0%" })), mk("more_horiz", t("hc.fmt.thousands", "Thousands separator"), () => apply({ nf: "#,##0.00" }), "text"),
    mk("decimal_decrease", t("hc.fmt.dec-less", "Fewer decimals"), () => decimals(-1)), mk("decimal_increase", t("hc.fmt.dec-more", "More decimals"), () => decimals(1)), sep(),
    paintB, mk("format_clear", t("hc.fmt.clear", "Clear formatting"), () => apply({ __clear: true })), sep(),
    chartBtn, imageBtn, chartSettings
  );
  const merged = { show: () => {} };
  void merged;

  // ------------------------------------------------------------------ what the active cell looks like
  function show() {
    if (!G.wb) return;
    const st = G.activeStyle();
    for (const [k, b] of Object.entries(toggles)) b.classList.toggle("on", !!st[k]);
    for (const [k, b] of Object.entries(alignB)) b.classList.toggle("on", st.al === k);
    wrapB.classList.toggle("on", !!st.w); paintB.classList.toggle("on", painter !== null);
    fontBtn.firstChild.textContent = (G.FONTS.find(f => f[0] === (st.f || "inter")) || G.FONTS[0])[1];
    sizeBtn.firstChild.textContent = String(st.z || G.DEFAULT_PT);
    nfBtn.firstChild.textContent = nfLabel();
  }
  HC.on("selection", show);
  HC.on("workbook", show);

  // keyboard
  window.addEventListener("keydown", event => {
    if (HC.screen !== "sheet" || G.editing || document.querySelector(".scrim") || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    const k = event.key.toLowerCase();
    if (k === "b" || k === "i" || k === "u") { event.preventDefault(); toggle(k); }
    else if (k === "1" && G.openFormatDialog) { event.preventDefault(); G.openFormatDialog(); }
  });
  G.toolbar = { show, toggle };
})();

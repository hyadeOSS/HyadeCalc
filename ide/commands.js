// "Search commands": every action of the app in one list (Ctrl+K, or tap Shift twice), plus a few spreadsheet shortcuts.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, D = HC.Data, M = window.HyadeCalcModel, { el, icon, t } = HC;
  const a = () => G.active();
  const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  function commands() {
    const list = [];
    const add = (group, label, run, extra) => list.push({ group, label, run, ...(extra || {}) });
    const F = t("hc.cmd.file", "File"), E = t("hc.cmd.edit", "Edit"), R = t("hc.cmd.format", "Format"), S = t("hc.cmd.sheet", "Rows and columns"), DT = t("hc.cmd.data", "Data");
    add(F, t("hc.menu.save", "Save"), () => HC.Sheet.flush(), { kbd: "Ctrl+S", icon: "save" });
    add(F, t("hc.menu.save-as", "Save as / Export…"), () => HC.IO.saveAs(), { kbd: "Ctrl+Shift+S", icon: "save_as", words: "export xlsx csv pdf esporta" });
    add(F, t("hc.menu.print", "Print / Page setup…"), () => HC.Print.open(), { kbd: "Ctrl+P", icon: "print", words: "pdf stampa pagina" });
    add(F, t("hc.menu.settings", "Settings…"), () => HC.IO.settings(), { icon: "settings" });
    add(F, t("hc.sheet.back", "All workbooks"), () => HC.closeWorkbook(), { icon: "arrow_back", words: "home chiudi close" });
    add(E, t("hc.sheet.undo", "Undo (Ctrl+Z)").replace(/\s*\(.*\)/, ""), () => G.undo(), { kbd: "Ctrl+Z", icon: "undo" });
    add(E, t("hc.sheet.redo", "Redo (Ctrl+Y)").replace(/\s*\(.*\)/, ""), () => G.redo(), { kbd: "Ctrl+Y", icon: "redo" });
    add(E, t("hc.find.title", "Find and replace"), () => HC.Find.open(true), { kbd: "Ctrl+F", icon: "find_replace", words: "trova sostituisci search" });
    add(R, t("hc.cmd.bold", "Bold"), () => G.toolbar.toggle("b"), { kbd: "Ctrl+B", icon: "format_bold", words: "grassetto" });
    add(R, t("hc.cmd.italic", "Italic"), () => G.toolbar.toggle("i"), { kbd: "Ctrl+I", icon: "format_italic", words: "corsivo" });
    add(R, t("hc.cmd.underline", "Underline"), () => G.toolbar.toggle("u"), { kbd: "Ctrl+U", icon: "format_underlined", words: "sottolineato" });
    add(R, t("hc.fmt.more-formats", "More formats…"), () => G.openFormatDialog(), { kbd: "Ctrl+1", icon: "tune", words: "format cells number date formato celle" });
    add(R, t("hc.cmd.freeze-row", "Freeze the top row"), () => G.setFreeze(1, 0), { icon: "ac_unit", words: "blocca riquadri riga" });
    add(R, t("hc.cmd.freeze-col", "Freeze the first column"), () => G.setFreeze(0, 1), { icon: "ac_unit", words: "blocca riquadri colonna" });
    add(R, t("hc.cmd.unfreeze", "Unfreeze panes"), () => G.setFreeze(0, 0), { icon: "ac_unit", words: "sblocca" });
    add(S, t("hc.struct.ins-above", "Insert rows above"), () => { const w = G.wholeSelection(); G.structure("rows", "insert", w && w.axis === "rows" ? w.a : a().r, w && w.axis === "rows" ? w.b - w.a + 1 : 1); }, { icon: "keyboard_double_arrow_up", words: "inserisci riga" });
    add(S, t("hc.struct.ins-left", "Insert columns left"), () => { const w = G.wholeSelection(); G.structure("cols", "insert", w && w.axis === "cols" ? w.a : a().c, w && w.axis === "cols" ? w.b - w.a + 1 : 1); }, { icon: "keyboard_double_arrow_left", words: "inserisci colonna" });
    add(S, t("hc.struct.del-rows", "Delete rows"), () => { const s = G.range(); G.structure("rows", "delete", s.r1, s.r2 - s.r1 + 1); }, { icon: "delete", words: "elimina riga" });
    add(S, t("hc.struct.del-cols", "Delete columns"), () => { const s = G.range(); G.structure("cols", "delete", s.c1, s.c2 - s.c1 + 1); }, { icon: "delete", words: "elimina colonna" });
    add(S, t("hc.struct.hide-rows", "Hide rows"), () => { const s = G.range(), l = []; for (let i = s.r1; i <= s.r2; i++) l.push(i); G.setHidden("rows", l, true); }, { icon: "visibility_off", words: "nascondi riga" });
    add(S, t("hc.struct.hide-cols", "Hide columns"), () => { const s = G.range(), l = []; for (let i = s.c1; i <= s.c2; i++) l.push(i); G.setHidden("cols", l, true); }, { icon: "visibility_off", words: "nascondi colonna" });
    add(DT, t("hc.sort.quick-asc", "Sort A → Z"), () => D.quickSort(false), { icon: "sort_by_alpha", words: "ordina" });
    add(DT, t("hc.sort.quick-desc", "Sort Z → A"), () => D.quickSort(true), { icon: "swap_vert", words: "ordina" });
    add(DT, t("hc.sort.custom", "Sort…"), () => D.sortDialog(), { icon: "sort", words: "ordina livelli" });
    add(DT, t("hc.filter.toggle", "Filter"), () => D.toggleFilter(), { icon: "filter_alt", words: "filtro autofiltro" });
    for (const item of D.items) { const label = typeof item.label === "function" ? item.label() : item.label; if (item.enabled && !item.enabled()) continue; add(DT, label, item.action, { icon: item.icon }); }
    return list;
  }

  let overlay = null;
  function open() {
    if (HC.screen !== "sheet" || !G.wb || overlay) return;
    if (G.editing) G.commitEdit();
    const all = commands(); let shown = all, index = 0;
    const input = el("input.field", { placeholder: t("hc.cmd.placeholder", "Type a command…"), "aria-label": t("hc.cmd.title", "Search commands"), spellcheck: "false", autocomplete: "off" });
    const list = el("div.cmd-list", { role: "listbox" });
    const paint = () => {
      list.innerHTML = "";
      shown.slice(0, 60).forEach((c, i) => list.append(el("button.cmd-item" + (i === index ? ".on" : ""), { role: "option", "aria-selected": String(i === index), onmousemove: () => { if (index !== i) { index = i; mark(); } }, onclick: () => run(c) },
        icon(c.icon || "chevron_right"), el("span.cmd-label", {}, c.label), el("em.cmd-group", {}, c.group), c.kbd ? el("span.kbd", {}, c.kbd) : null)));
      if (!shown.length) list.append(el("div.tool-empty", {}, t("hc.cmd.none", "No command matches")));
    };
    const mark = () => { [...list.children].forEach((n, i) => { n.classList.toggle("on", i === index); n.setAttribute("aria-selected", String(i === index)); if (i === index) n.scrollIntoView({ block: "nearest" }); }); };
    const filter = () => {
      const words = norm(input.value).split(/\s+/).filter(Boolean);
      shown = words.length ? all.filter(c => { const hay = norm(c.label + " " + c.group + " " + (c.words || "")); return words.every(w => hay.includes(w)); }) : all;
      index = 0; paint();
    };
    const close = () => { if (!overlay) return; overlay.remove(); overlay = null; setTimeout(() => G.focus(), 0); };
    const run = c => { close(); setTimeout(() => { try { c.run(); } catch (error) { HC.fail(error); } }, 30); };
    input.addEventListener("input", filter);
    input.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); index = Math.min(index + 1, Math.min(shown.length, 60) - 1); mark(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); index = Math.max(index - 1, 0); mark(); }
      else if (e.key === "Enter") { e.preventDefault(); if (shown[index]) run(shown[index]); }
    });
    overlay = el("div.scrim.cmd-scrim", { onmousedown: e => { if (e.target === overlay) close(); } }, el("div.cmd-box", { role: "dialog", "aria-modal": "true", "aria-label": t("hc.cmd.title", "Search commands") }, input, list));
    document.body.append(overlay); paint(); input.focus();
  }
  HC.Commands = { open };

  // ---- keys: Ctrl+K, Shift twice; Ctrl+; date, Ctrl+Shift+: time, Ctrl+Space / Shift+Space select the column / row
  let lastShift = 0, otherKey = false;
  window.addEventListener("keydown", event => {
    if (event.key !== "Shift") otherKey = true;
    if (HC.screen !== "sheet") return;
    const ctrl = event.ctrlKey || event.metaKey;
    if (ctrl && !event.altKey && event.key.toLowerCase() === "k") { event.preventDefault(); open(); return; }
    if (G.editing || document.querySelector(".scrim") || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "")) return;
    if (ctrl && (event.key === ";" || event.key === ":")) {
      event.preventDefault(); const d = new Date(), p = n => String(n).padStart(2, "0");
      G.setCellText(event.shiftKey || event.key === ":" ? `${p(d.getHours())}:${p(d.getMinutes())}` : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`);
    } else if (event.key === " " && ctrl) { event.preventDefault(); const c = a().c; G.select(0, c, M.MAX_ROWS - 1, c); }
    else if (event.key === " " && event.shiftKey) { event.preventDefault(); event.stopPropagation(); const r = a().r; G.select(r, 0, r, M.MAX_COLS - 1); }
  }, true);
  window.addEventListener("keydown", event => { if (event.key === "Shift" && !event.repeat) otherKey = false; }, true);
  window.addEventListener("keyup", event => {
    if (event.key !== "Shift" || otherKey) return;
    const now = Date.now(); if (now - lastShift < 450) { lastShift = 0; open(); } else lastShift = now;
  });
})();

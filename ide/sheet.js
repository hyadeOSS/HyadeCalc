// The workbook screen around the grid: top bar, name box and formula bar, sheet tabs,
// status bar and the autosave.
(function () {
  "use strict";
  const HC = window.HyadeCalc, M = window.HyadeCalcModel, G = HC.Grid;
  const { el, icon, t } = HC;
  const $ = id => document.getElementById(id);
  const nameBox = $("name-box"), fx = $("fx-input"), saveState = $("save-state"), stats = $("stats"), tabs = $("sheet-tabs");
  let wb = null, timer = 0, dirty = false, saving = null, barEditing = false;

  // ------------------------------------------------------------------ autosave
  const setState = (kind, text) => { saveState.className = "save-state " + kind; saveState.textContent = text; };
  // our own files save 0.7 s after the last change; an .xlsx/.csv edited directly waits 3 s (it is a bigger write)
  const delay = () => HC.workbook && HC.workbook.source ? 3000 : 700;
  const markDirty = () => { dirty = true; setState("pending", t("hc.sheet.unsaved", "Unsaved changes")); clearTimeout(timer); timer = setTimeout(save, delay()); };
  async function save() {
    clearTimeout(timer);
    if (!wb || !dirty) return;
    dirty = false;
    setState("pending", t("hc.sheet.saving", "Saving…"));
    const source = HC.workbook.source, name = HC.workbook.name;
    const job = source ? HC.IO.saveSource(wb, source) : HC.Files.write(name, wb.toJSON());
    saving = job.then(() => { if (!dirty) setState("ok", source ? t("hc.sheet.saved-as", "Saved as {type}", { type: "." + source.file.split(".").pop().toLowerCase() }) : t("hc.sheet.saved", "Saved")); }, error => { dirty = true; setState("error", t("hc.sheet.save-failed", "Couldn't save")); HC.fail(error, t("hc.sheet.save-failed", "Couldn't save")); });
    await saving;
  }
  const flush = async () => { clearTimeout(timer); if (dirty) await save(); else if (saving) await saving; };
  window.addEventListener("pagehide", () => { if (dirty) save(); });

  // ------------------------------------------------------------------ the bars
  const lang = () => HC.i18n.locale;
  const fmt = n => n.toLocaleString(lang(), { maximumFractionDigits: 6 });
  function refreshHistory() { $("btn-undo").disabled = !wb || !wb.history.canUndo(); $("btn-redo").disabled = !wb || !wb.history.canRedo(); }
  function refreshStats() {
    if (!wb) return;
    const s = G.stats();
    stats.textContent = "";
    const loop = wb.engine && wb.engine.circular > 0 ? "⚠ " + t("hc.stats.circular", "Circular reference") : "";
    if (s.count < 2) { stats.textContent = loop; return; }
    const parts = [];
    if (s.nums) parts.push(`${t("hc.stats.avg", "Average")}: ${fmt(s.avg)}`);
    parts.push(`${t("hc.stats.count", "Count")}: ${fmt(s.count)}`);
    if (s.nums) parts.push(`${t("hc.stats.sum", "Sum")}: ${fmt(s.sum)}`);
    if (loop) parts.unshift(loop);
    stats.textContent = parts.join("   ");
  }
  G.onSelection = (sel, anchor) => {
    if (!wb) return;
    const single = sel.r1 === sel.r2 && sel.c1 === sel.c2;
    if (document.activeElement !== nameBox) nameBox.value = single ? M.formatRef(anchor.r, anchor.c) : M.formatRange(sel);
    if (!G.editing && !barEditing) fx.value = G.cellText(wb.sheet(G.sheetIndex).get(anchor.r, anchor.c));
    refreshStats();
    HC.emit("selection");
  };
  G.onChange = () => { markDirty(); refreshHistory(); refreshStats(); HC.emit("selection"); };
  G.onEditText = (text, editing) => {
    if (editing) fx.value = text;
    else { const a = G.active(); fx.value = G.cellText(wb.sheet(G.sheetIndex).get(a.r, a.c)); }
  };

  nameBox.addEventListener("focus", () => nameBox.select());
  nameBox.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); G.onSelection(G.range(), G.active()); G.focus(); }
    if (event.key !== "Enter") return;
    event.preventDefault();
    const range = M.parseRange(nameBox.value);
    if (!range) { nameBox.classList.add("invalid"); setTimeout(() => nameBox.classList.remove("invalid"), 700); return; }
    G.select(range.r1, range.c1, range.r2, range.c2);
    G.focus();
  });
  nameBox.addEventListener("blur", () => G.onSelection(G.range(), G.active()));

  fx.addEventListener("focus", () => { barEditing = true; });
  fx.addEventListener("blur", () => { barEditing = false; });
  fx.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); if (G.setCellText(fx.value)) G.focus(); }
    else if (event.key === "Escape") { event.preventDefault(); const a = G.active(); fx.value = G.cellText(wb.sheet(G.sheetIndex).get(a.r, a.c)); G.focus(); }
  });
  $("btn-undo").addEventListener("click", () => { G.undo(); G.focus(); });
  $("btn-redo").addEventListener("click", () => { G.redo(); G.focus(); });
  window.addEventListener("keydown", event => {
    if (HC.screen !== "sheet") return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); if (G.editing) G.commitEdit(); if (event.shiftKey) HC.IO.saveAs(); else flush(); }
    else if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === "+" || event.key === "=" || event.key === "-") && !G.editing && document.activeElement && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      const w = G.wholeSelection(); event.preventDefault();
      if (!w) return HC.toast("info", t("hc.struct.select-first", "Select whole rows or columns first (click a row number or a column letter)."));
      G.structure(w.axis, event.key === "-" ? "delete" : "insert", w.a, w.b - w.a + 1);
    }
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") { event.preventDefault(); if (G.editing) G.commitEdit(); HC.Print.open(); }
  });

  // ------------------------------------------------------------------ sheet tabs
  function renderTabs() {
    tabs.innerHTML = "";
    wb.sheets.forEach((sheet, i) => {
      const tab = el("button.sheet-tab" + (i === G.sheetIndex ? ".on" : ""), { role: "tab", "aria-selected": String(i === G.sheetIndex), onclick: () => switchTo(i),
        oncontextmenu: event => { event.preventDefault(); tabMenu({ x: event.clientX, y: event.clientY }, i); }, ondblclick: () => renameSheet(i) }, sheet.name);
      tabs.append(tab);
    });
  }
  function switchTo(i) { if (i === G.sheetIndex) return; if (G.editing) G.commitEdit(); G.attach(wb, i); renderTabs(); G.onSelection(G.range(), G.active()); }
  function addSheet() {
    if (G.editing) G.commitEdit();
    wb.sheets.push(new M.Sheet(wb.uniqueSheetName(t("hc.sheet.default-name", "Sheet"))));
    wb.sheetsChanged(); markDirty(); G.attach(wb, wb.sheets.length - 1); renderTabs(); G.onSelection(G.range(), G.active());
  }
  $("btn-add-sheet").addEventListener("click", () => { addSheet(); G.focus(); });
  // a new sheet with a given (unique) name, shown; returns its index
  function newSheet(name) {
    if (G.editing) G.commitEdit();
    wb.sheets.push(new M.Sheet(wb.uniqueSheetName(name || t("hc.sheet.default-name", "Sheet"))));
    wb.sheetsChanged(); markDirty(); G.attach(wb, wb.sheets.length - 1); renderTabs(); G.onSelection(G.range(), G.active());
    return wb.sheets.length - 1;
  }
  function tabMenu(at, i) {
    HC.menu(at, [
      { icon: "edit", label: t("hc.sheet.rename", "Rename"), action: () => renameSheet(i) },
      { icon: "delete", label: t("hc.sheet.delete", "Delete"), danger: true, disabled: wb.sheets.length < 2, action: () => deleteSheet(i) }
    ]);
  }
  async function renameSheet(i) {
    const current = wb.sheets[i].name;
    const next = await HC.dialog({
      title: t("hc.sheet.rename-title", "Rename sheet"),
      body: close => {
        const input = el("input.field", { autofocus: true, value: current, spellcheck: "false", maxlength: "31" });
        const hint = el("div.hint");
        const submit = () => {
          const v = input.value.trim();
          const clash = wb.sheets.some((s, j) => j !== i && s.name.toLowerCase() === v.toLowerCase());
          const bad = !v || /[\\/?*[\]:]/.test(v) || v.length > 31;
          if (bad || clash) { hint.textContent = clash ? t("hc.sheet.name-taken", "There's already a sheet with this name.") : t("hc.sheet.name-bad", "Use 1 to 31 characters, without \\ / ? * [ ] :"); hint.classList.add("error"); input.classList.add("invalid"); return; }
          close(v);
        };
        input.addEventListener("keydown", event => { if (event.key === "Enter") submit(); });
        renameSheet.submit = submit; setTimeout(() => input.select());
        return el("div.dialog-body", {}, input, hint);
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.common.ok", "OK"), primary: true, onClick: () => renameSheet.submit() }]
    });
    if (next && next !== current) { wb.sheets[i].name = next; wb.sheetsChanged(); markDirty(); renderTabs(); G.invalidate(); }
    G.focus();
  }
  async function deleteSheet(i) {
    if (wb.sheets.length < 2) return;
    if (!await HC.confirm(t("hc.sheet.delete-title", "Delete this sheet?"), t("hc.sheet.delete-text", "“{name}” and everything in it will be deleted. This can't be undone.", { name: wb.sheets[i].name }), t("hc.sheet.delete", "Delete"), true)) { G.focus(); return; }
    wb.sheets.splice(i, 1);
    wb.history = new M.History();
    wb.sheetsChanged(); markDirty(); G.attach(wb, Math.min(i, wb.sheets.length - 1)); renderTabs(); refreshHistory(); G.onSelection(G.range(), G.active());
  }

  // ------------------------------------------------------------------ opening a workbook
  HC.on("workbook", workbook => {
    wb = workbook.model; dirty = false; saving = null;
    setState("", "");
    G.attach(wb, 0);
    renderTabs(); refreshHistory(); G.onSelection(G.range(), G.active());
  });
  $("btn-file").addEventListener("click", event => HC.IO.fileMenu(event.currentTarget));
  HC.Sheet = { flush, save: () => save(), markDirty, newSheet, goTo: i => switchTo(i), get workbook() { return wb; } };
})();

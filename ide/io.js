// Opening and saving other formats: .xlsx and .csv (from ~/HyadeCalc, another folder or this computer),
// "Work on a copy" / "Edit the file directly", Save as / Export, the file browser and the settings.
(function () {
  "use strict";
  const HC = window.HyadeCalc, M = window.HyadeCalcModel, E = window.HyadeCalcEngine;
  const { el, icon, t } = HC;
  const DIRECT_DELAY = 3000;

  // ---------------------------------------------------------------- settings
  const KEY = "hyadecalc.settings", DEFAULTS = { openChoice: "ask", csvDelimiter: "auto" };
  HC.Settings = {
    get: () => ({ ...DEFAULTS, ...(HC.storage.get(KEY, {}) || {}) }),
    set(patch) { HC.storage.set(KEY, { ...HC.Settings.get(), ...patch }); }
  };

  // ---------------------------------------------------------------- converting bytes to a workbook document
  const LOST = {
    dataValidations: t => t("hc.lost.validation", "data validation (drop-down lists, limits)"), conditionalFormatting: t => t("hc.lost.conditional", "conditional formatting"),
    hyperlinks: t => t("hc.lost.links", "hyperlinks"), tables: t => t("hc.lost.tables", "tables"), pivotTables: t => t("hc.lost.pivots", "pivot tables"),
    comments: t => t("hc.lost.comments", "comments and notes"), macros: t => t("hc.lost.macros", "macros"), definedNames: t => t("hc.lost.names", "defined names"),
    hiddenSheets: t => t("hc.lost.hidden-sheets", "hidden sheets (now visible)"), hiddenRows: t => t("hc.lost.hidden-rows", "hidden rows (now visible)"), hiddenColumns: t => t("hc.lost.hidden-cols", "hidden columns (now visible)"),
    shapes: t => t("hc.lost.shapes", "shapes and text boxes"), comboCharts: t => t("hc.lost.combo", "combined charts (shown as one type)"), splitPanes: t => t("hc.lost.split", "split panes"), arrayFormulas: t => t("hc.lost.arrays", "array formulas (kept as values)")
  };
  async function convert(bytes, file, type) {
    if (type === "xlsx") {
      if (!window.HyadeCalcXlsxRead || !window.JSZip) throw new Error(t("hc.io.no-zip", "This hyadeOS has no zip library, so .xlsx files can't be opened."));
      return window.HyadeCalcXlsxRead.read(bytes, { locale: HC.i18n.locale === "it" ? "it" : "en" });
    }
    const C = window.HyadeCalcCsv, { text } = C.decode(bytes), delimiter = HC.Settings.get().csvDelimiter;
    const parsed = C.parse(text, delimiter && delimiter !== "auto" ? { delimiter: delimiter === "tab" ? "\t" : delimiter } : {});
    const wb = M.Workbook.fromJSON({ format: "hyadecalc", version: 1, sheets: [{ name: HC.Files.baseOf(file).slice(0, 31) || "Sheet1", cells: {} }] }, E && E.Engine);
    const info = C.fillSheet(wb, wb.sheet(0), parsed.rows, { locale: HC.i18n.locale === "it" ? "it" : "en", serialOf: E && E.serialOf });
    return { doc: wb.toJSON(), report: { sheets: 1, cells: wb.sheet(0).cells.size, formulas: 0, images: 0, charts: 0, lost: {}, unknownFunctions: [], warnings: [], csv: { delimiter: parsed.delimiter, rows: info.rows, cols: info.cols } } };
  }
  const readError = error => {
    const code = error && error.code;
    return code === "not-a-zip" ? t("hc.io.not-zip", "This isn't a valid .xlsx file (it may be damaged or a different format).") : code === "no-workbook" || code === "no-sheets" || code === "bad-xml" ? t("hc.io.damaged", "The file is damaged or incomplete, so it can't be opened.") : (error && error.message) || String(error);
  };

  // ---------------------------------------------------------------- the report after an import
  function lostList(report) {
    const out = []; for (const [key, n] of Object.entries(report.lost || {})) out.push(`${(LOST[key] ? LOST[key](t) : key)}${n > 1 ? " × " + n : ""}`);
    return out;
  }
  async function showReport(file, report) {
    const lost = lostList(report), unknown = report.unknownFunctions || [], warnings = report.warnings || [];
    if (!lost.length && !unknown.length && !warnings.length) return;
    const list = items => el("ul.report-list", {}, items.map(i => el("li", {}, i)));
    await HC.dialog({
      title: t("hc.report.title", "Opened with some changes"),
      body: el("div.dialog-body", {},
        el("p.dialog-text", {}, t("hc.report.text", "“{file}” was opened, but HyadeCalc doesn't support everything in it yet. This is what changed:", { file })),
        report.sheets ? el("div.report-ok", {}, icon("check_circle", "fill"), t("hc.report.kept", "Kept: {sheets} sheet(s), {cells} cells, {formulas} formulas, {images} pictures, {charts} charts", { sheets: report.sheets, cells: Number(report.cells).toLocaleString(), formulas: Number(report.formulas).toLocaleString(), images: report.images, charts: report.charts })) : null,
        lost.length ? el("div", {}, el("b", {}, t("hc.report.lost", "Not supported (left out)")), list(lost)) : null,
        unknown.length ? el("div", {}, el("b", {}, t("hc.report.unknown", "Functions HyadeCalc doesn't know (they show #NAME?)")), el("p.dialog-text.mono", {}, unknown.join(", "))) : null,
        warnings.length ? el("div", {}, el("b", {}, t("hc.report.warnings", "Notes")), list(warnings.slice(0, 8))) : null),
      buttons: [{ label: t("hc.common.ok", "OK"), primary: true, value: true }]
    });
  }

  // ---------------------------------------------------------------- "How to open?"
  async function askHow(file, canDirect) {
    const pref = HC.Settings.get().openChoice;
    if (pref === "copy" || (pref === "direct" && canDirect) || !canDirect && pref !== "ask") return pref === "direct" && canDirect ? "direct" : "copy";
    let mode = "copy", remember = false;
    const card = (value, glyph, title, text, disabled) => {
      const node = el("button.template" + (value === mode ? ".on" : ""), { type: "button", disabled: disabled || null, onclick: () => { mode = value; cards.forEach(c => c.node.classList.toggle("on", c.value === value)); } }, icon(glyph), el("b", {}, title), el("span", {}, text));
      cards.push({ value, node }); return node;
    };
    const cards = [];
    const result = await HC.dialog({
      title: t("hc.how.title", "How do you want to open it?"),
      body: close => {
        const box = el("div.dialog-body", {},
          el("p.dialog-text", {}, el("b", {}, file)),
          el("div.templates", {},
            card("copy", "content_copy", t("hc.how.copy", "Work on a copy"), t("hc.how.copy-text", "Recommended. The original stays untouched; your copy lives in ~/HyadeCalc.")),
            card("direct", "edit_document", t("hc.how.direct", "Edit the file directly"), canDirect ? t("hc.how.direct-text", "Changes are saved back into this file. Things HyadeCalc doesn't support yet are lost.") : t("hc.how.direct-off", "Not possible for files from this computer."), !canDirect)),
          el("label.check", {}, el("input", { type: "checkbox", onchange: event => { remember = event.target.checked; } }), t("hc.how.remember", "Remember my choice (you can change it in Settings)")));
        return box;
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.how.open", "Open"), primary: true, onClick: close => close(mode) }]
    });
    if (!result) return null;
    if (remember) HC.Settings.set({ openChoice: result });
    return result;
  }

  // ---------------------------------------------------------------- opening
  // entry: { dir, file, type } for a file on disk, or { bytes, file, type } for one from this computer.
  async function openEntry(entry) {
    const type = entry.type || HC.Files.typeOf(entry.file);
    if (type === "native") return openNative(entry);
    const how = await askHow(entry.file, !!entry.dir);
    if (!how) return;
    let bytes = entry.bytes;
    try {
      if (!bytes) bytes = await HC.Files.readBytes(entry.dir, entry.file);
    } catch (error) { return HC.fail(error, t("hc.open.failed", "Couldn't open {name}", { name: entry.file })); }
    const busy = HC.toast("info", t("hc.io.opening", "Opening {name}…", { name: entry.file }), null, 60000);
    let result;
    try { await new Promise(resolve => setTimeout(resolve, 30)); result = await convert(bytes, entry.file, type); }
    catch (error) { busy(); return HC.toast("error", readError(error), null, 8000); }
    busy();
    const base = HC.Files.baseOf(entry.file);
    if (how === "copy") {
      try {
        const name = await HC.Files.freeName(base);
        await HC.Files.create(name, result.doc);
        await HC.openWorkbook(name);
        HC.toast("ok", t("hc.io.copy-made", "Working on a copy: ~/HyadeCalc/{name}", { name: name + HC.Files.EXT }));
      } catch (error) { return HC.fail(error, t("hc.new.failed", "Couldn't create the workbook")); }
    } else {
      HC.openDocument(base, result.doc, { dir: entry.dir, file: entry.file, type, lost: lostList(result.report), warned: false, delimiter: result.report.csv && result.report.csv.delimiter });
    }
    showReport(entry.file, result.report);
  }
  async function openNative(entry) {
    if (entry.dir === HC.Files.HOME) return HC.openWorkbook(entry.name);
    try {
      const bytes = entry.bytes || await HC.Files.readBytes(entry.dir, entry.file);
      const doc = JSON.parse(new TextDecoder().decode(bytes));
      if (!doc || !Array.isArray(doc.sheets)) throw new Error(t("hc.io.not-workbook", "This isn't a HyadeCalc workbook."));
      const name = await HC.Files.freeName(HC.Files.baseOf(entry.file));
      await HC.Files.create(name, doc); await HC.openWorkbook(name);
    } catch (error) { HC.fail(error, t("hc.open.failed", "Couldn't open {name}", { name: entry.file })); }
  }
  HC.openEntry = openEntry;

  function fromComputer() {
    const input = el("input", { type: "file", accept: ".xlsx,.xlsm,.csv,.tsv,.json", style: { display: "none" } });
    input.addEventListener("change", async () => { const f = input.files[0]; input.remove(); if (f) openFile(f); });
    document.body.append(input); input.click();
  }
  async function openFile(f) {
    const type = HC.Files.typeOf(f.name) || (/\.json$/i.test(f.name) ? "native" : null);
    if (!type) return HC.toast("error", t("hc.io.unsupported", "HyadeCalc opens .xlsx, .csv and .hyadecalc.json files."));
    openEntry({ file: f.name, type, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  // drag a file onto the welcome screen
  window.addEventListener("dragover", event => { if (HC.screen === "home" && event.dataTransfer && [...event.dataTransfer.types].includes("Files")) event.preventDefault(); });
  window.addEventListener("drop", event => { if (HC.screen !== "home" || !event.dataTransfer || !event.dataTransfer.files.length) return; event.preventDefault(); openFile(event.dataTransfer.files[0]); });

  // ---------------------------------------------------------------- saving straight into the file
  // Called by the autosave: resolves when written. Warns once about what the format drops.
  async function saveSource(wb, source) {
    let bytes;
    if (source.type === "xlsx") {
      const { bytes: out } = await window.HyadeCalcXlsxWrite.write(wb.toJSON({ spills: true }), { JSZip: window.JSZip });
      bytes = out;
    } else {
      bytes = encodeCsv(wb, wb.sheet(HC.Grid.sheetIndex || 0), { delimiter: source.delimiter || (source.file.toLowerCase().endsWith(".tsv") ? "\t" : csvDelimiter()), shown: false, bom: false });
    }
    await HC.Files.writeBytes(source.dir, source.file, bytes, "replace");
    if (!source.warned) {
      source.warned = true;
      const notes = [];
      if (source.type === "csv") notes.push(t("hc.warn.csv", "a .csv keeps only the active sheet's values, without formats"));
      if (source.lost && source.lost.length) notes.push(t("hc.warn.lost", "not kept from the original: {list}", { list: source.lost.join(", ") }));
      if (notes.length) HC.toast("warn", t("hc.warn.title", "Saved into {file}", { file: source.file }), notes.join("; "), 9000);
    }
  }
  HC.IO = { saveSource, DIRECT_DELAY };

  // ---------------------------------------------------------------- CSV out
  const csvDelimiter = () => { const d = HC.Settings.get().csvDelimiter; return d === "tab" ? "\t" : d && d !== "auto" ? d : HC.i18n.locale === "it" ? ";" : ","; };
  function encodeCsv(wb, sheet, o) {
    const C = window.HyadeCalcCsv;
    const rows = C.fromSheet(sheet, o.shown ? { show: cell => { const s = HC.Grid.wb === wb ? HC.Grid.shownText(cell) : null; return s && s.text !== undefined ? s.text : cell.v; } } : { decimal: undefined });
    return C.encode(C.stringify(rows, { delimiter: o.delimiter, newline: "\r\n", bom: o.bom }));
  }

  // ---------------------------------------------------------------- file browser (any folder of the home)
  async function browse({ title, start, pick }) {
    let dir = start || "/home";
    return HC.dialog({
      title: title || t("hc.browse.title", "Choose a file"), cls: "browser",
      body: close => {
        const crumbs = el("div.crumbs"), list = el("div.open-list.browse-list");
        const go = async next => {
          let data; try { data = await HC.Files.folder(next); } catch (error) { return HC.fail(error, t("hc.browse.failed", "Couldn't read this folder")); }
          dir = next; crumbs.innerHTML = ""; list.innerHTML = "";
          const parts = dir.split("/").filter(Boolean); let acc = "";
          crumbs.append(el("button.crumb", { onclick: () => go("/home") }, icon("home")));
          parts.forEach((part, i) => { acc += "/" + part; const p = acc; if (i === 0 && part === "home") return; crumbs.append(el("span.sep", {}, "›"), el("button.crumb", { onclick: () => go(p) }, part)); });
          if (parts.length > 1) list.append(el("button.doc-row", { onclick: () => go("/" + parts.slice(0, -1).join("/")) }, el("div.doc-tile.folder", {}, icon("arrow_upward")), el("div.doc-meta", {}, el("b", {}, ".."))));
          for (const name of data.folders) list.append(el("button.doc-row", { onclick: () => go(dir.replace(/\/$/, "") + "/" + name) }, el("div.doc-tile.folder", {}, icon("folder", "fill")), el("div.doc-meta", {}, el("b", {}, name))));
          if (pick === "file") for (const f of data.files) list.append(el("button.doc-row", { onclick: () => close({ dir, file: f.file, type: f.type, name: f.name }) }, el("div.doc-tile", { style: { cssText: HC.tileStyle(f.name) } }, icon(f.type === "csv" ? "csv" : "table_chart", "fill")), el("div.doc-meta", {}, el("b", {}, f.file), el("span", {}, HC.relTime(f.modified)))));
          if (!list.childElementCount) list.append(el("div.tool-empty", {}, t("hc.browse.empty", "Nothing here")));
        };
        go(dir);
        browse.dir = () => dir;
        return el("div.dialog-body", {}, crumbs, list);
      },
      buttons: pick === "folder" ? [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.browse.here", "Use this folder"), primary: true, onClick: close => close({ dir: browse.dir() }) }] : [{ label: t("hc.common.cancel", "Cancel"), value: null }]
    });
  }
  async function openFromFolder() {
    const choice = await browse({ title: t("hc.browse.open", "Open from a folder"), start: "/home", pick: "file" });
    if (choice) openEntry({ dir: choice.dir, file: choice.file, type: choice.type, name: choice.name });
  }
  HC.IO.browse = browse; HC.IO.openFromFolder = openFromFolder; HC.IO.fromComputer = fromComputer;

  // ---------------------------------------------------------------- Save as / Export
  const FORMATS = [
    { id: "xlsx", ext: ".xlsx", icon: "table_chart", label: () => t("hc.save.xlsx", "Excel workbook (.xlsx)"), text: () => t("hc.save.xlsx-text", "All sheets, formats, pictures and charts.") },
    { id: "csv", ext: ".csv", icon: "csv", label: () => t("hc.save.csv", "CSV (.csv)"), text: () => t("hc.save.csv-text", "Only the current sheet, as text.") },
    { id: "pdf", ext: ".pdf", icon: "picture_as_pdf", label: () => t("hc.save.pdf", "PDF document (.pdf)"), text: () => t("hc.save.pdf-text", "The current sheet as printed pages.") },
    { id: "native", ext: HC.Files.EXT, icon: "save", label: () => t("hc.save.native", "HyadeCalc workbook"), text: () => t("hc.save.native-text", "A copy in HyadeCalc's own format.") }
  ];
  async function saveAs(initial) {
    const wb = HC.Sheet && HC.Sheet.workbook; if (!wb) return;
    if (HC.Grid.editing) HC.Grid.commitEdit();
    const state = { format: typeof initial === "string" ? initial : "xlsx", dir: HC.Files.HOME, name: HC.workbook.name, shown: true };
    const result = await HC.dialog({
      title: t("hc.save.title", "Save as / Export"),
      body: close => {
        const hint = el("div.hint"), nameInput = el("input.field", { value: state.name, spellcheck: "false", "aria-label": t("hc.new.name", "Name"), autofocus: true });
        const where = el("button.btn", { type: "button", onclick: async () => { const c = await browse({ title: t("hc.browse.folder", "Choose a folder"), start: state.dir, pick: "folder" }); if (c) { state.dir = c.dir; paint(); } } });
        const opts = el("div");
        const formats = FORMATS.map(f => { const node = el("button.template" + (f.id === state.format ? ".on" : ""), { type: "button", onclick: () => { state.format = f.id; formats.forEach(x => x.node.classList.toggle("on", x.id === f.id)); paint(); } }, icon(f.icon), el("b", {}, f.label()), el("span", {}, f.text())); return { id: f.id, node }; });
        const paint = () => {
          where.innerHTML = ""; where.append(icon("folder_open"), (state.dir === HC.Files.HOME ? "~/HyadeCalc" : state.dir.replace(/^\/home\//, "~/")));
          const f = FORMATS.find(x => x.id === state.format); hint.classList.remove("error"); hint.textContent = state.dir.replace(/^\/home\//, "~/") + "/" + (nameInput.value.trim() || "…") + f.ext;
          opts.innerHTML = "";
          if (state.format === "csv") opts.append(el("label.check", {}, el("input", { type: "checkbox", checked: state.shown || null, onchange: e => { state.shown = e.target.checked; } }), t("hc.save.shown", "Write the numbers as shown (with their formats)")));
        };
        nameInput.addEventListener("input", paint);
        nameInput.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); saveAs.submit(close); } });
        saveAs.submit = async done => {
          const value = nameInput.value.trim(), problem = HC.validDocName(value);
          if (problem) { hint.textContent = problem; hint.classList.add("error"); return; }
          state.name = value; done(state);
        };
        paint(); setTimeout(() => nameInput.select());
        return el("div.dialog-body", {}, el("div.templates", {}, formats.map(x => x.node)), el("div", {}, el("label.label", {}, t("hc.new.name", "Name")), nameInput, hint), el("div", {}, el("label.label", {}, t("hc.save.where", "Folder")), where), opts);
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.save.save", "Save"), primary: true, onClick: close => saveAs.submit(close) }]
    });
    if (!result) return;
    const fmt = FORMATS.find(f => f.id === result.format), file = result.name + fmt.ext;
    try {
      if (await HC.Files.exists(result.dir, file) && !await HC.confirm(t("hc.save.replace-title", "Replace the file?"), t("hc.save.replace-text", "“{file}” already exists in this folder.", { file }), t("hc.save.replace", "Replace"), true)) return;
      let bytes;
      if (fmt.id === "xlsx") bytes = (await window.HyadeCalcXlsxWrite.write(wb.toJSON({ spills: true }), { JSZip: window.JSZip })).bytes;
      else if (fmt.id === "csv") bytes = encodeCsv(wb, wb.sheet(HC.Grid.sheetIndex), { delimiter: csvDelimiter(), shown: result.shown, bom: true });
      else if (fmt.id === "pdf") { const busy = HC.toast("info", t("hc.print.making", "Making the PDF…"), null, 120000); try { bytes = await HC.Print.pdfBytes(); } finally { busy(); } if (!bytes) return HC.toast("warn", t("hc.print.nothing", "There's nothing to print on this sheet.")); }
      else bytes = new TextEncoder().encode(JSON.stringify(wb.toJSON()));
      await HC.Files.writeBytes(result.dir, file, bytes, "replace");
      HC.toast("ok", t("hc.save.done", "Saved {file}", { file }), result.dir.replace(/^\/home\//, "~/"));
    } catch (error) { HC.fail(error, t("hc.save.failed", "Couldn't save the file")); }
  }
  HC.IO.saveAs = saveAs;

  // ---------------------------------------------------------------- Settings
  async function settings() {
    const s = HC.Settings.get(); const next = { ...s };
    const select = (value, options, apply) => el("select.field", { onchange: e => apply(e.target.value) }, options.map(([v, label]) => el("option", { value: v, selected: v === value || null }, label)));
    const ok = await HC.dialog({
      title: t("hc.settings.title", "HyadeCalc settings"),
      body: el("div.dialog-body", {},
        el("div", {}, el("label.label", {}, t("hc.settings.open", "When I open an .xlsx or .csv")), select(s.openChoice, [["ask", t("hc.settings.ask", "Ask me")], ["copy", t("hc.settings.copy", "Work on a copy")], ["direct", t("hc.settings.direct", "Edit the file directly")]], v => { next.openChoice = v; })),
        el("div", {}, el("label.label", {}, t("hc.settings.delimiter", "CSV separator")), select(s.csvDelimiter, [["auto", t("hc.settings.auto", "Automatic (by language)")], [",", t("hc.settings.comma", "Comma ( , )")], [";", t("hc.settings.semicolon", "Semicolon ( ; )")], ["tab", t("hc.settings.tab", "Tab")]], v => { next.csvDelimiter = v; })),
        el("p.dialog-text.small", {}, t("hc.settings.note", "The CSV separator is used when saving; when opening, it's detected from the file unless you pick one."))),
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: false }, { label: t("hc.common.ok", "OK"), primary: true, value: true }]
    });
    if (ok) HC.Settings.set(next);
  }
  HC.IO.settings = settings;
  HC.IO.fileMenu = anchor => HC.menu(anchor, [
    { icon: "save", label: t("hc.menu.save", "Save"), kbd: "Ctrl+S", action: () => HC.Sheet.flush() },
    { icon: "save_as", label: t("hc.menu.save-as", "Save as / Export…"), kbd: "Ctrl+Shift+S", action: () => saveAs() },
    { icon: "print", label: t("hc.menu.print", "Print / Page setup…"), kbd: "Ctrl+P", action: () => HC.Print.open() },
    "-",
    { icon: "settings", label: t("hc.menu.settings", "Settings…"), action: settings }
  ]);
})();

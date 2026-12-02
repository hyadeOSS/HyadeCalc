// The welcome screen: recent workbooks, New, Open and a short guide.
(function () {
  "use strict";
  const HC = window.HyadeCalc;
  const { el, icon, t } = HC;
  let tab = "documents", query = "", docs = [];

  async function load() {
    try { docs = await HC.Files.documents(); }
    catch (error) { docs = []; HC.fail(error, t("hc.home.list-failed", "Couldn't read ~/HyadeCalc")); }
    render();
  }

  function render() {
    const main = document.getElementById("home-main");
    main.innerHTML = "";
    document.querySelectorAll("[data-home-tab]").forEach(b => b.classList.toggle("on", b.dataset.homeTab === tab));
    if (tab === "learn") return renderLearn(main);
    const search = el("input.field", { placeholder: t("hc.home.search", "Search workbooks"), value: query, "aria-label": t("hc.home.search", "Search workbooks"), oninput: event => { query = event.target.value; drawList(); } });
    main.append(el("div.home-head", {},
      el("h1", {}, t("hc.home.welcome", "Welcome to HyadeCalc")),
      el("div.home-search", {}, icon("search"), search),
      el("button.icon-btn", { onclick: () => HC.IO.settings(), "aria-label": t("hc.menu.settings", "Settings…"), title: t("hc.menu.settings", "Settings…") }, icon("settings")),
      el("button.btn", { onclick: openDialog }, icon("folder_open"), t("hc.home.open", "Open")),
      el("button.btn.primary", { onclick: () => newWorkbook() }, icon("add"), t("hc.home.new", "New workbook"))));
    const list = el("div.home-list");
    main.append(list, el("div.home-foot", {}, el("span", {}, t("hc.home.where", "Workbooks live in ~/HyadeCalc"))));
    const drawList = () => {
      list.innerHTML = "";
      const q = query.trim().toLowerCase();
      if (!docs.length) {
        list.append(el("div.empty", {}, icon("table_chart"), el("b", {}, t("hc.home.empty-title", "No workbooks yet")),
          el("span", {}, t("hc.home.empty-text", "Create your first spreadsheet: formulas, charts and everything else, without the internet.")),
          el("button.btn.primary", { onclick: () => newWorkbook() }, icon("add"), t("hc.home.new", "New workbook"))));
        return;
      }
      const names = new Set(docs.map(d => d.name));
      const nativeDocs = docs.filter(d => d.type === "native"), nativeNames = new Set(nativeDocs.map(d => d.name));
      void names;
      const recent = HC.recent.list().filter(r => nativeNames.has(r.name)).map(r => nativeDocs.find(d => d.name === r.name));
      const others = docs.filter(d => !recent.includes(d));
      let delay = 0;
      const section = (title, items) => {
        const shown = items.filter(item => !q || item.name.toLowerCase().includes(q));
        if (!shown.length) return;
        list.append(el("div.home-section", {}, title));
        const grid = el("div.doc-grid");
        for (const item of shown) grid.append(card(item, delay++, items === recent));
        list.append(grid);
      };
      section(t("hc.home.recent", "Recent"), recent);
      section(recent.length ? t("hc.home.others", "Other workbooks") : t("hc.home.documents", "Workbooks"), others);
      if (!list.childElementCount) list.append(el("div.empty", {}, icon("search_off"), el("b", {}, t("hc.home.no-match", "No workbook matches “{query}”", { query }))));
    };
    drawList();
    setTimeout(() => search.focus());
  }

  // A workbook as a card: a thumbnail of its first cells, then its name and when it changed.
  const COLS = 6, ROWS = 6;
  const colName = i => String.fromCharCode(65 + i);
  const shortText = v => { const text = v == null ? "" : String(v); return text.length > 9 ? text.slice(0, 8) + "…" : text; };
  function thumb(doc) {
    const grid = el("div.thumb-grid");
    grid.append(el("i.corner"));
    for (let c = 0; c < COLS; c++) grid.append(el("i.head", {}, colName(c)));
    for (let r = 1; r <= ROWS; r++) {
      grid.append(el("i.rowh", {}, String(r)));
      for (let c = 0; c < COLS; c++) grid.append(el("i.cell", { "data-ref": colName(c) + r }));
    }
    HC.Files.preview(doc).then(cells => {
      let filled = 0;
      for (const node of grid.querySelectorAll(".cell")) {
        const cell = cells[node.dataset.ref];
        if (!cell || cell.v == null || cell.v === "") continue;
        node.textContent = typeof cell.v === "object" ? shortText(cell.v.err) : shortText(cell.v);
        node.classList.toggle("num", typeof cell.v === "number");
        filled++;
      }
      grid.parentNode && grid.parentNode.classList.toggle("blank", filled === 0);
    });
    return grid;
  }
  const badgeOf = doc => doc.type === "xlsx" ? "grid_on" : doc.type === "csv" ? "csv" : "table_chart";
  const openDoc = doc => doc.type === "native" ? HC.openWorkbook(doc.name) : HC.openEntry({ dir: doc.dir, file: doc.file, type: doc.type });
  function card(doc, delay, isRecent) {
    const open = () => openDoc(doc);
    return el("div.doc-card", { style: { animationDelay: Math.min(delay, 12) * 30 + "ms" }, tabindex: "0", role: "button", "aria-label": doc.name, onclick: open, onkeydown: event => { if (event.key === "Enter") open(); } },
      el("div.thumb", { style: { "--tile": HC.tileStyle(doc.name).replace("background: ", "") } }, thumb(doc)),
      el("div.card-meta", { style: { "--tile": HC.tileStyle(doc.name).replace("background: ", "") } }, el("span.thumb-badge", {}, icon(badgeOf(doc), "fill")), el("div.card-text", {}, el("b", {}, doc.name, doc.type !== "native" ? el("em.type-tag", {}, doc.type === "xlsx" ? ".xlsx" : ".csv") : null), el("span", {}, HC.relTime(doc.modified)))),
      el("button.icon-btn.row-more", { "aria-label": t("hc.home.more", "More"), onclick: event => { event.stopPropagation(); menuFor(event.currentTarget, doc, open, isRecent); } }, icon("more_horiz")));
  }
  function menuFor(anchor, doc, open, isRecent) {
    HC.menu(anchor, [
      { icon: "open_in_new", label: t("hc.home.open-one", "Open"), action: open },
      doc.type === "native" ? { icon: "edit", label: t("hc.home.rename", "Rename"), action: () => renameWorkbook(doc) } : null,
      isRecent ? { icon: "history_toggle_off", label: t("hc.home.forget", "Remove from recent"), action: () => { HC.recent.remove(doc.name); render(); } } : null,
      "-",
      { icon: "delete", label: t("hc.home.delete", "Move to trash"), danger: true, action: () => trashWorkbook(doc) }
    ]);
  }

  // The compact row, used by the Open dialog.
  function row(doc, delay, isRecent) {
    const open = () => openDoc(doc);
    return el("div.doc-row", { style: { animationDelay: Math.min(delay, 12) * 30 + "ms" }, tabindex: "0", role: "button", onclick: open, onkeydown: event => { if (event.key === "Enter") open(); } },
      el("div.doc-tile", { style: { cssText: HC.tileStyle(doc.name) } }, icon(badgeOf(doc), "fill")),
      el("div.doc-meta", {}, el("b", {}, doc.name), el("span", {}, "~/HyadeCalc/" + doc.file)),
      el("span.doc-when", {}, HC.relTime(doc.modified)),
      el("button.icon-btn.row-more", { "aria-label": t("hc.home.more", "More"), onclick: event => { event.stopPropagation(); menuFor(event.currentTarget, doc, open, isRecent); } }, icon("more_horiz")));
  }

  function renderLearn(main) {
    main.append(el("div.home-head", {}, el("h1", {}, t("hc.learn.title", "Guide"))));
    const tip = (glyph, title, text) => el("div.template.static", {}, icon(glyph), el("b", {}, title), el("span", {}, text));
    main.append(el("div.tips", {},
      tip("function", t("hc.learn.formulas", "Formulas like Excel"), t("hc.learn.formulas-text", "Type = and use 250+ functions, in English or in your language.")),
      tip("cloud_off", t("hc.learn.offline", "Works offline"), t("hc.learn.offline-text", "Everything runs on your computer: your workbooks stay yours.")),
      tip("swap_horiz", t("hc.learn.xlsx", "Opens and saves .xlsx and .csv"), t("hc.learn.xlsx-text", "Swap files with Excel and LibreOffice without losing formats or formulas.")),
      tip("table_view", t("hc.learn.data", "Data tools"), t("hc.learn.data-text", "Sort, filter, validate, colour by rules, tables and pivot tables: Data menu in the toolbar.")),
      tip("data_array", t("hc.learn.arrays", "Dynamic arrays"), t("hc.learn.arrays-text", "=SORT(A2:A20), =FILTER(…), =SEQUENCE(5): the result fills the cells below; A1# points at all of it. LET and LAMBDA work too.")),
      tip("keyboard", t("hc.learn.keys", "Shortcuts"), t("hc.learn.keys-text", "Ctrl+K or Shift twice: search every command. Ctrl+F / Ctrl+H: find and replace. Ctrl+; today's date. Ctrl+P: print and PDF."))));
  }

  // ---------------------------------------------------------------- new / open / rename / delete
  async function newWorkbook() {
    const result = await HC.dialog({
      title: t("hc.new.title", "New workbook"),
      body: close => {
        const name = el("input.field", { autofocus: true, placeholder: t("hc.new.placeholder", "Budget 2026"), spellcheck: "false", "aria-label": t("hc.new.name", "Name") });
        const hint = el("div.hint", {}, "~/HyadeCalc/…");
        const cards = el("div.templates", {}, el("button.template.on", {}, icon("table_chart"), el("b", {}, t("hc.new.blank", "Blank")), el("span", {}, t("hc.new.blank-text", "An empty workbook to start from."))));
        const submit = () => {
          const value = name.value.trim();
          const problem = HC.validDocName(value) || (docs.some(d => d.name.toLowerCase() === value.toLowerCase()) ? t("hc.new.exists", "There's already a workbook with this name.") : null);
          if (problem) { hint.textContent = problem; hint.classList.add("error"); name.classList.add("invalid"); return; }
          close(value);
        };
        name.addEventListener("input", () => { hint.classList.remove("error"); name.classList.remove("invalid"); hint.textContent = "~/HyadeCalc/" + (name.value.trim() || "…"); });
        name.addEventListener("keydown", event => { if (event.key === "Enter") submit(); });
        newWorkbook.submit = submit;
        return el("div.dialog-body", {}, el("div", {}, el("label.label", {}, t("hc.new.name", "Name")), name, hint), el("div", {}, el("label.label", {}, t("hc.new.template", "Template")), cards));
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.new.create", "Create"), primary: true, onClick: () => newWorkbook.submit() }]
    });
    if (!result) return;
    try {
      await HC.Files.create(result);
      await HC.openWorkbook(result);
    } catch (error) { HC.fail(error, t("hc.new.failed", "Couldn't create the workbook")); }
  }

  async function openDialog() {
    if (!docs.length) await load();
    await HC.dialog({
      title: t("hc.open.title", "Open workbook"),
      body: close => {
        const list = el("div.open-list");
        if (!docs.length) list.append(el("div.tool-empty", {}, t("hc.home.empty-title", "No workbooks yet")));
        docs.forEach((doc, i) => list.append(row(doc, i, false)));
        list.addEventListener("click", event => { if (event.target.closest(".doc-row") && !event.target.closest(".row-more")) close(true); });
        return el("div.dialog-body", {}, el("p.dialog-text", {}, t("hc.open.text", "Workbooks and .xlsx / .csv files in ~/HyadeCalc. You can also open one from another folder or from this computer, or drop a file here.")), list);
      },
      buttons: [{ label: t("hc.open.folder", "Other folder…"), onClick: close => { close(true); HC.IO.openFromFolder(); } }, { label: t("hc.open.computer", "From this computer…"), onClick: close => { close(true); HC.IO.fromComputer(); } }, { label: t("hc.common.close", "Close"), value: true }]
    });
  }

  async function renameWorkbook(doc) {
    const next = await HC.dialog({
      title: t("hc.rename.title", "Rename workbook"),
      body: close => {
        const input = el("input.field", { autofocus: true, value: doc.name, spellcheck: "false" });
        const hint = el("div.hint");
        const submit = () => {
          const value = input.value.trim();
          const problem = HC.validDocName(value) || (value.toLowerCase() !== doc.name.toLowerCase() && docs.some(d => d.name.toLowerCase() === value.toLowerCase()) ? t("hc.new.exists", "There's already a workbook with this name.") : null);
          if (problem) { hint.textContent = problem; hint.classList.add("error"); input.classList.add("invalid"); return; }
          close(value);
        };
        input.addEventListener("keydown", event => { if (event.key === "Enter") submit(); });
        renameWorkbook.submit = submit;
        setTimeout(() => input.select());
        return el("div.dialog-body", {}, el("label.label", {}, t("hc.new.name", "Name")), input, hint);
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.common.ok", "OK"), primary: true, onClick: () => renameWorkbook.submit() }]
    });
    if (!next || next === doc.name) return;
    try { await HC.Files.rename(doc.name, next); HC.recent.rename(doc.name, next); await load(); }
    catch (error) { HC.fail(error); }
  }

  async function trashWorkbook(doc) {
    if (!await HC.confirm(t("hc.delete.title", "Move to trash?"), t("hc.delete.text", "“{name}” will go to the trash.", { name: doc.name }), t("hc.home.delete", "Move to trash"), true)) return;
    try { if (doc.type === "native") await HC.Files.trash(doc.name); else await HC.Files.trashFile(doc.dir, doc.file); HC.recent.remove(doc.name); await load(); }
    catch (error) { HC.fail(error); }
  }

  HC.Home = { show: load, render, newWorkbook, openDialog };
  document.querySelectorAll("[data-home-tab]").forEach(button => button.addEventListener("click", () => { tab = button.dataset.homeTab; render(); }));
})();

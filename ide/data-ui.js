// Data tools: sorting, AutoFilter and (later) validation, conditional formatting, tables and pivots.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, { el, icon, t } = HC;
  const wb = () => G.wb, si = () => G.sheetIndex, sheet = () => G.wb.sheet(G.sheetIndex);
  const D = HC.Data = {};

  // ---------------------------------------------------------------- the block we work on
  // the AutoFilter's block, else the block of filled cells around the active cell
  function block() {
    const sh = sheet(), f = sh.filter, a = G.active(), sel = G.range();
    if (f) return { r1: f.r1, c1: f.c1, r2: f.r2, c2: f.c2 };
    if (sel.r1 !== sel.r2 || sel.c1 !== sel.c2) return { ...sel, r2: Math.min(sel.r2, (sh.usedRange() || sel).r2) };
    return M.regionAround(sh, a.r, a.c);
  }
  // does the first row look like headers? (all text, and the block has more rows)
  function looksLikeHeader(b) {
    const sh = sheet(); if (b.r2 <= b.r1) return false;
    let texts = 0, filled = 0;
    for (let c = b.c1; c <= b.c2; c++) { const x = sh.get(b.r1, c); if (!x || x.v == null || x.v === "") continue; filled++; if (typeof x.v === "string") texts++; }
    if (!filled || texts < filled) return false;
    for (let c = b.c1; c <= b.c2; c++) { const x = sh.get(b.r1 + 1, c); if (x && typeof x.v !== "string" && x.v != null) return true; }
    return true;
  }
  const oneCell = b => b.r1 === b.r2 && b.c1 === b.c2;

  // ---------------------------------------------------------------- sorting
  function sortBy(keys, hasHeader, b) {
    b = b || block();
    if (oneCell(b)) return HC.toast("info", t("hc.sort.nothing", "Click inside your data first (or select it), then sort."));
    if (hasHeader === undefined) hasHeader = looksLikeHeader(b);
    const res = wb().sortRange(si(), b, keys, hasHeader);
    if (!res.ok) return HC.toast("warn", res.error === "merged" ? t("hc.sort.merged", "Cells in this block are merged, so it can't be sorted.") : t("hc.sort.nothing", "Click inside your data first (or select it), then sort."));
    if (sheet().filter) wb().applyFilter(si());
    G.onChange(); G.invalidate(); G.layout();
    return res;
  }
  D.quickSort = desc => { const b = block(), a = G.active(); if (a.c < b.c1 || a.c > b.c2) return HC.toast("info", t("hc.sort.nothing", "Click inside your data first (or select it), then sort.")); sortBy([{ c: a.c, desc }], undefined, b); G.focus(); };

  async function sortDialog() {
    const b = block(); if (oneCell(b)) return HC.toast("info", t("hc.sort.nothing", "Click inside your data first (or select it), then sort."));
    const sh = sheet(); let header = looksLikeHeader(b); const a = G.active();
    const keys = [{ c: a.c >= b.c1 && a.c <= b.c2 ? a.c : b.c1, desc: false }];
    const result = await HC.dialog({
      title: t("hc.sort.title", "Sort"),
      body: close => {
        const list = el("div.sort-keys");
        const colLabel = c => { const h = header ? sh.get(b.r1, c) : null; return h && h.v != null && h.v !== "" ? String(h.v) : t("hc.sort.column", "Column {name}", { name: M.colName(c) }); };
        const render = () => {
          list.innerHTML = "";
          keys.forEach((k, i) => {
            const colSel = el("select.field", { onchange: e => { k.c = Number(e.target.value); } }, Array.from({ length: b.c2 - b.c1 + 1 }, (_, j) => b.c1 + j).map(c => el("option", { value: c, selected: c === k.c || null }, colLabel(c))));
            const dirSel = el("select.field", { onchange: e => { k.desc = e.target.value === "d"; } }, el("option", { value: "a", selected: !k.desc || null }, t("hc.sort.asc", "A → Z (smallest first)")), el("option", { value: "d", selected: k.desc || null }, t("hc.sort.desc", "Z → A (largest first)")));
            list.append(el("div.sort-row", {}, el("span.sort-label", {}, i === 0 ? t("hc.sort.by", "Sort by") : t("hc.sort.then", "Then by")), colSel, dirSel,
              i ? el("button.icon-btn", { "aria-label": t("hc.sort.remove", "Remove level"), onclick: () => { keys.splice(i, 1); render(); } }, icon("close")) : el("span.sort-gap")));
          });
          list.append(el("button.btn", { onclick: () => { if (keys.length < 6) { keys.push({ c: b.c1, desc: false }); render(); } } }, icon("add"), t("hc.sort.add", "Add level")));
        };
        render();
        const hdr = el("label.check", {}, el("input", { type: "checkbox", checked: header || null, onchange: e => { header = e.target.checked; render(); } }), t("hc.sort.has-header", "My data has headers"));
        return el("div.dialog-body", {}, el("p.dialog-text.small", {}, t("hc.sort.range", "Sorting {range}", { range: M.formatRange(b) })), hdr, list);
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.sort.do", "Sort"), primary: true, value: true }]
    });
    if (result) sortBy(keys.map(k => ({ c: k.c, desc: k.desc })), header, b);
    setTimeout(() => G.focus(), 30);
  }
  D.sortDialog = sortDialog;

  // ---------------------------------------------------------------- AutoFilter
  function toggleFilter() {
    const sh = sheet();
    if (sh.filter) { wb().setFilter(si(), null); }
    else {
      const b = block(); if (oneCell(b) || b.r2 <= b.r1) return HC.toast("info", t("hc.filter.nothing", "Click inside your data (with a header row) first."));
      wb().setFilter(si(), { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2, cols: {} });
    }
    G.onChange(); G.layout(); G.invalidate(); G.focus(); HC.emit("selection");
  }
  D.toggleFilter = toggleFilter;
  D.hasFilter = () => !!(G.wb && sheet().filter);
  D.clearFilters = () => { const f = sheet().filter; if (!f) return; wb().setFilter(si(), { ...f, cols: {} }); G.onChange(); G.layout(); G.invalidate(); };

  G.onFilterButton = c => {
    const sh = sheet(), f = sh.filter; if (!f) return;
    const values = wb().filterValues(si(), c), current = f.cols[c] ? new Set(f.cols[c].show) : null;
    const checked = new Set(current || values.map(v => v.key));
    const title = (() => { const h = sh.get(f.r1, c); return h && h.v != null ? String(h.v) : M.colName(c); })();
    const rect = G.filterButtonRect(c); if (!rect) return;
    const shown = () => values.filter(v => !search.value || (v.key === "" ? t("hc.filter.blanks", "(Blanks)") : v.key).toLowerCase().includes(search.value.toLowerCase()));
    const search = el("input.field", { type: "search", placeholder: t("hc.filter.search", "Search"), "aria-label": t("hc.filter.search", "Search"), oninput: () => draw() });
    const list = el("div.filter-list");
    const allBox = el("input", { type: "checkbox", onchange: e => { for (const v of shown()) e.target.checked ? checked.add(v.key) : checked.delete(v.key); draw(); } });
    function draw() {
      list.innerHTML = "";
      const rows = shown(), cap = rows.slice(0, 1500);
      allBox.checked = rows.length > 0 && rows.every(v => checked.has(v.key)); allBox.indeterminate = !allBox.checked && rows.some(v => checked.has(v.key));
      for (const v of cap) list.append(el("label.check.filter-item", {}, el("input", { type: "checkbox", checked: checked.has(v.key) || null, onchange: e => { e.target.checked ? checked.add(v.key) : checked.delete(v.key); allBox.checked = rows.every(x => checked.has(x.key)); allBox.indeterminate = !allBox.checked && rows.some(x => checked.has(x.key)); } }), el("span.filter-text", {}, v.key === "" ? t("hc.filter.blanks", "(Blanks)") : v.key), el("em.filter-count", {}, String(v.count))));
      if (rows.length > cap.length) list.append(el("div.hint", {}, t("hc.filter.more", "{n} more: use the search box.", { n: rows.length - cap.length })));
      if (!rows.length) list.append(el("div.hint", {}, t("hc.filter.no-match", "No match")));
    }
    const apply = () => {
      const next = { ...f, cols: { ...f.cols } };
      if (values.every(v => checked.has(v.key))) delete next.cols[c]; else next.cols[c] = { show: [...checked] };
      wb().setFilter(si(), next); G.onChange(); G.layout(); G.invalidate(); HC.closeMenu(); G.focus();
    };
    const sortBtn = (desc, label, glyph) => el("button.menu-item", { onclick: () => { HC.closeMenu(); sortBy([{ c, desc }], true, { r1: f.r1, c1: f.c1, r2: f.r2, c2: f.c2 }); G.focus(); } }, icon(glyph), el("span", {}, label));
    const pop = el("div.filter-pop", {},
      el("b.filter-title", {}, title),
      sortBtn(false, t("hc.filter.sort-asc", "Sort A → Z"), "arrow_upward"), sortBtn(true, t("hc.filter.sort-desc", "Sort Z → A"), "arrow_downward"),
      el("div.menu-sep"), search,
      el("label.check.filter-item.all", {}, allBox, el("span.filter-text", {}, t("hc.filter.all", "(Select all)"))), list,
      el("div.filter-foot", {}, f.cols[c] ? el("button.btn", { onclick: () => { const next = { ...f, cols: { ...f.cols } }; delete next.cols[c]; wb().setFilter(si(), next); G.onChange(); G.layout(); G.invalidate(); HC.closeMenu(); G.focus(); } }, t("hc.filter.clear", "Clear filter")) : el("span"),
        el("button.btn.primary", { onclick: apply }, t("hc.common.ok", "OK"))));
    HC.popover({ getBoundingClientRect: () => rect }, pop); draw();
    setTimeout(() => search.focus());
  };

  // ---------------------------------------------------------------- toolbar buttons and the Data menu
  const bar = document.getElementById("fmt-bar");
  const mk = (glyph, title, onclick, cls) => el("button.tb-btn" + (cls ? "." + cls : ""), { title, "aria-label": title, onmousedown: e => e.preventDefault(), onclick }, icon(glyph));
  const filterBtn = mk("filter_alt", t("hc.filter.toggle", "Filter"), toggleFilter);
  const dataMenu = el("button.tb-btn.wide", { title: t("hc.data.menu", "Data tools"), "aria-label": t("hc.data.menu", "Data tools"), onmousedown: e => e.preventDefault(), onclick: () => HC.menu(dataMenu, D.menuItems()) }, icon("dataset"), el("span.tb-label", {}, t("hc.data.label", "Data")), icon("expand_more"));
  D.items = [];                                                 // later steps add their entries here: { icon, label, action, order }
  D.menuItems = () => [
    { icon: "sort", label: t("hc.sort.custom", "Sort…"), action: sortDialog },
    { icon: "filter_alt", label: sheet().filter ? t("hc.filter.remove", "Remove filter") : t("hc.filter.add", "Add filter"), action: toggleFilter },
    { icon: "filter_alt_off", label: t("hc.filter.clear-all", "Clear all filters"), disabled: !sheet().filter || !Object.keys(sheet().filter.cols).length, action: D.clearFilters },
    ...(D.items.length ? ["-"] : []), ...D.items.slice().sort((a, b) => (a.order || 0) - (b.order || 0)).map(i => { let o = i; if (typeof o.label === "function") o = { ...o, label: o.label() }; if (o.enabled) o = { ...o, disabled: !o.enabled() }; return o; })
  ];
  bar.append(el("span.tb-sep"), mk("sort_by_alpha", t("hc.sort.quick-asc", "Sort A → Z"), () => D.quickSort(false)), mk("swap_vert", t("hc.sort.quick-desc", "Sort Z → A"), () => D.quickSort(true)), filterBtn, dataMenu);
  HC.on("selection", () => { if (G.wb) filterBtn.classList.toggle("on", !!sheet().filter); });
  HC.on("workbook", () => { if (G.wb) filterBtn.classList.toggle("on", !!sheet().filter); });
})();

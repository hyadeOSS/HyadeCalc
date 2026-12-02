// Find and replace: a panel in the corner of the sheet (Ctrl+F, Ctrl+H).
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, F = window.HyadeCalcFind, { el, icon, t } = HC;
  const wb = () => G.wb, si = () => G.sheetIndex;
  const st = { query: "", by: "", matchCase: false, whole: false, formulas: false, all: false };
  let panel = null, count = null, inputFind = null, inputBy = null, rowBy = null, matches = [], current = -1;
  const shown = cell => G.shownText(cell).text;
  const opts = () => ({ matchCase: st.matchCase, whole: st.whole, formulas: st.formulas });
  // all matches in the scope: [{ s, r, c }]
  function search() {
    const m = F.matcher(st.query, opts()), out = [];
    const sheets = st.all ? wb().sheets.map((_, i) => i) : [si()];
    for (const i of sheets) for (const p of F.scan(wb().sheet(i), m, opts(), shown, 20000)) out.push({ s: i, r: p.r, c: p.c });
    return out;
  }
  function refresh() { matches = search(); const a = G.active(); current = matches.findIndex(p => p.s === si() && p.r === a.r && p.c === a.c); paintCount(); }
  function paintCount() { count.textContent = !st.query ? "" : !matches.length ? t("hc.find.none", "No matches") : t("hc.find.count", "{n} found", { n: matches.length >= 20000 ? "20000+" : matches.length }) + (current >= 0 ? " · " + (current + 1) : ""); count.classList.toggle("error", !!st.query && !matches.length); }
  function go(p) { if (!p) return; if (p.s !== si()) HC.Sheet.goTo(p.s); G.select(p.r, p.c, p.r, p.c); current = matches.findIndex(x => x.s === p.s && x.r === p.r && x.c === p.c); paintCount(); }
  function step(dir) {
    refresh(); if (!matches.length) return;
    const a = G.active(), here = matches.findIndex(p => p.s === si() && p.r === a.r && p.c === a.c);
    if (here >= 0) go(matches[(here + (dir > 0 ? 1 : matches.length - 1)) % matches.length]);
    else { const list = matches.filter(p => p.s === si()); go(F.next(list.length ? list : matches, a.r, a.c, dir) || matches[0]); }
  }
  // the new content of a cell after replacing, as a cell (or null when nothing changes / it can't be typed)
  function replaced(cell) {
    const m = F.matcher(st.query, opts()), text = F.textOf(cell, opts(), shown); if (!m.test(text)) return null;
    const next = m.replace(text, st.by), parsed = G.inputToCell(next); if (parsed.error) return null;
    const c = { ...parsed.cell }; if (cell.s) c.s = cell.s; return c;
  }
  function replaceOne() {
    const a = G.active(), cell = wb().sheet(si()).get(a.r, a.c);
    if (!cell || !matches.some(p => p.s === si() && p.r === a.r && p.c === a.c)) { step(1); return; }
    const c = replaced(cell); if (c) { wb().edit(si(), [{ r: a.r, c: a.c, cell: c }]); G.onChange(); G.invalidate(); }
    refresh(); step(1);
  }
  function replaceAll() {
    refresh(); let n = 0; const bySheet = new Map();
    for (const p of matches) { const cell = wb().sheet(p.s).get(p.r, p.c), c = cell && replaced(cell); if (c) { (bySheet.get(p.s) || bySheet.set(p.s, []).get(p.s)).push({ r: p.r, c: p.c, cell: c }); n++; } }
    for (const [s, edits] of bySheet) wb().edit(s, edits);
    G.onChange(); G.invalidate(); refresh(); HC.toast(n ? "ok" : "info", n ? t("hc.find.replaced", "Replaced {n}", { n }) : t("hc.find.none", "No matches"));
  }
  function build() {
    inputFind = el("input.field", { value: st.query, placeholder: t("hc.find.find", "Find"), "aria-label": t("hc.find.find", "Find"), spellcheck: "false", oninput: e => { st.query = e.target.value; refresh(); }, onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); } } });
    inputBy = el("input.field", { value: st.by, placeholder: t("hc.find.with", "Replace with"), "aria-label": t("hc.find.with", "Replace with"), spellcheck: "false", oninput: e => { st.by = e.target.value; }, onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); replaceOne(); } } });
    count = el("span.find-count");
    const check = (k, label) => el("label.check", {}, el("input", { type: "checkbox", checked: st[k] || null, onchange: e => { st[k] = e.target.checked; refresh(); } }), label);
    rowBy = el("div.find-row", {}, inputBy, el("button.btn", { onclick: replaceOne }, t("hc.find.replace", "Replace")), el("button.btn", { onclick: replaceAll }, t("hc.find.replace-all", "Replace all")));
    panel = el("div.find-panel.hidden", { role: "dialog", "aria-label": t("hc.find.title", "Find and replace"), onkeydown: e => { if (e.key === "Escape") { e.preventDefault(); close(); } } },
      el("div.find-row", {}, inputFind, el("button.icon-btn", { "aria-label": t("hc.find.prev", "Previous"), onclick: () => step(-1) }, icon("keyboard_arrow_up")), el("button.icon-btn", { "aria-label": t("hc.find.next", "Next"), onclick: () => step(1) }, icon("keyboard_arrow_down")), el("button.icon-btn", { "aria-label": t("hc.common.close", "Close"), onclick: close }, icon("close"))),
      rowBy, el("div.find-opts", {}, check("matchCase", t("hc.find.case", "Match case")), check("whole", t("hc.find.whole", "Entire cell")), check("formulas", t("hc.find.formulas", "Look in formulas")), check("all", t("hc.find.all", "All sheets"))), count);
    document.body.append(panel);
  }
  function open(withReplace) {
    if (HC.screen !== "sheet" || !G.wb) return;
    if (!panel) build();
    if (G.editing) G.commitEdit();
    const sel = G.range(), a = G.active(); if (sel.r1 === sel.r2 && sel.c1 === sel.c2) { const x = wb().sheet(si()).get(a.r, a.c); if (x && x.v != null && typeof x.v !== "object" && !st.query) { st.query = shown(x); inputFind.value = st.query; } }
    panel.classList.remove("hidden"); rowBy.classList.toggle("hidden", !withReplace); refresh(); inputFind.focus(); inputFind.select();
  }
  function close() { if (!panel) return; panel.classList.add("hidden"); G.focus(); }
  window.addEventListener("keydown", event => {
    if (HC.screen !== "sheet" || document.querySelector(".scrim") || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    const k = event.key.toLowerCase();
    if (k === "f") { event.preventDefault(); open(false); } else if (k === "h") { event.preventDefault(); open(true); }
  });
  HC.on("workbook", () => { if (panel) { panel.classList.add("hidden"); matches = []; } });
  HC.Find = { open, close };
})();

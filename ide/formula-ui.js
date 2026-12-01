// Writing formulas: suggestions for function names, the references of the formula shown in colour on the
// grid, clicking cells to add them to the formula, and F4 for $.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, E = window.HyadeCalcEngine, { el } = HC;
  if (!E) return;
  const editor = document.getElementById("cell-editor"), wrap = document.getElementById("grid-wrap");
  const box = el("div.suggest.hidden", { role: "listbox" });
  wrap.appendChild(box);
  let items = [], index = -1, token = null, pointRef = null;
  const isFormula = () => editor.value[0] === "=";
  const fire = () => editor.dispatchEvent(new Event("input"));

  // the function name being typed at the caret, if any
  function tokenAt(text, caret) {
    if (text[0] !== "=") return null;
    const before = text.slice(0, caret);
    if ((before.match(/"/g) || []).length % 2) return null;                       // inside a text
    const m = /([\p{L}_][\p{L}\p{N}_.]*)$/u.exec(before);
    if (!m) return null;
    const start = before.length - m[1].length, prev = before[start - 1];
    if (prev && /[\p{L}\p{N}!$.'\\]/u.test(prev)) return null;                      // part of a reference such as Sheet2!A1
    return { start, prefix: m[1] };
  }
  function hide() { box.classList.add("hidden"); items = []; index = -1; }
  G.hideSuggestions = hide;

  function show() {
    const caret = editor.selectionStart;
    token = G.editing && editor.selectionStart === editor.selectionEnd ? tokenAt(editor.value, caret) : null;
    if (!token) return hide();
    const lang = G.lang(), up = token.prefix.toUpperCase();
    items = E.functionNames(lang).filter(f => f.local.toUpperCase().startsWith(up) || (lang !== "en" && f.en.startsWith(up)))
      .sort((a, b) => a.local.length - b.local.length || a.local.localeCompare(b.local)).slice(0, 8);
    if (!items.length || (items.length === 1 && items[0].local.toUpperCase() === up && editor.value[caret] === "(")) return hide();
    index = -1;
    draw();
  }
  function draw() {
    box.innerHTML = "";
    items.forEach((f, i) => {
      const def = E.functions[f.en], args = def ? (def.min === def.max ? `${def.min}` : `${def.min}–${def.max > 20 ? "…" : def.max}`) : "";
      const row = el("div.suggest-item" + (i === index ? ".on" : ""), { role: "option", onmousedown: event => { event.preventDefault(); accept(i); } },
        el("span", {}, el("b", {}, f.local.slice(0, token.prefix.length)), f.local.slice(token.prefix.length)), el("span.suggest-hint", {}, args));
      box.append(row);
    });
    box.style.left = editor.style.left; box.style.top = (parseFloat(editor.style.top) + parseFloat(editor.style.height) + 4) + "px";
    box.classList.remove("hidden");
  }
  function accept(i) {
    const f = items[i]; if (!f || !token) return;
    const text = editor.value, caret = editor.selectionStart;
    const next = text.slice(0, token.start) + f.local + "(" + text.slice(caret);
    editor.value = next;
    const at = token.start + f.local.length + 1;
    editor.setSelectionRange(at, at);
    hide(); fire(); editor.focus();
  }

  // the references written in the formula, in colour on the grid
  function refresh() {
    if (!G.editing || !isFormula()) { G.editRefs = []; hide(); G.invalidate(); return; }
    G.editRefs = E.references(editor.value.slice(1), G.lang()).map(r => ({ ...r, start: r.start + 1, end: r.end + 1 }));
    G.invalidate();
    show();
  }
  editor.addEventListener("input", event => { if (event.isTrusted) pointRef = null; refresh(); });
  editor.addEventListener("keyup", event => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) refresh(); });
  editor.addEventListener("click", refresh);
  editor.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== editor) hide(); }, 120));

  editor.addEventListener("keydown", event => {
    if (!G.editing) return;
    if (event.key === "F4" && isFormula()) {
      event.preventDefault(); event.stopImmediatePropagation();
      const r = E.cycleAbsolute(editor.value, editor.selectionStart);
      if (r) { editor.value = r.text; editor.setSelectionRange(r.end, r.end); fire(); }
      return;
    }
    if (box.classList.contains("hidden")) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); event.stopImmediatePropagation();
      index = (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; draw();
    } else if (event.key === "Tab" || (event.key === "Enter" && index >= 0)) {
      event.preventDefault(); event.stopImmediatePropagation(); accept(index >= 0 ? index : 0);
    } else if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); hide(); }
  }, true);

  // while writing a formula, a click on a cell adds it (a drag adds the range), as in Excel
  G.pointMode = () => {
    if (!isFormula()) return false;
    if (pointRef && editor.selectionStart === pointRef.end) return true;
    const before = editor.value.slice(0, editor.selectionStart).replace(/\s+$/, ""), last = before[before.length - 1];
    return !!last && "=(,;+-*/^&<>:".includes(last);
  };
  G.pointInsert = (refText, extend) => {
    const text = editor.value;
    let start, end;
    if (pointRef && (extend || editor.selectionStart === pointRef.end)) { start = pointRef.start; end = pointRef.end; }
    else { start = editor.selectionStart; end = editor.selectionEnd; }
    editor.value = text.slice(0, start) + refText + text.slice(end);
    pointRef = { start, end: start + refText.length };
    editor.setSelectionRange(pointRef.end, pointRef.end);
    fire(); editor.focus();
  };
})();

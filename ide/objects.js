// Pictures and charts floating over the sheet: placing them, selecting, moving, resizing, copying and deleting.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, E = window.HyadeCalcEngine, { el, t } = HC;
  const layer = document.getElementById("objects"), wrap = document.getElementById("grid-wrap"), scroll = document.getElementById("grid-scroll");
  const O = HC.Objects = { selected: null };
  let built = null, rev = -1, boxes = new Map(), clip = null, tip = null, themeKey = "";

  const wb = () => G.wb, sheet = () => G.wb.sheet(G.sheetIndex), list = () => sheet().objects;
  const byId = id => list().find(o => o.id === id);
  const rectOf = o => ({ x: G.geom.colX(o.c) + o.dx - G.geom.HEAD_W, y: G.geom.rowY(o.r) + o.dy - G.geom.HEAD_H });
  const changed = () => G.onChange();

  // ------------------------------------------------------------------ the data of a chart
  function matrixOf(spec, range) {
    const wbk = G.wb, rg = range || spec.range, sh = rg.sheet ? wbk.sheets.find(s => s.name.toLowerCase() === rg.sheet.toLowerCase()) : sheet();
    if (!sh) return null;
    const rows = [];
    for (let r = rg.r1; r <= Math.min(rg.r2, rg.r1 + 5000); r++) { const row = []; for (let c = rg.c1; c <= Math.min(rg.c2, rg.c1 + 200); c++) { const cell = sh.get(r, c); const v = cell ? (cell.v === undefined ? null : cell.v) : null; row.push(v); } rows.push(row); }
    return rows;
  }
  function theme() {
    const s = getComputedStyle(wrap), v = n => s.getPropertyValue(n).trim();
    return { bg: v("--g-bg") || "#1a211f", text: v("--g-text") || "#e6ece9", muted: v("--g-head-text") || "#8a9a94", grid: v("--g-line") || "rgba(255,255,255,0.1)" };
  }
  // the series and categories of a chart: from its range, or from the ranges each series points at (charts read from a file)
  O.chartData = spec => spec.sources && spec.sources.series && spec.sources.series.length ? E.charts.buildFromSources(spec, rg => matrixOf(spec, rg) || []) : E.charts.buildData(spec, matrixOf(spec) || []);
  // th / dprOverride: for printing, a light theme at the page's resolution
  O.drawChart = (canvas, spec, w, h, th, dprOverride) => {
    const dpr = dprOverride || window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const data = O.chartData(spec);
    return E.charts.draw(ctx, w, h, { ...spec, emptyText: t("hc.chart.no-data", "No data") }, data, th || theme());
  };

  // ------------------------------------------------------------------ the elements
  function build() {
    layer.innerHTML = ""; boxes = new Map();
    for (const o of list()) layer.append(make(o));
    place();
  }
  function make(o) {
    const box = el("div.obj." + o.type + (O.selected === o.id ? ".sel" : ""), { "data-id": o.id, role: "img", "aria-label": o.type === "image" ? (o.alt || o.name || t("hc.obj.image", "Picture")) : (o.title || t("hc.obj.chart", "Chart")) });
    if (o.type === "image") box.append(el("img", { src: o.src, alt: o.alt || "", draggable: "false" }));
    else { const cv = el("canvas"); box.append(cv); box._canvas = cv; box._dirty = true; }
    for (const h of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) box.append(el("i.h." + h, { "data-h": h }));
    box.addEventListener("mousedown", event => start(event, o.id, box));
    box.addEventListener("dblclick", () => { if (o.type === "chart") G.openChartDialog(byId(o.id)); });
    box.addEventListener("contextmenu", event => { event.preventDefault(); select(o.id); menu({ x: event.clientX, y: event.clientY }, o.id); });
    box.addEventListener("wheel", event => { scroll.scrollBy(event.deltaX, event.deltaY); event.preventDefault(); }, { passive: false });
    if (o.type === "chart") {
      box.addEventListener("mousemove", event => { const cur = byId(o.id); if (!cur || !box._shapes || drag) return; const b = box.getBoundingClientRect(), hit = E.charts.hitTest(box._shapes, event.clientX - b.left, event.clientY - b.top); showTip(hit, event, b); });
      box.addEventListener("mouseleave", () => showTip(null));
    }
    boxes.set(o.id, box);
    return box;
  }
  // positions and sizes, and the pictures of the charts that need drawing
  function place() {
    const v = G.geom.view();
    layer.style.width = Math.max(0, v.w - G.geom.HEAD_W) + "px"; layer.style.height = Math.max(0, v.h - G.geom.HEAD_H) + "px";
    for (const o of list()) {
      const box = boxes.get(o.id); if (!box) continue;
      const p = rectOf(o);
      box.style.left = Math.round(p.x) + "px"; box.style.top = Math.round(p.y) + "px"; box.style.width = o.w + "px"; box.style.height = o.h + "px";
      if (box._canvas && (box._dirty || box._w !== o.w || box._h !== o.h)) { box._shapes = O.drawChart(box._canvas, o, o.w, o.h); box._dirty = false; box._w = o.w; box._h = o.h; }
    }
  }
  O.refreshCharts = () => { for (const box of boxes.values()) if (box._canvas) box._dirty = true; place(); };
  let frame = 0;
  const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (G.wb) { sync(); place(); } }); };
  // the layer follows the grid: rebuilt when the objects change, repositioned on every paint
  function sync() {
    const w = G.wb, key = w ? G.sheetIndex + "|" + w.objRev + "|" + list().length : "";
    if (w !== built || key !== rev) {
      built = w; rev = key;
      if (O.selected && !byId(O.selected)) O.selected = null;
      build(); G.objectSelected = !!O.selected;
    }
  }
  G.afterDraw = () => { sync(); const tk = document.documentElement.dataset.theme + "|" + getComputedStyle(wrap).getPropertyValue("--g-bg"); if (tk !== themeKey) { themeKey = tk; for (const b of boxes.values()) if (b._canvas) b._dirty = true; } place(); };
  HC.on("selection", () => { if (G.wb) { for (const b of boxes.values()) if (b._canvas) b._dirty = true; later(); } });
  new MutationObserver(() => { for (const b of boxes.values()) if (b._canvas) b._dirty = true; later(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // ------------------------------------------------------------------ selection, moving, resizing
  function select(id) {
    O.selected = id; G.objectSelected = !!id;
    for (const [oid, b] of boxes) b.classList.toggle("sel", oid === id);
    HC.emit("objectselect", id);
    if (id) scroll.focus({ preventScroll: true });
  }
  O.select = select;
  const deselect = () => { if (O.selected) select(null); };
  G.cellSelected = deselect;
  scroll.addEventListener("mousedown", () => deselect(), true);          // a click on a cell lets go of the object
  let drag = null;
  function start(event, id, box) {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    if (G.editing) G.commitEdit();
    select(id);
    const o = byId(id), handle = event.target.dataset && event.target.dataset.h;
    drag = { id, handle, x: event.clientX, y: event.clientY, before: list().map(x => ({ ...x })), o0: { ...o }, moved: false, box };
  }
  window.addEventListener("mousemove", event => {
    if (!drag) return;
    const o = byId(drag.id); if (!o) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    drag.moved = true; showTip(null);
    if (!drag.handle) {                                                   // move: the object re-anchors to the cell under its corner
      const p0 = { x: G.geom.colX(drag.o0.c) + drag.o0.dx + dx, y: G.geom.rowY(drag.o0.r) + drag.o0.dy + dy };
      const a = G.geom.anchorAt(Math.max(G.geom.HEAD_W, p0.x), Math.max(G.geom.HEAD_H, p0.y));
      Object.assign(o, { r: a.r, c: a.c, dx: a.dx, dy: a.dy });
    } else {
      const h = drag.handle, keep = o.type === "image" && !event.altKey && h.length === 2, ratio = drag.o0.w / drag.o0.h;
      let x = 0, y = 0, w = drag.o0.w, hh = drag.o0.h;
      if (h.includes("e")) w = drag.o0.w + dx; if (h.includes("w")) { w = drag.o0.w - dx; x = dx; }
      if (h.includes("s")) hh = drag.o0.h + dy; if (h.includes("n")) { hh = drag.o0.h - dy; y = dy; }
      if (keep) { hh = w / ratio; if (h.includes("n")) y = drag.o0.h - hh; }
      w = Math.max(30, w); hh = Math.max(30, hh);
      if (h.includes("w")) x = drag.o0.w - w; if (h.includes("n") && !keep) y = drag.o0.h - hh;
      const a = G.geom.anchorAt(G.geom.colX(drag.o0.c) + drag.o0.dx + x, G.geom.rowY(drag.o0.r) + drag.o0.dy + y);
      Object.assign(o, { w: Math.round(w), h: Math.round(hh), r: a.r, c: a.c, dx: a.dx, dy: a.dy });
    }
    place();
  });
  window.addEventListener("mouseup", () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.moved) { wb().recordObjects(G.sheetIndex, d.before); changed(); }
  });

  // ------------------------------------------------------------------ keyboard
  scroll.addEventListener("keydown", event => {
    if (!O.selected || G.editing) return;
    const o = byId(O.selected); if (!o) return;
    const ctrl = event.ctrlKey || event.metaKey, k = event.key;
    if (k === "Delete" || k === "Backspace") { event.preventDefault(); event.stopImmediatePropagation(); remove(o.id); }
    else if (k === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); deselect(); }
    else if (k.startsWith("Arrow") && !ctrl) {
      event.preventDefault(); event.stopImmediatePropagation();
      const step = event.shiftKey ? 10 : 1, p = { x: G.geom.colX(o.c) + o.dx + (k === "ArrowRight" ? step : k === "ArrowLeft" ? -step : 0), y: G.geom.rowY(o.r) + o.dy + (k === "ArrowDown" ? step : k === "ArrowUp" ? -step : 0) };
      const a = G.geom.anchorAt(p.x, p.y); wb().updateObject(G.sheetIndex, o.id, { r: a.r, c: a.c, dx: a.dx, dy: a.dy }); changed();
    } else if (k === "Enter" && o.type === "chart") { event.preventDefault(); event.stopImmediatePropagation(); G.openChartDialog(o); }
    else if (ctrl && (k === "d" || k === "D")) { event.preventDefault(); event.stopImmediatePropagation(); duplicate(o.id); }
    else if (ctrl && ["a", "z", "y", "c", "x", "v"].includes(k.toLowerCase())) { /* handled by the grid and by the clipboard events below */ }
    else if (k.length === 1 && !ctrl) { event.stopImmediatePropagation(); }                   // typing while a picture is selected does not write into a cell
  }, true);
  function remove(id) { wb().removeObject(G.sheetIndex, id); O.selected = null; G.objectSelected = false; changed(); }
  function duplicate(id) {
    const o = byId(id); if (!o) return;
    const a = G.geom.anchorAt(G.geom.colX(o.c) + o.dx + 24, G.geom.rowY(o.r) + o.dy + 24);
    const copy = wb().addObject(G.sheetIndex, { ...o, id: undefined, r: a.r, c: a.c, dx: a.dx, dy: a.dy });
    if (copy) { changed(); sync(); select(copy.id); }
  }
  O.remove = remove; O.duplicate = duplicate;

  // copy and paste of the objects themselves
  document.addEventListener("copy", event => { if (HC.screen !== "sheet" || G.editing) return; if (O.selected) { clip = { ...byId(O.selected) }; event.clipboardData.setData("text/plain", ""); event.preventDefault(); } else clip = null; });
  document.addEventListener("cut", event => { if (HC.screen !== "sheet" || G.editing || !O.selected) return; clip = { ...byId(O.selected) }; event.clipboardData.setData("text/plain", ""); event.preventDefault(); remove(O.selected); });
  document.addEventListener("paste", event => {
    if (HC.screen !== "sheet" || G.editing || document.querySelector(".scrim") || /^(INPUT|TEXTAREA)$/.test((event.target || {}).tagName || "")) return;
    const files = [...(event.clipboardData.files || [])].filter(f => f.type.startsWith("image/"));
    if (files.length) { event.preventDefault(); O.insertImage(files[0]); return; }
    if (clip && !event.clipboardData.getData("text/plain")) {
      event.preventDefault();
      const a = G.geom.anchorAt(G.geom.colX(clip.c) + clip.dx + 24, G.geom.rowY(clip.r) + clip.dy + 24);
      const copy = wb().addObject(G.sheetIndex, { ...clip, id: undefined, r: a.r, c: a.c, dx: a.dx, dy: a.dy });
      if (copy) { changed(); sync(); select(copy.id); }
    }
  });

  // ------------------------------------------------------------------ the right-click menu
  function menu(at, id) {
    const o = byId(id); if (!o) return;
    HC.menu(at, [
      o.type === "chart" ? { icon: "tune", label: t("hc.obj.edit-chart", "Edit chart…"), action: () => G.openChartDialog(byId(id)) } : { icon: "description", label: t("hc.obj.alt", "Alternative text…"), action: () => altText(id) },
      { icon: "content_copy", label: t("hc.obj.duplicate", "Duplicate"), kbd: "Ctrl+D", action: () => duplicate(id) },
      { icon: "flip_to_front", label: t("hc.obj.front", "Bring to front"), action: () => { wb().orderObject(G.sheetIndex, id, "front"); changed(); } },
      { icon: "flip_to_back", label: t("hc.obj.back", "Send to back"), action: () => { wb().orderObject(G.sheetIndex, id, "back"); changed(); } },
      o.type === "chart" ? { icon: "download", label: t("hc.obj.save-png", "Save as picture"), action: () => savePng(id) } : null,
      "-", { icon: "delete", label: t("hc.obj.delete", "Delete"), danger: true, kbd: "Del", action: () => remove(id) }]);
  }
  async function altText(id) {
    const o = byId(id);
    const value = await HC.dialog({
      title: t("hc.obj.alt", "Alternative text"),
      body: close => { const input = el("input.field", { autofocus: true, value: o.alt || "", spellcheck: "false", "aria-label": t("hc.obj.alt", "Alternative text") }); input.addEventListener("keydown", e => { if (e.key === "Enter") close(input.value); }); altText.input = input; return el("div.dialog-body", {}, el("p.dialog-text", {}, t("hc.obj.alt-help", "Describe the picture for people who can't see it.")), input); },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.common.ok", "OK"), primary: true, onClick: close => close(altText.input.value) }]
    });
    if (value !== null) { wb().updateObject(G.sheetIndex, id, { alt: value }); changed(); }
    G.focus();
  }
  function savePng(id) {
    const box = boxes.get(id); if (!box || !box._canvas) return;
    box._canvas.toBlob(blob => { const a = el("a", { href: URL.createObjectURL(blob), download: ((byId(id) || {}).title || "chart") + ".png" }); document.body.append(a); a.click(); a.remove(); });
  }

  // ------------------------------------------------------------------ tooltip of a chart
  function showTip(info, event, b) {
    if (!info) { if (tip) { tip.remove(); tip = null; } return; }
    if (!tip) { tip = el("div.obj-tip"); wrap.append(tip); }
    tip.replaceChildren(el("b", {}, info.series), el("br"), `${info.category}: ${info.value == null ? "" : String(Math.round(info.value * 1e6) / 1e6)}${info.share != null ? "  (" + Math.round(info.share * 100) + "%)" : ""}`);
    const w = wrap.getBoundingClientRect();
    tip.style.left = Math.min(event.clientX - w.left + 14, w.width - 180) + "px"; tip.style.top = (event.clientY - w.top + 14) + "px";
  }

  // ------------------------------------------------------------------ inserting pictures
  const MAX_SIDE = 1600, MAX_BYTES = 6 * 1024 * 1024;
  const readFile = file => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(file); });
  const loadImg = src => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error("not a picture")); i.src = src; });
  // a picture as a data URL, shrunk when it is very big (a 12-megapixel photo would make the file huge)
  async function prepare(file) {
    if (!/^image\/(png|jpe?g|gif|webp|bmp|svg\+xml)$/.test(file.type)) throw new Error(t("hc.obj.bad-type", "That isn't a picture HyadeCalc can use (PNG, JPEG, GIF, WebP, SVG)."));
    let src = await readFile(file);
    const img = await loadImg(src);
    let w = img.naturalWidth || 300, h = img.naturalHeight || 200;
    if (file.type !== "image/svg+xml" && (file.size > 1.5 * 1024 * 1024 || Math.max(w, h) > MAX_SIDE)) {
      const k = Math.min(1, MAX_SIDE / Math.max(w, h)), cv = document.createElement("canvas"); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      src = cv.toDataURL(/png|gif|webp/.test(file.type) ? "image/png" : "image/jpeg", 0.88);
    }
    if (src.length > MAX_BYTES) throw new Error(t("hc.obj.too-big", "That picture is too big. Try a smaller one."));
    return { src, w, h };
  }
  // put a picture at the active cell (or where a file was dropped)
  O.insertImage = async (file, at) => {
    try {
      const { src, w, h } = await prepare(file), k = Math.min(1, 480 / w, 360 / h);
      const a = at || { ...G.active(), dx: 6, dy: 6 };
      const o = wb().addObject(G.sheetIndex, { type: "image", src, name: file.name || "", alt: "", r: a.r, c: a.c, dx: a.dx, dy: a.dy, w: Math.max(20, Math.round(w * k)), h: Math.max(20, Math.round(h * k)) });
      if (!o) throw new Error(t("hc.obj.bad-type", "That isn't a picture HyadeCalc can use (PNG, JPEG, GIF, WebP, SVG)."));
      changed(); sync(); select(o.id); revealObject(o);
    } catch (error) { HC.fail(error, t("hc.obj.insert-failed", "Couldn't insert the picture")); }
  };
  function revealObject(o) { const p = rectOf(o), v = G.geom.view(); if (p.y < 0 || p.y > v.h - 60 || p.x < 0 || p.x > v.w - 60) { scroll.scrollTop = Math.max(0, scroll.scrollTop + p.y - 40); } }
  O.pickImage = () => { const input = el("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp,image/svg+xml", style: { display: "none" } }); input.addEventListener("change", () => { if (input.files[0]) O.insertImage(input.files[0]); input.remove(); }); document.body.append(input); input.click(); };
  // dropping a file onto the sheet
  scroll.addEventListener("dragover", event => { if ([...(event.dataTransfer.items || [])].some(i => i.kind === "file")) { event.preventDefault(); wrap.classList.add("dropping"); } });
  scroll.addEventListener("dragleave", () => wrap.classList.remove("dropping"));
  scroll.addEventListener("drop", event => {
    wrap.classList.remove("dropping");
    const file = [...(event.dataTransfer.files || [])].find(f => f.type.startsWith("image/")); if (!file) return;
    event.preventDefault();
    const box = scroll.getBoundingClientRect(), a = G.geom.anchorAt(event.clientX - box.left, event.clientY - box.top);
    O.insertImage(file, a);
  });

  // ------------------------------------------------------------------ inserting charts
  // the block of data around a cell, as Excel finds it: neighbours that are not empty
  function region(r, c) {
    const sh = sheet(), has = (rr, cc) => { const x = sh.get(rr, cc); return !!x && (x.v !== undefined || x.f != null); };
    if (!has(r, c)) { for (const [dr, dc] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) if (has(r + dr, c + dc)) { r += dr; c += dc; break; } }
    if (!has(r, c)) return null;
    let r1 = r, r2 = r, c1 = c, c2 = c, grow = true;
    const rowFilled = (rr, a, b) => { for (let cc = a; cc <= b; cc++) if (has(rr, cc)) return true; return false; }, colFilled = (cc, a, b) => { for (let rr = a; rr <= b; rr++) if (has(rr, cc)) return true; return false; };
    while (grow) {
      grow = false;
      if (r1 > 0 && rowFilled(r1 - 1, Math.max(0, c1 - 1), c2 + 1)) { r1--; grow = true; }
      if (rowFilled(r2 + 1, Math.max(0, c1 - 1), c2 + 1)) { r2++; grow = true; }
      if (c1 > 0 && colFilled(c1 - 1, Math.max(0, r1 - 1), r2 + 1)) { c1--; grow = true; }
      if (colFilled(c2 + 1, Math.max(0, r1 - 1), r2 + 1)) { c2++; grow = true; }
    }
    return { r1, c1, r2, c2 };
  }
  O.region = region;
  // labels in the first row / column: text that isn't a number
  function guessHeaders(rg) {
    const sh = sheet(), isText = (r, c) => { const x = sh.get(r, c); return !x || typeof x.v === "string"; };
    let rowHead = rg.r2 > rg.r1, colHead = rg.c2 > rg.c1;
    for (let c = rg.c1 + 1; c <= rg.c2 && rowHead; c++) if (!isText(rg.r1, c)) rowHead = false;
    for (let r = rg.r1 + 1; r <= rg.r2 && colHead; r++) if (!isText(r, rg.c1)) colHead = false;
    return { headRow: rowHead, headCol: colHead };
  }
  O.guessHeaders = guessHeaders;
  O.defaultSpec = (kind, range) => ({ type: "chart", kind, range: { sheet: null, ...range }, ...guessHeaders(range), title: "", legend: "bottom", labels: false, stacked: false, smooth: false, gridlines: true, w: 460, h: 300 });
  O.insertChart = kind => {
    let rg = G.range();
    const single = rg.r1 === rg.r2 && rg.c1 === rg.c2;
    if (single) rg = region(rg.r1, rg.c1);
    else { const u = sheet().usedRange(); if (u) rg = { r1: rg.r1, c1: rg.c1, r2: Math.min(rg.r2, u.r2), c2: Math.min(rg.c2, u.c2) }; }
    if (!rg || rg.r2 < rg.r1 || rg.c2 < rg.c1) { HC.toast("warn", t("hc.chart.select-data", "Select some cells with data first.")); return null; }
    const spec = O.defaultSpec(kind || "column", rg);
    const o = wb().addObject(G.sheetIndex, { ...spec, r: rg.r1, c: Math.min(M.MAX_COLS - 1, rg.c2 + 2), dx: 0, dy: 0 });     // to the right of the data
    if (!o) return null;
    changed(); sync(); select(o.id); revealObject(o);
    return o;
  };
})();

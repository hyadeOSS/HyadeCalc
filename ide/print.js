// Page setup, print preview, Print and PDF export for the current sheet.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, R = HC.PrintRender, L = window.HyadeCalcPrintLayout, { el, icon, t } = HC;
  const sheet = () => G.wb.sheet(G.sheetIndex);
  const MAX_PAGES = 400;
  let draft = null;                                   // the settings being edited in the open dialog
  const fmtRef = a => `${M.formatRef(a.r1, a.c1)}:${M.formatRef(a.r2, a.c2)}`;

  // ---------------------------------------------------------------- the pages of the current sheet
  const current = (override) => { const sh = sheet(); return { sh, planned: R.plan(sh, override !== undefined ? override : sh.page) }; };
  async function renderPages(dpi, quality, each) {
    const { sh, planned } = current(), n = planned.pages.length;
    if (!n) return [];
    if (n > MAX_PAGES) throw new Error(t("hc.print.too-many", "That's {n} pages: too many to print at once. Pick a smaller print area.", { n }));
    const out = [], cv = document.createElement("canvas");
    for (let i = 0; i < n; i++) {
      await R.drawPage(cv, sh, G.wb, planned, i, dpi, { file: HC.workbook ? HC.workbook.name : "" });
      const blob = await new Promise(resolve => cv.toBlob(resolve, "image/jpeg", quality));
      out.push({ blob, width: cv.width, height: cv.height, paper: L.paperSize(planned.page) });
      if (each) each(i + 1, n);
      await new Promise(resolve => setTimeout(resolve));          // let the interface breathe between pages
    }
    return out;
  }
  async function pdfBytes() {
    const pages = await renderPages(150, 0.9);
    if (!pages.length) return null;
    const list = [];
    for (const p of pages) list.push({ width: p.paper[0], height: p.paper[1], jpeg: new Uint8Array(await p.blob.arrayBuffer()), pxWidth: p.width, pxHeight: p.height });
    return window.HyadeCalcPdf.build(list, { title: HC.workbook ? HC.workbook.name : "HyadeCalc" });
  }
  async function printNow() {
    const pages = await renderPages(150, 0.9);
    if (!pages.length) return HC.toast("warn", t("hc.print.nothing", "There's nothing to print on this sheet."));
    const { planned } = current(), [pw, ph] = planned.page.landscape ? [planned.page.paper] : [planned.page.paper];
    void pw; void ph;
    const urls = pages.map(p => URL.createObjectURL(p.blob)), size = (L.PAPER[planned.page.paper] ? planned.page.paper : "A4") + (planned.page.landscape ? " landscape" : " portrait");
    const frame = el("iframe", { style: { position: "fixed", width: "0", height: "0", border: "0", right: "0", bottom: "0" }, "aria-hidden": "true" });
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.open(); doc.write(`<!doctype html><title>${(HC.workbook ? HC.workbook.name : "HyadeCalc").replace(/[<&]/g, "")}</title><style>@page{size:${size};margin:0}html,body{margin:0;padding:0}img{display:block;width:100%;height:auto;page-break-after:always;break-after:page}img:last-child{page-break-after:auto;break-after:auto}</style>${urls.map(u => `<img src="${u}">`).join("")}`); doc.close();
    await Promise.all([...doc.images].map(img => img.complete ? null : new Promise(resolve => { img.onload = img.onerror = resolve; })));
    const cleanup = () => { setTimeout(() => { frame.remove(); urls.forEach(u => URL.revokeObjectURL(u)); }, 500); };
    frame.contentWindow.addEventListener("afterprint", cleanup);
    setTimeout(cleanup, 120000);
    frame.contentWindow.focus(); frame.contentWindow.print();
  }

  // ---------------------------------------------------------------- the dialog
  async function open() {
    if (!G.wb) return;
    const sh0 = sheet();
    let page = JSON.parse(JSON.stringify(L.withDefaults(sh0.page))), index = 0, token = 0, timer = 0;
    page.area = (sh0.page && sh0.page.area) || null;
    draft = page;
    const save = () => { const clean = M.cleanPage(page); sh0.page = clean; G.onChange(); };
    const result = await HC.dialog({
      title: t("hc.print.title", "Print and page setup"), cls: "print-dialog",
      body: close => {
        const canvas = el("canvas.print-canvas"), count = el("span.print-count"), note = el("div.print-note");
        const stage = el("div.print-stage", {}, canvas);
        const prev = el("button.icon-btn", { "aria-label": t("hc.print.prev", "Previous page"), onclick: () => { index = Math.max(0, index - 1); paint(); } }, icon("chevron_left"));
        const next = el("button.icon-btn", { "aria-label": t("hc.print.next", "Next page"), onclick: () => { index += 1; paint(); } }, icon("chevron_right"));
        async function paint() {
          const my = ++token, sh = sheet(), planned = R.plan(sh, page);
          const n = planned.pages.length; index = Math.max(0, Math.min(index, n - 1));
          count.textContent = n ? t("hc.print.page-of", "Page {n} of {total}", { n: index + 1, total: n }) : "";
          prev.disabled = index <= 0; next.disabled = index >= n - 1;
          note.textContent = planned.area ? `${fmtRef(planned.area ? { r1: planned.area.r1, c1: planned.area.c1, r2: planned.area.r2, c2: planned.area.c2 } : {})} · ${Math.round(planned.scale * 100)}%` : "";
          const [pw, ph] = L.paperSize(planned.page);
          { const bw = stage.clientWidth - 20, bh = stage.clientHeight - 20; if (bw > 0 && bh > 0) { const k = Math.min(bw / pw, bh / ph); canvas.style.width = Math.floor(pw * k) + "px"; canvas.style.height = Math.floor(ph * k) + "px"; } }
          if (!n) { const ctx = canvas.getContext("2d"); canvas.width = 300; canvas.height = Math.round(300 * ph / pw); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = "#888"; ctx.textAlign = "center"; ctx.font = "14px sans-serif"; ctx.fillText(t("hc.print.nothing-short", "Nothing to print"), 150, canvas.height / 2); return; }
          await R.drawPage(canvas, sh, G.wb, planned, index, 80, { file: HC.workbook ? HC.workbook.name : "" });
          if (my !== token) return;
        }
        const later = () => { clearTimeout(timer); timer = setTimeout(paint, 120); };
        open.paint = paint;
        const row = (label, ...nodes) => el("div.print-row", {}, el("label.label", {}, label), el("div.print-inline", {}, nodes));
        const select = (value, options, apply) => el("select.field", { onchange: e => { apply(e.target.value); later(); } }, options.map(([v, label]) => el("option", { value: v, selected: String(v) === String(value) || null }, label)));
        const number = (value, lo, hi, step, apply) => el("input.field.num", { type: "number", min: lo, max: hi, step, value, oninput: e => { const v = Number(e.target.value); if (Number.isFinite(v)) { apply(Math.min(hi, Math.max(lo, v))); later(); } } });
        const text = (value, apply, ph) => el("input.field", { type: "text", value, placeholder: ph || "", spellcheck: "false", oninput: e => { apply(e.target.value); later(); } });
        const check = (label, on, apply) => el("label.check", {}, el("input", { type: "checkbox", checked: on || null, onchange: e => { apply(e.target.checked); later(); } }), label);
        const pctInput = number(page.scale.pct, 10, 400, 5, v => { page.scale.pct = v; });
        const syncPct = () => { pctInput.disabled = page.scale.mode !== "fixed"; };
        const areaSel = select(page.area ? "selection" : "auto", [["auto", t("hc.print.area-auto", "Whole sheet (used cells)")], ["selection", page.area ? t("hc.print.area-fixed", "Area {ref}", { ref: fmtRef({ r1: page.area.r1, c1: page.area.c1, r2: page.area.r2, c2: page.area.c2 }) }) : t("hc.print.area-selection", "Current selection")]], v => {
          if (v === "auto") page.area = null; else { const r = G.range(); if (!page.area || r.r1 !== r.r2 || r.c1 !== r.c2) page.area = { r1: r.r1, c1: r.c1, r2: r.r2, c2: r.c2 }; }
          index = 0;
        });
        const m = page.margins, mg = k => number(m[k], 0, 10, 0.1, v => { m[k] = v; });
        const form = el("div.print-form", {},
          row(t("hc.print.paper", "Paper"), select(page.paper, [["A4", "A4"], ["A3", "A3"], ["Letter", "Letter"], ["Legal", "Legal"]], v => { page.paper = v; index = 0; }),
            select(page.landscape ? "l" : "p", [["p", t("hc.print.portrait", "Portrait")], ["l", t("hc.print.landscape", "Landscape")]], v => { page.landscape = v === "l"; index = 0; })),
          row(t("hc.print.scale", "Scale"), select(page.scale.mode, [["fixed", t("hc.print.scale-fixed", "Percent")], ["width", t("hc.print.scale-width", "Fit to page width")], ["page", t("hc.print.scale-page", "Fit on one page")]], v => { page.scale.mode = v; syncPct(); index = 0; }), pctInput),
          row(t("hc.print.area", "What to print"), areaSel),
          row(t("hc.print.margins", "Margins (cm)"), el("div.print-margins", {}, el("span.print-m", {}, "↑", mg("t")), el("span.print-m", {}, "→", mg("r")), el("span.print-m", {}, "↓", mg("b")), el("span.print-m", {}, "←", mg("l")))),
          row(t("hc.print.repeat", "Repeat top rows"), number(page.repeatRows || 0, 0, 100, 1, v => { page.repeatRows = v; index = 0; })),
          row(t("hc.print.header", "Header"), text(page.header, v => { page.header = v; })),
          row(t("hc.print.footer", "Footer"), text(page.footer, v => { page.footer = v; })),
          el("p.dialog-text.small", {}, t("hc.print.codes", "In header and footer: &P page, &N pages, &D date, &S sheet name, &F file name.")),
          check(t("hc.print.gridlines", "Print gridlines"), page.gridlines, v => { page.gridlines = v; }),
          check(t("hc.print.center", "Centre horizontally"), page.centerH, v => { page.centerH = v; }));
        syncPct();
        paint();
        if (window.ResizeObserver) new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(paint, 60); }).observe(stage);
        return el("div.dialog-body.print-body", {}, form, el("div.print-side", {}, stage, el("div.print-nav", {}, prev, count, next), note));
      },
      buttons: [
        { label: t("hc.common.cancel", "Cancel"), value: null },
        { label: t("hc.print.pdf", "Save as PDF…"), onClick: close => close("pdf") },
        { label: t("hc.print.print", "Print"), primary: true, onClick: close => close("print") }
      ]
    });
    clearTimeout(timer); token++;
    const keep = page; draft = null;
    if (!result) return;
    void keep;
    save();
    if (result === "pdf") HC.IO.saveAs("pdf");
    else if (result === "print") { try { await printNow(); } catch (error) { HC.fail(error, t("hc.print.failed", "Couldn't print")); } }
  }

  HC.Print = { open, pdfBytes, plan: () => draft ? R.plan(sheet(), draft) : current().planned, setPage(page) { const sh = sheet(); sh.page = M.cleanPage(page); G.onChange(); } };
})();

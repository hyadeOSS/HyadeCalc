// "Edit chart": type, data, titles, legend and colours, with a live preview.
(function () {
  "use strict";
  const HC = window.HyadeCalc, G = HC.Grid, M = window.HyadeCalcModel, E = window.HyadeCalcEngine, { el, icon, t } = HC;
  const O = HC.Objects;
  if (!E || !E.charts || !O) return;

  const KINDS = [["column", "bar_chart", () => t("hc.chart.column", "Column")], ["bar", "align_horizontal_left", () => t("hc.chart.bar", "Bar")], ["line", "show_chart", () => t("hc.chart.line", "Line")], ["area", "area_chart", () => t("hc.chart.area", "Area")],
    ["pie", "pie_chart", () => t("hc.chart.pie", "Pie")], ["doughnut", "donut_large", () => t("hc.chart.doughnut", "Doughnut")], ["scatter", "scatter_plot", () => t("hc.chart.scatter", "Scatter")], ["radar", "radar", () => t("hc.chart.radar", "Radar")]];
  O.KINDS = KINDS;
  const rangeText = rg => (rg.sheet ? (/[^A-Za-z0-9_]/.test(rg.sheet) ? `'${rg.sheet}'` : rg.sheet) + "!" : "") + M.formatRange(rg);
  function parseRangeText(text) {
    const i = text.lastIndexOf("!");
    let sheet = null, body = text.trim();
    if (i >= 0) { sheet = text.slice(0, i).trim().replace(/^'|'$/g, "").replace(/''/g, "'"); body = text.slice(i + 1).trim(); }
    const rg = M.parseRange(body);
    if (!rg) return null;
    if (sheet && !G.wb.sheets.some(s => s.name.toLowerCase() === sheet.toLowerCase())) return null;
    return { sheet, ...rg };
  }

  G.openChartDialog = obj => {
    if (!obj || obj.type !== "chart") return;
    const spec = JSON.parse(JSON.stringify({ kind: obj.kind, stacked: !!obj.stacked, range: obj.range, byRows: obj.byRows == null ? null : obj.byRows, headRow: obj.headRow, headCol: obj.headCol, title: obj.title || "", xTitle: obj.xTitle || "", yTitle: obj.yTitle || "", legend: obj.legend === undefined ? "bottom" : obj.legend, labels: !!obj.labels, smooth: !!obj.smooth, markers: obj.markers !== false, gridlines: obj.gridlines !== false, colors: obj.colors || [], sources: obj.sources || null }));
    HC.dialog({
      title: t("hc.chart.edit", "Edit chart"), cls: "wide",
      body: close => {
        const canvas = el("canvas"), preview = el("div.cd-preview", {}, canvas);
        const redraw = () => { O.drawChart(canvas, spec, 480, 300); colors(); };
        const set = (key, value) => { spec[key] = value; if (spec.sources && ["byRows", "headRow", "headCol"].includes(key)) spec.sources = null; redraw(); };
        // type
        const kindBox = el("div.cd-kinds");
        const drawKinds = () => { kindBox.innerHTML = ""; KINDS.forEach(([k, ic, name]) => kindBox.append(el("button.cd-kind" + (spec.kind === k ? ".on" : ""), { title: name(), onclick: () => { spec.kind = k; drawKinds(); redraw(); } }, icon(ic), name()))); };
        // data
        const hint = el("div.hint");
        const rangeInput = el("input.field", { value: rangeText(spec.range), spellcheck: "false", "aria-label": t("hc.chart.range", "Data range") });
        rangeInput.addEventListener("input", () => { const rg = parseRangeText(rangeInput.value); if (!rg) { rangeInput.classList.add("invalid"); hint.textContent = t("hc.chart.range-bad", "That isn't a range, like A1:D5 or Sheet2!A1:B9."); hint.classList.add("error"); return; } rangeInput.classList.remove("invalid"); hint.textContent = ""; hint.classList.remove("error"); spec.range = rg; spec.sources = null; redraw(); });
        const useSel = el("button.btn", { onclick: () => { const rg = G.range(); if (!rg) return; spec.range = { sheet: null, ...rg }; spec.sources = null; rangeInput.value = rangeText(spec.range); rangeInput.classList.remove("invalid"); redraw(); } }, icon("select_all"), t("hc.chart.use-selection", "Use selection"));
        const orient = el("select.field", { onchange: e => set("byRows", e.target.value === "auto" ? null : e.target.value === "rows") },
          el("option", { value: "auto", selected: spec.byRows == null ? "" : null }, t("hc.chart.auto", "Automatic")), el("option", { value: "cols", selected: spec.byRows === false ? "" : null }, t("hc.chart.in-columns", "In columns")), el("option", { value: "rows", selected: spec.byRows === true ? "" : null }, t("hc.chart.in-rows", "In rows")));
        const check = (label, key, invert) => el("label", {}, el("input", { type: "checkbox", checked: (invert ? spec[key] === false : spec[key]) ? "" : null, onchange: e => set(key, invert ? !e.target.checked ? false : true : e.target.checked) }), label);
        const text = (label, key, ph) => el("label.cd-row", {}, el("span", {}, label), el("input.field", { value: spec[key] || "", placeholder: ph || "", spellcheck: "false", oninput: e => set(key, e.target.value) }));
        const legend = el("select.field", { onchange: e => set("legend", e.target.value) }, [["bottom", t("hc.chart.lg-bottom", "Bottom")], ["right", t("hc.chart.lg-right", "Right")], ["top", t("hc.chart.lg-top", "Top")], ["left", t("hc.chart.lg-left", "Left")], ["none", t("hc.chart.lg-none", "None")]].map(([v, l]) => el("option", { value: v, selected: spec.legend === v ? "" : null }, l)));
        const colorBox = el("div.cd-colors");
        function colors() {
          const radial = spec.kind === "pie" || spec.kind === "doughnut", data = O.chartData(spec), n = radial ? data.categories.length : data.series.length;
          colorBox.innerHTML = "";
          for (let i = 0; i < Math.min(n, 12); i++) colorBox.append(el("input", { type: "color", value: (spec.colors[i] || E.charts.PALETTE[i % E.charts.PALETTE.length]).slice(0, 7), title: (radial ? String(data.categories[i]) : data.series[i].name), oninput: e => { spec.colors[i] = e.target.value; O.drawChart(canvas, spec, 480, 300); } }));
        }
        drawKinds();
        const side = el("div.cd-side", {},
          el("div", {}, el("label.label", {}, t("hc.chart.type", "Type")), kindBox),
          el("div", {}, el("label.label", {}, t("hc.chart.range", "Data range")), el("div.cd-row", {}, rangeInput, useSel), hint),
          el("label.cd-row", {}, el("span", {}, t("hc.chart.series", "Series")), orient),
          el("div.cd-checks", {}, check(t("hc.chart.head-row", "First row has names"), "headRow"), check(t("hc.chart.head-col", "First column has labels"), "headCol")),
          text(t("hc.chart.title", "Title"), "title"), text(t("hc.chart.x-title", "Horizontal axis title"), "xTitle"), text(t("hc.chart.y-title", "Vertical axis title"), "yTitle"),
          el("label.cd-row", {}, el("span", {}, t("hc.chart.legend", "Legend")), legend),
          el("div.cd-checks", {}, check(t("hc.chart.labels", "Data labels"), "labels"), check(t("hc.chart.stacked", "Stacked"), "stacked"), check(t("hc.chart.smooth", "Smooth lines"), "smooth"), check(t("hc.chart.markers", "Markers"), "markers"), check(t("hc.chart.gridlines", "Gridlines"), "gridlines")),
          el("div", {}, el("label.label", {}, t("hc.chart.colors", "Colours")), colorBox));
        // keep the header checkboxes in step with what the spec says
        side.querySelectorAll(".cd-checks input").forEach((box, i) => { const keys = ["headRow", "headCol"]; if (i < 2) box.checked = spec[keys[i]] !== false; });
        setTimeout(redraw, 0);
        return el("div.dialog-body.cd-body", {}, preview, side);
      },
      buttons: [{ label: t("hc.common.cancel", "Cancel"), value: null }, { label: t("hc.common.ok", "OK"), primary: true, value: true }]
    }).then(ok => {
      if (!ok) { G.focus(); return; }
      G.wb.updateObject(G.sheetIndex, obj.id, { ...spec, sources: spec.sources || undefined, colors: spec.colors.filter(Boolean).length ? spec.colors : undefined });
      G.onChange(); G.focus();
    });
  };
  // the cells of a chart's range, for the dialog's colour swatches
  O.matrixFor = spec => { const rg = spec.range, sh = rg.sheet ? G.wb.sheets.find(s => s.name.toLowerCase() === rg.sheet.toLowerCase()) : G.wb.sheet(G.sheetIndex); if (!sh) return []; const rows = []; for (let r = rg.r1; r <= Math.min(rg.r2, rg.r1 + 5000); r++) { const row = []; for (let c = rg.c1; c <= Math.min(rg.c2, rg.c1 + 200); c++) { const x = sh.get(r, c); row.push(x && x.v !== undefined ? x.v : null); } rows.push(row); } return rows; };
})();

// When the window is too narrow for the whole toolbar, the controls that don't fit move into a "more" menu.
(function () {
  "use strict";
  const HC = window.HyadeCalc, { el, icon, t } = HC;
  const bar = document.getElementById("fmt-bar");
  if (!bar) return;
  const items = [...bar.children];                       // every control, in order
  const more = el("button.tb-btn.more.hidden", { title: t("hc.tb.more", "More"), "aria-label": t("hc.tb.more", "More"), onmousedown: e => e.preventDefault(), onclick: () => openMore() }, icon("more_horiz"));
  let pop = null, hidden = [], queued = false;
  function layout() {
    queued = false; if (pop) return;
    for (const n of items) { n.classList.remove("tb-hidden"); if (n.parentNode !== bar) bar.insertBefore(n, more); }
    more.classList.add("hidden"); hidden = [];
    if (!bar.clientWidth || bar.scrollWidth <= bar.clientWidth + 1) return;
    more.classList.remove("hidden");
    // the Data tools stay (the last controls); what goes first are the formatting extras just before them, then the rest from the right
    const keep = Math.max(0, items.length - 6), order = [];
    for (let i = keep - 1; i >= 0; i--) order.push(i);
    for (let i = items.length - 1; i >= keep; i--) order.push(i);
    for (const i of order) { if (bar.scrollWidth <= bar.clientWidth + 1) break; items[i].classList.add("tb-hidden"); hidden.push(items[i]); }
    hidden.sort((a, b) => items.indexOf(a) - items.indexOf(b));
    while (hidden.length && hidden[0].classList.contains("tb-sep")) { hidden.shift(); }
  }
  function schedule() { if (queued) return; queued = true; requestAnimationFrame(layout); }
  function openMore() {
    const box = el("div.tb-overflow", {}); for (const n of hidden) { n.classList.remove("tb-hidden"); box.append(n); }
    pop = HC.popover(more, box);
    const watch = () => { if (pop && !pop.isConnected) { pop = null; layout(); } else if (pop) requestAnimationFrame(watch); };
    requestAnimationFrame(watch);
  }
  bar.append(more);
  new ResizeObserver(schedule).observe(bar);
  HC.on("workbook", () => setTimeout(schedule, 50));
  setTimeout(schedule, 200);
})();

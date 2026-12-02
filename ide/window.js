// HyadeCalc's own window on the desktop, sized and dressed for what it shows:
//  - splash:  no frame, no glass, just the splash picture in the middle of the screen;
//  - welcome: a small window in the middle of the screen;
//  - sheet:   a big window, with lighter glass so the blur shows around the (solid) grid.
// Only for a floating window: tiled windows, tablet mode and a maximized sheet are left alone.
(function () {
  "use strict";
  const TASKBAR_H = 48;
  const SIZES = { splash: [600, 360], welcome: [860, 580] };
  const STYLE_ID = "hyadecalc-window-style";
  // Scoped to HyadeCalc's window id, with repeated classes: the desktop's own glass rule
  // (body:not(...) .popup:not(#popup2)) is that specific. Its accessibility "solid windows"
  // rule stays stronger on purpose.
  const css = id => {
    const W = `#${CSS.escape(id)}.popup.popup`;
    return `
    ${W}.hc-anim { transition: left .42s cubic-bezier(.22,1,.36,1), top .42s cubic-bezier(.22,1,.36,1), width .42s cubic-bezier(.22,1,.36,1), height .42s cubic-bezier(.22,1,.36,1), background-color .3s ease !important; }
    ${W}.hc-splash.hc-splash { background: transparent !important; box-shadow: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; border-radius: 22px !important; }
    ${W}.hc-splash > .popup-header, ${W}.hc-splash > .resize-handle, ${W}.hc-splash > .popup-glass { display: none !important; }
    ${W}.hc-splash > .popup-frame { height: 100% !important; }
    ${W}.hc-sheet.hc-sheet { background-color: rgba(14, 22, 20, 0.46) !important; }
    ${W}.hc-sheet > .popup-header { background: rgba(0, 0, 0, 0.18) !important; }
  `;
  };
  let host = null, desktop = null;
  try {
    desktop = window.parent !== window ? window.parent : null;
    host = window.frameElement && window.frameElement.closest(".popup");
  } catch (error) { host = null; }
  // Loaded in <head>, before core.js: its own small storage helpers.
  const readSize = () => { try { return JSON.parse(localStorage.getItem("hyadecalc.window.sheet")); } catch (error) { return null; } };
  const writeSize = size => { try { localStorage.setItem("hyadecalc.window.sheet", JSON.stringify(size)); } catch (error) {} };

  function ensureStyle() {
    const doc = desktop.document;
    let style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement("style");
      style.id = STYLE_ID;
      doc.head.append(style);
    }
    const text = css(host.id);
    if (style.textContent !== text) style.textContent = text;
  }
  const floating = () => host && host.isConnected && !host.classList.contains("tiled") && !desktop.document.body.classList.contains("tablet-apps");

  function place(width, height, animate) {
    const areaW = desktop.innerWidth, areaH = desktop.innerHeight - TASKBAR_H;
    const w = Math.min(width, areaW - 24), h = Math.min(height, areaH - 24);
    if (animate) host.classList.add("hc-anim");
    host.style.width = w + "px";
    host.style.height = h + "px";
    host.style.left = Math.round((areaW - w) / 2) + "px";
    host.style.top = Math.max(0, Math.round((areaH - h) / 2)) + "px";
    if (animate) setTimeout(() => host.classList.remove("hc-anim"), 500);
  }
  const sheetSize = () => {
    const saved = readSize();
    if (saved && saved.w >= 600 && saved.h >= 400) return [saved.w, saved.h];
    return [Math.min(1480, Math.round(desktop.innerWidth * 0.9)), Math.min(940, Math.round((desktop.innerHeight - TASKBAR_H) * 0.9))];
  };

  let mode = null;
  function set(next) {
    if (!host || !desktop) return;
    try {
      ensureStyle();
      const previous = mode;
      // Leaving the sheet: remember how big the user made it.
      if (previous === "sheet" && !host.classList.contains("maximized") && floating()) {
        writeSize({ w: host.offsetWidth, h: host.offsetHeight });
      }
      mode = next;
      host.classList.toggle("hc-splash", next === "splash");
      host.classList.toggle("hc-sheet", next === "sheet");
      if (!floating()) return;
      if (next === "sheet") {
        if (host.classList.contains("maximized")) return;
        const [w, h] = sheetSize();
        place(w, h, previous !== null);
        return;
      }
      // The splash and the welcome window are never maximized.
      if (host.classList.contains("maximized") && typeof desktop.toggleMaximize === "function") desktop.toggleMaximize(host.id);
      const [w, h] = SIZES[next];
      place(w, h, previous !== null && previous !== "splash" ? true : previous === "splash");
    } catch (error) { console.warn("[hyadecalc] window", error); }
  }

  // When HyadeCalc closes, its window is left frameless and splash-sized, so the next launch starts
  // straight on the launch picture instead of an empty framed window while the page loads.
  window.addEventListener("pagehide", () => {
    if (!host) return;
    try {
      if (mode === "sheet" && floating() && !host.classList.contains("maximized")) writeSize({ w: host.offsetWidth, h: host.offsetHeight });
      host.classList.remove("hc-sheet", "hc-anim");
      if (floating() && !host.classList.contains("maximized")) {
        host.classList.add("hc-splash");
        place(SIZES.splash[0], SIZES.splash[1], false);
      } else host.classList.remove("hc-splash");
    } catch (error) {}
  });
  window.HyadeCalcWindow = { set, get mode() { return mode; } };
  set("splash");
})();

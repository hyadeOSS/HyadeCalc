// HyadeCalc core: the small toolkit every part shares (DOM helper, events, storage, server
// calls, toasts, menus, dialogs, recent documents and translations).
(function () {
  "use strict";
  const HC = window.HyadeCalc = {
    screen: "splash",
    caps: { shellOrigin: false },
    on(event, fn) { (listeners.get(event) || listeners.set(event, new Set()).get(event)).add(fn); return () => listeners.get(event).delete(fn); },
    emit(event, data) { (listeners.get(event) || []).forEach(fn => { try { fn(data); } catch (error) { console.error(`[hyadecalc] ${event}`, error); } }); }
  };
  const listeners = new Map();

  // ---------------------------------------------------------------- translations
  // hyadeOS's own i18n (its global is named differently on some channels), plus HyadeCalc's own
  // dictionaries in strings.js, so the app speaks the user's language without a system update.
  const system = window.hyadeOSI18n || window.hyadeOSSI18n || window.mariowOSI18n || null;
  const fill = (text, params) => params ? String(text).replace(/\{(\w+)\}/g, (m, k) => k in params ? params[k] : m) : String(text);
  HC.i18n = {
    ready: (system && system.ready) || Promise.resolve(),
    get language() { return (system && system.language) || (navigator.language || "en").split("-")[0]; },
    get locale() { return system ? system.locale : undefined; },
    apply() { applyStatic(); }
  };
  HC.t = (key, fallback, params) => {
    const own = (HC.strings || {})[HC.i18n.language];
    if (own && own[key] != null) return fill(own[key], params);
    const translated = system ? system.t(key, fallback, params) : fallback;
    return fill(translated, system ? null : params);
  };
  function applyStatic() {
    document.documentElement.lang = HC.i18n.language;
    for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = HC.t(node.dataset.i18n, node.textContent);
    for (const node of document.querySelectorAll("[data-i18n-title]")) node.title = HC.t(node.dataset.i18nTitle, node.title);
    for (const node of document.querySelectorAll("[data-i18n-placeholder]")) node.placeholder = HC.t(node.dataset.i18nPlaceholder, node.placeholder);
  }

  // ---------------------------------------------------------------- storage (per viewer)
  const read = key => { try { return localStorage.getItem(key); } catch (error) { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch (error) {} };
  HC.storage = {
    get(key, fallback) { try { const raw = read(key); return raw == null ? fallback : JSON.parse(raw); } catch (error) { return fallback; } },
    set(key, value) { write(key, JSON.stringify(value)); },
    remove(key) { try { localStorage.removeItem(key); } catch (error) {} }
  };

  // ---------------------------------------------------------------- DOM
  // el("button.btn.primary", { onclick }, icon("add"), "Text")
  function el(tag, attrs, ...children) {
    const [name, ...classes] = tag.split(".");
    const node = document.createElement(name || "div");
    if (classes.length) node.className = classes.join(" ");
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value == null || value === false) continue;
      if (key === "class") node.className += (node.className ? " " : "") + value;
      else if (key === "style" && typeof value === "object") { for (const [prop, v] of Object.entries(value)) { if (prop.startsWith("--")) node.style.setProperty(prop, v); else node.style[prop] = v; } }
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
      else if (key === "text") node.textContent = value;
      else node.setAttribute(key, value === true ? "" : value);
    }
    for (const child of children.flat(Infinity)) {
      if (child == null || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }
  HC.el = el;
  HC.icon = (name, cls) => el(`span.ms${cls ? "." + cls : ""}`, { "aria-hidden": "true" }, name);
  const { icon } = HC;

  // ---------------------------------------------------------------- server calls
  HC.api = async function api(url, body) {
    const options = body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    const response = await fetch(url, options);
    let data = {};
    try { data = await response.json(); } catch (error) {}
    if (!response.ok || data.success === false) throw Object.assign(new Error(data.error || `HTTP ${response.status}`), { status: response.status });
    return data;
  };

  // ---------------------------------------------------------------- looks
  const TILES = [["#22b07d", "#128f8a"], ["#4c8dff", "#3a5bd9"], ["#ff8a4c", "#ff4c7a"], ["#b48cff", "#6a4cff"], ["#ffcf4c", "#ff8a4c"], ["#2fc6e8", "#2a7fe0"]];
  HC.tileStyle = name => {
    let hash = 0;
    for (const ch of String(name)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    const [a, b] = TILES[hash % TILES.length];
    return `background: linear-gradient(145deg, ${a}, ${b})`;
  };
  HC.relTime = ms => {
    if (!ms) return "";
    const minutes = Math.round((Date.now() - ms) / 60000);
    if (minutes < 1) return HC.t("hc.time.now", "just now");
    if (minutes < 60) return HC.t("hc.time.minutes", "{n} min ago", { n: minutes });
    const hours = Math.round(minutes / 60);
    if (hours < 24) return HC.t("hc.time.hours", "{n} h ago", { n: hours });
    const days = Math.round(hours / 24);
    if (days < 7) return HC.t("hc.time.days", "{n} d ago", { n: days });
    return new Date(ms).toLocaleDateString(HC.i18n.locale);
  };

  // ---------------------------------------------------------------- toasts
  HC.toast = (kind, text, detail, ms) => {
    const glyph = { error: "error", ok: "check_circle", warn: "warning", info: "info" }[kind] || "info";
    const node = el("div.toast." + kind, { role: "status" }, icon(glyph), el("div", {}, text, detail ? el("small", {}, detail) : null));
    document.getElementById("toasts").appendChild(node);
    const close = () => { node.classList.add("out"); setTimeout(() => node.remove(), 260); };
    node.addEventListener("click", close);
    setTimeout(close, ms || (kind === "error" ? 7000 : 3500));
    return close;
  };
  HC.fail = (error, what) => HC.toast("error", what || (error && error.message) || String(error), what ? error && error.message : null);

  // ---------------------------------------------------------------- menus
  let openMenu = null;
  function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; document.removeEventListener("mousedown", outside, true); } }
  function outside(event) { if (openMenu && !openMenu.contains(event.target)) closeMenu(); }
  // items: { icon, label, kbd, action, danger, disabled } | "-" | { section }
  HC.menu = (at, items) => {
    closeMenu();
    const menu = el("div.menu", { role: "menu" });
    const buttons = [];
    for (const item of items) {
      if (!item) continue;
      if (item === "-") { menu.append(el("div.menu-sep")); continue; }
      if (item.section) { menu.append(el("div.menu-label", {}, item.section)); continue; }
      const button = el("button.menu-item" + (item.danger ? ".danger" : ""), { role: "menuitem", disabled: item.disabled || null, onclick: () => { closeMenu(); item.action && item.action(); } },
        item.icon ? icon(item.icon) : el("span", { style: { width: "18px" } }), item.swatch ? el("i.swatch", { style: { background: item.swatch } }) : null, el("span", {}, item.label), item.kbd ? el("span.kbd", {}, item.kbd) : null, item.check ? icon("check", "menu-check") : null);
      buttons.push(button);
      menu.append(button);
    }
    document.body.append(menu);
    let x, y;
    if (at instanceof Element) { const r = at.getBoundingClientRect(); x = r.left; y = r.bottom + 4; } else { x = at.x; y = at.y; }
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + "px";
    menu.style.top = Math.max(8, y + r.height > innerHeight - 8 ? y - r.height - (at instanceof Element ? at.getBoundingClientRect().height + 8 : 0) : y) + "px";
    openMenu = menu;
    setTimeout(() => document.addEventListener("mousedown", outside, true));
    let index = -1;
    menu.tabIndex = -1;
    menu.focus();
    menu.addEventListener("keydown", event => {
      if (event.key === "Escape") { closeMenu(); event.preventDefault(); }
      else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        index = (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons.forEach((b, i) => b.classList.toggle("active", i === index));
      } else if (event.key === "Enter" && buttons[index]) { event.preventDefault(); buttons[index].click(); }
    });
    return menu;
  };
  HC.closeMenu = closeMenu;
  // a floating panel (a colour palette...) under an element; closes on an outside click or Escape
  HC.popover = (anchor, content) => {
    closeMenu();
    const pop = el("div.menu.popover", { role: "dialog" }, content);
    document.body.append(pop);
    const a = anchor.getBoundingClientRect(), r = pop.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(a.left, innerWidth - r.width - 8)) + "px";
    pop.style.top = (a.bottom + 4 + r.height > innerHeight - 8 ? Math.max(8, a.top - r.height - 4) : a.bottom + 4) + "px";
    openMenu = pop;
    setTimeout(() => document.addEventListener("mousedown", outside, true));
    pop.tabIndex = -1;
    pop.addEventListener("keydown", event => { if (event.key === "Escape") { closeMenu(); event.preventDefault(); } });
    return pop;
  };

  // ---------------------------------------------------------------- dialogs
  // Resolves with the value passed to close(); Escape and a click on the scrim close with null.
  HC.dialog = ({ title, body, buttons = [], cls = "" }) => new Promise(resolve => {
    const previous = document.activeElement;
    const scrim = el("div.scrim");
    const box = el("div.dialog" + (cls ? "." + cls : ""), { role: "dialog", "aria-modal": "true" });
    let done = false;
    const close = value => {
      if (done) return;
      done = true;
      scrim.style.transition = "opacity .15s"; scrim.style.opacity = "0";
      setTimeout(() => scrim.remove(), 150);
      setTimeout(() => { try { previous && previous.focus && previous.focus(); } catch (error) {} });
      resolve(value === undefined ? null : value);
    };
    const titleId = "dlg-" + Math.random().toString(36).slice(2, 8);
    if (title) box.setAttribute("aria-labelledby", titleId);
    if (title) box.append(el("div.dialog-head", {}, el("h2", { id: titleId }, title), el("button.icon-btn", { "aria-label": HC.t("hc.common.close", "Close"), onclick: () => close(null) }, icon("close"))));
    const content = typeof body === "function" ? body(close) : body;
    if (content) box.append(content);
    if (buttons.length) box.append(el("div.dialog-foot", {}, buttons.map(b => el("button.btn" + (b.primary ? ".primary" : "") + (b.danger ? ".danger" : ""), { onclick: () => b.onClick ? b.onClick(close) : close(b.value) }, b.label))));
    scrim.append(box);
    scrim.addEventListener("mousedown", event => { if (event.target === scrim) close(null); });
    scrim.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.stopPropagation(); close(null); return; }
      if (event.key !== "Tab") return;                                           // keep the focus inside the dialog
      const items = [...box.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter(n => n.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    });
    document.body.append(scrim);
    setTimeout(() => (box.querySelector("[autofocus]") || box.querySelector("input, button.primary, button")).focus());
  });
  HC.confirm = (title, text, okLabel, danger) => HC.dialog({
    title,
    body: el("div.dialog-body", {}, el("p.dialog-text", {}, text)),
    buttons: [{ label: HC.t("hc.common.cancel", "Cancel"), value: false }, { label: okLabel, value: true, primary: !danger, danger }]
  }).then(Boolean);

  // ---------------------------------------------------------------- recent documents
  HC.recent = {
    list: () => (HC.storage.get("hyadecalc.recent", []) || []).filter(item => item && typeof item.name === "string"),
    touch(name) {
      const list = HC.recent.list().filter(item => item.name !== name);
      list.unshift({ name, openedAt: Date.now() });
      HC.storage.set("hyadecalc.recent", list.slice(0, 20));
    },
    remove(name) { HC.storage.set("hyadecalc.recent", HC.recent.list().filter(item => item.name !== name)); },
    rename(from, to) { HC.storage.set("hyadecalc.recent", HC.recent.list().map(item => item.name === from ? { ...item, name: to } : item)); }
  };
})();

// HyadeCalc's start: splash while hyadeOS is asked what it can do, then the welcome screen.
(function () {
  "use strict";
  const HC = window.HyadeCalc;
  const { t } = HC;
  const SPLASH_MIN = 1600; // a launch picture stays up long enough to be seen
  const SCREENS = ["splash", "unsupported", "home", "sheet"];

  function showScreen(name) {
    HC.screen = name;
    for (const id of SCREENS) {
      const node = document.getElementById(id);
      node.classList.toggle("shown", id === name);
      node.setAttribute("aria-hidden", String(id !== name));
    }
    if (name === "home") HC.Home.show();
    window.HyadeCalcWindow.set(name === "sheet" ? "sheet" : name === "splash" ? "splash" : "welcome");
  }
  HC.showScreen = showScreen;

  // What this hyadeOS offers: a session on the system's origin (files).
  async function probe() {
    try { await HC.api("/api/users/me"); HC.caps.shellOrigin = true; }
    catch (error) { HC.caps.shellOrigin = false; }
    return HC.caps;
  }

  // A document in memory. source = { dir, file, type } when it is an .xlsx/.csv edited directly, else null (our own file).
  HC.openDocument = (name, workbook, source) => {
    HC.workbook = { name, data: workbook, source: source || null, model: window.HyadeCalcModel.Workbook.fromJSON(workbook, window.HyadeCalcEngine && window.HyadeCalcEngine.Engine) };
    if (!source) HC.recent.touch(name);
    document.title = `${source ? source.file : name} · HyadeCalc`;
    document.getElementById("sheet-name").textContent = source ? source.file : name;
    showScreen("sheet");
    HC.emit("workbook", HC.workbook);
  };
  HC.openWorkbook = async name => {
    let workbook;
    try { workbook = await HC.Files.read(name); }
    catch (error) { HC.recent.remove(name); HC.fail(error, t("hc.open.failed", "Couldn't open {name}", { name })); return; }
    HC.openDocument(name, workbook, null);
  };
  HC.closeWorkbook = async () => {
    if (HC.Sheet) await HC.Sheet.flush();
    HC.workbook = null; document.title = "HyadeCalc"; showScreen("home");
  };

  async function boot() {
    const started = Date.now();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { const art = document.querySelector(".splash-art"); if (art && art.pauseAnimations) art.pauseAnimations(); }
    await HC.i18n.ready;
    HC.i18n.apply();
    document.getElementById("splash-status").textContent = t("hc.splash.checking", "Checking hyadeOS…");
    const caps = await probe();
    await new Promise(resolve => setTimeout(resolve, Math.max(0, SPLASH_MIN - (Date.now() - started))));
    if (!caps.shellOrigin) return showScreen("unsupported");
    showScreen("home");
  }

  document.getElementById("sheet-back").addEventListener("click", HC.closeWorkbook);
  boot().catch(error => { console.error(error); document.getElementById("unsupported-text").textContent = error.message; showScreen("unsupported"); });
})();

// Documents on disk: ~/HyadeCalc, through hyadeOS's file API (same origin as the desktop).
// A document is "<name>.hyadecalc.json". Later steps add .xlsx and .csv next to it.
(function () {
  "use strict";
  const HC = window.HyadeCalc;
  const HOME = "/home/HyadeCalc";
  const EXT = ".hyadecalc.json";
  const q = encodeURIComponent;
  const previews = new Map();

  const validName = name => typeof name === "string" && /^[^/\\\0<>:"|?*\x00-\x1f]+$/.test(name) && name.trim() === name &&
    name !== "." && name !== ".." && !name.startsWith(".") && name.length <= 80;
  const fileOf = name => name + EXT;
  const nameOf = file => file.slice(0, -EXT.length);

  const list = virtualPath => HC.api(`/api/system/files?path=${q(virtualPath)}`).then(data => data.contents || []);

  async function ensureHome() {
    try { await list(HOME); return; } catch (error) { if (error.status !== 404) throw error; }
    await HC.api("/api/system/files/create-folder", { path: "/home", name: "HyadeCalc" });
  }

  // A new, empty workbook (see the file format in the README).
  const blank = () => ({ format: "hyadecalc", version: 1, sheets: [{ name: "Sheet1", cells: {} }] });

  HC.Files = {
    HOME, EXT, validName, blank,
    // [{ name, file, modified }], newest first
    async documents() {
      await ensureHome();
      return (await list(HOME))
        .filter(entry => entry.type === "file" && entry.name.toLowerCase().endsWith(EXT))
        .map(entry => ({ name: nameOf(entry.name), file: entry.name, modified: entry.mtime || 0 }))
        .sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name));
    },
    async create(name, content) {
      await ensureHome();
      await HC.api("/api/system/files/content", { path: HOME, name: fileOf(name), content: JSON.stringify(content || blank()), createOnly: true });
    },
    async read(name) {
      const data = await HC.api(`/api/system/files/content?path=${q(HOME)}&name=${q(fileOf(name))}`);
      return JSON.parse(data.content);
    },
    // The first cells of the first sheet, for the welcome screen's thumbnails. Cached by mtime.
    async preview(doc) {
      const hit = previews.get(doc.name);
      if (hit && hit.modified === doc.modified) return hit.cells;
      let cells = {};
      try { const book = await HC.Files.read(doc.name); cells = (book.sheets && book.sheets[0] && book.sheets[0].cells) || {}; } catch (error) {}
      previews.set(doc.name, { modified: doc.modified, cells });
      return cells;
    },
    write: (name, workbook) => HC.api("/api/system/files/content", { path: HOME, name: fileOf(name), content: JSON.stringify(workbook) }),
    rename: (from, to) => HC.api("/api/system/files/rename", { path: HOME, oldName: fileOf(from), newName: fileOf(to) }),
    trash: name => HC.api("/api/system/files/trash", { path: HOME, name: fileOf(name) })
  };
  HC.validDocName = name => {
    if (!name || !name.trim()) return HC.t("hc.new.name-empty", "Give the workbook a name.");
    if (!validName(name)) return HC.t("hc.new.name-bad", "Use letters, numbers, spaces, - and _ (no / \\ : * ? \" < > |, not starting with a dot).");
    return null;
  };
})();

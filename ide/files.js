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

  // What a file is, from its name: "native" (.hyadecalc.json), "xlsx", "csv" or null (not ours)
  const typeOf = file => { const n = file.toLowerCase(); return n.endsWith(EXT) ? "native" : /\.(xlsx|xlsm)$/.test(n) ? "xlsx" : /\.(csv|tsv)$/.test(n) ? "csv" : null; };
  const baseOf = file => typeOf(file) === "native" ? file.slice(0, -EXT.length) : file.replace(/\.[^.]+$/, "");
  const entryOf = (dir, entry) => { const type = typeOf(entry.name); return type && { name: baseOf(entry.name), file: entry.name, dir, type, modified: entry.mtime || 0, bytes: entry.bytes || 0 }; };
  const byNewest = (a, b) => b.modified - a.modified || a.name.localeCompare(b.name);

  HC.Files = {
    HOME, EXT, validName, blank, typeOf, baseOf,
    // [{ name, file, dir, type, modified }], newest first: our workbooks and the .xlsx/.csv files next to them
    async documents() {
      await ensureHome();
      return (await list(HOME)).filter(entry => entry.type === "file").map(entry => entryOf(HOME, entry)).filter(Boolean).sort(byNewest);
    },
    // A folder for the file browser: { folders: [name], files: [entry] }
    async folder(dir) {
      const items = await list(dir);
      return { folders: items.filter(e => e.type === "folder" || e.type === "directory").map(e => e.name).filter(n => !n.startsWith(".")).sort((a, b) => a.localeCompare(b)),
        files: items.filter(e => e.type === "file").map(e => entryOf(dir, e)).filter(Boolean).sort(byNewest) };
    },
    async readBytes(dir, file) {
      const response = await fetch(`/api/system/files/raw?path=${q(dir)}&name=${q(file)}`, { cache: "no-store" });
      if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
      return new Uint8Array(await response.arrayBuffer());
    },
    // conflict: "replace" | "fail". Resolves with the name the file was stored under.
    async writeBytes(dir, file, bytes, conflict) {
      const response = await fetch(`/api/system/files/upload-raw?path=${q(dir)}&name=${q(file)}&conflict=${conflict || "replace"}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: bytes });
      let data = {}; try { data = await response.json(); } catch (error) {}
      if (!response.ok || data.success === false) throw Object.assign(new Error(data.error || `HTTP ${response.status}`), { status: response.status });
      return data.name || file;
    },
    async exists(dir, file) { try { return (await list(dir)).some(e => e.name === file); } catch (error) { return false; } },
    // "Budget" -> "Budget (2)" when the name is taken among the native workbooks
    async freeName(base) {
      await ensureHome(); const taken = new Set((await list(HOME)).map(e => e.name.toLowerCase()));
      let name = base, n = 2; while (taken.has((name + EXT).toLowerCase())) name = `${base} (${n++})`; return name;
    },
    trashFile: (dir, file) => HC.api("/api/system/files/trash", { path: dir, name: file }),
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
      if (doc.type && doc.type !== "native") return {};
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

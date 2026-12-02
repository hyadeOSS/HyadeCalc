// A tiny stand-in for hyadeOS, only for developing HyadeCalc outside the desktop:
//   node dev/server.js [port] [path to a hyadeOS checkout, for /desktop/assets]
// It serves this folder, hyadeOS's shared assets, and an in-memory copy of the file API.
const http = require("http");
const fs = require("fs");
const path = require("path");
const url = require("url");
const PORT = Number(process.argv[2]) || 4173;
const OS = process.argv[3] || process.env.HYADEOS_DIR || path.join(__dirname, "../../hyadeoss/stable");
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf" };
// virtual disk: dir -> Map(name -> { content, mtime })
const disk = new Map();
const dir = p => { if (!disk.has(p)) return null; return disk.get(p); };
disk.set("/home", new Map());
const seed = (name, mtime, sheets) => { disk.get("/home/HyadeCalc") || disk.set("/home/HyadeCalc", new Map()); disk.get("/home/HyadeCalc").set(name, { content: JSON.stringify({ format: "hyadecalc", version: 1, sheets: sheets || [{ name: "Sheet1", cells: {} }] }), mtime }); };
const rows = (...r) => { const o = {}; r.forEach((row, i) => row.forEach((v, j) => { if (v === "") return; o[String.fromCharCode(65 + j) + (i + 1)] = v && typeof v === "object" ? v : { v }; })); return o; };
const F = (f, v) => ({ f, v });
const sheetOf = cells => [{ name: "Sheet1", cells }];
const fx = n => fs.readFileSync(path.join(ROOT, "test/fixtures", n));
const put = (d, name, bytes, mtime) => disk.get(d).set(name, { content: "", bytes, mtime });
const seedAll = () => { disk.set("/home/HyadeCalc", new Map()); disk.set("/home/Documents", new Map());
if (process.env.SEED_FILES === "1") { put("/home/HyadeCalc", "Sales (from Excel).xlsx", fx("basic.xlsx"), Date.now() - 7200e3); put("/home/HyadeCalc", "People.csv", Buffer.from("Name;Age;City\nAda;36;Torino\nBruno;41;Roma\n"), Date.now() - 86400e3 * 4); put("/home/Documents", "Report.xlsx", fx("styles.xlsx"), Date.now() - 86400e3); put("/home/Documents", "Layout test.xlsx", fx("layout.xlsx"), Date.now() - 86400e3 * 3); }
if (process.env.SEED !== "0") { seed("Budget 2026.hyadecalc.json", Date.now() - 3600e3, sheetOf(rows(["Item", "Q1", "Q2", "Q3", "Total"], ["Bread", 120, 135, 150, F("SUM(B2:D2)", 405)], ["Milk", 80, 95, 90, F("SUM(B3:D3)", 265)], ["Rent", 900, 900, 900, F("SUM(B4:D4)", 2700)], ["Power", 140, 120, 110, F("SUM(B5:D5)", 370)])));
  seed("Class grades.hyadecalc.json", Date.now() - 86400e3 * 2, sheetOf(rows(["Student", "Math", "Art", "Avg"], ["Ada", 9, 8, 8.5], ["Bruno", 7, 9, 8], ["Chiara", 10, 10, 10])));
  seed("Inventory.hyadecalc.json", Date.now() - 86400e3 * 9); }
};
seedAll();
const json = (res, code, body) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
const body = req => new Promise(resolve => { let s = ""; req.on("data", c => s += c); req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch (e) { resolve({}); } }); });
http.createServer(async (req, res) => {
  const u = url.parse(req.url, true), p = decodeURIComponent(u.pathname);
  if (p === "/desktop/assets/i18n-data.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); const lang = process.env.HC_LANG || "en"; return res.end("window.__hyadeOSSI18nData = " + JSON.stringify({ preference: lang, language: lang, languages: { en: "English", it: "Italiano" }, dictionary: {} }) + ";"); }
  if (p === "/__reset") { seedAll(); res.writeHead(200); return res.end("ok"); }
  if (p === "/get-settings") return json(res, 200, { theme: "auto" });
  if (p === "/favicon.ico") { res.writeHead(204); return res.end(); }
  if (p === "/api/users/me") return json(res, 200, { success: true, user: { name: "dev", admin: true } });
  if (p === "/api/system/files" && req.method === "GET") {
    const d = dir(u.query.path); if (!d) return json(res, 404, { success: false, error: "Directory not found" });
    const size = f => f.bytes ? f.bytes.length : Buffer.byteLength(f.content), base = u.query.path.replace(/\/$/, "") + "/";
    const folders = [...disk.keys()].filter(k => k.startsWith(base) && !k.slice(base.length).includes("/")).map(k => ({ name: k.slice(base.length), type: "folder", mtime: 0 }));
    return json(res, 200, { success: true, contents: [...folders, ...[...d].map(([name, f]) => ({ name, type: "file", ext: path.extname(name), size: size(f) + " B", bytes: size(f), mtime: f.mtime }))] });
  }
  if (p === "/api/system/files/content" && req.method === "GET") {
    const f = (dir(u.query.path) || new Map()).get(u.query.name); return f ? json(res, 200, { success: true, content: f.content }) : json(res, 404, { success: false, error: "File not found" });
  }
  if (p === "/api/system/files/raw" && req.method === "GET") {
    const f = (dir(u.query.path) || new Map()).get(u.query.name); if (!f) return json(res, 404, { success: false, error: "File not found" });
    const bytes = f.bytes || Buffer.from(f.content); res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": bytes.length }); return res.end(bytes);
  }
  if (p === "/api/system/files/upload-raw" && req.method === "POST") {
    const chunks = []; for await (const c of req) chunks.push(c);
    const d = dir(u.query.path); if (!d) return json(res, 404, { success: false, error: "Directory not found" });
    let name = u.query.name; if (d.has(name) && u.query.conflict !== "replace") return json(res, 409, { success: false, error: "A file with this name already exists" });
    d.set(name, { content: "", bytes: Buffer.concat(chunks), mtime: Date.now() }); return json(res, 200, { success: true, name });
  }
  if (p.startsWith("/api/system/files") && req.method === "POST") {
    const b = await body(req);
    if (p.endsWith("/create-folder")) { disk.set(b.path + "/" + b.name, new Map()); return json(res, 200, { success: true }); }
    const d = dir(b.path); if (!d) return json(res, 404, { success: false, error: "Directory not found" });
    if (p.endsWith("/content")) { if (b.createOnly && d.has(b.name)) return json(res, 409, { success: false, error: "A file with this name already exists" }); d.set(b.name, { content: b.content, mtime: Date.now() }); return json(res, 200, { success: true }); }
    if (p.endsWith("/rename")) { const f = d.get(b.oldName); if (!f) return json(res, 404, { success: false, error: "File not found" }); d.delete(b.oldName); d.set(b.newName, f); return json(res, 200, { success: true }); }
    if (p.endsWith("/trash")) { d.delete(b.name); return json(res, 200, { success: true }); }
    return json(res, 404, { success: false });
  }
  let file = p.startsWith("/desktop/") ? path.join(OS, p) : path.join(ROOT, p === "/" ? "index.html" : p);
  if (!file.startsWith(p.startsWith("/desktop/") ? OS : ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end("not found"); } res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(data); });
}).listen(PORT, "127.0.0.1", () => console.log(`HyadeCalc dev server on http://127.0.0.1:${PORT}`));

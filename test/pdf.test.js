// node test/pdf.test.js — PDF structure, checked by Node and by poppler's pdfinfo
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const P = require("../engine/pdf.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 4).join("\n      ")); } };
// a real 8x8 JPEG made by python's PIL is not guaranteed here; use a tiny valid baseline JPEG
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64");
const page = (w, h) => ({ width: w, height: h, jpeg: new Uint8Array(JPEG), pxWidth: 1, pxHeight: 1 });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hcpdf-"));
const info = bytes => { const f = path.join(tmp, "t" + Math.random().toString(36).slice(2) + ".pdf"); fs.writeFileSync(f, bytes); try { return cp.execFileSync("pdfinfo", [f], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { return "ERR " + (e.stderr || e.message); } };

test("header, trailer and xref offsets point at the objects", () => {
  const b = Buffer.from(P.build([page(595, 842), page(842, 595)], { title: "Test" })), text = b.toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4") && text.trimEnd().endsWith("%%EOF"));
  const at = Number(/startxref\n(\d+)/.exec(text)[1]); assert.strictEqual(text.slice(at, at + 4), "xref");
  const rows = text.slice(at).split("\n").slice(3).filter(l => /^\d{10} 00000 n/.test(l));
  assert.strictEqual(rows.length, 9); rows.forEach((r, i) => assert.ok(text.slice(Number(r.slice(0, 10))).startsWith(`${i + 1} 0 obj`), "object " + (i + 1)));
});
test("pdfinfo reads 1 page, A4", () => { const o = info(P.build([page(595.276, 841.89)], { title: "Budget é ☕" })); assert.ok(/Pages:\s+1/.test(o) && /A4/.test(o) && /Budget/.test(o), o); });
test("pdfinfo reads 12 pages and mixed sizes", () => { const pages = Array.from({ length: 12 }, (_, i) => i % 2 ? page(842, 595) : page(595, 842)); const o = info(P.build(pages)); assert.ok(/Pages:\s+12/.test(o), o); });
test("no pages is an error", () => assert.throws(() => P.build([])));
console.log(`\npdf: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

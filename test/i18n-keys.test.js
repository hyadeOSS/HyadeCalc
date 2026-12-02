// node test/i18n-keys.test.js — every hc.* text used in the code has an Italian translation, and none is written twice
const fs = require("fs"), path = require("path"), vm = require("vm");
const dir = path.join(__dirname, "../ide"), used = new Map();
for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".js") && f !== "strings.js")) {
  const src = fs.readFileSync(path.join(dir, f), "utf8");
  for (const m of src.matchAll(/\bt\(\s*"(hc\.[A-Za-z0-9.\-_]+)"/g)) if (!used.has(m[1]) && !m[1].endsWith(".")) used.set(m[1], f);
}
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
for (const m of html.matchAll(/data-i18n(?:-title)?="(hc\.[A-Za-z0-9.\-_]+)"/g)) if (!used.has(m[1])) used.set(m[1], "index.html");
const text = fs.readFileSync(path.join(dir, "strings.js"), "utf8"), sandbox = { window: {} }; vm.runInNewContext(text, sandbox);
const it = sandbox.window.HyadeCalc.strings.it || {};
const keys = [...text.matchAll(/^\s*(?:.*?,\s*)?"(hc\.[A-Za-z0-9.\-_]+)":/gm)].map(m => m[1]);
const allKeys = [...text.matchAll(/"(hc\.[A-Za-z0-9.\-_]+)":/g)].map(m => m[1]);
let bad = 0;
const missing = [...used].filter(([k]) => !(k in it)); for (const [k, f] of missing) { bad++; console.log(`MISSING  ${k}  (${f})`); }
const seen = new Set(); for (const k of allKeys) { if (seen.has(k)) { bad++; console.log(`DUPLICATE  ${k}`); } seen.add(k); }
const unused = Object.keys(it).filter(k => !used.has(k) && !/^hc\.time\./.test(k)); console.log(`${used.size} texts used, ${Object.keys(it).length} Italian entries, ${unused.length} not found as t("...") calls`);
void keys; console.log(bad ? `\n${bad} problems` : "\ni18n: all passed"); process.exit(bad ? 1 : 0);

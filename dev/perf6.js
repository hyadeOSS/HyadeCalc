// node --expose-gc dev/perf6.js — open and write a 100,000 x 10 workbook
const path = require("path");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
const JSZip = require(path.join(process.env.HYADEOS_DIR || path.join(__dirname, "../../hyadeoss/stable"), "desktop/assets/vendor/jszip.min.js")); globalThis.JSZip = JSZip;
const R = require("../ide/xlsx-read.js"), W = require("../ide/xlsx-write.js");
const mb = () => (process.memoryUsage().rss / 1048576).toFixed(0) + " MB";
(async () => {
  const cells = {};
  for (let r = 0; r < 100000; r++) for (let c = 0; c < 10; c++) cells[M.formatRef(r, c)] = c === 9 ? { f: `SUM(B${r + 1}:D${r + 1})`, v: 0 } : c % 3 === 0 ? { v: "item " + (r % 500) } : { v: r * (c + 1) };
  const doc = { sheets: [{ name: "Big", cells }] };
  console.log("built 1,000,000 cells, RSS", mb());
  let t = Date.now(); const { bytes } = await W.write(doc, { JSZip }); console.log(`write: ${Date.now() - t} ms, ${(bytes.length / 1048576).toFixed(1)} MB, RSS ${mb()}`);
  t = Date.now(); const out = await R.read(bytes, { locale: "en" }); console.log(`read:  ${Date.now() - t} ms, ${out.report.cells} cells, RSS ${mb()}`);
  t = Date.now(); const wb = M.Workbook.fromJSON(out.doc, E.Engine); console.log(`load into the model (with formula engine): ${Date.now() - t} ms, RSS ${mb()}`);
})();

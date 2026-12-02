// Structured references (Table1[Column], Table1[[#This Row],[Column]], [@Column]...): turned into ordinary ranges before a formula is compiled.
//   tables: [{ name, sheet: "Sheet1", sheetIndex, range:{r1,c1,r2,c2}, header: true, total: false, columns: ["A", "B"] }]
//   own: { sheetIndex, sheetName, row, col }
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const colName = i => { let n = i + 1, s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const unq = s => s.replace(/'([\[\]#'@])/g, "$1");
  const quoteSheet = n => /^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";

  // split the inside of Table1[ ... ] into its items: "[#Headers]", "[Col]", "@Col", "[Col1]:[Col2]"
  function items(inner) {
    const out = []; let depth = 0, cur = "";
    for (let k = 0; k < inner.length; k++) {
      const ch = inner[k];
      if (ch === "'") { cur += ch + (inner[k + 1] || ""); k++; continue; }
      if (ch === "[") depth++; if (ch === "]") depth--;
      if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
    }
    if (cur.trim() !== "" || out.length === 0) out.push(cur.trim());
    return out;
  }
  const strip = s => { s = s.trim(); return s.startsWith("[") && s.endsWith("]") ? unq(s.slice(1, -1)) : unq(s); };

  // the range a structured reference stands for, as text, or null when it can't be resolved
  function resolve(table, inner, own) {
    const parts = items(inner), specs = new Set(); let cols = null;
    const colIndex = name => table.columns.findIndex(c => String(c).toLowerCase() === name.trim().toLowerCase());
    for (let part of parts) {
      if (part === "") continue;
      if (part.startsWith("@")) { specs.add("this"); part = part.slice(1); if (part === "") continue; }
      if (/^\[?#/.test(part)) { const key = strip(part).replace(/^#/, "").toLowerCase(); if (!["headers", "data", "totals", "all", "this row"].includes(key)) return null; specs.add(key === "this row" ? "this" : key); continue; }
      const range = /^(\[[^\]]*\]|[^\]:\[]*)\s*:\s*(\[[^\]]*\]|[^\]:\[]*)$/.exec(part);
      if (range && /^\[/.test(part)) { const a = colIndex(strip(range[1])), b = colIndex(strip(range[2])); if (a < 0 || b < 0) return null; cols = [Math.min(a, b), Math.max(a, b)]; continue; }
      const k = colIndex(strip(part)); if (k < 0) return null; cols = [k, k];
    }
    if (!specs.size) specs.add("data");
    const r = table.range, hasH = table.header !== false, hasT = !!table.total, dataA = r.r1 + (hasH ? 1 : 0), dataB = r.r2 - (hasT ? 1 : 0);
    let top, bottom;
    if (specs.has("this")) { if (!own || own.sheetIndex !== table.sheetIndex || own.row < dataA || own.row > dataB) return null; top = bottom = own.row; }
    else if (specs.has("all")) { top = r.r1; bottom = r.r2; }
    else {
      const wantH = specs.has("headers"), wantD = specs.has("data"), wantT = specs.has("totals");
      if ((wantH && !hasH) || (wantT && !hasT) || (wantH && wantT && !wantD)) return null;
      top = wantH ? r.r1 : wantD ? dataA : r.r2; bottom = wantT ? r.r2 : wantD ? dataB : r.r1;
    }
    const c1 = r.c1 + (cols ? cols[0] : 0), c2 = r.c1 + (cols ? cols[1] : r.c2 - r.c1);
    const prefix = own && own.sheetIndex === table.sheetIndex ? "" : quoteSheet(table.sheet) + "!";
    const a = "$" + colName(c1) + "$" + (top + 1), b = "$" + colName(c2) + "$" + (bottom + 1);
    return prefix + (a === b ? a : a + ":" + b);
  }
  const tableAt = (tables, own) => tables.find(t => t.sheetIndex === own.sheetIndex && own.row >= t.range.r1 && own.row <= t.range.r2 && own.col >= t.range.c1 && own.col <= t.range.c2) || null;

  // replace the structured references of a formula; unknown tables or columns become #REF!
  function expand(text, tables, own) {
    tables = tables || [];
    if (!text.includes("[") && !tables.some(t => text.toLowerCase().includes(t.name.toLowerCase()))) return text;
    let toks; try { toks = E.lex(text); } catch (e) { return text; }
    let out = "", pos = 0;
    for (const t of toks) {
      if (t.type === "end") break;
      out += text.slice(pos, t.pos); let piece = text.slice(t.pos, t.end);
      if (t.type === "structref") {
        const i = piece.indexOf("["), name = piece.slice(0, i), inner = piece.slice(i + 1, -1);
        const table = name ? tables.find(x => x.name.toLowerCase() === name.toLowerCase()) : tableAt(tables, own || {});
        piece = (table && resolve(table, inner, own)) || "#REF!";
      } else if (t.type === "name") {
        const table = tables.find(x => x.name.toLowerCase() === piece.toLowerCase());
        if (table) piece = resolve(table, "", own) || "#REF!";
      }
      out += piece; pos = t.end;
    }
    return out + text.slice(pos);
  }
  // [@Column] -> Table1[[#This Row],[Column]] (the form files use)
  function canonical(text, tables, own) {
    if (!text.includes("[")) return text;
    let toks; try { toks = E.lex(text); } catch (e) { return text; }
    let out = "", pos = 0;
    for (const t of toks) {
      if (t.type === "end") break;
      out += text.slice(pos, t.pos); let piece = text.slice(t.pos, t.end);
      if (t.type === "structref") {
        const i = piece.indexOf("["), name = piece.slice(0, i), inner = piece.slice(i + 1, -1);
        const table = name ? tables.find(x => x.name.toLowerCase() === name.toLowerCase()) : tableAt(tables, own || {});
        if (table && /^@/.test(inner.trim())) { const col = inner.trim().slice(1); piece = table.name + "[[#This Row]," + (col.startsWith("[") ? col : "[" + col + "]") + "]"; }
      }
      out += piece; pos = t.end;
    }
    return out + text.slice(pos);
  }
  Object.assign(E, { expandTables: expand, canonicalTables: canonical, resolveTableRef: resolve });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

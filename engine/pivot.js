// Pivot tables: group the rows of a block of data and summarise them. Pure.
//   compute(table, spec) -> { cells: [[{ v, kind }]], rows, cols, headerRows, labelCols }
//   table: rows of values, the first row holds the field names.
//   spec: { rows: [columnIndex...], cols: [columnIndex] (0 or 1), values: [{ c, agg }], totals: { rows: true, cols: true } }
//   agg: "sum" | "count" | "counta" | "average" | "min" | "max" | "product" | "distinct"
//   kinds of cell: "head" (field names, group labels), "value", "total"
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); globalThis.HyadeCalcPivot = module.exports; }
  else root.HyadeCalcPivot = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const AGGS = ["sum", "count", "counta", "average", "min", "max", "product", "distinct"];
  const isNum = v => typeof v === "number" && Number.isFinite(v);
  const isErr = v => v && typeof v === "object" && typeof v.err === "string";
  const blank = v => v === null || v === undefined || v === "";
  // a group key keeps numbers apart from text that looks the same
  const keyOf = v => blank(v) ? "\u0000blank" : typeof v === "number" ? "n" + v : typeof v === "boolean" ? "b" + v : isErr(v) ? "e" + v.err : "s" + String(v).toLowerCase();
  const label = v => blank(v) ? "(blank)" : isErr(v) ? v.err : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : v;
  const rank = v => blank(v) ? 4 : isNum(v) ? 0 : typeof v === "string" ? 1 : typeof v === "boolean" ? 2 : 3;
  function cmp(a, b) {
    const ra = rank(a), rb = rank(b); if (ra !== rb) return ra - rb;
    if (ra === 0) return a - b; if (ra === 1) { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
    if (ra === 2) return (a ? 1 : 0) - (b ? 1 : 0); return 0;
  }
  const AGG_NAMES = { sum: "Sum", count: "Count", counta: "Count", average: "Average", min: "Min", max: "Max", product: "Product", distinct: "Distinct count" };

  // one summary over the values collected for a cell of the pivot
  function summarize(agg, vals) {
    const nums = vals.filter(isNum);
    switch (agg) {
      case "sum": return nums.length ? nums.reduce((a, b) => a + b, 0) : 0;
      case "count": return nums.length;
      case "counta": return vals.filter(v => !blank(v)).length;
      case "average": return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
      case "min": return nums.length ? Math.min(...nums) : null;
      case "max": return nums.length ? Math.max(...nums) : null;
      case "product": return nums.length ? nums.reduce((a, b) => a * b, 1) : null;
      case "distinct": return new Set(vals.filter(v => !blank(v)).map(keyOf)).size;
    }
    return null;
  }

  function compute(table, spec, names) {
    const header = (table[0] || []).map(v => blank(v) ? "" : String(v)), body = table.slice(1);
    const rf = spec.rows || [], cf = (spec.cols || []).slice(0, 1), vf = spec.values || [];
    const totals = { rows: !spec.totals || spec.totals.rows !== false, cols: !spec.totals || spec.totals.cols !== false };
    if (!vf.length) return { cells: [], rows: 0, cols: 0, headerRows: 0, labelCols: 0, empty: true };
    const valueName = v => (v.name || (names && names[v.agg] ? names[v.agg] : AGG_NAMES[v.agg]) + " " + (names && names.of ? names.of : "of") + " " + (header[v.c] || "")).trim();
    // groups: each row of data goes into a (row key, column key) bucket, one list of values per value field
    const rowKeys = new Map(), colKeys = new Map(), buckets = new Map();
    const tuple = (r, fields) => fields.map(c => r[c]);
    for (const r of body) {
      const rk = tuple(r, rf).map(keyOf).join("\u0001"), ck = cf.length ? keyOf(r[cf[0]]) : "";
      if (!rowKeys.has(rk)) rowKeys.set(rk, tuple(r, rf)); if (cf.length && !colKeys.has(ck)) colKeys.set(ck, r[cf[0]]);
      const id = rk + "\u0002" + ck; let b = buckets.get(id); if (!b) { b = vf.map(() => []); buckets.set(id, b); }
      vf.forEach((v, i) => b[i].push(r[v.c]));
    }
    const rowList = [...rowKeys.entries()].sort((a, b) => { for (let i = 0; i < rf.length; i++) { const d = cmp(a[1][i], b[1][i]); if (d) return d; } return 0; });
    const colList = [...colKeys.entries()].sort((a, b) => cmp(a[1], b[1]));
    const colsOf = cf.length ? colList : [["", null]];
    // values of one cell, or of a whole row / column / everything, merged before summarising
    const gather = (rks, cks, i) => { const out = []; for (const rk of rks) for (const ck of cks) { const b = buckets.get(rk + "\u0002" + ck); if (b) out.push(...b[i]); } return out; };
    const allRK = rowList.map(x => x[0]), allCK = colsOf.map(x => x[0]);
    const cell = (v, kind) => ({ v, kind });
    const cells = [];
    const hdrRows = cf.length ? (vf.length > 1 ? 2 : 1) : 1;
    const labelCols = Math.max(1, rf.length);
    // header rows
    const fieldNames = () => { const r = []; for (let k = 0; k < labelCols; k++) r.push(cell(rf.length ? header[rf[k]] : "", "head")); return r; };
    const grand = (names && names.grand) || "Grand Total";
    if (cf.length) {
      const row0 = hdrRows === 2 ? Array.from({ length: labelCols }, () => cell("", "head")) : fieldNames(), row1 = hdrRows === 2 ? fieldNames() : null;
      for (const [, cv] of colList) for (let i = 0; i < vf.length; i++) { row0.push(cell(i === 0 ? label(cv) : "", "head")); if (row1) row1.push(cell(valueName(vf[i]), "head")); }
      if (totals.cols) for (let i = 0; i < vf.length; i++) { row0.push(cell(i === 0 ? grand : "", "head")); if (row1) row1.push(cell(valueName(vf[i]), "head")); }
      cells.push(row0); if (row1) cells.push(row1);
    } else cells.push(fieldNames().concat(vf.map(v => cell(valueName(v), "head"))));
    // body
    let prev = [];
    for (const [rk, tupleVals] of rowList) {
      const row = [];
      for (let k = 0; k < labelCols; k++) {
        if (!rf.length) { row.push(cell(totals.rows ? ((names && names.grand) || "Grand Total") : "", "head")); continue; }
        const same = prev.length && tupleVals.slice(0, k + 1).every((v, j) => keyOf(v) === keyOf(prev[j]));
        row.push(cell(same ? "" : label(tupleVals[k]), "head"));
      }
      prev = tupleVals;
      for (const [ck] of colsOf) for (let i = 0; i < vf.length; i++) { const vals = gather([rk], [ck], i); row.push(cell(vals.length ? summarize(vf[i].agg, vals) : null, "value")); }
      if (cf.length && totals.cols) for (let i = 0; i < vf.length; i++) row.push(cell(summarize(vf[i].agg, gather([rk], allCK, i)), "total"));
      cells.push(row);
    }
    if (rf.length && totals.rows) {
      const row = []; for (let k = 0; k < labelCols; k++) row.push(cell(k === 0 ? ((names && names.grand) || "Grand Total") : "", "total"));
      for (const [ck] of colsOf) for (let i = 0; i < vf.length; i++) row.push(cell(summarize(vf[i].agg, gather(allRK, [ck], i)), "total"));
      if (cf.length && totals.cols) for (let i = 0; i < vf.length; i++) row.push(cell(summarize(vf[i].agg, gather(allRK, allCK, i)), "total"));
      cells.push(row);
    }
    return { cells, rows: cells.length, cols: Math.max(...cells.map(r => r.length)), headerRows: hdrRows, labelCols };
  }

  // ---------------------------------------------------------------- a stored pivot definition
  function clean(p, maxRows, maxCols) {
    if (!p || typeof p !== "object") return null;
    const rg = p.source; if (!rg || ![rg.r1, rg.c1, rg.r2, rg.c2].every(Number.isInteger) || rg.r1 < 0 || rg.c1 < 0 || rg.r2 <= rg.r1 || rg.c2 < rg.c1 || rg.r2 >= maxRows || rg.c2 >= maxCols) return null;
    const width = rg.c2 - rg.c1 + 1, idx = c => Number.isInteger(c) && c >= 0 && c < width;
    const out = { id: String(p.id || ""), name: String(p.name || "PivotTable").slice(0, 60), source: { r1: rg.r1, c1: rg.c1, r2: rg.r2, c2: rg.c2 }, rows: (p.rows || []).filter(idx).slice(0, 4), cols: (p.cols || []).filter(idx).slice(0, 1), values: [], totals: { rows: !p.totals || p.totals.rows !== false, cols: !p.totals || p.totals.cols !== false } };
    if (typeof rg.sheet === "string" && rg.sheet) out.source.sheet = rg.sheet;
    for (const v of p.values || []) if (v && idx(v.c) && AGGS.includes(v.agg)) out.values.push({ c: v.c, agg: v.agg });
    out.values = out.values.slice(0, 6); if (!out.values.length) return null;
    const o = p.out; if (o && [o.r1, o.c1, o.r2, o.c2].every(Number.isInteger) && o.r1 >= 0 && o.c1 >= 0 && o.r2 >= o.r1 && o.c2 >= o.c1) out.out = { r1: o.r1, c1: o.c1, r2: o.r2, c2: o.c2 };
    return out;
  }
  return { AGGS, AGG_NAMES, compute, summarize, clean, cmp };
});

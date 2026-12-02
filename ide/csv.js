// CSV and TSV: reading (streaming, so a million rows doesn't freeze the window), writing, and turning text into cells.
// Pure: no DOM. Works in a page (window.HyadeCalcCsv) and in Node tests (module.exports).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HyadeCalcCsv = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const DELIMS = [",", ";", "\t", "|"];

  // ------------------------------------------------------------------ bytes -> text
  // BOM first; otherwise UTF-8 if the bytes are valid UTF-8, else Windows-1252 (what old Excel wrote).
  function decode(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf) return { text: new TextDecoder("utf-8").decode(u.subarray(3)), encoding: "utf-8-bom" };
    if (u[0] === 0xff && u[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(u.subarray(2)), encoding: "utf-16le" };
    if (u[0] === 0xfe && u[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(u.subarray(2)), encoding: "utf-16be" };
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(u), encoding: "utf-8" }; }
    catch (e) { return { text: new TextDecoder("windows-1252").decode(u), encoding: "windows-1252" }; }
  }

  // ------------------------------------------------------------------ the delimiter
  // The candidate that gives the same number of fields on most of the first lines (outside quotes) wins.
  function detectDelimiter(sample) {
    const lines = []; let cur = [], quoted = false, field = 0, counts = {};
    for (const d of DELIMS) counts[d] = [];
    const per = {}; for (const d of DELIMS) per[d] = 0;
    for (let i = 0; i < sample.length && lines.length < 60; i++) {
      const ch = sample[i];
      if (ch === '"') { if (quoted && sample[i + 1] === '"') i++; else quoted = !quoted; }
      else if (!quoted && (ch === "\n" || ch === "\r")) { if (ch === "\r" && sample[i + 1] === "\n") i++; for (const d of DELIMS) { counts[d].push(per[d]); per[d] = 0; } lines.push(1); }
      else if (!quoted && per[ch] !== undefined) per[ch]++;
    }
    void cur; void field;
    let best = ",", bestScore = -1;
    const scores = {};
    for (const d of DELIMS) {
      const c = counts[d]; if (!c.length) continue;
      const nonZero = c.filter(n => n > 0); if (!nonZero.length) continue;
      const mode = nonZero.slice().sort((a, b) => nonZero.filter(x => x === b).length - nonZero.filter(x => x === a).length)[0];
      scores[d] = c.filter(n => n === mode).length + mode * 0.01;
      if (scores[d] > bestScore) { bestScore = scores[d]; best = d; }
    }
    // "1,5;2,5;3": the same count of commas and semicolons; commas between digits are decimal marks, so the semicolon separates
    if (best === "," && scores[";"] !== undefined && Math.abs(scores[";"] - scores[","]) < 1e-9 && /\d,\d/.test(sample.slice(0, 5000))) best = ";";
    return best;
  }

  // ------------------------------------------------------------------ the parser
  // feed(text) any number of times, then finish(). Each finished row goes to onRow(fields).
  class Parser {
    constructor(options) {
      this.delimiter = (options && options.delimiter) || null; this.onRow = (options && options.onRow) || (() => {});
      this.row = []; this.field = ""; this.quoted = false; this.afterQuote = false; this.pendingCR = false; this.pending = ""; this.started = false; this.rows = 0; this.hasField = false;
    }
    feed(text) {
      if (!this.started) {
        this.started = true;
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
        if (!this.delimiter) this.delimiter = detectDelimiter(text.slice(0, 100000));
      }
      const d = this.delimiter;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (this.pendingCR) { this.pendingCR = false; if (ch === "\n") continue; }
        if (this.quoted) {
          if (ch === '"') { if (i + 1 < text.length) { if (text[i + 1] === '"') { this.field += '"'; i++; } else { this.quoted = false; this.afterQuote = true; } } else { this.quoted = false; this.afterQuote = true; this.maybeEscape = true; } }
          else this.field += ch;
          continue;
        }
        if (this.maybeEscape && this.afterQuote) { this.maybeEscape = false; if (ch === '"') { this.field += '"'; this.quoted = true; this.afterQuote = false; continue; } }
        if (ch === d) { this.row.push(this.field); this.field = ""; this.afterQuote = false; this.hasField = true; }
        else if (ch === "\n" || ch === "\r") { this.endRow(); if (ch === "\r") this.pendingCR = true; }
        else if (ch === '"' && this.field === "" && !this.afterQuote) this.quoted = true;
        else { this.field += ch; this.afterQuote = false; }
      }
    }
    endRow() {
      if (this.row.length || this.field !== "" || this.hasField || this.afterQuote) { this.row.push(this.field); this.onRow(this.row); this.rows++; }
      else { this.onRow([""]); this.rows++; }                       // an empty line is a row with one empty field
      this.row = []; this.field = ""; this.afterQuote = false; this.hasField = false; this.maybeEscape = false;
    }
    finish() {
      this.maybeEscape = false;
      if (this.row.length || this.field !== "" || this.quoted || this.hasField || this.afterQuote) { this.row.push(this.field); this.onRow(this.row); this.rows++; }
      this.row = []; this.field = ""; this.quoted = false;
    }
  }
  function parse(text, options) {
    const rows = [], p = new Parser({ delimiter: options && options.delimiter, onRow: r => rows.push(r) });
    p.feed(text); p.finish();
    return { rows, delimiter: p.delimiter || "," };
  }

  // ------------------------------------------------------------------ writing
  function quoteField(s, d) { return /["\r\n]/.test(s) || s.includes(d) || /^\s|\s$/.test(s) && s.trim() !== s && false ? '"' + s.replace(/"/g, '""') + '"' : s; }
  // rows: arrays of values (strings, numbers, booleans, null)
  function stringify(rows, options) {
    const d = (options && options.delimiter) || ",", nl = (options && options.newline) || "\r\n", out = [];
    for (const row of rows) out.push(row.map(v => v == null ? "" : quoteField(typeof v === "string" ? v : String(v), d)).join(d));
    return ((options && options.bom) ? "﻿" : "") + out.join(nl) + (out.length ? nl : "");
  }
  function encode(text) { return new TextEncoder().encode(text); }

  // ------------------------------------------------------------------ text -> typed values
  // infer(text, opts) -> { v, nf } | null (an empty field). opts: { locale: "en"|"it", textOnly, serialOf }
  const CURRENCY = { "$": '"$"#,##0.00', "€": '#,##0.00\\ "€"', "£": '"£"#,##0.00' };
  function infer(s, opts) {
    opts = opts || {};
    if (s === "") return null;
    if (opts.textOnly) return { v: s };
    const t = s.trim(), it = opts.locale === "it";
    if (t === "") return { v: s };
    let m;
    const num = text => Number(text);
    const decimals = text => { const i = text.indexOf(it ? "," : "."); return i < 0 ? 0 : text.length - i - 1; };
    // plain numbers (a leading zero or more than 15 digits means an identifier, not a number)
    const plain = it ? /^[+-]?(\d+(,\d*)?|,\d+)$/ : /^[+-]?(\d+(\.\d*)?|\.\d+)$/;
    if (plain.test(t)) {
      const digits = t.replace(/[^\d]/g, "");
      if (/^[+-]?0\d/.test(t) || digits.length > 15) return { v: s };
      return { v: num(it ? t.replace(",", ".") : t) };
    }
    if ((m = (it ? /^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/ : /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/).exec(t))) return { v: num(it ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "")), nf: "#,##0" + (decimals(t) ? "." + "0".repeat(decimals(t)) : "") };
    if (/^[+-]?(\d+\.?\d*|\.\d+)e[+-]?\d+$/i.test(t)) return { v: num(t) };
    if ((m = (it ? /^([+-]?\d+(?:,\d+)?)\s?%$/ : /^([+-]?\d+(?:\.\d+)?)\s?%$/).exec(t))) { const x = num(it ? m[1].replace(",", ".") : m[1]); return { v: x / 100, nf: decimals(m[1]) ? "0." + "0".repeat(decimals(m[1])) + "%" : "0%" }; }
    if ((m = (it ? /^([$€£])\s?(\d+(?:\.\d{3})*(?:,\d+)?)$|^(\d+(?:\.\d{3})*(?:,\d+)?)\s?([$€£])$/ : /^([$€£])\s?(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)$|^(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s?([$€£])$/).exec(t))) {
      const sym = m[1] || m[4], raw = m[2] || m[3];
      return { v: num(it ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, "")), nf: CURRENCY[sym] };
    }
    const up = t.toUpperCase();
    if (up === "TRUE" || up === "FALSE" || (it && (up === "VERO" || up === "FALSO"))) return { v: up === "TRUE" || up === "VERO" };
    if (opts.serialOf) {
      const date = (y, mo, d) => { const dt = new Date(Date.UTC(y, mo - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d && y >= 1900 && y <= 9999 ? opts.serialOf(y, mo, d) : null; };
      const time = (h, mi, sec) => h < 24 && mi < 60 && sec < 60 ? (h * 3600 + mi * 60 + sec) / 86400 : null;
      if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t))) {
        const day = date(+m[1], +m[2], +m[3]); if (day !== null) { if (m[4] === undefined) return { v: day, nf: "yyyy-mm-dd" }; const tm = time(+m[4], +m[5], +(m[6] || 0)); if (tm !== null) return { v: day + tm, nf: m[6] ? "yyyy-mm-dd hh:mm:ss" : "yyyy-mm-dd hh:mm" }; }
      }
      if ((m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t))) {
        const sep = /\./.test(t.slice(0, 6)) ? "." : "/", day = it || sep === "." ? date(+m[3], +m[2], +m[1]) : date(+m[3], +m[1], +m[2]);
        if (day !== null) { const nf = (it || sep === "." ? "dd" + sep + "mm" + sep + "yyyy" : "mm/dd/yyyy"); if (m[4] === undefined) return { v: day, nf }; const tm = time(+m[4], +m[5], +(m[6] || 0)); if (tm !== null) return { v: day + tm, nf: nf + (m[6] ? " hh:mm:ss" : " hh:mm") }; }
      }
      if ((m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t))) { const tm = time(+m[1], +m[2], +(m[3] || 0)); if (tm !== null) return { v: tm, nf: m[3] ? "hh:mm:ss" : "hh:mm" }; }
    }
    return { v: s };
  }

  // Fill a sheet of the model from parsed rows. Returns { rows, cols, formats }.
  // wb: HyadeCalcModel.Workbook (for styles), sheet: one of its sheets, startRow/startCol: where to put the first field.
  function fillSheet(wb, sheet, rows, options) {
    options = options || {};
    const r0 = options.startRow || 0, c0 = options.startCol || 0;
    const ids = new Map();                                            // one style id per number format
    let maxCols = 0, formats = 0;
    const styleFor = nf => { let id = ids.get(nf); if (id === undefined) { id = wb.styleId({ nf }); ids.set(nf, id); formats++; } return id; };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.length > maxCols) maxCols = row.length;
      for (let j = 0; j < row.length; j++) {
        const t = infer(row[j], options);
        if (!t) continue;
        const cell = { v: t.v };
        if (t.nf) cell.s = styleFor(t.nf);
        sheet.set(r0 + i, c0 + j, cell);
      }
    }
    return { rows: rows.length, cols: maxCols, formats };
  }

  // Rows of values from a sheet: cells that exist, as typed (mode "value": raw values, formulas give their result)
  // or as shown (mode "shown": with number formats). show(cell) -> text is passed in so this stays pure.
  function fromSheet(sheet, options) {
    options = options || {};
    const used = sheet.usedRange(); if (!used) return [];
    const rows = Array.from({ length: used.r2 + 1 }, () => []);
    const widths = new Array(used.r2 + 1).fill(0);
    for (const [k, cell] of sheet.cells) {
      if (cell.v === undefined && cell.f == null) continue;
      const r = Math.floor(k / 16384), c = k % 16384;
      let v = options.show ? options.show(cell) : cell.v;
      if (v && typeof v === "object" && v.err) v = v.err;
      if (typeof v === "number" && options.decimal && options.decimal !== ".") v = String(v).replace(".", options.decimal);
      rows[r][c] = v;
      if (c + 1 > widths[r]) widths[r] = c + 1;
    }
    for (let r = 0; r < rows.length; r++) { const row = rows[r]; for (let c = 0; c < widths[r]; c++) if (row[c] === undefined) row[c] = null; }
    return rows;
  }

  return { decode, detectDelimiter, Parser, parse, stringify, encode, infer, fillSheet, fromSheet, DELIMS };
});

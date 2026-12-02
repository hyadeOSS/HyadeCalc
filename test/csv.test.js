// Unit tests for CSV: node test/csv.test.js
const assert = require("assert");
const C = require("../ide/csv.js");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/datetime"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("PASS  " + name); } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e.stack || e.message).split("\n").slice(0, 3).join("\n      ")); } };
const rows = (text, o) => C.parse(text, o).rows;
const eq = (a, b) => assert.deepStrictEqual(a, b);

test("plain rows and the trailing newline", () => { eq(rows("a,b,c\n1,2,3\n"), [["a", "b", "c"], ["1", "2", "3"]]); eq(rows("a,b\n1,2"), [["a", "b"], ["1", "2"]]); });
test("CRLF, lone CR and LF", () => { eq(rows("a,b\r\n1,2\r\n"), [["a", "b"], ["1", "2"]]); eq(rows("a,b\r1,2\r"), [["a", "b"], ["1", "2"]]); eq(rows("a\n\nb\n"), [["a"], [""], ["b"]]); });
test("quotes, commas and newlines inside fields", () => {
  eq(rows('a,"b,c",d\n'), [["a", "b,c", "d"]]); eq(rows('"line1\nline2",x\n'), [["line1\nline2", "x"]]); eq(rows('"say ""hi""",2\n'), [['say "hi"', "2"]]); eq(rows('"",x\n'), [["", "x"]]); eq(rows('"a""",b\n'), [['a"', "b"]]);
});
test("empty fields and ragged rows", () => { eq(rows("a,,c\n,,\nx\n"), [["a", "", "c"], ["", "", ""], ["x"]]); eq(rows(",\n"), [["", ""]]); });
test("a quote that never closes keeps what it has", () => { eq(rows('a,"b\nc'), [["a", "b\nc"]]); });
test("BOM is dropped", () => { eq(rows("﻿a,b\n"), [["a", "b"]]); });
test("delimiters are detected", () => {
  eq(C.parse("a;b;c\n1;2;3\n").delimiter, ";"); eq(C.parse("a\tb\n1\t2\n").delimiter, "\t"); eq(C.parse("a|b|c\n1|2|3\n").delimiter, "|"); eq(C.parse("a,b,c\n1,2,3\n").delimiter, ",");
  eq(C.parse('"a;b";c\n"1;2";3\n').delimiter, ";", "a delimiter inside quotes doesn't count"); eq(C.parse("name\nbob\nann\n").delimiter, ",");
  eq(C.parse("1,5;2,5;3\n4,5;5,5;6\n").delimiter, ";", "Italian decimals with a comma: the semicolon separates");
  eq(rows("a;b\n1;2\n"), [["a", "b"], ["1", "2"]]); eq(rows("a;b\n1;2\n", { delimiter: "," }), [["a;b"], ["1;2"]], "a delimiter can be forced");
});
test("feeding the text in pieces gives the same rows, wherever it is cut", () => {
  const text = 'a,"b,""c""",d\r\n1,"x\r\ny",3\r\n"",,"q"\r\nlast';
  const whole = rows(text);
  for (let cut = 1; cut < text.length; cut++) { const got = []; const p = new C.Parser({ delimiter: ",", onRow: r => got.push(r) }); p.feed(text.slice(0, cut)); p.feed(text.slice(cut)); p.finish(); eq(got, whole, "cut at " + cut); }
  for (let cut = 1; cut < text.length - 1; cut++) { const got = []; const p = new C.Parser({ delimiter: ",", onRow: r => got.push(r) }); p.feed(text.slice(0, cut)); p.feed(text.slice(cut, cut + 2)); p.feed(text.slice(cut + 2)); p.finish(); eq(got, whole, "3 pieces at " + cut); }
});
test("writing: quotes only where needed, CRLF, BOM", () => {
  eq(C.stringify([["a", "b,c", 'd"e', "f\ng", 5, true, null, ""]]), 'a,"b,c","d""e","f\ng",5,true,,\r\n'); eq(C.stringify([["x"]], { bom: true }), "﻿x\r\n"); eq(C.stringify([["a", "b;c"]], { delimiter: ";" }), 'a;"b;c"\r\n'); eq(C.stringify([]), "");
});
test("write then read is the identity", () => {
  const data = [["id", "text", "note"], ["1", 'he said "hi"', "a,b"], ["2", "two\nlines", ""], ["3", " padded ", "ünï©ode ✓"], ["4", ";", "\t"]];
  for (const delimiter of [",", ";", "\t", "|"]) eq(rows(C.stringify(data, { delimiter }), { delimiter }), data);
});
test("bytes: UTF-8, BOM, UTF-16, Windows-1252", () => {
  eq(C.decode(new TextEncoder().encode("café,1")).text, "café,1"); eq(C.decode(new TextEncoder().encode("café,1")).encoding, "utf-8");
  eq(C.decode(Uint8Array.from([0xef, 0xbb, 0xbf, 0x61, 0x2c, 0x62])).text, "a,b"); eq(C.decode(Uint8Array.from([0xef, 0xbb, 0xbf, 0x61])).encoding, "utf-8-bom");
  eq(C.decode(Uint8Array.from([0xff, 0xfe, 0x61, 0x00, 0x2c, 0x00, 0x62, 0x00])).text, "a,b");
  const w = C.decode(Uint8Array.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x80])); eq(w.text, "café €"); eq(w.encoding, "windows-1252");
});

const T = (s, o) => C.infer(s, { serialOf: E.serialOf, ...o });
test("numbers", () => {
  eq(T("12"), { v: 12 }); eq(T("-3.5"), { v: -3.5 }); eq(T(".5"), { v: 0.5 }); eq(T("1e3"), { v: 1000 }); eq(T(" 7 "), { v: 7 }); eq(T("+4"), { v: 4 }); eq(T("0"), { v: 0 }); eq(T("0.5"), { v: 0.5 });
  eq(T("007"), { v: "007" }, "leading zeros are an identifier"); eq(T("+39 333"), { v: "+39 333" }); eq(T("1234567890123456789"), { v: "1234567890123456789" }, "too many digits for a double"); eq(T("12abc"), { v: "12abc" }); eq(T("1.2.3"), { v: "1.2.3" });
  eq(T("1,234.5"), { v: 1234.5, nf: "#,##0.0" }); eq(T("1,234"), { v: 1234, nf: "#,##0" }); eq(T("12,34"), { v: "12,34" }, "a comma that isn't a thousands separator, in English");
});
test("numbers in Italian", () => {
  const it = { locale: "it" };
  eq(T("1,5", it), { v: 1.5 }); eq(T("-0,25", it), { v: -0.25 }); eq(T("1.234,56", it), { v: 1234.56, nf: "#,##0.00" }); eq(T("1.234", it), { v: 1234, nf: "#,##0" }); eq(T("3.14", it), { v: "3.14" }, "a dot is not a decimal mark in Italian"); eq(T("42", it), { v: 42 });
});
test("percentages and currencies", () => {
  eq(T("50%"), { v: 0.5, nf: "0%" }); eq(T("12.5%"), { v: 0.125, nf: "0.0%" }); eq(T("12,5%", { locale: "it" }), { v: 0.125, nf: "0.0%" }); eq(T("$5"), { v: 5, nf: '"$"#,##0.00' }); eq(T("$1,234.50"), { v: 1234.5, nf: '"$"#,##0.00' });
  eq(T("1.234,50 €", { locale: "it" }), { v: 1234.5, nf: '#,##0.00\\ "€"' }); eq(T("€9", { locale: "it" }), { v: 9, nf: '#,##0.00\\ "€"' }); eq(T("5 $"), { v: 5, nf: '"$"#,##0.00' });
});
test("booleans, text and empty", () => {
  eq(T("TRUE"), { v: true }); eq(T("false"), { v: false }); eq(T("VERO", { locale: "it" }), { v: true }); eq(T("VERO"), { v: "VERO" }); eq(T(""), null); eq(T("hello"), { v: "hello" }); eq(T("   "), { v: "   " }); eq(T("=SUM(A1)"), { v: "=SUM(A1)" }, "a formula in a CSV stays text");
  eq(T("007", { textOnly: true }), { v: "007" }); eq(T("12", { textOnly: true }), { v: "12" });
});
test("dates and times", () => {
  eq(T("2026-12-01"), { v: 46357, nf: "yyyy-mm-dd" }); eq(T("2026-12-01 12:00"), { v: 46357.5, nf: "yyyy-mm-dd hh:mm" }); eq(T("2026-12-01T18:30:00"), { v: 46357 + 0.7708333333333334, nf: "yyyy-mm-dd hh:mm:ss" });
  eq(T("12/31/2026"), { v: 46387, nf: "mm/dd/yyyy" }); eq(T("31/12/2026", { locale: "it" }), { v: 46387, nf: "dd/mm/yyyy" }); eq(T("01.12.2026", { locale: "it" }), { v: 46357, nf: "dd.mm.yyyy" });
  eq(T("2026-02-30"), { v: "2026-02-30" }, "not a real day"); eq(T("13/13/2026"), { v: "13/13/2026" }); eq(T("12:30"), { v: 0.5208333333333334, nf: "hh:mm" }); eq(T("12:30:15").nf, "hh:mm:ss"); eq(T("25:00"), { v: "25:00" }); eq(T("1899-12-31"), { v: "1899-12-31" });
});

test("filling a sheet from rows", () => {
  const wb = new M.Workbook(), sh = wb.sheet(0), data = rows("name,qty,price,when,share\nBread,12,\"1,234.50\",2026-12-01,50%\nMilk,,0.99,2026-12-02,25%\n");
  const r = C.fillSheet(wb, sh, data, { serialOf: E.serialOf });
  eq([r.rows, r.cols], [3, 5]); eq(sh.get(0, 0), { v: "name" }); eq(sh.get(1, 1), { v: 12 }); eq(sh.get(2, 1), null, "an empty field makes no cell");
  eq(wb.style(sh.get(1, 2).s), { nf: "#,##0.00" }); eq(sh.get(1, 2).v, 1234.5); eq(wb.style(sh.get(1, 3).s).nf, "yyyy-mm-dd"); eq(sh.get(1, 4).v, 0.5);
  assert.ok(wb.styles.length <= 5, "styles are shared: " + wb.styles.length);
  C.fillSheet(wb, sh, [["x"]], { startRow: 10, startCol: 3 }); eq(sh.get(10, 3), { v: "x" });
});
test("rows from a sheet: values, errors, gaps, formulas give their result", () => {
  const wb = new M.Workbook(), sh = wb.sheet(0);
  sh.set(0, 0, { v: "a" }); sh.set(0, 2, { v: 3 }); sh.set(2, 1, { v: true }); sh.set(3, 0, { f: "1+1", v: 2 }); sh.set(3, 1, { v: { err: "#N/A" } }); sh.set(1, 5, { s: 1 });
  eq(C.fromSheet(sh), [["a", null, 3], [], [null, true], [2, "#N/A"]]);
  eq(C.fromSheet(sh, { show: c => typeof c.v === "number" ? "n" + c.v : c.v }), [["a", null, "n3"], [], [null, true], ["n2", "#N/A"]]);
  eq(C.fromSheet(new M.Sheet("e")), []); eq(C.fromSheet({ usedRange: () => null }), []);
  const sh2 = new M.Sheet("d"); sh2.set(0, 0, { v: 1.5 }); eq(C.fromSheet(sh2, { decimal: "," }), [["1,5"]]);
});
test("a whole CSV file goes in and out", () => {
  const src = 'Item;Qty;Price;Date\r\n"Bread; fresh";12;1,50;01/12/2026\r\nMilk;8;0,99;02/12/2026\r\n';
  const parsed = C.parse(src), wb = new M.Workbook();
  eq(parsed.delimiter, ";"); C.fillSheet(wb, wb.sheet(0), parsed.rows, { locale: "it", serialOf: E.serialOf });
  eq(wb.sheet(0).get(1, 0).v, "Bread; fresh"); eq(wb.sheet(0).get(1, 2).v, 1.5); eq(wb.sheet(0).get(1, 3).v, 46357);
  const out = C.stringify(C.fromSheet(wb.sheet(0), { decimal: "," }), { delimiter: ";" });
  eq(out, 'Item;Qty;Price;Date\r\n"Bread; fresh";12;"1,5";46357\r\nMilk;8;"0,99";46358\r\n'.replace(/"1,5"/, "1,5").replace(/"0,99"/, "0,99"));
});
test("a million rows parse in a reasonable time", () => {
  const lines = []; for (let i = 0; i < 1000000; i++) lines.push(`${i},name ${i},${(i * 1.5).toFixed(1)},"q,${i}"`);
  const text = lines.join("\n"), t0 = Date.now(); let n = 0, last; const p = new C.Parser({ onRow: r => { n++; last = r; } }); p.feed(text); p.finish(); const ms = Date.now() - t0;
  eq(n, 1000000); eq(last, ["999999", "name 999999", "1499998.5", "q,999999"]); console.log(`      1 000 000 rows x 4 fields (${Math.round(text.length / 1048576)} MB of text): ${ms} ms`); assert.ok(ms < 6000, ms + " ms");
});
console.log(`\n${passed} passed${failed ? `, ${failed} FAILED` : ""}`); process.exitCode = failed ? 1 : 0;

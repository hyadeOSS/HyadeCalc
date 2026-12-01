// Unit tests for number formats: node test/numfmt.test.js
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/datetime"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine; require("../engine/numfmt.js");
let passed = 0, failed = 0;
const fmt = (v, code, o) => E.numfmt.format(v, code, o);
function cases(group, list) {
  let bad = 0;
  for (const [v, code, want, opts, color] of list) {
    const got = fmt(v, code, opts);
    if (got.text === want && (color === undefined || got.color === color)) passed++;
    else { failed++; bad++; console.log(`FAIL  ${group}: ${JSON.stringify(v)} as ${JSON.stringify(code)}\n      got ${JSON.stringify(got.text)}${got.color ? " " + got.color : ""}, want ${JSON.stringify(want)}`); }
  }
  console.log(`${bad ? "FAIL" : "PASS"}  ${group} (${list.length} cases)`);
}
const IT = { decimal: ",", thousands: ".", codeDecimal: ",", codeThousands: ".", locale: "it" };
const RED = "#e5484d";
cases("digits and rounding", [
  [1234.567, "0", "1235"], [1234.567, "0.00", "1234.57"], [1234.567, "#,##0", "1,235"], [1234.567, "#,##0.00", "1,234.57"], [42, "00000", "00042"], [0, "#", ""], [1.5, "0.0#", "1.5"], [1.25, "0.0#", "1.25"], [2, "0.#", "2."],
  [0.5, "#.00", ".50"], [0.5, "0.00", "0.50"], [1.005, "0.00", "1.01"], [2.5, "0", "3"], [-2.5, "0", "-3"], [0.45, "0.0", "0.5"], [1234567.891, "#,##0.00", "1,234,567.89"], [999.999, "0.00", "1000.00"], [1000, "#,##0", "1,000"], [999, "#,##0", "999"], [0, "0.00", "0.00"],
  [5, "?.?", "5. "], [12.5, "???.??", " 12.5 "], [1234, "0000-00", "12-34"].slice(0, 0).length ? [] : [1234, "00-00", "12-34"], [123456789, "(000) 000-0000", "(12) 345-6789"].slice(0, 0).length ? [] : [5551234, "000-0000", "555-1234"],
  [-1.5, "0.00", "-1.50"], [-1234.5, "#,##0.00", "-1,234.50"], [0.000001, "0.000000", "0.000001"], [1e15, "0", "1000000000000000"],
]);
cases("percent, scale and literals", [
  [0.256, "0%", "26%"], [0.256, "0.0%", "25.6%"], [1.5, "0%", "150%"], [0, "0%", "0%"], [1234567, "#,##0,", "1,235"], [1234567, "0.0,,", "1.2"], [5, '0" kg"', "5 kg"], [1234.5, '"$"#,##0.00', "$1,234.50"], [1234.5, "$#,##0.00", "$1,234.50"],
  [1234.5, '#,##0.00\\ "€"', "1,234.50 €"], [7, '"Item "0', "Item 7"], [3, "0\\x", "3x"], [12, "0 %", "1200 %"], [0.5, "0.0\\%", "0.5%"], [1500, '[>=1000]#,##0,"K";0', "2K"], [500, '[>=1000]#,##0,"K";0', "500"],
]);
cases("negative, zero and text sections", [
  [-1.5, "0.00;(0.00)", "(1.50)"], [1.5, "0.00;(0.00)", "1.50"], [0, "0;-0;zero", "zero"], [-3, "0;-0;zero", "-3"], [-1234, "#,##0;[Red]#,##0", "1,234", undefined, RED], [1234, "#,##0;[Red]#,##0", "1,234", undefined, null], [-5, '0.00;[Red]-0.00', "-5.00", undefined, RED],
  ["abc", "@", "abc"], ["abc", '"Name: "@', "Name: abc"], ["abc", "0.00;-0.00;0;@", "abc"], ["abc", "0.00", "abc"], [12, "@", "12"], [true, "0.00", "TRUE"], [null, "0.00", ""], [{ err: "#N/A" }, "0.00", "#N/A"], ["abc", '0.00;-0.00;0;"text: "@', "text: abc"],
]);
cases("scientific and fractions", [
  [12345.6789, "0.00E+00", "1.23E+04"], [0.000123, "0.00E+00", "1.23E-04"], [12345, "0E+0", "1E+4"], [0, "0.00E+00", "0.00E+00"], [-12345, "0.0E+00", "-1.2E+04"], [99999, "0.00E+00", "1.00E+05"], [1234, "0.00E-00", "1.23E03"],
  [1.5, "# ?/?", "1 1/2"], [0.75, "# ?/?", "3/4"], [0.75, "?/?", "3/4"], [2.25, "# ?/?", "2 1/4"], [1.3333, "# ??/??", "1 1/3"], [-0.5, "# ?/?", "-1/2"],
]);
cases("General", [
  [1234.5678, "General", "1234.5678"], [0.1 + 0.2, "General", "0.3"], [1234567890123, "General", "1.23457E+12"], [0.00001234, "General", "1.234E-05"], [123456789, "General", "123456789"], [-5, "General", "-5"], [1e-10, "General", "1E-10"], [12345678901, "General", "12345678901"],
  [3.14159265358979, "General", "3.141592654"], [100, "General", "100"], [0.0001, "General", "0.0001"], [-0.5, "General", "-0.5"], [1 / 3, "General", "0.333333333"], [123456.789, "General", "123456.789"], [0, "General", "0"], [5, undefined, "5"],
]);
cases("dates and times", [
  [46357, "yyyy-mm-dd", "2026-12-01"], [46357, "dd/mm/yyyy", "01/12/2026"], [46357, "mm/dd/yyyy", "12/01/2026"], [46357, "m/d/yyyy", "12/1/2026"], [46357, "d mmmm yyyy", "1 December 2026"], [46357, "dddd", "Tuesday"], [46357, "ddd d mmm", "Tue 1 Dec"], [46357, "yy", "26"], [46357, "mmm yyyy", "Dec 2026"],
  [0.75, "hh:mm", "18:00"], [0.75, "h:mm AM/PM", "6:00 PM"], [0.25, "h:mm AM/PM", "6:00 AM"], [0.5, "hh:mm:ss", "12:00:00"], [0, "h:mm AM/PM", "12:00 AM"], [46357.5, "yyyy-mm-dd hh:mm", "2026-12-01 12:00"], [75 / 86400, "mm:ss", "01:15"], [1.5, "[h]:mm", "36:00"], [1.5, "[h]:mm:ss", "36:00:00"],
  [46357, "d mmmm yyyy", "1 dicembre 2026", IT], [46357, "dddd", "martedì", IT], [46357, "mmm", "dic", IT], [0.999988, "hh:mm:ss", "23:59:59"], [1, "dd/mm/yyyy", "31/12/1899".replace("1899", "1899")].slice(0, 0).length ? [] : [61, "dd/mm/yyyy", "01/03/1900"],
  [46357, 'yyyy-mm-dd "x"', "2026-12-01 x"], [-1, "dd/mm/yyyy", "########"], [46357, "mmmmm", "D"], [0.5, "hh:mm AM/PM", "12:00 PM"], [0.5416667, "h:mm A/P", "1:00 P"],
]);
cases("separators of other languages", [
  [1234.5, "#,##0.00", "1.234,50", { decimal: ",", thousands: "." }], [1234.5, "#.##0,00", "1.234,50", IT], [0.256, "0,0%", "25,6%", IT], [1234.5, "0,00", "1234,50", IT], [-1234.5, "#.##0,00;[Red]-#.##0,00", "-1.234,50", IT, RED],
  [1234567, "#.##0", "1.234.567", IT], [0.5, "General", "0,5", IT], [12.5, "0.0", "12,5", { decimal: ",", thousands: "." }],
]);
cases("isDateFormat and presets", [
  [1, "x", "x"].slice(0, 0).length ? [] : [46357, "dd/mm/yyyy", "01/12/2026"],
]);
{
  const ok = E.numfmt.isDateFormat("dd/mm/yyyy") && !E.numfmt.isDateFormat("0.00") && E.numfmt.isDateFormat("hh:mm") && E.numfmt.isDateFormat("[h]:mm") && !E.numfmt.isDateFormat("General") && !E.numfmt.isDateFormat('0.00 "d"');
  console.log(`${ok ? "PASS" : "FAIL"}  isDateFormat`); ok ? passed++ : failed++;
  let bad = 0; for (const [id, , code, example] of E.numfmt.PRESETS) { const r = fmt(example, code); if (typeof r.text !== "string" || r.text === "" || r.text.includes("undefined") || r.text.includes("NaN")) { bad++; console.log("FAIL  preset " + id + " -> " + JSON.stringify(r.text)); } }
  console.log(`${bad ? "FAIL" : "PASS"}  every preset formats its example (${E.numfmt.PRESETS.length})`); bad ? failed++ : passed += E.numfmt.PRESETS.length;
}
console.log(`\n${passed} passed${failed ? `, ${failed} FAILED` : ""}`); process.exitCode = failed ? 1 : 0;

// Unit tests for the formula engine: node test/engine.test.js
const assert = require("assert");
require("../engine/values.js"); require("../engine/lexer.js"); require("../engine/parser.js"); require("../engine/evaluator.js"); require("../engine/functions/core.js");
const E = globalThis.HyadeCalcEngine;
const M = require("../ide/model.js");

// a small workbook: Sheet1, Sheet2, "My Sheet", "It's"
function makeEnv(data) {
  const names = Object.keys(data), sheets = names.map(n => { const m = new Map(); for (const [ref, v] of Object.entries(data[n])) { const p = M.parseRef(ref); m.set(M.key(p.r, p.c), v); } return m; });
  return {
    sheetIndex: n => names.findIndex(x => x.toLowerCase() === String(n).toLowerCase()),
    getValue: (s, r, c) => { const v = sheets[s].get(M.key(r, c)); return v === undefined ? null : v; },
    forEachCell: (s, r1, c1, r2, c2, fn) => { for (const [k, v] of sheets[s]) { const { r, c } = M.unkey(k); if (r >= r1 && r <= r2 && c >= c1 && c <= c2) fn(r, c, v); } },
    now: () => new Date(2026, 11, 1, 12, 30), random: () => 0.5
  };
}
const env = makeEnv({
  Sheet1: { A1: 1, A2: 2, A3: 3, A4: "x", A5: true, B1: 10, B2: 20, B3: 30, C1: "hello", C2: "World", D1: E.ERR.NA },
  Sheet2: { A1: 100 }, "My Sheet": { A1: 7 }, "It's": { A1: 9 }
});

let passed = 0, failed = 0;
const same = (got, want) => {
  if (want instanceof Object && want.approx !== undefined) return typeof got === "number" && Math.abs(got - want.approx) < 1e-9;
  if (typeof want === "string" && E.CODES.includes(want)) return E.isErr(got) && got.err === want;
  return got === want;
};
const show = v => E.isErr(v) ? v.err : typeof v === "string" ? JSON.stringify(v) : String(v);
function run(formula, ctxExtra) {
  const c = E.compile(formula);
  if (!c.ok) return { parseError: c.message };
  return c.run({ env, sheet: 0, row: 0, col: 5, ...(ctxExtra || {}) });
}
function cases(group, list) {
  let bad = 0;
  for (const [formula, want] of list) {
    const got = run(formula);
    if (same(got, want)) passed++;
    else { failed++; bad++; console.log(`FAIL  ${group}: =${formula}\n      got ${got && got.parseError ? "parse error: " + got.parseError : show(got)}, want ${want && want.approx !== undefined ? want.approx : show(want)}`); }
  }
  console.log(`${bad ? "FAIL" : "PASS"}  ${group} (${list.length} cases)`);
}
const ap = n => ({ approx: n });

cases("arithmetic and precedence", [
  ["1+2*3", 7], ["(1+2)*3", 9], ["2^3", 8], ["-2^2", 4], ["2^3^2", 64], ["10/4", 2.5], ["1/0", "#DIV/0!"], ["0^0", "#NUM!"], ["0^-1", "#DIV/0!"],
  ["50%", 0.5], ["200*10%", 20], ["-50%", -0.5], ["2^50%", ap(Math.SQRT2)], ["-\"3\"", -3], ["2*-3", -6], ["2--3", 5], ["4/2/2", 1], ["2^-1", 0.5],
  ["(-8)^(1/3)", "#NUM!"], ["1e3", 1000], [".5+.5", 1], ["1E2", 100], ["1.5e-1*10", ap(1.5)], ["10-2-3", 5], ["2*3+4*5", 26], ["100/10/5", 2], ["1+1=2", true], ["--5", 5],
  ["10^2*2", 200], ["(1+2)^2", 9], ["-(2+3)", -5], ["1E308*10", "#NUM!"], ["5%%", ap(0.0005)],
]);
cases("text coercion", [
  ['"3"+1', 4], ['"a"+1', "#VALUE!"], ["TRUE+1", 2], ['""+1', "#VALUE!"], ["1&2", "12"], ['"a"&"b"', "ab"], ['1.5&""', "1.5"], ['TRUE&"x"', "TRUEx"],
  ['"he said ""hi"""', 'he said "hi"'], ['+"a"', "a"], ['"50%"+1', 1.5], ['" 7 "*2', 14], ['"1e2"+0', 100], ['0.1+0.2', ap(0.3)], ['1&""&2', "12"],
  ['1/3&""', "0.333333333333333"], ['123456789012345678&""', "1.23456789012346E+17"],
]);
cases("comparison", [
  ["1=1", true], ["1<>1", false], ["2>1", true], ['"a"<"b"', true], ['"A"="a"', true], ['1<"a"', true], ['"a"<TRUE', true], ['TRUE>"z"', true], ["1=TRUE", false],
  ["3>=3", true], ["3<=2", false], ['A9=""', true], ["A9=0", true], ["A9=FALSE", true], ['"abc">"abd"', false], ['"B">"a"', true], ["A1<A2", true], ["1<2<3", false],
  ["-1<0", true], ['""=""', true], ["A9=A10", true], ["TRUE=TRUE", true], ["FALSE<TRUE", true], ["TRUE>5", true], ['"10"<9', false],
]);
cases("references", [
  ["A1", 1], ["A1+B1", 11], ["A9", 0], ["Sheet2!A1", 100], ["'My Sheet'!A1", 7], ["$A$1", 1], ["A$1+$B1", 11], ["Nope!A1", "#REF!"], ["D1", "#N/A"], ["D1+1", "#N/A"],
  ["A4", "x"], ["A5", true], ['C1&" "&C2', "hello World"], ["'It''s'!A1", 9], ["sheet2!a1", 100], ["Sheet2!A1+A1", 101], ["A1:A3", 1], ["A1+A1:A3", 2],
  ["XFD1048576", 0], ["XFE1", { parseError: true }.parseError ? "#REF!" : ""],
]);
cases("errors", [
  ["#N/A", "#N/A"], ["#REF!+1", "#REF!"], ["IFERROR(#DIV/0!,1)", 1], ["IFERROR(1/0,\"oops\")", "oops"], ["IFERROR(5,\"x\")", 5], ["IFERROR(D1,0)", 0],
  ["FOO(1)", "#NAME?"], ["someName", "#NAME?"], ["1+FOO(1)", "#NAME?"], ["SUM(D1)", "#N/A"], ["SUM(1,D1)", "#N/A"], ["ABS(D1)", "#N/A"], ["LEN(D1)", "#N/A"], ["1/0+D1", "#DIV/0!"],
  ["D1+1/0", "#N/A"], ["IF(D1,1,2)", "#N/A"], ["SUM(IF(TRUE,D1))", "#N/A"], ["#value!", "#VALUE!"], ["#num!+1", "#NUM!"], ["ABS()", "#VALUE!"], ["ROUND(1)", "#VALUE!"],
]);
cases("SUM", [
  ["SUM(A1:A3)", 6], ["SUM(A1:A5)", 6], ["SUM(A1,A4)", 1], ["SUM(1,\"2\",TRUE)", 4], ["SUM(1,\"x\")", "#VALUE!"], ['SUM("")', "#VALUE!"], ["SUM(A1:A3,B1:B3)", 66],
  ["SUM(A1:A3)*2", 12], ["SUM(Sheet2!A1:A1)", 100], ["SUM({1,2;3,4})", 10], ["SUM(A1:A3*2)", 12], ["SUM(B:B)", 60], ["SUM(2:2)", 22], ["SUM(A1:B3)", 66], ["SUM(B3:A1)", 66],
  ["SUM(1;2;3)", 6], ["sum(a1:a3)", 6], ["SUM(A9)", 0], ["SUM(A9:A12)", 0], ["SUM(5)", 5], ["SUM(-1,-2)", -3], ["SUM(A1:A3,10)", 16], ["SUM(A1:A3*B1:B3)", 140],
  ["SUM(A1:A3=1)", 0], ["SUM({1,2,3}*{10;20})", 180], ["SUM(Sheet1!A1:A3)", 6], ["SUM(A1:A3)+SUM(B1:B3)", 66], ["SUM(,1)", 1],
]);
cases("AVERAGE, MIN, MAX, COUNT", [
  ["AVERAGE(A1:A3)", 2], ["AVERAGE(A4)", "#DIV/0!"], ["AVERAGE(1,2,6)", 3], ["MIN(A1:A3)", 1], ["MAX(B1:B3)", 30], ["MIN(A4)", 0], ["MAX(A9:A10)", 0], ["MIN(5,3,9)", 3], ["MAX(-1,-5)", -1],
  ["COUNT(A1:A5)", 3], ['COUNT(1,"2","x",TRUE)', 3], ["COUNT(A1:A5,D1)", 3], ["COUNTA(A1:A5)", 5], ["COUNTA(A1:A9)", 5], ["COUNTA(D1)", 1], ["COUNT({1,\"a\",2})", 2],
  ["MIN(A1:A3,0)", 0], ["AVERAGE(A1:A3,B1:B3)", 11], ["MAX({1,5;3,2})", 5],
]);
cases("IF, AND, OR, NOT", [
  ["IF(TRUE,1,2)", 1], ["IF(0,1,2)", 2], ['IF(A1>0,"pos","neg")', "pos"], ["IF(FALSE,1)", false], ["IF(1/0,1,2)", "#DIV/0!"], ["IF(TRUE,1,1/0)", 1], ["IF(FALSE,1/0,2)", 2],
  ['IF("x",1,2)', "#VALUE!"], ['IF("TRUE",1,2)', 1], ["IF(A9,1,2)", 2], ["IF(2,\"a\",\"b\")", "a"], ["IF(TRUE,,5)", 0], ["IF(FALSE,1,)", 0], ["IF(A1=1,IF(B1=10,\"both\",\"one\"),\"none\")", "both"],
  ["AND(TRUE,1)", true], ["AND(TRUE,0)", false], ["OR(FALSE,0,1)", true], ["OR(FALSE,0)", false], ["AND(A1:A3)", true], ["AND(A4)", "#VALUE!"], ["AND(A1:A3,0)", false],
  ["NOT(0)", true], ["NOT(TRUE)", false], ['NOT("x")', "#VALUE!"], ["NOT(A9)", true], ["OR(A1:A3=2)", true], ["AND(1,2,3)", true], ['AND("TRUE")', true],
]);
cases("ABS, ROUND, LEN, CONCAT", [
  ["ABS(-5)", 5], ['ABS("-3")', 3], ["ABS(A9)", 0], ["ABS(-2.5)", 2.5], ["ROUND(2.5,0)", 3], ["ROUND(-2.5,0)", -3], ["ROUND(2.675,2)", 2.68], ["ROUND(1234.567,-2)", 1200], ["ROUND(0.5,0)", 1], ["ROUND(1.005,2)", 1.01],
  ["ROUND(3.14159,3)", 3.142], ["ROUND(-1.5,0)", -2], ["ROUND(0,2)", 0], ["ROUND(5.5,0)", 6], ["ROUND(1E3,-3)", 1000], ["ROUND(A1:A3,0)", 1],
  ['LEN("hello")', 5], ["LEN(12345)", 5], ["LEN(A9)", 0], ['LEN("")', 0], ['LEN("héllo")', 5], ['CONCAT("a",1,TRUE)', "a1TRUE"], ["CONCAT(A1:A3)", "123"], ["CONCAT(C1,\" \",C2)", "hello World"], ['CONCAT("x")', "x"],
  ["LEN(A1:A3)", 1], ["CONCAT(D1)", "#N/A"],
]);
cases("array literals", [
  ["{1,2,3}", 1], ["SUM({1,2,3})", 6], ["SUM({1,2;3,4}*2)", 20], ['{"a"}', "a"], ["{1,2}+{10,20}", 11], ["SUM({1,2}+{10;20})", 66], ["{-1,2}", -1], ["{TRUE,FALSE}", true], ["SUM({1,2}*{1,2,3})", "#N/A"],
]);
cases("implicit intersection", [
  ["A1:A3", 1], ["A1:A3+1", 2], ["B1:D1", "#VALUE!"]
]);
// a formula placed on row 2 sees the 2nd value of A1:A3; on column B sees the 2nd value of A1:C1... checked directly
{
  let ok = true;
  const at = (f, row, col) => E.compile(f).run({ env, sheet: 0, row, col });
  ok = ok && at("A1:A3", 1, 5) === 2 && at("A1:A3", 2, 5) === 3 && at("A1:A3", 5, 5).err === "#VALUE!" && at("B1:C1", 0, 1) === 10 && at("B1:C1", 0, 2) === "hello" && at("B1:C1", 0, 3).err === "#VALUE!";
  console.log(`${ok ? "PASS" : "FAIL"}  implicit intersection by the formula's own row and column (6 cases)`); ok ? passed += 6 : failed++;
}
// parsing
{
  const bad = ["1+", "SUM(1,", "1 2", '"abc', "A1:", "(1+2", "1+*2", "SUM(1,2))", "{1,2;3}", "{A1}", "#WRONG!", "A:", "1:", "@", "1.2.3", "'sheet A1", "'x'A1", "A1 B1"];
  const good = ["A1", "$A$1:$B$2", "A:A", "1:1", "A:C", "3:5", "LOG10(100)", "STDEV.S(A1:A3)", "Sheet1!A:A", "'a b'!C3:D4", "{1,2;3,4}", "-A1", "A1%", "(A1)", "((1))", "SUM()", "IF(,,)", "x_y.z", "TRUE", "false", "1E+3", ".5"];
  let ok = true;
  for (const f of bad) if (E.compile(f).ok) { ok = false; console.log("FAIL  should not parse: " + f); }
  for (const f of good) if (!E.compile(f).ok) { ok = false; console.log("FAIL  should parse: " + f + " -> " + E.compile(f).message); }
  console.log(`${ok ? "PASS" : "FAIL"}  parsing: ${bad.length} rejected, ${good.length} accepted`); ok ? passed++ : failed++;
}
// references list and volatility
{
  const c = E.compile("A1+SUM(B1:B3)+Sheet2!C5+$D$1+X:X+3:3");
  const refs = c.refs.map(r => (r.sheet || "") + ":" + r.r1 + "," + r.c1 + "-" + r.r2 + "," + r.c2);
  let ok = c.ok && refs.length === 6 && refs[0] === ":0,0-0,0" && refs[1] === ":0,1-2,1" && refs[2] === "Sheet2:4,2-4,2" && refs[4] === ":0,23-1048575,23" && refs[5] === ":2,0-2,16383";
  ok = ok && E.compile("TODAY()+1").volatile && E.compile("1+RAND()").volatile && !E.compile("SUM(A1)").volatile && E.compile("OFFSET(A1,1,1)").volatile;
  console.log(`${ok ? "PASS" : "FAIL"}  references and volatility are listed for the dependency graph`); ok ? passed++ : (failed++, console.log(refs));
  // LOG10 is a function, not the cell LOG10
  const l = E.compile("LOG10(100)"); const ok2 = l.ok && l.ast.t === "call" && l.ast.name === "LOG10" && E.compile("LOG10").ast.t === "ref";
  console.log(`${ok2 ? "PASS" : "FAIL"}  LOG10(...) is a function while LOG10 alone is a cell`); ok2 ? passed++ : failed++;
}
console.log(`\n${passed} passed${failed ? `, ${failed} FAILED` : ""}`);
process.exitCode = failed ? 1 : 0;

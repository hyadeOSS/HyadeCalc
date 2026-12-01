// Unit tests for the formula engine: node test/engine.test.js
const assert = require("assert");
require("../engine/values.js"); require("../engine/lexer.js"); require("../engine/parser.js"); require("../engine/evaluator.js"); for (const f of ["core", "math", "stat", "logic", "text", "lookup", "datetime", "info"]) require(`../engine/functions/${f}.js`);
require("../engine/numfmt.js"); require("../engine/names.js"); require("../engine/shift.js");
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
  Sheet2: { A1: 100 }, "My Sheet": { A1: 7 }, "It's": { A1: 9 },
  Data: { A1: "apple", A2: "Banana", A3: "apricot", A4: "cherry", A5: "avocado", B1: 5, B2: 10, B3: 15, B4: 20, B5: 25, B6: 30, C1: "x", C2: "y", C3: "x", C4: "y", C5: "x", C6: "y",
    E1: 3, E2: 1, E3: 4, E4: 1, E5: 5, E6: 9, E7: 2, E8: 6, E9: "t" },
  Lookup: { A1: 1, A2: 2, A3: 3, A4: 4, A5: 5, B1: "one", B2: "two", B3: "three", B4: "four", B5: "five", C1: 10, C2: 20, C3: 30, C4: 40, C5: 50 },
  Names: { A1: "Ann", A2: "Bob", A3: "cat", A4: "Dan", B1: 100, B2: 200, B3: 300, B4: 400 },
  Grades: { A1: 0, A2: 60, A3: 70, A4: 80, A5: 90, B1: "F", B2: "D", B3: "C", B4: "B", B5: "A" },
  H: { A1: 1, B1: 2, C1: 3, D1: 4, E1: 5, A2: "a", B2: "b", C2: "c", D2: "d", E2: "e" }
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

cases("SUMIF, COUNTIF and friends", [
  ['SUMIF(Data!A1:A6,"a*",Data!B1:B6)', 45], ['SUMIF(Data!B1:B6,">12")', 90], ['SUMIF(Data!B1:B6,">12",Data!B1:B6)', 90], ['SUMIF(Data!C1:C6,"x",Data!B1:B6)', 45], ['SUMIF(Data!C1:C6,"<>x",Data!B1:B6)', 60],
  ['SUMIF(Data!A1:A6,"?pple",Data!B1:B6)', 5], ["SUMIF(Data!B1:B6,20)", 20], ['SUMIF(Data!B1:B6,"20")', 20], ['SUMIF(Data!A1:A6,"",Data!B1:B6)', 30], ['SUMIF(Data!B1:B6,">"&AVERAGE(Data!B1:B6),Data!B1:B6)', 75],
  ['SUMIFS(Data!B1:B6,Data!C1:C6,"x",Data!B1:B6,">5")', 40], ['SUMIFS(Data!B1:B6,Data!A1:A6,"a*",Data!C1:C6,"x")', 45], ['SUMIFS(Data!B1:B6,Data!C1:C6,"x",Data!B1:B3,">5")', "#VALUE!"],
  ['COUNTIF(Data!C1:C6,"x")', 3], ['COUNTIF(Data!B1:B6,">=20")', 3], ['COUNTIF(Data!A1:A6,"")', 1], ['COUNTIF(Data!A1:A6,"<>")', 5], ['COUNTIF(Data!A1:A6,"a*")', 3], ['COUNTIF(Data!A1:A6,"banana")', 1],
  ['COUNTIF(Data!B1:B6,"<>10")', 5], ["COUNTIF(Sheet1!A1:A5,TRUE)", 1], ["COUNTIF(Sheet1!A1:A5,1)", 1], ['COUNTIF(Sheet1!A1:A5,"x")', 1], ['COUNTIF(Data!A:A,"a*")', 3], ['COUNTIF(Data!C1:C6,"*")', 6], ['COUNTIF(Data!A1:A6,"~*")', 0],
  ['COUNTIFS(Data!C1:C6,"x",Data!B1:B6,">10")', 2], ['AVERAGEIF(Data!C1:C6,"x",Data!B1:B6)', 15], ['AVERAGEIF(Data!C1:C6,"z",Data!B1:B6)', "#DIV/0!"], ['AVERAGEIFS(Data!B1:B6,Data!C1:C6,"y",Data!B1:B6,">10")', 25],
  ['MAXIFS(Data!B1:B6,Data!C1:C6,"x")', 25], ['MINIFS(Data!B1:B6,Data!C1:C6,"y")', 10], ['MAXIFS(Data!B1:B6,Data!C1:C6,"z")', 0], ["COUNTBLANK(Data!A1:A6)", 1], ["COUNTBLANK(Data!A1:C6)", 1],
  ['COUNTIF(Data!B1:B6,">"&10)', 4], ['SUMIF(Data!B1:B6,"<=10")', 15], ['COUNTIF(Data!A1:A6,"A*")', 3], ['COUNTIF(Data!B1:B6,"=15")', 1],
]);
cases("statistics", [
  ["MEDIAN(Data!E1:E9)", 3.5], ["MEDIAN(1,2,3)", 2], ["MEDIAN(Data!A1:A6)", "#NUM!"], ["MODE(Data!E1:E8)", 1], ["MODE(1,2,3)", "#N/A"], ["LARGE(Data!E1:E9,2)", 6], ["SMALL(Data!E1:E9,1)", 1], ["LARGE(Data!E1:E9,9)", "#NUM!"], ["SMALL(Data!E1:E9,0)", "#NUM!"],
  ["RANK(9,Data!E1:E9)", 1], ["RANK(1,Data!E1:E9)", 7], ["RANK(1,Data!E1:E9,1)", 1], ["RANK(100,Data!E1:E9)", "#N/A"],
  ["VAR.S(Data!E1:E8)", ap(52.875 / 7)], ["VAR.P(Data!E1:E8)", ap(52.875 / 8)], ["STDEV.S(Data!E1:E8)", ap(Math.sqrt(52.875 / 7))], ["STDEV.P(Data!E1:E8)", ap(Math.sqrt(52.875 / 8))], ["STDEV(5)", "#DIV/0!"], ["VAR.P(5)", 0],
  ["PERCENTILE(Data!E1:E8,0.5)", 3.5], ["QUARTILE(Data!E1:E8,1)", 1.75], ["QUARTILE(Data!E1:E8,3)", 5.25], ["PERCENTILE(Data!E1:E8,1.5)", "#NUM!"], ["QUARTILE(Data!E1:E8,0)", 1], ["QUARTILE(Data!E1:E8,4)", 9],
  ["CORREL({1,2,3,4},{2,4,6,8})", 1], ["CORREL({1,2,3},{3,2,1})", -1], ["CORREL(Data!B1:B6,Data!B1:B6)", ap(1)], ["CORREL({1,2},{1,2,3})", "#N/A"], ["CORREL({1,1,1},{1,2,3})", "#DIV/0!"],
  ["SUMPRODUCT(Data!B1:B3,Data!E1:E3)", 85], ["SUMPRODUCT(Data!B1:B3*2)", 60], ["SUMPRODUCT(Data!B1:B3,Data!E1:E2)", "#VALUE!"], ['SUMPRODUCT((Data!C1:C6="x")*Data!B1:B6)', 45], ["SUMPRODUCT(--(Data!B1:B6>10))", 4],
]);
cases("math", [
  ["PRODUCT(2,3,4)", 24], ["PRODUCT(Data!B1:B2)", 50], ["SUMSQ(3,4)", 25], ["SIGN(-3)", -1], ["SQRT(16)", 4], ["SQRT(-1)", "#NUM!"], ["EXP(0)", 1], ["LN(1)", 0], ["LN(0)", "#NUM!"], ["LOG(100)", 2], ["LOG(8,2)", ap(3)], ["LOG10(1000)", ap(3)], ["LOG(-1)", "#NUM!"],
  ["PI()", ap(Math.PI)], ["INT(2.7)", 2], ["INT(-2.1)", -3], ["TRUNC(2.7)", 2], ["TRUNC(-2.7)", -2], ["TRUNC(3.14159,2)", 3.14], ["MOD(10,3)", 1], ["MOD(-10,3)", 2], ["MOD(10,-3)", -2], ["MOD(5,0)", "#DIV/0!"], ["MOD(3.5,1)", 0.5],
  ["POWER(2,10)", 1024], ["POWER(0,0)", "#NUM!"], ["ROUNDUP(2.1,0)", 3], ["ROUNDUP(-2.1,0)", -3], ["ROUNDDOWN(2.9,0)", 2], ["ROUNDUP(3.14159,2)", 3.15], ["ROUNDDOWN(-3.14159,2)", -3.14],
  ["CEILING(2.1,1)", 3], ["CEILING(2.5,0.5)", 2.5], ["FLOOR(2.9,1)", 2], ["FLOOR(-2.1,1)", -3], ["CEILING(-2.1,1)", -2], ["CEILING(2.1,-1)", "#NUM!"], ["MROUND(10,3)", 9], ["MROUND(11,3)", 12],
  ["FACT(5)", 120], ["FACT(0)", 1], ["FACT(-1)", "#NUM!"], ["FACT(171)", "#NUM!"], ["GCD(12,18)", 6], ["LCM(4,6)", 12], ["GCD(0,5)", 5], ["EVEN(3)", 4], ["EVEN(-1)", -2], ["ODD(2)", 3], ["ODD(3)", 3], ["COMBIN(5,2)", 10], ["QUOTIENT(7,2)", 3], ["QUOTIENT(-7,2)", -3],
  ["SIN(0)", 0], ["COS(0)", 1], ["ATAN2(1,1)", ap(Math.PI / 4)], ["DEGREES(PI())", ap(180)], ["RADIANS(180)", ap(Math.PI)], ["ASIN(2)", "#NUM!"], ["RANDBETWEEN(1,1)", 1], ["RAND()<1", true], ["RAND()", 0.5],
  ["SUMPRODUCT(ABS({-1,2,-3}))", 6], ["SUM(ROUND({1.5,2.5},0))", 5], ["SUM(SQRT({4,9}))", 5], ["SQRT(A1:A3)", 1], ["SUM(MOD({7,8,9},{4}))", 4], ["ABS(-A1)", 1], ["ROUND(A1:A3/3,2)", 0.33],
]);
cases("logic extras", [
  ['IFNA(D1,"na")', "na"], ['IFNA(1/0,"z")', "#DIV/0!"], ["IFNA(3,5)", 3], ['IFS(A1=1,"one",A1=2,"two")', "one"], ["IFS(FALSE,1,TRUE,2)", 2], ["IFS(FALSE,1)", "#N/A"], ["IFS(1)", "#VALUE!"],
  ['SWITCH(2,1,"a",2,"b","z")', "b"], ['SWITCH(9,1,"a",2,"b","z")', "z"], ['SWITCH(9,1,"a")', "#N/A"], ['SWITCH("B","b","yes","no")', "yes"],
  ['CHOOSE(2,"a","b","c")', "b"], ['CHOOSE(4,"a")', "#VALUE!"], ["CHOOSE(1,10,1/0)", 10], ["CHOOSE(0,1)", "#VALUE!"], ["SUM(CHOOSE(1,A1:A3,B1:B3))", 6], ["CHOOSE(2.9,1,2,3)", 2],
  ["XOR(TRUE,FALSE)", true], ["XOR(TRUE,TRUE)", false], ["XOR(TRUE,TRUE,TRUE)", true], ["TRUE()", true], ["FALSE()", false],
]);
cases("text functions", [
  ['LEFT("hello",2)', "he"], ['LEFT("hello")', "h"], ['LEFT("hi",10)', "hi"], ['LEFT("hi",-1)', "#VALUE!"], ['RIGHT("hello",3)', "llo"], ['RIGHT("hello",0)', ""], ['RIGHT("hi")', "i"],
  ['MID("hello",2,3)', "ell"], ['MID("hello",10,2)', ""], ['MID("hello",0,2)', "#VALUE!"], ['UPPER("abc")', "ABC"], ['LOWER("ABC")', "abc"], ['PROPER("hello wORLD")', "Hello World"], ['PROPER("o\'neil mc-donald")'.replace("\\", ""), "O'Neil Mc-Donald"],
  ['TRIM("  a   b  ")', "a b"], ['CLEAN("a"&CHAR(7)&"b")', "ab"], ['EXACT("a","A")', false], ['EXACT("a","a")', true], ['REPT("ab",3)', "ababab"], ['REPT("a",-1)', "#VALUE!"], ["CHAR(65)", "A"], ["CHAR(0)", "#VALUE!"], ['CODE("A")', 65], ['CODE("")', "#VALUE!"],
  ['VALUE("12.5")', 12.5], ['VALUE("abc")', "#VALUE!"], ['VALUE("1,234")', 1234], ['VALUE("50%")', 0.5], ["VALUE(7)", 7],
  ['SUBSTITUTE("a-b-c","-","+")', "a+b+c"], ['SUBSTITUTE("a-b-c","-","+",2)', "a-b+c"], ['SUBSTITUTE("abc","","x")', "abc"], ['SUBSTITUTE("abc","z","x",1)', "abc"], ['REPLACE("abcdef",2,3,"X")', "aXef"],
  ['FIND("b","abc")', 2], ['FIND("B","abc")', "#VALUE!"], ['FIND("c","abcabc",4)', 6], ['SEARCH("B","abc")', 2], ['SEARCH("a?c","xxabc")', 3], ['SEARCH("*c","abc")', 1], ['SEARCH("z","abc")', "#VALUE!"],
  ['CONCATENATE("a",1,TRUE)', "a1TRUE"], ['TEXTJOIN(", ",TRUE,"a","","b")', "a, b"], ['TEXTJOIN("-",FALSE,"a","","b")', "a--b"], ['TEXTJOIN(",",TRUE,Data!A1:A6)', "apple,Banana,apricot,cherry,avocado"],
  ["SUM(LEN(Data!A1:A2))", 11], ["CONCAT(LEFT(Data!A1:A3,1))", "aBa"], ['UPPER(C1)&"!"', "HELLO!"], ['LEN(TRIM("  hi  "))', 2], ['LOWER(A4)', "x"],
]);

cases("TEXT", [
  ['TEXT(1234.5,"#,##0.00")', "1,234.50"], ['TEXT(0.256,"0%")', "26%"], ['TEXT(46357,"yyyy-mm-dd")', "2026-12-01"], ['TEXT("abc","0")', "abc"], ['TEXT(5,"000")', "005"], ['TEXT(TRUE,"0")', "TRUE"], ['TEXT(-1.5,"0.0")', "-1.5"], ['TEXT("12","0.00")', "12.00"],
  ['TEXT(46357,"dddd d mmmm yyyy")', "Tuesday 1 December 2026"], ['TEXT(0.75,"h:mm AM/PM")', "6:00 PM"], ['TEXT(1234.5,"$#,##0.00")', "$1,234.50"], ['TEXT(A1,"0.0")', "1.0"], ['TEXT(A9,"0.0")', "0.0"], ['"Total: "&TEXT(SUM(B1:B3),"#,##0")', "Total: 60"],
  ['TEXT(2.5,"0")', "3"], ['TEXT(1/3,"0.00")', "0.33"], ['TEXT(1234567,"0.0E+00")', "1.2E+06"], ["TEXT(1)", "#VALUE!"], ['TEXT(D1,"0")', "#N/A"],
]);
cases("lookup and reference", [
  ["VLOOKUP(3,Lookup!A1:C5,2,FALSE)", "three"], ["VLOOKUP(3,Lookup!A1:C5,3,0)", 30], ["VLOOKUP(9,Lookup!A1:C5,2,FALSE)", "#N/A"], ["VLOOKUP(2.5,Lookup!A1:C5,2)", "two"], ["VLOOKUP(0,Lookup!A1:C5,2)", "#N/A"], ["VLOOKUP(99,Lookup!A1:C5,2)", "five"],
  ["VLOOKUP(3,Lookup!A1:C5,4,FALSE)", "#REF!"], ["VLOOKUP(3,Lookup!A1:C5,0,FALSE)", "#VALUE!"], ['VLOOKUP("bob",Names!A1:B4,2,FALSE)', 200], ['VLOOKUP("c*",Names!A1:B4,2,FALSE)', 300], ["VLOOKUP(85,Grades!A1:B5,2,TRUE)", "B"], ["VLOOKUP(59,Grades!A1:B5,2)", "F"], ["VLOOKUP(100,Grades!A1:B5,2)", "A"],
  ["VLOOKUP(70,Grades!A1:B5,2,TRUE)", "C"], ["VLOOKUP(3,{1,\"a\";3,\"c\"},2,FALSE)".replace(/\\"/g, '"'), "c"],
  ["HLOOKUP(3,H!A1:E2,2,FALSE)", "c"], ["HLOOKUP(10,H!A1:E2,2)", "e"], ["HLOOKUP(0,H!A1:E2,2)", "#N/A"],
  ["MATCH(3,Lookup!A1:A5,0)", 3], ["MATCH(9,Lookup!A1:A5,0)", "#N/A"], ["MATCH(3.5,Lookup!A1:A5,1)", 3], ["MATCH(3.5,Lookup!A1:A5)", 3], ['MATCH("cat",Names!A1:A4,0)', 3], ['MATCH("C*",Names!A1:A4,0)', 3], ["MATCH(3,{5,4,3,2,1},-1)", 3], ["MATCH(0,Lookup!A1:A5,1)", "#N/A"], ["MATCH(3,H!A1:E1,0)", 3], ["MATCH(1,Lookup!A1:C5,0)", "#N/A"],
  ["XMATCH(3,Lookup!A1:A5)", 3], ["XLOOKUP(3,Lookup!A1:A5,Lookup!B1:B5)", "three"], ['XLOOKUP(9,Lookup!A1:A5,Lookup!B1:B5,"none")', "none"], ["XLOOKUP(9,Lookup!A1:A5,Lookup!B1:B5)", "#N/A"],
  ['XLOOKUP(3.5,Lookup!A1:A5,Lookup!B1:B5,"x",-1)', "three"], ['XLOOKUP(3.5,Lookup!A1:A5,Lookup!B1:B5,"x",1)', "four"], ['XLOOKUP("b*",Names!A1:A4,Names!B1:B4,0,2)', 200], ["XLOOKUP(2,Lookup!A1:A5,Lookup!C1:C5)+1", 21], ["XLOOKUP(3,H!A1:E1,H!A2:E2)", "c"], ["XLOOKUP(3,Lookup!A1:A5,Lookup!B1:B3)", "#VALUE!"], ["XLOOKUP(5,Lookup!A1:A5,Lookup!B1:B5,,0,-1)", "five"],
  ["LOOKUP(3.5,Lookup!A1:A5,Lookup!B1:B5)", "three"], ["LOOKUP(3,Lookup!A1:A5)", 3],
  ["INDEX(Lookup!A1:C5,2,3)", 20], ["SUM(INDEX(Lookup!A1:C5,0,3))", 150], ["SUM(INDEX(Lookup!A1:C5,2,0))", 22], ["INDEX(Lookup!A1:A5,4)", 4], ["INDEX(H!A1:E1,3)", 3], ["INDEX(Lookup!A1:C5,6,1)", "#REF!"], ["INDEX({1,2;3,4},2,1)", 3], ["INDEX(Lookup!B1:B5,MATCH(4,Lookup!A1:A5,0))", "four"],
  ["OFFSET(Lookup!A1,2,1)", "three"], ["SUM(OFFSET(Lookup!A1,0,2,5,1))", 150], ["OFFSET(Lookup!A1,-1,0)", "#REF!"], ["SUM(OFFSET(Lookup!A1,1,0,2,1))", 5],
  ['INDIRECT("Lookup!B3")', "three"], ['INDIRECT("A1")', 1], ['SUM(INDIRECT("Lookup!C1:C3"))', 60], ['INDIRECT("nonsense")', "#REF!"], ['INDIRECT("Nope!A1")', "#REF!"], ['INDIRECT("Lookup!A"&3)', 3],
  ["ROW(A5)", 5], ["COLUMN(C1)", 3], ["ROW()", 1], ["COLUMN()", 6], ["ROWS(Lookup!A1:C5)", 5], ["COLUMNS(Lookup!A1:C5)", 3], ["SUM(TRANSPOSE({1,2,3}))", 6], ["INDEX(TRANSPOSE({1,2,3}),3,1)", 3], ["ROW(Lookup!B7)", 7],
]);
cases("dates and times", [
  ["DATE(1900,1,1)", 1], ["DATE(1900,3,1)", 61], ["DATE(2000,1,1)", 36526], ["DATE(1970,1,1)", 25569], ["DATE(2026,12,1)", 46357], ["DATE(1900,3,1)-DATE(1900,2,28)", 2], ["DATE(2026,14,1)=DATE(2027,2,1)", true], ["DATE(2026,1,0)=DATE(2025,12,31)", true], ["DATE(2026,2,29)=DATE(2026,3,1)", true],
  ["DATE(99,1,1)=DATE(1999,1,1)", true], ["DATE(2026,-1,1)=DATE(2025,11,1)", true], ["DATE(10000,1,1)", "#NUM!"], ["DATE(-1,1,1)", "#NUM!"],
  ["YEAR(46357)", 2026], ["MONTH(46357)", 12], ["DAY(46357)", 1], ["YEAR(DATE(1900,1,1))", 1900], ["YEAR(-1)", "#NUM!"], ["WEEKDAY(46357)", 3], ["WEEKDAY(46357,2)", 2], ["WEEKDAY(46357,3)", 1], ["WEEKDAY(46361)", 7], ["WEEKDAY(46362,2)", 7], ["WEEKDAY(1)", 1],
  ["EDATE(DATE(2026,1,31),1)=DATE(2026,2,28)", true], ["EDATE(DATE(2026,3,15),-3)=DATE(2025,12,15)", true], ["EOMONTH(DATE(2026,2,10),0)=DATE(2026,2,28)", true], ["EOMONTH(DATE(2026,12,31),2)=DATE(2027,2,28)", true], ["EOMONTH(DATE(2024,1,5),1)=DATE(2024,2,29)", true],
  ['DATEDIF(DATE(2020,1,15),DATE(2026,3,10),"Y")', 6], ['DATEDIF(DATE(2020,1,15),DATE(2026,3,10),"M")', 73], ['DATEDIF(DATE(2020,1,15),DATE(2026,3,10),"YM")', 1], ['DATEDIF(DATE(2020,1,15),DATE(2026,3,10),"MD")', 23], ['DATEDIF(DATE(2026,3,10),DATE(2020,1,15),"Y")', "#NUM!"], ['DATEDIF(DATE(2026,1,1),DATE(2026,1,31),"D")', 30], ['DATEDIF(DATE(2026,1,1),DATE(2026,1,31),"Q")', "#NUM!"],
  ["DAYS(DATE(2026,12,25),DATE(2026,12,1))", 24], ["NETWORKDAYS(DATE(2026,12,1),DATE(2026,12,7))", 5], ["NETWORKDAYS(DATE(2026,12,1),DATE(2026,12,7),DATE(2026,12,2))", 4], ["NETWORKDAYS(DATE(2026,12,7),DATE(2026,12,1))", -5],
  ["TIME(12,0,0)", 0.5], ["TIME(25,0,0)", ap(1 / 24)], ["HOUR(0.75)", 18], ["MINUTE(0.51)", 14], ["SECOND(61/86400)", 1], ["HOUR(46357.5)", 12], ["TIME(0,0,-1)", "#NUM!"],
  ["TODAY()", 46357], ["NOW()", ap(46357 + 45000 / 86400)], ["INT(NOW())=TODAY()", true], ['DATEVALUE("2026-12-01")', 46357], ['DATEVALUE("x")', "#VALUE!"], ['DATEVALUE("2026-02-30")', "#VALUE!"], ["TODAY()+30", 46387], ["YEAR(TODAY())", 2026],
]);
cases("information", [
  ["ISNUMBER(A1)", true], ["ISNUMBER(A4)", false], ["ISTEXT(A4)", true], ["ISBLANK(A9)", true], ["ISBLANK(A1)", false], ["ISERROR(D1)", true], ["ISERROR(1/0)", true], ["ISERROR(1)", false], ["ISERR(D1)", false], ["ISERR(1/0)", true], ["ISNA(D1)", true], ["ISNA(1/0)", false],
  ["ISLOGICAL(A5)", true], ["ISEVEN(4)", true], ["ISODD(3)", true], ["ISEVEN(\"x\")".replace(/\\"/g, '"'), "#VALUE!"], ["N(5)", 5], ['N("x")', 0], ["N(TRUE)", 1], ["NA()", "#N/A"], ["TYPE(1)", 1], ['TYPE("a")', 2], ["TYPE(TRUE)", 4], ["TYPE(#N/A)", 16], ["TYPE(A1:A3)", 64], ["TYPE(A9)", 1],
  ["ISNUMBER(A1:A3)", true], ["SUMPRODUCT(--ISNUMBER(A1:A5))", 3], ["IF(ISERROR(D1),\"bad\",\"ok\")".replace(/\\"/g, '"'), "bad"], ["ISNONTEXT(A1)", true], ["ISREF(A1)", true], ["ISREF(5)", false], ["IF(ISBLANK(A9),\"empty\",A9)".replace(/\\"/g, '"'), "empty"],
]);
// translating a formula between languages
{
  const T = [["SUM(A1:A3,1.5)", "en", "it", "SOMMA(A1:A3;1,5)"], ["SOMMA(A1:A3;1,5)", "it", "en", "SUM(A1:A3,1.5)"], ['IF(A1>0,"a,b",TRUE)', "en", "it", 'SE(A1>0;"a,b";VERO)'], ["{1,2;3,4}", "en", "it", "{1\\2;3\\4}"], ["{1\\2;3\\4}", "it", "en", "{1,2;3,4}"],
    ["PIÙ.SE(A1=1;1;A1=2;2)", "it", "en", "IFS(A1=1,1,A1=2,2)"], ["sum(a1)", "it", "en", "SUM(a1)"], ["VAR.CAMP(A1:A3)", "it", "en", "VAR.S(A1:A3)"], ['CONTA.SE(A:A;">5")', "it", "en", 'COUNTIF(A:A,">5")'], ["1,5+2,25", "it", "en", "1.5+2.25"],
    ["A1 + B1", "en", "it", "A1 + B1"], ["'My Sheet'!A1", "en", "it", "'My Sheet'!A1"], ['"abc', "it", "en", null], ["MIN(1,2)", "en", "it", "MIN(1;2)"], ["SE(VERO;1;2)", "it", "en", "IF(TRUE,1,2)"], ["IF(A1,SUM(B1:B3),0.5)", "en", "it", "SE(A1;SOMMA(B1:B3);0,5)"],
    ["CERCA.VERT(2;A1:B5;2;FALSO)", "it", "en", "VLOOKUP(2,A1:B5,2,FALSE)"], ["GIORNI.LAVORATIVI.TOT(A1;B1)", "it", "en", "NETWORKDAYS(A1,B1)"]];
  let ok = true;
  for (const [text, from, to, want] of T) { const got = E.translate(text, from, to); if (got !== want) { ok = false; console.log(`FAIL  translate ${from}->${to}: ${text}\n      got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } }
  // every function with an Italian name round-trips, and an Italian formula evaluates
  for (const { en, local } of E.functionNames("it")) { if (E.translate(`${local}(1)`, "it", "en") !== `${en}(1)` && !(en === "VAR" || en === "VARP")) { ok = false; console.log("FAIL  round trip of " + en + " / " + local + " -> " + E.translate(`${local}(1)`, "it", "en")); } }
  const r = E.compile(E.translate("SOMMA(1;2;SE(1>0;3,5;0))", "it", "en")).run({ env, sheet: 0, row: 0, col: 0 });
  if (r !== 6.5) { ok = false; console.log("FAIL  an Italian formula gave " + r); }
  console.log(`${ok ? "PASS" : "FAIL"}  translating formulas between English and Italian (${T.length} cases, ${E.functionNames("it").length} function names)`); ok ? passed += T.length + 1 : failed++;
}
// shifting references when a formula is copied
{
  const T = [["A1+B2", 1, 0, "A2+B3"], ["A1+B2", 0, 1, "B1+C2"], ["$A$1+B2", 3, 3, "$A$1+E5"], ["A$1+$B2", 1, 1, "B$1+$B3"], ["SUM(A1:A3)", 0, 2, "SUM(C1:C3)"], ["SUM(A:A)", 0, 1, "SUM(B:B)"], ["SUM($A:A)", 0, 1, "SUM($A:B)"], ["SUM(1:2)", 2, 0, "SUM(3:4)"],
    ["Sheet2!A1*2", 1, 0, "Sheet2!A2*2"], ["'My Sheet'!B2", 1, 1, "'My Sheet'!C3"], ["A1", -1, 0, "#REF!"], ["A1+B1", 0, -1, "#REF!+A1"], ['"A1"&A1', 1, 0, '"A1"&A2'], ["LOG10(A1)", 1, 0, "LOG10(A2)"], ["LOG10", 1, 0, "LOG11"], ["1+1", 5, 5, "1+1"], ["A1", 0, 0, "A1"],
    ["XFD1", 0, 1, "#REF!"], ["A1048576", 1, 0, "#REF!"], ["IF(A1>0,B1,C1)", 2, 0, "IF(A3>0,B3,C3)"]];
  let ok = true;
  for (const [f, dr, dc, want] of T) { const got = E.shiftFormula(f, dr, dc); if (got !== want) { ok = false; console.log(`FAIL  shift ${f} by (${dr},${dc}): got ${got}, want ${want}`); } }
  const c = [["A1+B2", 1, "$A$1+B2"], ["$A$1", 1, "A$1"], ["A$1", 1, "$A1"], ["$A1", 1, "A1"]];     // F4 cycle
  let t = "A1+B2";
  const chain = []; for (let i = 0; i < 4; i++) { const r = E.cycleAbsolute(t, 1); chain.push(r.text); t = r.text; }
  if (chain.join("|") !== "$A$1+B2|A$1+B2|$A1+B2|A1+B2") { ok = false; console.log("FAIL  F4 cycle: " + chain.join("|")); }
  const refs = E.references("SUM(A1:B2,Sheet2!C3,D:D)+$E$5", "en").map(r => `${r.sheet || ""}${r.start}-${r.end}:${r.r1},${r.c1},${r.r2},${r.c2}`);
  const want = ["0-0"];
  if (refs.length !== 4 || refs[0] !== "4-9:0,0,1,1" || !refs[1].startsWith("Sheet2") || refs[2] !== "24-27:0,3,1048575,3" && !refs[2].includes("1048575")) { ok = false; console.log("FAIL  references: " + refs.join(" ; ")); }
  void c; void want;
  console.log(`${ok ? "PASS" : "FAIL"}  shifting, F4 cycling and listing the references of a formula (${T.length + 2} cases)`); ok ? passed += T.length + 2 : failed++;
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

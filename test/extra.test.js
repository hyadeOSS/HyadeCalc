// node test/extra.test.js — financial, statistics, matrices, text, bases, dates (values from Excel's documentation)
const assert = require("assert");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "functions/extra", "numfmt", "names", "shift"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
const data = { A1: -70000, A2: 12000, A3: 15000, A4: 18000, A5: 21000, A6: 26000, B1: 1, B2: 2, B3: 3, B4: 4, B5: 5, C1: 2, C2: 4, C3: 5, C4: 4, C5: 5, D1: 45292, D2: 45658, D3: 46023, E1: -10000, E2: 2750, E3: 4250, E4: 3250, E5: 2750 };
const cells = new Map(Object.entries(data).map(([k, v]) => { const p = M.parseRef(k); return [M.key(p.r, p.c), v]; }));
const env = { sheetIndex: () => 0, getValue: (s, r, c) => { const v = cells.get(M.key(r, c)); return v === undefined ? null : v; }, forEachCell: (s, r1, c1, r2, c2, fn) => { for (const [k, v] of cells) { const { r, c } = M.unkey(k); if (r >= r1 && r <= r2 && c >= c1 && c <= c2) fn(r, c, v); } }, now: () => new Date(2026, 11, 1), random: () => 0.5 };
let passed = 0, failed = 0;
const run = f => { const c = E.compile(f); if (!c.ok) return { parseError: c.message }; return c.run({ env, sheet: 0, row: 20, col: 8 }); };
const same = (got, want) => { if (want && want.approx !== undefined) return typeof got === "number" && Math.abs(got - want.approx) <= (want.tol || 1e-7) * Math.max(1, Math.abs(want.approx)); if (typeof want === "string" && E.CODES.includes(want)) return E.isErr(got) && got.err === want; return got === want; };
const ap = (n, tol) => ({ approx: n, tol });
function cases(group, list) { let bad = 0; for (const [f, want] of list) { const got = run(f); if (same(got, want)) passed++; else { failed++; bad++; console.log(`FAIL  ${group}: =${f}\n      got ${E.isErr(got) ? got.err : got && got.parseError ? "parse: " + got.parseError : JSON.stringify(got)}, want ${want && want.approx !== undefined ? want.approx : want}`); } } console.log(`${bad ? "FAIL" : "PASS"}  ${group} (${list.length} cases)`); }

cases("loans and savings", [
  ["PMT(0.08/12,10,10000)", ap(-1037.0320893591)], ["PMT(0.08/12,10,10000,0,1)", ap(-1030.1643)], ["PMT(0,10,1000)", -100], ["FV(0.06/12,10,-200,-500,1)", ap(2581.4033740601)], ["FV(0,10,-100)", 1000],
  ["PV(0.08/12,240,500)", ap(-59777.1458511)], ["NPER(0.12/12,-100,-1000,10000,1)", ap(59.6738656742)], ["NPER(0,-100,1000)", 10], ["RATE(48,-200,8000)", ap(0.0077014724882)],
  ["IPMT(0.1/12,1,36,8000)", ap(-66.6666666667)], ["PPMT(0.1/12,1,36,8000)", ap(-191.4708308840)], ["IPMT(0.1/12,1,36,8000,0,1)", 0],
  ["CUMIPMT(0.09/12,360,125000,1,1,0)", ap(-937.5)], ["CUMPRINC(0.09/12,360,125000,13,24,0)", ap(-934.1071234208)], ["EFFECT(0.0525,4)", ap(0.0535426673707)], ["NOMINAL(0.053543,4)", ap(0.0525, 1e-5)],
  ["SLN(30000,7500,10)", 2250], ["DDB(2400,300,10,1)", 480], ["DDB(2400,300,10,2)", 384], ["DDB(2400,300,10,10)", ap(22.1225472)], ["DB(1000000,100000,6,1,7)", ap(186083.33)], ["DB(1000000,100000,6,2,7)", ap(259639.4165)],
  ["NPV(0.1,-10000,3000,4200,6800)", ap(1188.4434123352)], ["IRR(A1:A6)", ap(0.0866309480365)], ["XNPV(0.09,E1:E3,D1:D3)", ap(-10000 + 2750 / Math.pow(1.09, 366 / 365) + 4250 / Math.pow(1.09, 731 / 365))],
  ["IRR({1,2,3})", "#NUM!"], ["PMT(0.1,0,100)", "#NUM!"],
]);
cases("regression and statistics", [
  ["SLOPE(C1:C5,B1:B5)", ap(0.6)], ["INTERCEPT(C1:C5,B1:B5)", ap(2.2)], ["RSQ(C1:C5,B1:B5)", ap(0.6)], ["FORECAST(6,C1:C5,B1:B5)", ap(5.8)], ["FORECAST.LINEAR(0,C1:C5,B1:B5)", ap(2.2)], ["COVARIANCE.P(B1:B5,C1:C5)", ap(1.2)], ["COVARIANCE.S(B1:B5,C1:C5)", ap(1.5)],
  ["SUMX2MY2({2,3,9},{6,5,11})", -88], ["SUMX2PY2({2,3,9},{6,5,11})", 276], ["SUMXMY2({2,3,9},{6,5,11})", 24], ["GEOMEAN(4,5,8,7,11,4,3)", ap(5.476987)], ["HARMEAN(4,5,8,7,11,4,3)", ap(5.028376)], ["AVEDEV(4,5,6,7,5,4,3)", ap(1.020408, 1e-6)], ["DEVSQ(4,5,8,7,11,4,3)", ap(48)],
  ["NORM.S.DIST(1.333333,TRUE)", ap(0.908788780274132)], ["NORM.DIST(42,40,1.5,TRUE)", ap(0.908788780274132)], ["NORM.DIST(42,40,1.5,FALSE)", ap(0.10934004978)], ["NORM.S.INV(0.908789)", ap(1.33333, 1e-5)], ["NORM.INV(0.908789,40,1.5)", ap(42, 1e-5)], ["NORM.S.INV(0.5)", ap(0, 1e-9)], ["NORM.S.INV(0.001)", ap(-3.090232306)],
  ["NORMSDIST(0)", 0.5], ["CONFIDENCE.NORM(0.05,2.5,50)", ap(0.692952)], ["PERCENTRANK({13,12,11,8,4,3,2,1,1,1},2)", ap(0.333)], ["PERCENTRANK({1,2,3,4},2.5)", ap(0.5)], ["STEYX(C1:C5,B1:B5)", ap(0.894427191)],
  ["SKEW(3,4,5,2,3,4,5,6,4,7)", ap(0.359543)], ["SLOPE({1,1},{2,2})", "#DIV/0!"], ["RSQ({1,2},{1})", "#N/A"],
]);
cases("matrices and FREQUENCY", [
  ["MDETERM({3,6,1;1,1,0;3,2,2})", ap(-7)], ["INDEX(MMULT({1,2;3,4},{5,6;7,8}),2,1)", 43], ["INDEX(MINVERSE({4,-1;2,3}),1,1)", ap(0.2142857143)], ["INDEX(MINVERSE({4,-1;2,3}),2,2)", ap(0.2857142857)], ["MINVERSE({1,2;2,4})", "#NUM!"], ["MMULT({1,2},{1,2})", "#VALUE!"],
  ["INDEX(FREQUENCY({79,85,78,85,50,81,95,88,97},{70,79,89}),1)", 1], ["INDEX(FREQUENCY({79,85,78,85,50,81,95,88,97},{70,79,89}),2)", 2], ["INDEX(FREQUENCY({79,85,78,85,50,81,95,88,97},{70,79,89}),4)", 2],
]);
cases("text and number bases", [
  ["UNICODE(\"A\")", 65], ["UNICODE(\"€\")", 8364], ["UNICHAR(9731)", "☃"], ["UNICHAR(0)", "#VALUE!"], ["NUMBERVALUE(\"2.500,27\",\",\",\".\")", ap(2500.27)], ["NUMBERVALUE(\"3.5%\")", ap(0.035)], ["NUMBERVALUE(\"x\")", "#VALUE!"],
  ["FIXED(1234.567,1)", "1,234.6"], ["FIXED(1234.567,-1,TRUE)", "1230"], ["FIXED(-1234.567)", "-1,234.57"], ["DOLLAR(1234.567)", "$1,234.57"], ["DOLLAR(-1234.567,0)", "($1,235)"], ["ROMAN(499)", "CDXCIX"], ["ROMAN(2026)", "MMXXVI"], ["ARABIC(\"MCMXCIX\")", 1999], ["ARABIC(\"abc\")", "#VALUE!"],
  ["BASE(255,16)", "FF"], ["BASE(7,2,8)", "00000111"], ["DECIMAL(\"FF\",16)", 255], ["DECIMAL(\"zz\",36)", 1295], ["DEC2BIN(9)", "1001"], ["DEC2BIN(9,8)", "00001001"], ["DEC2BIN(-100)", "1110011100"], ["DEC2HEX(255)", "FF"], ["DEC2HEX(-54)", "FFFFFFFFCA"], ["DEC2OCT(58)", "72"], ["BIN2DEC(\"1100100\")", 100], ["BIN2DEC(\"1111111111\")", -1],
  ["HEX2DEC(\"3DA408B9\")", 1034160313], ["HEX2DEC(\"FFFFFFFF5B\")", -165], ["OCT2DEC(\"54\")", 44], ["DEC2BIN(1024)", "#NUM!"],
  ["TEXTBEFORE(\"Red Riding Hood\",\" \")", "Red"], ["TEXTBEFORE(\"Red Riding Hood\",\" \",2)", "Red Riding"], ["TEXTBEFORE(\"Red Riding Hood\",\" \",-1)", "Red Riding"], ["TEXTAFTER(\"Red Riding Hood\",\" \")", "Riding Hood"], ["TEXTAFTER(\"Red Riding Hood\",\" \",-1)", "Hood"], ["TEXTAFTER(\"abc\",\"x\")", "#N/A"], ["TEXTAFTER(\"abc\",\"x\",1,0,0,\"none\")", "none"],
  ["INDEX(TEXTSPLIT(\"a,b,c\",\",\"),1,3)", "c"], ["INDEX(TEXTSPLIT(\"a,b;c,d\",\",\",\";\"),2,2)", "d"], ["INDEX(TEXTSPLIT(\"a,,c\",\",\",,TRUE),1,2)", "c"], ["INDEX(TEXTSPLIT(\"a,b;c\",\",\",\";\"),2,2)", "#N/A"], ["TEXTSPLIT(\"abc\",\",\")", "abc"],
]);
cases("dates", [
  ["WORKDAY(DATE(2026,12,1),10)", 46371], ["WORKDAY(DATE(2026,12,1),-1)", 46356], ["WORKDAY(DATE(2026,12,4),1)", 46363], ["NETWORKDAYS.INTL(DATE(2026,12,1),DATE(2026,12,31))", 23], ["NETWORKDAYS.INTL(DATE(2026,12,1),DATE(2026,12,31),11)", 27], ["NETWORKDAYS.INTL(DATE(2026,12,1),DATE(2026,12,31),\"0000011\",DATE(2026,12,24))", 22],
  ["YEARFRAC(DATE(2012,1,1),DATE(2012,7,30))", ap(0.5805555556)], ["YEARFRAC(DATE(2012,1,1),DATE(2012,7,30),3)", ap(0.5780821918)], ["YEARFRAC(DATE(2012,1,1),DATE(2012,7,30),1)", ap(0.5765027322)], ["YEARFRAC(DATE(2012,1,1),DATE(2012,7,30),2)", ap(0.5861111111)],
  ["ISOWEEKNUM(DATE(2012,3,9))", 10], ["ISOWEEKNUM(DATE(2027,1,1))", 53], ["WEEKNUM(DATE(2012,3,9))", 10], ["WEEKNUM(DATE(2012,3,9),2)", 11], ["WEEKNUM(DATE(2026,1,1))", 1], ["WEEKNUM(DATE(2012,3,9),21)", 10],
  ["AGGREGATE(9,6,{1,2,3})", 6], ["AGGREGATE(14,6,{3,5,1,9},2)", 5], ["AGGREGATE(4,0,{1,2,3})", 3], ["AGGREGATE(1,6,{1,#N/A,3})", 2],
]);
console.log(`\nextra: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

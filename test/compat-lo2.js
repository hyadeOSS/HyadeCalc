// Same idea as compat-lo.js for the newer functions: node test/compat-lo2.js OUTDIR, then convert compat2.xlsx with LibreOffice and run compat-compare2.py
const fs = require("fs"), path = require("path");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "functions/extra", "numfmt", "shift", "charts", "names", "tables", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
const JSZip = require(process.env.JSZIP || path.join(process.env.HYADEOS_DIR || path.join(__dirname, "../../hyadeoss/stable"), "desktop/assets/vendor/jszip.min.js"));
const W = require("../ide/xlsx-write.js"), out = process.argv[2];
const data = { A1: -70000, A2: 12000, A3: 15000, A4: 18000, A5: 21000, A6: 26000, B1: 1, B2: 2, B3: 3, B4: 4, B5: 5, C1: 2, C2: 4, C3: 5, C4: 4, C5: 5, D1: 45292, D2: 45658, D3: 46023, E1: -10000, E2: 2750, E3: 4250, E4: 3250, E5: 2750, G1: "Red Riding Hood", G2: "2.500,27" };
const F = ["PMT(0.08/12,10,10000)", "PMT(0.08/12,10,10000,0,1)", "PMT(0,10,1000)", "FV(0.06/12,10,-200,-500,1)", "PV(0.08/12,240,500)", "PV(0.05,10,-100,500,1)", "NPER(0.12/12,-100,-1000,10000,1)", "RATE(48,-200,8000)", "RATE(10,-100,700,0,1)",
  "IPMT(0.1/12,1,36,8000)", "IPMT(0.1/12,3,36,8000)", "IPMT(0.1/12,5,36,8000,0,1)", "IPMT(0.1/12,1,36,8000,0,1)", "PPMT(0.1/12,1,36,8000)", "PPMT(0.1/12,7,36,8000,500,1)", "CUMIPMT(0.09/12,360,125000,1,12,0)", "CUMPRINC(0.09/12,360,125000,13,24,0)", "EFFECT(0.0525,4)", "NOMINAL(0.053543,4)",
  "SLN(30000,7500,10)", "DDB(2400,300,10,1)", "DDB(2400,300,10,4,1.5)", "DB(1000000,100000,6,1,7)", "DB(1000000,100000,6,3,7)", "DB(1000000,100000,6,7,7)", "NPV(0.1,-10000,3000,4200,6800)", "NPV(0.08,A2:A6)", "IRR(A1:A6)", "IRR(E1:E5,0.2)", "XNPV(0.09,E1:E3,D1:D3)", "XIRR(E1:E3,D1:D3)",
  "SLOPE(C1:C5,B1:B5)", "INTERCEPT(C1:C5,B1:B5)", "RSQ(C1:C5,B1:B5)", "STEYX(C1:C5,B1:B5)", "FORECAST(6,C1:C5,B1:B5)", "COVARIANCE.P(B1:B5,C1:C5)", "COVARIANCE.S(B1:B5,C1:C5)", "GEOMEAN(4,5,8,7,11,4,3)", "HARMEAN(4,5,8,7,11,4,3)", "AVEDEV(4,5,6,7,5,4,3)", "DEVSQ(4,5,8,7,11,4,3)", "SKEW(3,4,5,2,3,4,5,6,4,7)",
  "NORM.S.DIST(1.3,TRUE)", "NORM.S.DIST(1.3,FALSE)", "NORM.DIST(42,40,1.5,TRUE)", "NORM.DIST(42,40,1.5,FALSE)", "NORM.S.INV(0.908789)", "NORM.S.INV(0.001)", "NORM.INV(0.3,40,1.5)", "NORM.INV(0.999999,0,1)", "CONFIDENCE.NORM(0.05,2.5,50)", "PERCENTRANK(A2:A6,16000)", "PERCENTRANK(A2:A6,12000)",
  "MDETERM({3,6,1;1,1,0;3,2,2})", "INDEX(MMULT({1,2;3,4},{5,6;7,8}),2,2)", "INDEX(MINVERSE({4,-1;2,3}),1,2)", "INDEX(FREQUENCY(A2:A6,{13000,20000}),2)",
  "UNICODE(\"€\")", "UNICHAR(9731)", "NUMBERVALUE(G2,\",\",\".\")", "FIXED(1234.567,1)", "FIXED(1234.567,-1,TRUE)", "ROMAN(2026)", "ARABIC(\"MCMXCIX\")", "BASE(255,16)", "BASE(7,2,8)", "DECIMAL(\"FF\",16)", "DEC2BIN(9,8)", "DEC2BIN(-100)", "DEC2HEX(-54)", "DEC2OCT(58)", "BIN2DEC(\"1111111111\")", "HEX2DEC(\"FFFFFFFF5B\")", "OCT2DEC(\"54\")",
  "TEXTBEFORE(G1,\" \")", "TEXTBEFORE(G1,\" \",-1)", "TEXTAFTER(G1,\" \")", "TEXTAFTER(G1,\" \",2)", "INDEX(TEXTSPLIT(G1,\" \"),1,3)",
  "WORKDAY(DATE(2026,12,1),10)", "WORKDAY(DATE(2026,12,1),-5)", "NETWORKDAYS.INTL(DATE(2026,12,1),DATE(2026,12,31))", "NETWORKDAYS.INTL(DATE(2026,12,1),DATE(2026,12,31),11)", "YEARFRAC(DATE(2012,1,1),DATE(2012,7,30))", "YEARFRAC(DATE(2012,1,1),DATE(2014,7,30),1)", "YEARFRAC(DATE(2012,1,1),DATE(2012,7,30),2)", "YEARFRAC(DATE(2012,1,1),DATE(2012,7,30),3)", "YEARFRAC(DATE(2012,1,31),DATE(2012,3,31),4)",
  "ISOWEEKNUM(DATE(2027,1,1))", "WEEKNUM(DATE(2012,3,9))", "WEEKNUM(DATE(2012,3,9),2)", "AGGREGATE(9,6,A1:A6)", "AGGREGATE(14,6,A2:A6,2)"];
const cells = {}; for (const [k, v] of Object.entries(data)) cells[k] = { v };
F.forEach((f, i) => { cells["J" + (i + 1)] = { f }; });
const wb = M.Workbook.fromJSON({ sheets: [{ name: "T", cells }] }, E.Engine);
const ours = F.map((f, i) => { const p = M.parseRef("J" + (i + 1)), c = wb.sheet(0).get(p.r, p.c); return E.isErr(c.v) ? c.v.err : c.v; });
fs.writeFileSync(path.join(out, "compat2-ours.json"), JSON.stringify({ F, ours }));
W.write(wb.toJSON(), { JSZip, omitValues: true }).then(({ bytes }) => { fs.writeFileSync(path.join(out, "compat2.xlsx"), bytes); console.log(F.length + " formulas written"); });

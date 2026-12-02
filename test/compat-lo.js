// Formula compatibility with LibreOffice: node test/compat-lo.js OUTDIR  → writes compat.xlsx (no cached values) and compat-ours.json
const fs = require("fs"), path = require("path");
for (const f of ["values", "lexer", "parser", "evaluator", "functions/core", "functions/math", "functions/stat", "functions/logic", "functions/text", "functions/lookup", "functions/datetime", "functions/info", "numfmt", "shift", "charts", "names", "graph"]) require(`../engine/${f}.js`);
const E = globalThis.HyadeCalcEngine, M = require("../ide/model.js");
const JSZip = require(process.env.JSZIP || path.join(process.env.HYADEOS_DIR || path.join(__dirname, "../../hyadeoss/stable"), "desktop/assets/vendor/jszip.min.js"));
const W = require("../ide/xlsx-write.js");
const out = process.argv[2];
const data = { A1: 10, A2: 20, A3: 30, A4: 40, A5: 50, B1: "apple", B2: "Banana", B3: "cherry", B4: "date", B5: "Elder", C1: 1.5, C2: -2.5, C3: 3.25, C4: 0, C5: 100 };
const F = ["SUM(A1:A5)", "AVERAGE(A1:A5)", "MIN(A1:A5)", "MAX(A1:A5)", "COUNT(A1:C5)", "COUNTA(A1:C5)", "PRODUCT(A1:A3)", "ABS(C2)", "ROUND(C3,1)", "ROUND(C2,0)", "ROUNDUP(C3,1)", "ROUNDDOWN(C3,1)", "INT(C2)", "TRUNC(C3)", "MOD(A5,7)", "MOD(-7,3)", "POWER(2,10)", "SQRT(A4)", "EXP(1)", "LN(10)", "LOG(100,10)", "LOG10(1000)", "PI()", "SIGN(C2)", "CEILING(4.2,1)", "FLOOR(4.8,1)", "FACT(6)", "GCD(12,18)", "LCM(4,6)", "SIN(1)", "COS(1)", "TAN(1)", "ATAN(1)", "DEGREES(PI())", "RADIANS(180)",
  "SUMIF(A1:A5,\">20\")", "SUMIF(B1:B5,\"*an*\",A1:A5)", "SUMIFS(A1:A5,A1:A5,\">10\",A1:A5,\"<50\")", "SUMPRODUCT(A1:A3,C1:C3)", "AVERAGEIF(A1:A5,\">=30\")", "COUNTIF(A1:A5,\">=30\")", "COUNTIFS(A1:A5,\">10\",C1:C5,\">0\")", "COUNTBLANK(D1:D5)", "MEDIAN(A1:A5)", "MODE(1,2,2,3)", "LARGE(A1:A5,2)", "SMALL(A1:A5,2)", "RANK(30,A1:A5)", "STDEV(A1:A5)", "STDEV.P(A1:A5)", "VAR(A1:A5)", "VAR.P(A1:A5)", "CORREL(A1:A5,C1:C5)", "PERCENTILE(A1:A5,0.3)", "QUARTILE(A1:A5,1)", "MAXIFS(A1:A5,A1:A5,\"<45\")", "MINIFS(A1:A5,A1:A5,\">15\")",
  "IF(A1>5,\"big\",\"small\")", "IFS(A1>100,\"a\",A1>5,\"b\")", "IFERROR(1/0,\"err\")", "IFNA(NA(),\"na\")", "AND(TRUE,A1>5)", "OR(FALSE,A1>50)", "NOT(TRUE)", "XOR(TRUE,TRUE)", "SWITCH(2,1,\"one\",2,\"two\",\"other\")", "CHOOSE(2,\"a\",\"b\",\"c\")",
  "LEN(B2)", "LEFT(B2,3)", "RIGHT(B2,2)", "MID(B2,2,3)", "UPPER(B1)", "LOWER(B2)", "PROPER(\"hello world\")", "TRIM(\"  a   b  \")", "CONCAT(B1,B2)", "CONCATENATE(B1,\"-\",B2)", "TEXTJOIN(\",\",TRUE,B1:B3)", "SUBSTITUTE(B1,\"p\",\"P\")", "REPLACE(B1,1,1,\"A\")", "FIND(\"a\",B3)", "SEARCH(\"A\",B3)", "REPT(\"ab\",3)", "TEXT(1234.5,\"#,##0.00\")", "TEXT(0.256,\"0.0%\")", "VALUE(\"12.5\")", "EXACT(B1,\"apple\")", "CHAR(65)", "CODE(\"A\")", "A1&B1", "\"a\"&1+2",
  "VLOOKUP(30,A1:C5,3,FALSE)", "VLOOKUP(35,A1:C5,3,TRUE)", "HLOOKUP(\"apple\",B1:C5,2,FALSE)", "XLOOKUP(40,A1:A5,C1:C5)", "INDEX(A1:C5,2,3)", "MATCH(30,A1:A5,0)", "MATCH(35,A1:A5,1)", "XMATCH(40,A1:A5)", "LOOKUP(25,A1:A5,C1:C5)", "ROW(B7)", "COLUMN(D2)", "ROWS(A1:C5)", "COLUMNS(A1:C5)", "OFFSET(A1,2,1)", "SUM(OFFSET(A1,1,0,3,1))", "INDIRECT(\"A3\")", "SUM(INDIRECT(\"A1:A3\"))",
  "DATE(2024,2,29)", "YEAR(DATE(2024,2,29))", "MONTH(DATE(2024,2,29))", "DAY(DATE(2024,2,29))", "WEEKDAY(DATE(2024,2,29))", "EDATE(DATE(2024,1,31),1)", "EOMONTH(DATE(2024,1,15),1)", "DATEDIF(DATE(2020,1,1),DATE(2024,6,15),\"Y\")", "DAYS(DATE(2024,3,1),DATE(2024,2,1))", "NETWORKDAYS(DATE(2024,1,1),DATE(2024,1,31))", "TIME(13,30,0)", "HOUR(0.75)", "MINUTE(0.51)", "SECOND(0.5001)", "DATE(2024,1,1)+30",
  "ISNUMBER(A1)", "ISTEXT(B1)", "ISBLANK(D1)", "ISERROR(1/0)", "ISNA(NA())", "ISLOGICAL(TRUE)", "ISEVEN(4)", "ISODD(4)", "N(5)", "TYPE(B1)",
  "1+2*3", "-2^2", "10%", "(1+2)*3", "\"1\"+\"2\"", "TRUE+1", "5/2", "2^0.5", "1=1.0", "\"a\"=\"A\"", "\"a\"<\"b\"", "A1>=10", "7-10", "1E3+1", "0.1+0.2", "100*1.1", "SUM(A1:A5)/COUNT(A1:A5)", "A1+A2*A3-A4/A5"];
const cells = {}; for (const [k, v] of Object.entries(data)) cells[k] = { v };
F.forEach((f, i) => { cells["F" + (i + 1)] = { f }; });
const wb = M.Workbook.fromJSON({ sheets: [{ name: "T", cells }] }, E.Engine);
const ours = F.map((f, i) => { const p = M.parseRef("F" + (i + 1)); const c = wb.sheet(0).get(p.r, p.c); return E.isErr(c.v) ? c.v.err : c.v; });
fs.writeFileSync(path.join(out, "compat-ours.json"), JSON.stringify({ F, ours }));
const doc = wb.toJSON();
W.write(doc, { JSZip, omitValues: true }).then(({ bytes }) => { fs.writeFileSync(path.join(out, "compat.xlsx"), bytes); console.log(F.length + " formulas written"); });

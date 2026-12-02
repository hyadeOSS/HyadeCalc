"""Independent checks of files written by HyadeCalc: python3 test/check_xlsx.py DIR  (DIR has rt-*.xlsx made by test/xlsx-write.test.js)"""
import sys, os, subprocess, tempfile, csv, glob
import openpyxl
d = sys.argv[1]; bad = 0
def ok(c, m):
    global bad
    print(("PASS  " if c else "FAIL  ") + m); bad += (not c)
for f in sorted(glob.glob(os.path.join(d, "rt-*.xlsx")) + [os.path.join(d, "hostile.xlsx")]):
    n = os.path.basename(f)
    try:
        wb = openpyxl.load_workbook(f); wv = openpyxl.load_workbook(f, data_only=True)
        ok(True, f"openpyxl opens {n}: sheets {wb.sheetnames}")
    except Exception as e:
        ok(False, f"openpyxl opens {n}: {e}"); continue
    for ws in wb.worksheets:
        ok(ws.max_row >= 1, f"{n}/{ws.title}: {ws.max_row} rows, {len(ws.merged_cells.ranges)} merges, freeze {ws.freeze_panes}, {len(ws._images)} images, {len(ws._charts)} charts")
# values + formulas of the basic workbook, as seen by openpyxl
f = os.path.join(d, "rt-basic.xlsx")
if os.path.exists(f):
    ws = openpyxl.load_workbook(f)["Data"]; wv = openpyxl.load_workbook(f, data_only=True)["Data"]
    ok(ws["D2"].value == "=B2*C2" and wv["D2"].value == 18, "formula D2 and its cached value")
    ok(ws["A5"].value == "Café ☕ & <co>", "unicode text")
f = os.path.join(d, "rt-objects.xlsx")
if os.path.exists(f):
    ws = openpyxl.load_workbook(f).worksheets[0]
    ok(len(ws._images) == 1 and len(ws._charts) == 10, f"objects.xlsx keeps 1 picture and 10 charts ({len(ws._images)}/{len(ws._charts)})")
f = os.path.join(d, "page.xlsx")
if os.path.exists(f):
    wb = openpyxl.load_workbook(f); ws = wb["My data"]; ps = ws.page_setup
    ok(ps.orientation == "landscape" and ps.paperSize == 8, f"openpyxl sees A3 landscape ({ps.paperSize}, {ps.orientation})")
    ok(ws.sheet_properties.pageSetUpPr is not None and ws.sheet_properties.pageSetUpPr.fitToPage and ps.fitToHeight == 0, "fit to width")
    ok(str(ws.print_area).replace("$", "") in ("'My data'!A1:D21", "A1:D21") , f"print area {ws.print_area}")
    ok(ws.print_title_rows.replace("$", "") == "1:2", f"title rows {ws.print_title_rows}")
    ok(ws.print_options.gridLines is True, "gridlines on")
    ok(abs(ws.page_margins.top - 2 / 2.54) < 0.01, f"top margin {ws.page_margins.top}")
    ok("Report &A" in (ws.oddHeader.center.text or ""), f"header {ws.oddHeader.center.text}")
    ok(wb["Plain"].page_setup.scale == 80, "scale 80")
f = os.path.join(d, "hidden.xlsx")
if os.path.exists(f):
    ws = openpyxl.load_workbook(f).worksheets[0]
    ok(ws.row_dimensions[2].hidden and ws.row_dimensions[6].hidden and not ws.row_dimensions[1].hidden, "hidden rows seen by openpyxl")
    ok(ws.column_dimensions["B"].hidden and ws.column_dimensions["C"].hidden, "hidden columns seen by openpyxl")
f = os.path.join(d, "filter.xlsx")
if os.path.exists(f):
    ws = openpyxl.load_workbook(f).worksheets[0]
    ok(ws.auto_filter.ref == "A1:B4", f"autofilter ref {ws.auto_filter.ref}")
    fc = ws.auto_filter.filterColumn
    ok(len(fc) == 1 and fc[0].colId == 1 and list(fc[0].filters.filter) == ["3"], "filter column kept the value 3")
    ok(ws.row_dimensions[3].hidden and not ws.row_dimensions[2].hidden, "the filtered-out row is hidden")
f = os.path.join(d, "rt-validation.xlsx")
if os.path.exists(f):
    ws = openpyxl.load_workbook(f).worksheets[0]
    dv = {str(r.sqref): r for r in ws.data_validations.dataValidation}
    ok(len(dv) == 8, f"{len(dv)} validation rules seen by openpyxl")
    ok(dv["B1"].type == "list" and dv["B1"].formula1 == '"Yes,No,Maybe"' and dv["B1"].errorTitle == "Oops" and dv["B1"].promptTitle == "Pick", "list with messages")
    ok(dv["B2"].formula1 == "$G$1:$G$3" and dv["B2"].showDropDown, "list from a range, arrow hidden")
    ok(dv["B3:B5"].type == "whole" and dv["B3:B5"].operator in (None, "between") and dv["B3:B5"].formula2 == "10" and dv["B3:B5"].errorStyle == "warning", "whole number between, warning")
    ok(dv["C1"].operator == "greaterThan" and dv["C1"].formula1 == "A10" and not dv["C1"].allow_blank, "decimal > formula")
    ok(dv["C4"].type == "custom" and dv["C4"].formula1 == "COUNTIF($C$4:$C$9,C4)=1", "custom formula")
    ok(not dv["D1"].showErrorMessage, "no error alert kept")
f = os.path.join(d, "rt-conditional.xlsx")
if os.path.exists(f):
    ws = openpyxl.load_workbook(f).worksheets[0]
    rules = [(str(rng.sqref), r) for rng, lst in ws.conditional_formatting._cf_rules.items() for r in lst]
    ok(len(rules) == 15, f"{len(rules)} conditional rules seen by openpyxl")
    kinds = sorted(r.type for _, r in rules)
    ok(kinds.count("cellIs") == 2 and kinds.count("colorScale") == 2 and "dataBar" in kinds and kinds.count("iconSet") == 2 and "top10" in kinds and "expression" in kinds and "duplicateValues" in kinds, "rule kinds: " + ",".join(sorted(set(kinds))))
    red = [r for _, r in rules if r.type == "cellIs" and r.operator == "greaterThan"][0]
    ok(red.dxf is not None and red.dxf.font.b and red.dxf.fill.bgColor.rgb in ("FFFFC7CE", "00FFC7CE"), "the red format kept its fill and bold")
    ok(any(r.type == "expression" and r.stopIfTrue for _, r in rules), "stopIfTrue kept")
    ok(sorted(r.priority for _, r in rules) == list(range(1, 16)), "priorities 1..15")
f = os.path.join(d, "rt-tables.xlsx")
if os.path.exists(f):
    ws = openpyxl.load_workbook(f).worksheets[0]
    tb = ws.tables
    ok(sorted(tb.keys()) == ["Plain", "Sales"], f"tables seen by openpyxl: {sorted(tb.keys())}")
    ok(tb["Sales"].ref == "A1:D5" and tb["Sales"].totalsRowCount == 1 and tb["Sales"].tableStyleInfo.name == "TableStyleMedium7", "Sales: range, totals row, style")
    ok(tb["Plain"].tableStyleInfo.showRowStripes in (False, 0), "Plain: no banded rows")
    ok([c.name for c in tb["Sales"].tableColumns] == ["Item", "Qty", "Price", "Line"], "column names match the headers")
f = os.path.join(d, "spill.xlsx")
if os.path.exists(f):
    ws = openpyxl.load_workbook(f).worksheets[0]
    a1 = ws["A1"].value
    ok(getattr(a1, "ref", None) == "A1:B3" and "SEQUENCE" in (getattr(a1, "text", "") or ""), f"A1 is an array formula over A1:B3 ({getattr(a1, 'ref', a1)})")
    wv = openpyxl.load_workbook(f, data_only=True).worksheets[0]
    ok(wv["B3"].value == 6 and wv["D1"].value == 21, "the cached values of the spilled cells are there")
# LibreOffice: open, recalc and convert to CSV and PDF
soffice = subprocess.run("which soffice libreoffice", shell=True, capture_output=True, text=True).stdout.split()
if soffice:
    out = tempfile.mkdtemp()
    for n in ["rt-basic.xlsx", "rt-styles.xlsx", "rt-objects.xlsx", "rt-validation.xlsx", "rt-conditional.xlsx", "rt-tables.xlsx", "hostile.xlsx"]:
        p = os.path.join(d, n)
        if not os.path.exists(p): continue
        for fmt in ("csv", "pdf"):
            r = subprocess.run([soffice[0], "--headless", "--convert-to", fmt, "--outdir", out, p], capture_output=True, text=True, timeout=180)
            o = os.path.join(out, n.rsplit(".", 1)[0] + "." + fmt)
            ok(os.path.exists(o) and os.path.getsize(o) > 0, f"LibreOffice converts {n} to {fmt}")
    c = os.path.join(out, "rt-basic.csv")
    if os.path.exists(c):
        rows = list(csv.reader(open(c, encoding="utf-8")))
        ok(rows[1][3] in ("18", "18.00") or float(rows[1][3]) == 18, f"LibreOffice recalculates D2 = {rows[1][3]}")
else:
    print("SKIP  LibreOffice not found")
print("failed:", bad); sys.exit(1 if bad else 0)

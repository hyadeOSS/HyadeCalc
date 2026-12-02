# Makes the .xlsx files the reader tests use, with xlsxwriter (an independent writer): python3 test/fixtures/make.py
import datetime, os, io
import xlsxwriter
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
def path(name): return os.path.join(HERE, name)

# a small picture
img = Image.new("RGB", (120, 80), "#2fd39a"); d = ImageDraw.Draw(img); d.rectangle([20, 20, 100, 60], fill="#ffffff"); img.save(path("pic.png"))

# ---------------------------------------------------------------- basic values and formulas
wb = xlsxwriter.Workbook(path("basic.xlsx"))
ws = wb.add_worksheet("Data")
ws.write("A1", "Item"); ws.write("B1", "Qty"); ws.write("C1", "Price"); ws.write("D1", "Total")
rows = [("Bread", 12, 1.5), ("Milk", 8, 0.99), ("Rent", 1, 900), ("Café ☕ & <co>", 3, 2.25)]
for i, (a, b, c) in enumerate(rows, start=2):
    ws.write(f"A{i}", a); ws.write(f"B{i}", b); ws.write(f"C{i}", c); ws.write_formula(f"D{i}", f"=B{i}*C{i}", None, b * c)
ws.write_formula("D6", "=SUM(D2:D5)", None, sum(b * c for _, b, c in rows))
ws.write_boolean("A8", True); ws.write_boolean("B8", False)
ws.write_formula("A9", "=1/0", None, "#DIV/0!")
ws.write_formula("B9", '=IF(B2>10,"many","few")', None, "many")
ws.write("A10", "  leading spaces  "); ws.write("A11", "line1\nline2"); ws.write_string("A12", "007"); ws.write_string("A13", "=not a formula")
ws.write_blank("A14", None)
date_fmt = wb.add_format({"num_format": "yyyy-mm-dd"}); time_fmt = wb.add_format({"num_format": "hh:mm"}); both = wb.add_format({"num_format": "dd/mm/yyyy hh:mm"})
ws.write_datetime("A16", datetime.datetime(2026, 12, 1), date_fmt); ws.write_datetime("B16", datetime.datetime(2026, 12, 1, 12, 30), time_fmt); ws.write_datetime("C16", datetime.datetime(2026, 12, 1, 18, 45), both)
ws.write_datetime("A17", datetime.datetime(1900, 3, 1), date_fmt)
ws.write("A19", 1.0000000000000002); ws.write("B19", 1e-10); ws.write("C19", 123456789012345.0); ws.write("D19", -0.5)
ws.write_formula("A20", "=Data!A1&\"-\"&Other!A1", None, "Item-from other")
ws2 = wb.add_worksheet("Other"); ws2.write("A1", "from other")
# shared formula: xlsxwriter has no shared formulas, so the shared-formula test builds its own XML in the Node test
wb.close()

# ---------------------------------------------------------------- styles
wb = xlsxwriter.Workbook(path("styles.xlsx"))
ws = wb.add_worksheet("Styles")
def f(**k): return wb.add_format(k)
cases = [
    ("bold", f(bold=True)), ("italic", f(italic=True)), ("underline", f(underline=1)), ("strike", f(font_strikeout=True)),
    ("Arial 14", f(font_name="Arial", font_size=14)), ("Courier 9", f(font_name="Courier New", font_size=9)), ("red text", f(font_color="#E5484D")), ("yellow fill", f(bg_color="#FFB224")),
    ("center", f(align="center")), ("right", f(align="right")), ("top", f(valign="top")), ("middle", f(valign="vcenter")), ("indent 2", f(indent=2)),
    ("wrap this long text please", f(text_wrap=True)),
    ("thin box", f(border=1)), ("medium box", f(border=2)), ("thick box", f(border=5)), ("dashed", f(border=3)), ("dotted", f(border=4)), ("top red", f(top=1, top_color="#FF0000")),
    ("bold+fill+border", f(bold=True, bg_color="#12A594", font_color="#FFFFFF", border=1, align="center")),
]
for i, (text, fmt) in enumerate(cases): ws.write(i, 0, text, fmt)
numfmts = [(1234.5678, "0"), (1234.5678, "0.00"), (1234.5678, "#,##0"), (1234.5678, "#,##0.00"), (0.256, "0%"), (0.256, "0.00%"), (12345.678, "0.00E+00"), (1.5, "# ?/?"), (1234.5, '"$"#,##0.00'), (-1234.5, "#,##0.00;[Red]-#,##0.00"), (46357, "d mmmm yyyy"), (0.75, "h:mm AM/PM"), (46357, "dddd")]
for i, (v, code) in enumerate(numfmts): ws.write(i, 1, v, wb.add_format({"num_format": code}))
ws.set_column("A:A", 24)
wb.close()

# ---------------------------------------------------------------- layout
wb = xlsxwriter.Workbook(path("layout.xlsx"))
ws = wb.add_worksheet("Layout")
ws.set_column("A:A", 30); ws.set_column("B:C", 12); ws.set_row(1, 45); ws.set_row(3, 30)
ws.merge_range("A1:C1", "Merged title", wb.add_format({"bold": True, "align": "center", "bg_color": "#30A46C", "font_color": "#FFFFFF"}))
ws.merge_range("A3:A4", "Tall"); ws.write("B2", "x")
for r in range(5, 15): ws.write(r, 0, f"row {r + 1}"); ws.write(r, 1, r * 10)
ws.freeze_panes(1, 1)
ws2 = wb.add_worksheet("Second"); ws2.write("A1", "second"); ws2.freeze_panes(2, 0)
ws3 = wb.add_worksheet("Hidden one"); ws3.write("A1", "secret"); ws3.hide()
wb.close()

# ---------------------------------------------------------------- pictures and charts
wb = xlsxwriter.Workbook(path("objects.xlsx"))
ws = wb.add_worksheet("Charts")
ws.write_row("A1", ["Item", "Q1", "Q2", "Q3"])
data = [("Bread", 120, 135, 150), ("Milk", 80, 95, 90), ("Rent", 900, 900, 900), ("Power", 140, 120, 110)]
for i, row in enumerate(data, start=2): ws.write_row(f"A{i}", row)
def series(chart, cols):
    for col in cols:
        chart.add_series({"name": f"=Charts!${col}$1", "categories": "=Charts!$A$2:$A$5", "values": f"=Charts!${col}$2:${col}$5"})
specs = [("column", {}, "Column chart"), ("bar", {}, "Bar chart"), ("line", {}, "Line chart"), ("area", {}, "Area chart"), ("pie", {}, "Pie chart"), ("doughnut", {}, "Doughnut chart"), ("radar", {}, "Radar chart"), ("column", {"subtype": "stacked"}, "Stacked columns")]
for i, (kind, extra, title) in enumerate(specs):
    ch = wb.add_chart({"type": kind, **extra})
    series(ch, ["B"] if kind in ("pie", "doughnut") else ["B", "C", "D"])
    ch.set_title({"name": title}); ch.set_legend({"position": "right" if kind != "bar" else "none"})
    if kind in ("column", "bar", "line", "area"): ch.set_x_axis({"name": "Items"}); ch.set_y_axis({"name": "Amount"})
    ws.insert_chart(6 + (i % 4) * 16 if False else f"F{2 + i * 16}", ch, {"x_offset": 10, "y_offset": 5, "x_scale": 1.0, "y_scale": 1.0})
sc = wb.add_chart({"type": "scatter"}); sc.add_series({"name": "XY", "categories": "=Charts!$B$2:$B$5", "values": "=Charts!$C$2:$C$5"}); sc.set_title({"name": "Scatter"}); ws.insert_chart("P2", sc)
lbl = wb.add_chart({"type": "column"}); lbl.add_series({"name": "=Charts!$B$1", "categories": "=Charts!$A$2:$A$5", "values": "=Charts!$B$2:$B$5", "data_labels": {"value": True}, "fill": {"color": "#FF8A4C"}}); lbl.set_legend({"none": True}); ws.insert_chart("P18", lbl)
ws.insert_image("A8", path("pic.png"), {"x_offset": 5, "y_offset": 5, "description": "A green picture"})
wb.close()

# ---------------------------------------------------------------- the 1904 date system
wb = xlsxwriter.Workbook(path("date1904.xlsx"), {"date_1904": True})
ws = wb.add_worksheet("D"); df = wb.add_format({"num_format": "yyyy-mm-dd"})
ws.write_datetime("A1", datetime.datetime(2026, 12, 1), df); ws.write("B1", 5)
wb.close()
# ---------------------------------------------------------------- data validation
wb = xlsxwriter.Workbook(path("validation.xlsx"))
ws = wb.add_worksheet("V")
for i, v in enumerate(["red", "green", "blue"]): ws.write(i, 6, v)
ws.write("A1", "list literal"); ws.data_validation("B1", {"validate": "list", "source": ["Yes", "No", "Maybe"], "input_title": "Pick", "input_message": "Choose one", "error_title": "Oops", "error_message": "Not in list"})
ws.data_validation("B2", {"validate": "list", "source": "=$G$1:$G$3", "dropdown": False})
ws.data_validation("B3:B5", {"validate": "integer", "criteria": "between", "minimum": 1, "maximum": 10, "error_type": "warning", "error_message": "1 to 10"})
ws.data_validation("C1", {"validate": "decimal", "criteria": ">", "value": "=A10", "ignore_blank": False})
ws.data_validation("C2", {"validate": "date", "criteria": ">=", "value": datetime.date(2026, 1, 1), "error_type": "information"})
ws.data_validation("C3", {"validate": "length", "criteria": "<=", "value": 5})
ws.data_validation("C4", {"validate": "custom", "value": "=COUNTIF($C$4:$C$9,C4)=1"})
ws.data_validation("D1", {"validate": "integer", "criteria": "not between", "minimum": 0, "maximum": 9, "show_error": False})
wb.close()
# ---------------------------------------------------------------- conditional formatting
wb = xlsxwriter.Workbook(path("conditional.xlsx"))
ws = wb.add_worksheet("C")
for i in range(10): ws.write(i, 0, i * 10); ws.write(i, 1, "item %d" % i); ws.write(i, 2, [3, 1, 3, 5, 5, 7, 9, 2, 8, 4][i])
red = wb.add_format({"bg_color": "#FFC7CE", "font_color": "#9C0006", "bold": True}); green = wb.add_format({"font_color": "#006100", "italic": True})
ws.conditional_format("A1:A10", {"type": "cell", "criteria": ">", "value": 50, "format": red})
ws.conditional_format("A1:A10", {"type": "cell", "criteria": "between", "minimum": 10, "maximum": 30, "format": green})
ws.conditional_format("B1:B10", {"type": "text", "criteria": "containing", "value": "item 1", "format": red})
ws.conditional_format("B1:B10", {"type": "text", "criteria": "begins with", "value": "item", "format": green})
ws.conditional_format("C1:C10", {"type": "top", "value": 2, "format": red})
ws.conditional_format("C1:C10", {"type": "bottom", "value": 30, "criteria": "%", "format": green})
ws.conditional_format("C1:C10", {"type": "average", "criteria": "above", "format": green})
ws.conditional_format("C1:C10", {"type": "duplicate", "format": red})
ws.conditional_format("D1:D10", {"type": "blanks", "format": red})
ws.conditional_format("E1:E10", {"type": "formula", "criteria": "=$A1>$C1*10", "format": green, "stop_if_true": True})
ws.conditional_format("F1:F10", {"type": "3_color_scale", "min_color": "#F8696B", "mid_color": "#FFEB84", "max_color": "#63BE7B"})
ws.conditional_format("G1:G10", {"type": "2_color_scale", "min_color": "#FFFFFF", "max_color": "#5A8AC6"})
ws.conditional_format("H1:H10", {"type": "data_bar", "bar_color": "#638EC6"})
ws.conditional_format("I1:I10", {"type": "icon_set", "icon_style": "3_arrows", "reverse_icons": True, "icons_only": True})
ws.conditional_format("J1:J10", {"type": "icon_set", "icon_style": "4_traffic_lights", "icons": [{"criteria": ">=", "type": "number", "value": 90}, {"criteria": ">=", "type": "number", "value": 50}, {"criteria": ">=", "type": "number", "value": 10}]})
for r in range(10):
    for c in range(5, 10): ws.write(r, c, r * (c - 4) * 10)
wb.close()
# ---------------------------------------------------------------- tables
wb = xlsxwriter.Workbook(path("tables.xlsx"))
ws = wb.add_worksheet("T")
rows = [("Item", "Qty", "Price"), ("Bread", 2, 3.0), ("Milk", 4, 1.5), ("Rent", 1, 900.0)]
ws.add_table("A1:D5", {"name": "Sales", "style": "Table Style Medium 7", "total_row": True, "columns": [{"header": "Item", "total_string": "Total"}, {"header": "Qty", "total_function": "sum"}, {"header": "Price", "total_function": "sum"}, {"header": "Line", "formula": "=[@Qty]*[@Price]", "total_function": "sum"}], "data": [list(r) for r in rows[1:]] + [["", "", ""]]})
ws.write("G1", "Sum"); ws.write_formula("H1", "=SUM(Sales[Qty])")
ws.add_table("A10:B13", {"name": "Plain", "style": "Table Style Medium 3", "autofilter": True, "banded_rows": False, "columns": [{"header": "A"}, {"header": "B"}], "data": [[1, 2], [3, 4], [5, 6]]})
wb.close()
# ---------------------------------------------------------------- sparklines
wb = xlsxwriter.Workbook(path("sparklines.xlsx"))
ws = wb.add_worksheet("Spark")
data = [[1, 3, 2, 5, 4], [5, 4, -3, 2, 1], [2, 2, -2, 3, -4]]
for r, row in enumerate(data):
    for c, v in enumerate(row): ws.write(r, c, v)
ws.add_sparkline("F1", {"range": "Spark!A1:E1", "type": "line", "series_color": "#1F77B4", "markers": True})
ws.add_sparkline("F2", {"range": "Spark!A2:E2", "type": "column", "series_color": "#2CA02C", "negative_color": "#D62728"})
ws.add_sparkline("F3", {"range": "Spark!A3:E3", "type": "win_loss", "series_color": "#9467BD"})
wb.close()
print("fixtures written")

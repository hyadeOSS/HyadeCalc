import csv, json, sys, math
d = sys.argv[1]; o = json.load(open(d + "/compat-ours.json"))
rows = list(csv.reader(open(d + "/lo/compat-T.csv", encoding="utf-8")))
def col(i): return rows[i][5] if i < len(rows) and len(rows[i]) > 5 else ""
diff = 0
for i, (f, ours) in enumerate(zip(o["F"], o["ours"])):
    lo = col(i)
    if isinstance(ours, bool): ours = "TRUE" if ours else "FALSE"
    try: a = float(ours); b = float(lo); same = math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)
    except (ValueError, TypeError): same = str(ours) == lo
    if not same: diff += 1; print(f"DIFF  {f}: ours={ours!r} libreoffice={lo!r}")
print(f"{len(o['F']) - diff}/{len(o['F'])} formulas give the same result in LibreOffice"); sys.exit(1 if diff else 0)

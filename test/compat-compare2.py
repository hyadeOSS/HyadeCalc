import csv, json, sys, math
d = sys.argv[1]; o = json.load(open(d + "/compat2-ours.json"))
rows = list(csv.reader(open(d + "/lo2/compat2-T.csv", encoding="utf-8")))
col = lambda i: rows[i][9] if i < len(rows) and len(rows[i]) > 9 else ""
diff = 0
for i, (f, ours) in enumerate(zip(o["F"], o["ours"])):
    lo = col(i)
    try:
        a = float(ours); t = lo.replace(",", ""); b = float(t[:-1]) / 100 if t.endswith("%") else float(t); same = math.isclose(a, b, rel_tol=2e-6, abs_tol=2e-9)
    except (ValueError, TypeError): same = str(ours) == lo
    if not same: diff += 1; print(f"DIFF  {f}: ours={ours!r} libreoffice={lo!r}")
print(f"{len(o['F']) - diff}/{len(o['F'])} formulas give the same result in LibreOffice"); sys.exit(1 if diff else 0)

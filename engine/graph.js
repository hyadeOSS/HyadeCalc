// The dependency graph and the incremental recalculation.
// Every formula registers what it reads: single cells, and ranges (kept in an index, so
// SUM(A1:A100000) is one entry and not a hundred thousand edges). When a cell changes, only the
// formulas that depend on it, directly or through other formulas, are evaluated again, in an
// order where every formula comes after the ones it reads. Formulas that can't be ordered are
// part of a loop: they get #CIRC!.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, MAX_COLS, MAX_ROWS } = E;
  const SPAN = 17179869184;                              // 2^34 > rows * columns, so id = sheet * SPAN + r * MAX_COLS + c
  const idOf = (s, r, c) => s * SPAN + r * MAX_COLS + c;
  const fromId = id => { const s = Math.floor(id / SPAN), rest = id - s * SPAN; return { s, r: Math.floor(rest / MAX_COLS), c: rest % MAX_COLS }; };
  const NARROW = 32;                                     // ranges up to this many columns are indexed per column

  class Engine {
    // wb: anything with .sheets = [{ name, cells: Map, get(r, c) }]
    // options.locale: "en" | "it", for TEXT() and the separators it writes
    constructor(wb, options) {
      this.wb = wb; this.locale = (options && options.locale) || "en";
      this.formulas = new Map();                         // id -> { id, s, r, c, text, comp, exact: [ids], ranges: [entries] }
      this.exact = new Map();                            // cell id -> Set(formula ids that read that cell)
      this.index = [];                                   // per sheet: { cols: Map(col -> Set(entry)), wide: Set(entry) }
      this.volatile = new Set();
      this.compiled = new Map();                         // formula text -> compiled
      this.evalCount = 0; this.circular = 0;
      this.spillReaders = new Map(); this.spills = new Map(); this.spillChanged = []; this._spillDepth = 0;           // formulas whose result fills cells around them
      this.colVer = new Map(); this.colStats = new Map(); this.maxRow = [];   // per-column running totals, for big ranges
      this.ctx = { env: this._env(), sheet: 0, row: 0, col: 0 };
    }

    // Totals of a big range from per-column prefix sums, so SUM(A1:A100000) doesn't read 100 000 cells each time.
    // Returns null when the range is small (the plain loop is exact and fast) or too wide.
    _aggregate(s, r1, c1, r2, c2) {
      if ((r2 - r1 + 1) * (c2 - c1 + 1) < 2000 || c2 - c1 > 15) return null;
      const sh = this.wb.sheets[s]; if (!sh) return null;
      let sum = 0, count = 0;
      for (let c = c1; c <= c2; c++) {
        const st = this._colStats(s, c), last = Math.min(r2, st.n - 1);
        if (r1 > last) continue;
        if (st.errRows.length) for (const r of st.errRows) if (r >= r1 && r <= last) return { error: sh.get(r, c).v };
        sum += st.sum[last + 1] - st.sum[r1]; count += st.cnt[last + 1] - st.cnt[r1];
      }
      return { sum, count };
    }
    _colStats(s, c) {
      const key = s * MAX_COLS + c, ver = this.colVer.get(key) || 0;
      let st = this.colStats.get(key);
      if (st && st.ver === ver) return st;
      const n = (this.maxRow[s] === undefined ? -1 : this.maxRow[s]) + 1, cells = this.wb.sheets[s].cells;
      const sum = new Float64Array(n + 1), cnt = new Int32Array(n + 1), errRows = [];
      for (let r = 0; r < n; r++) {
        const cell = cells.get(r * MAX_COLS + c); let a = 0, b = 0;
        if (cell) { const v = cell.v; if (typeof v === "number") { a = v; b = 1; } else if (v instanceof E.XlError) errRows.push(r); }
        sum[r + 1] = sum[r] + a; cnt[r + 1] = cnt[r] + b;
      }
      st = { ver, n, sum, cnt, errRows };
      this.colStats.delete(key); this.colStats.set(key, st);
      if (this.colStats.size > 24) this.colStats.delete(this.colStats.keys().next().value);      // keep memory small on small computers
      return st;
    }
    _touch(s, r, c, filled) {
      const key = s * MAX_COLS + c; this.colVer.set(key, (this.colVer.get(key) || 0) + 1);
      if (filled && (this.maxRow[s] === undefined || r > this.maxRow[s])) this.maxRow[s] = r;
    }

    _env() {
      const wb = this.wb, self = this;
      return {
        aggregate: (s, r1, c1, r2, c2) => self._aggregate(s, r1, c1, r2, c2),
        numberLocale: () => self.locale === "it" ? { decimal: ",", thousands: ".", codeDecimal: ",", codeThousands: ".", locale: "it" } : { decimal: ".", thousands: ",", codeDecimal: ".", codeThousands: ",", locale: "en" },
        sheetIndex: name => { const low = String(name).toLowerCase(); return wb.sheets.findIndex(s => s.name.toLowerCase() === low); },
        getValue: (s, r, c) => { const sh = wb.sheets[s]; if (!sh) return ERR.REF; const cell = sh.get(r, c); if (!cell) return null; return cell.v === undefined ? null : cell.v; },
        forEachCell: (s, r1, c1, r2, c2, fn) => {
          const sh = wb.sheets[s]; if (!sh) return;
          const area = (r2 - r1 + 1) * (c2 - c1 + 1);
          if (area <= sh.cells.size) { const cells = sh.cells; for (let r = r1; r <= r2; r++) { const base = r * MAX_COLS; for (let c = c1; c <= c2; c++) { const cell = cells.get(base + c); if (cell !== undefined && cell.v !== undefined && cell.v !== null) fn(r, c, cell.v); } } }
          else for (const [k, cell] of sh.cells) { const r = Math.floor(k / MAX_COLS), c = k % MAX_COLS; if (r >= r1 && r <= r2 && c >= c1 && c <= c2 && cell.v !== undefined && cell.v !== null) fn(r, c, cell.v); }
        },
        spillRange: (s, r, c) => { const sp = self.spills.get(idOf(s, r, c)); return sp && !sp.blocked ? { r1: r, c1: c, r2: r + sp.rows - 1, c2: c + sp.cols - 1 } : null; },
                rowHidden: (s, r, manual) => { const ax = wb.sheets[s] && wb.sheets[s].rows; return !!ax && (ax.isFiltered(r) || (manual && ax.isHidden(r))); },
        now: () => new Date(), random: () => Math.random()
      };
    }

    // ------------------------------------------------------------------ registering what a formula reads
    _sheetOf(ref, home) { return ref.sheet == null ? home : this.ctx.env.sheetIndex(ref.sheet); }
    _register(f) {
      f.exact = []; f.ranges = [];
      for (const ref of f.comp.refs) {
        if (ref.name) continue;
        const s = this._sheetOf(ref, f.s);
        if (s < 0) continue;
        if (ref.spill) { const list = this.spillReaders.get(f.id) || []; list.push({ s, r: ref.r1, c: ref.c1, fid: f.id }); this.spillReaders.set(f.id, list); }
        if (ref.r1 === ref.r2 && ref.c1 === ref.c2) {
          const key = idOf(s, ref.r1, ref.c1);
          let set = this.exact.get(key); if (!set) this.exact.set(key, set = new Set());
          set.add(f.id); f.exact.push(key);
        } else {
          const entry = { s, r1: ref.r1, c1: ref.c1, r2: ref.r2, c2: ref.c2, fid: f.id };
          const idx = this.index[s] || (this.index[s] = { cols: new Map(), wide: new Set() });
          if (entry.c2 - entry.c1 < NARROW) for (let c = entry.c1; c <= entry.c2; c++) { let set = idx.cols.get(c); if (!set) idx.cols.set(c, set = new Set()); set.add(entry); }
          else idx.wide.add(entry);
          f.ranges.push(entry);
        }
      }
      if (f.comp.volatile) this.volatile.add(f.id);
    }
    _unregister(f) {
      for (const key of f.exact) { const set = this.exact.get(key); if (set) { set.delete(f.id); if (!set.size) this.exact.delete(key); } }
      for (const e of f.ranges) {
        const idx = this.index[e.s]; if (!idx) continue;
        if (e.c2 - e.c1 < NARROW) for (let c = e.c1; c <= e.c2; c++) { const set = idx.cols.get(c); if (set) { set.delete(e); if (!set.size) idx.cols.delete(c); } }
        else idx.wide.delete(e);
      }
      this.volatile.delete(f.id); this.spillReaders.delete(f.id);
    }
    // the ids of the formulas that read cell (s, r, c)
    _readers(s, r, c, out) {
      const set = this.exact.get(idOf(s, r, c)); if (set) for (const id of set) out.add(id);
      const idx = this.index[s];
      if (idx) {
        const col = idx.cols.get(c);
        if (col) for (const e of col) if (r >= e.r1 && r <= e.r2) out.add(e.fid);
        for (const e of idx.wide) if (r >= e.r1 && r <= e.r2 && c >= e.c1 && c <= e.c2) out.add(e.fid);
      }
      for (const list of this.spillReaders.values()) for (const e of list) { if (e.s !== s) continue; const sp = this.spills.get(idOf(e.s, e.r, e.c)); if (sp && !sp.blocked && r >= sp.r && r < sp.r + sp.rows && c >= sp.c && c < sp.c + sp.cols) out.add(e.fid); }
      return out;
    }

    // the tables of the workbook, for structured references (Table1[Column])
    _tables() {
      const out = [];
      this.wb.sheets.forEach((sh, i) => { for (const t of sh.tables || []) { const hdr = t.header !== false; out.push({ name: t.name, sheet: sh.name, sheetIndex: i, range: t.range, header: hdr, total: !!t.total, columns: Array.from({ length: t.range.c2 - t.range.c1 + 1 }, (_, k) => { const x = hdr ? sh.get(t.range.r1, t.range.c1 + k) : null; return x && x.v != null ? String(x.v) : "Column" + (k + 1); }) }); } });
      return out;
    }
    _expand(text, s, r, c) { if (!E.expandTables || (text.indexOf("[") < 0 && !this._hasTables())) return text; return E.expandTables(text, this._tables(), { sheetIndex: s, sheetName: this.wb.sheets[s] && this.wb.sheets[s].name, row: r, col: c }); }
    _hasTables() { return this.wb.sheets.some(sh => sh.tables && sh.tables.length); }
    _compile(text) { let c = this.compiled.get(text); if (!c) { c = E.compile(text); this.compiled.set(text, c); if (this.compiled.size > 50000) this.compiled.clear(); } return c; }

    // ------------------------------------------------------------------ the whole workbook (on open, or after a sheet is added, renamed, removed)
    rebuild() {
      this.spills.clear(); this.spillChanged = []; this.spillReaders.clear();
      for (const sh of this.wb.sheets) for (const [k, cell] of [...sh.cells]) if (cell.sp !== undefined) { if (cell.s) { delete cell.v; delete cell.sp; } else sh.cells.delete(k); }      // cells a formula had filled
      this.formulas.clear(); this.exact.clear(); this.index = []; this.volatile.clear();
      this.colVer.clear(); this.colStats.clear(); this.maxRow = [];
      this.wb.sheets.forEach((sh, s) => {
        for (const [k, cell] of sh.cells) {
          const row = Math.floor(k / MAX_COLS); if (this.maxRow[s] === undefined || row > this.maxRow[s]) this.maxRow[s] = row;
          if (cell.v && typeof cell.v === "object" && typeof cell.v.err === "string") cell.v = E.err(cell.v.err);   // an error read back from a file
          if (cell.f == null) continue;
          const r = Math.floor(k / MAX_COLS), c = k % MAX_COLS, comp = this._compile(this._expand(cell.f, s, r, c));
          const f = { id: idOf(s, r, c), s, r, c, text: cell.f, comp };
          this.formulas.set(f.id, f);
          if (comp.ok) this._register(f);
        }
      });
      this._recalc(new Set(this.formulas.keys()), []);
    }

    // ------------------------------------------------------------------ after cells changed: changes = [{ sheet, r, c }]
    update(changes) {
      const seeds = new Set(), points = [];
      for (const { sheet: s, r, c } of changes) {
        const id = idOf(s, r, c), old = this.formulas.get(id), cell = this.wb.sheets[s].get(r, c);
        if (old) { this._unregister(old); this.formulas.delete(id); if (!(cell && cell.f != null)) this._clearSpill(old); }
        if (cell && cell.f != null) {
          const comp = this._compile(this._expand(cell.f, s, r, c)), f = { id, s, r, c, text: cell.f, comp };
          this.formulas.set(id, f);
          if (comp.ok) this._register(f);
          seeds.add(id);
        }
        points.push({ s, r, c });
        this._touch(s, r, c, !!cell);
      }
      for (const [rid, sp] of this.spills) for (const p of points) if (p.s === sp.s && p.r >= sp.r && p.r < sp.r + sp.rows && p.c >= sp.c && p.c < sp.c + sp.cols && !(p.r === sp.r && p.c === sp.c)) seeds.add(rid);
      this._recalc(seeds, points);
    }

    // ------------------------------------------------------------------ recalculation
    // dirty = the formulas to evaluate: the seeds, what reads the changed cells, what reads those, and the volatile ones
    _recalc(seeds, points) {
      const dirty = new Set(seeds);
      for (const id of this.volatile) if (this.formulas.has(id)) dirty.add(id);
      const edges = new Map();                       // formula id -> [dependents]  (only between dirty formulas)
      const queue = [];
      const addReaders = (s, r, c, from) => {
        const readers = this._readers(s, r, c, new Set());
        for (const g of readers) {
          if (!this.formulas.has(g)) continue;
          if (from !== undefined) { let list = edges.get(from); if (!list) edges.set(from, list = []); list.push(g); }
          if (!dirty.has(g)) { dirty.add(g); queue.push(g); }
        }
      };
      for (const p of points) addReaders(p.s, p.r, p.c, undefined);
      for (const id of seeds) queue.push(id);
      for (const id of this.volatile) queue.push(id);
      const visited = new Set();
      for (let i = 0; i < queue.length; i++) {
        const id = queue[i];
        if (visited.has(id)) continue;
        visited.add(id);
        const { s, r, c } = fromId(id);
        addReaders(s, r, c, id);
      }
      // order: a formula waits for the dirty formulas it reads
      const indeg = new Map();
      for (const id of dirty) indeg.set(id, 0);
      for (const list of edges.values()) for (const g of list) indeg.set(g, (indeg.get(g) || 0) + 1);
      const ready = [];
      for (const [id, n] of indeg) if (n === 0) ready.push(id);
      let done = 0;
      while (ready.length) {
        const id = ready.pop();
        this._eval(id); done++;
        const list = edges.get(id);
        if (list) for (const g of list) { const n = indeg.get(g) - 1; indeg.set(g, n); if (n === 0) ready.push(g); }
      }
      this.circular = 0;
      if (this.spillChanged.length && this._spillDepth < 4) {                         // cells filled by a spill may be read by other formulas
        const pts = this.spillChanged.map(p => ({ s: p.s, r: p.r, c: p.c })); this.spillChanged = []; this._spillDepth++;
        try { this._recalc(new Set(), pts); } finally { this._spillDepth--; }
      }
      if (done < dirty.size) {                       // what could not be ordered reads itself, through others
        for (const [id, n] of indeg) if (n > 0) {
          const f = this.formulas.get(id), cell = f && this.wb.sheets[f.s].get(f.r, f.c);
          if (cell) { cell.v = ERR.CIRC; this.circular++; this._touch(f.s, f.r, f.c, true); }
        }
      }
    }

    // ------------------------------------------------------------------ results that fill several cells (dynamic arrays)
    _blockOf(raw, ctx) {
      if (raw instanceof E.RangeVal) { if (raw.rows === 1 && raw.cols === 1) return null; if (raw.rows * raw.cols > 1000000) return [[ERR.NUM]]; return E.matrix(raw, ctx); }
      return raw.rows === 1 && raw.cols === 1 ? null : raw.data;
    }
    _spill(f, cell, m) {
      const sheet = this.wb.sheets[f.s], rows = m.length, cols = m[0].length, rootKey = f.r * MAX_COLS + f.c, old = this.spills.get(f.id);
      const first = m[0][0] === null || m[0][0] === undefined ? 0 : m[0][0];
      const fits = f.r + rows <= MAX_ROWS && f.c + cols <= MAX_COLS && rows * cols <= 1000000;
      let blocked = !fits;
      if (fits) for (let i = 0; i < rows && !blocked; i++) for (let j = 0; j < cols; j++) { if (i === 0 && j === 0) continue; const x = sheet.cells.get((f.r + i) * MAX_COLS + f.c + j); if (x && x.sp !== rootKey && ((x.v !== undefined && x.v !== null) || x.f != null)) { blocked = true; break; } }
      if (blocked) { this._clearSpill(f); cell.v = ERR.SPILL; if (fits) this.spills.set(f.id, { s: f.s, r: f.r, c: f.c, rows, cols, blocked: true }); return; }
      const same = (i, j) => old && i < old.rows && j < old.cols;
      if (old) for (let i = 0; i < old.rows; i++) for (let j = 0; j < old.cols; j++) { if (i === 0 && j === 0) continue; if (i < rows && j < cols) continue; this._dropChild(f, i, j, rootKey); }
      cell.v = first;
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
        if (i === 0 && j === 0) continue;
        const k = (f.r + i) * MAX_COLS + f.c + j; let v = m[i][j]; if (v === undefined) v = null;
        let x = sheet.cells.get(k), changed;
        if (x) { changed = !(x.sp === rootKey && x.v === v); x.v = v; x.sp = rootKey; } else { sheet.cells.set(k, { v, sp: rootKey }); changed = true; }
        this._touch(f.s, f.r + i, f.c + j, true);
        if (changed || !same(i, j)) this.spillChanged.push({ s: f.s, r: f.r + i, c: f.c + j });
      }
      this.spills.set(f.id, { s: f.s, r: f.r, c: f.c, rows, cols });
    }
    _dropChild(f, i, j, rootKey) {
      const sheet = this.wb.sheets[f.s], k = (f.r + i) * MAX_COLS + f.c + j, x = sheet.cells.get(k);
      if (x && x.sp === rootKey) { if (x.s) { delete x.v; delete x.sp; } else sheet.cells.delete(k); this._touch(f.s, f.r + i, f.c + j, false); this.spillChanged.push({ s: f.s, r: f.r + i, c: f.c + j }); }
    }
    _clearSpill(f) {
      const old = this.spills.get(f.id); if (!old) return;
      const rootKey = f.r * MAX_COLS + f.c;
      for (let i = 0; i < old.rows; i++) for (let j = 0; j < old.cols; j++) if (i || j) this._dropChild(f, i, j, rootKey);
      this.spills.delete(f.id);
    }

    // Evaluate formula text as if it were in cell (s, r, c), with that cell holding `override` (for data validation)
    evalWith(text, s, r, c, override) {
      const comp = this._compile(this._expand(text, s, r, c)); if (!comp.ok) return ERR.NAME;
      const env = this.ctx.env, get = env.getValue;
      const ctx = { ...this.ctx, sheet: s, row: r, col: c, env: { ...env, getValue: (ss, rr, cc) => ss === s && rr === r && cc === c && override !== E.NO_OVERRIDE ? (override === undefined ? null : override) : get(ss, rr, cc) } };
      try { return comp.run(ctx); } catch (error) { return ERR.VALUE; }
    }
    _eval(id) {
      const f = this.formulas.get(id); if (!f) return;
      const cell = this.wb.sheets[f.s].get(f.r, f.c); if (!cell) return;
      this.evalCount++;
      if (!f.comp.ok) { cell.v = ERR.NAME; return; }
      const ctx = this.ctx; ctx.sheet = f.s; ctx.row = f.r; ctx.col = f.c;
      let raw;
      try { raw = f.comp.runRaw(ctx); } catch (error) { console.error("[hyadecalc] formula", f.text, error); raw = ERR.VALUE; }
      const m = raw instanceof E.RangeVal || raw instanceof E.Arr ? this._blockOf(raw, ctx) : null;
      if (m) this._spill(f, cell, m);
      else { this._clearSpill(f); try { cell.v = E.finalize(raw, ctx); } catch (error) { cell.v = ERR.VALUE; } }
      this._touch(f.s, f.r, f.c, true);
    }
  }

  Object.assign(E, { Engine, NO_OVERRIDE: Object.freeze({}) });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

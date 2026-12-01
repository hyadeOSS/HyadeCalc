// Text.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, parseNumber, MISSING } = E;
  const define = E.define, S = E.defineScalar;
  const first = (...xs) => xs.find(isErr) || null;
  const count = (v, fallback) => v === MISSING || v === undefined ? fallback : toNum(v);

  S("LEFT", { min: 1, max: 2, fn: (t, n) => { t = toStr(t); n = count(n, 1); return first(t, n) || (n < 0 ? ERR.VALUE : t.slice(0, Math.floor(n))); } });
  S("RIGHT", { min: 1, max: 2, fn: (t, n) => { t = toStr(t); n = count(n, 1); if (first(t, n)) return first(t, n); n = Math.floor(n); return n < 0 ? ERR.VALUE : n === 0 ? "" : t.slice(-n); } });
  S("MID", { min: 3, max: 3, fn: (t, s, n) => { t = toStr(t); s = toNum(s); n = toNum(n); if (first(t, s, n)) return first(t, s, n); return s < 1 || n < 0 ? ERR.VALUE : t.substr(Math.floor(s) - 1, Math.floor(n)); } });
  S("UPPER", { min: 1, max: 1, fn: t => { t = toStr(t); return isErr(t) ? t : t.toUpperCase(); } });
  S("LOWER", { min: 1, max: 1, fn: t => { t = toStr(t); return isErr(t) ? t : t.toLowerCase(); } });
  S("PROPER", { min: 1, max: 1, fn: t => { t = toStr(t); return isErr(t) ? t : t.toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); } });
  S("TRIM", { min: 1, max: 1, fn: t => { t = toStr(t); return isErr(t) ? t : t.replace(/ +/g, " ").replace(/^ | $/g, ""); } });
  S("CLEAN", { min: 1, max: 1, fn: t => { t = toStr(t); return isErr(t) ? t : t.replace(/[\x00-\x1f]/g, ""); } });
  S("EXACT", { min: 2, max: 2, fn: (a, b) => { a = toStr(a); b = toStr(b); return first(a, b) || a === b; } });
  S("REPT", { min: 2, max: 2, fn: (t, n) => { t = toStr(t); n = toNum(n); if (first(t, n)) return first(t, n); n = Math.floor(n); return n < 0 || t.length * n > 32767 ? ERR.VALUE : t.repeat(n); } });
  S("CHAR", { min: 1, max: 1, fn: n => { n = toNum(n); return isErr(n) ? n : n < 1 || n > 255 ? ERR.VALUE : String.fromCharCode(Math.floor(n)); } });
  S("CODE", { min: 1, max: 1, fn: t => { t = toStr(t); return isErr(t) ? t : t === "" ? ERR.VALUE : t.charCodeAt(0); } });
  S("VALUE", { min: 1, max: 1, fn: t => { if (typeof t === "number") return t; t = toStr(t); if (isErr(t)) return t; const n = parseNumber(t.replace(/,/g, "")); return n === null ? ERR.VALUE : n; } });
  S("SUBSTITUTE", { min: 3, max: 4, fn: (t, from, to, inst) => {
    t = toStr(t); from = toStr(from); to = toStr(to); if (first(t, from, to)) return first(t, from, to);
    if (from === "") return t;
    if (inst === MISSING || inst === undefined) return t.split(from).join(to);
    const k = Math.floor(toNum(inst)); if (isErr(k)) return k; if (k < 1) return ERR.VALUE;
    let at = -1; for (let i = 0; i < k; i++) { at = t.indexOf(from, at + 1); if (at < 0) return t; }
    return t.slice(0, at) + to + t.slice(at + from.length);
  } });
  S("REPLACE", { min: 4, max: 4, fn: (t, s, n, to) => { t = toStr(t); s = toNum(s); n = toNum(n); to = toStr(to); if (first(t, s, n, to)) return first(t, s, n, to); return s < 1 || n < 0 ? ERR.VALUE : t.slice(0, Math.floor(s) - 1) + to + t.slice(Math.floor(s) - 1 + Math.floor(n)); } });
  const find = (name, insensitive) => S(name, { min: 2, max: 3, fn: (needle, hay, start) => {
    needle = toStr(needle); hay = toStr(hay); start = count(start, 1); if (first(needle, hay, start)) return first(needle, hay, start);
    if (start < 1 || start > hay.length + 1) return ERR.VALUE;
    let at;
    if (insensitive) {                                                  // SEARCH: no case, and ? and * stand for characters
      const re = new RegExp(needle.replace(/~([*?~])|[.+^${}()|[\]\\]|\*|\?/g, (m, lit) => lit ? "\\" + lit : m === "*" ? ".*?" : m === "?" ? "." : "\\" + m), "is");
      const m = re.exec(hay.slice(Math.floor(start) - 1)); at = m ? m.index + Math.floor(start) - 1 : -1;
    } else at = hay.indexOf(needle, Math.floor(start) - 1);
    return at < 0 ? ERR.VALUE : at + 1;
  } });
  find("FIND", false); find("SEARCH", true);
  // TEXT(value, "0.00"): the code is read with the language's separators, as in Excel ("#.##0,00" in Italian)
  S("TEXT", { min: 2, max: 2, fn: (v, f, ctx) => {
    f = toStr(f); if (isErr(f)) return f;
    if (typeof v === "string") { const n = parseNumber(v); if (n !== null) v = n; }
    const loc = ctx && ctx.env && ctx.env.numberLocale ? ctx.env.numberLocale() : {};
    return E.numfmt.format(v == null || v === MISSING ? 0 : v, f, loc).text;
  } });
  S("CONCATENATE", { min: 1, max: 255, fn: (...parts) => { parts.pop(); let out = ""; for (const p of parts) { const s = toStr(p); if (isErr(s)) return s; out += s; } return out; } });
  define("TEXTJOIN", { min: 3, max: 255, fn: (a, ctx) => {
    const delim = toStr(E.one(a[0], ctx)); if (isErr(delim)) return delim;
    const skip = E.toBool(E.one(a[1], ctx)); if (isErr(skip)) return skip;
    const parts = []; let error = null;
    for (const arg of a.slice(2)) E.each(arg, ctx, v => { if (error) return; if (isErr(v)) { error = v; return; } const s = toStr(v); if (!(skip && s === "")) parts.push(s); });
    return error || parts.join(delim);
  } });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

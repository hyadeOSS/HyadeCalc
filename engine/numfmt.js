// Number formats, as Excel's codes: 0.00, #,##0, 0%, 0.00E+00, "€"#,##0.00;[Red]-"€"#,##0.00, dd/mm/yyyy, hh:mm AM/PM, @, General...
// format(value, code, opts) -> { text, color }. Pure, tested in test/numfmt.test.js.
//   opts.decimal / opts.thousands: the separators of the OUTPUT ("," and "." in Italian); default "." and ","
//   opts.codeDecimal / opts.codeThousands: the separators the CODE is written with (TEXT(x,"#.##0,00") in Italian)
//   opts.locale: "en" | "it", for month and day names
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};

  const COLORS = { RED: "#e5484d", GREEN: "#2fae6b", BLUE: "#3b82f6", YELLOW: "#d9a400", MAGENTA: "#c026d3", CYAN: "#0ea5b7", WHITE: "#ffffff", BLACK: "#000000" };
  const NAMES = {
    en: { months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], am: "AM", pm: "PM" },
    it: { months: ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"], days: ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"], am: "AM", pm: "PM" }
  };
  const LITERAL = new Set("$-+/():!^&'~{}<>= ".split(""));

  // ------------------------------------------------------------------ the code -> sections of tokens
  const cache = new Map();
  function splitSections(code) {
    const out = []; let cur = "", quoted = false, bracket = false;
    for (let i = 0; i < code.length; i++) {
      const ch = code[i];
      if (ch === "\\" && !quoted) { cur += ch + (code[++i] || ""); continue; }
      if (ch === '"') quoted = !quoted;
      else if (!quoted && ch === "[") bracket = true; else if (!quoted && ch === "]") bracket = false;
      if (ch === ";" && !quoted && !bracket) { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur);
    return out;
  }
  function tokenize(src, opts) {
    const toks = []; let color = null, cond = null, i = 0;
    const cd = opts.codeDecimal, ct = opts.codeThousands;
    while (i < src.length) {
      const ch = src[i];
      if (ch === '"') { const end = src.indexOf('"', i + 1), e = end < 0 ? src.length : end; toks.push({ t: "lit", v: src.slice(i + 1, e) }); i = e + 1; continue; }
      if (ch === "\\") { toks.push({ t: "lit", v: src[i + 1] || "" }); i += 2; continue; }
      if (ch === "_") { toks.push({ t: "lit", v: " " }); i += 2; continue; }
      if (ch === "*") { i += 2; continue; }
      if (ch === "[") {
        const end = src.indexOf("]", i), body = src.slice(i + 1, end < 0 ? src.length : end); i = (end < 0 ? src.length : end) + 1;
        if (COLORS[body.toUpperCase()]) color = COLORS[body.toUpperCase()];
        else if (/^(<=|>=|<>|<|>|=)/.test(body)) { const m = /^(<=|>=|<>|<|>|=)\s*(-?[\d.]+)/.exec(body); if (m) cond = { op: m[1], n: Number(m[2]) }; }
        else if (/^(h+|m+|s+)$/i.test(body)) toks.push({ t: "elapsed", u: body[0].toLowerCase(), n: body.length });
        else if (body[0] === "$") toks.push({ t: "lit", v: body.slice(1).split("-")[0] });
        continue;
      }
      if ("0#?".includes(ch)) { toks.push({ t: "ph", c: ch }); i++; continue; }
      if (ch === cd) { toks.push({ t: "dec" }); i++; continue; }
      if (ch === ct) { toks.push({ t: "comma" }); i++; continue; }
      if (ch === "%") { toks.push({ t: "pct" }); i++; continue; }
      if (ch === "@") { toks.push({ t: "text" }); i++; continue; }
      if ((ch === "E" || ch === "e") && (src[i + 1] === "+" || src[i + 1] === "-")) { toks.push({ t: "exp", sign: src[i + 1] }); i += 2; continue; }
      if (/^general/i.test(src.slice(i, i + 7))) { toks.push({ t: "general" }); i += 7; continue; }
      if (/^am\/pm/i.test(src.slice(i, i + 5))) { toks.push({ t: "ampm", long: true }); i += 5; continue; }
      if (/^a\/p/i.test(src.slice(i, i + 3))) { toks.push({ t: "ampm", long: false }); i += 3; continue; }
      if (/[ymdhs]/i.test(ch)) { let j = i; while (j < src.length && src[j].toLowerCase() === ch.toLowerCase()) j++; toks.push({ t: "date", u: ch.toLowerCase(), n: j - i }); i = j; continue; }
      if (ch === "/") { toks.push({ t: "slash" }); i++; continue; }
      if (ch === ".") { toks.push({ t: "lit", v: "." }); i++; continue; }
      if (ch === ",") { toks.push({ t: "lit", v: "," }); i++; continue; }
      toks.push({ t: "lit", v: ch }); i++;
    }
    // m is the month unless it sits next to hours or seconds
    const dates = toks.filter(k => k.t === "date" || k.t === "elapsed");
    toks.forEach(k => {
      if (k.t !== "date" || k.u !== "m" || k.n > 2) return;
      const idx = dates.indexOf(k), prev = dates[idx - 1], next = dates[idx + 1];
      if ((prev && (prev.u === "h")) || (next && next.u === "s")) k.minutes = true;
    });
    const has = t => toks.some(k => k.t === t);
    const isDate = has("date") || has("elapsed") || has("ampm");
    const kind = has("general") ? "general" : isDate ? "date" : has("exp") ? "sci" : has("slash") && toks.filter(k => k.t === "ph").length >= 2 ? "fraction" : has("text") && !toks.some(k => k.t === "ph") ? "text" : "number";
    return { toks, color, cond, kind: kind === "number" && !toks.some(k => k.t === "ph" || k.t === "dec") ? "literal" : kind, hasText: has("text") };
  }
  function parse(code, opts) {
    const key = code + "\u0000" + opts.codeDecimal + opts.codeThousands;
    let c = cache.get(key);
    if (!c) { c = { sections: splitSections(code).slice(0, 4).map(s => tokenize(s, opts)) }; cache.set(key, c); if (cache.size > 2000) cache.clear(); }
    return c;
  }

  // ------------------------------------------------------------------ numbers
  const fixed = (x, d) => { const r = Math.round(Number(x + "e" + d)); return Number.isFinite(r) ? Number(r + "e-" + d).toFixed(d) : x.toFixed(Math.min(d, 100)); };
  function general(n, dec) {
    if (n === 0) return "0";
    const abs = Math.abs(n);
    let s = String(Number(n.toPrecision(15)));
    if (!/e/i.test(s) && s.length <= 11 && abs >= 1e-4) return s.replace(".", dec);
    if (abs >= 1e-4 && abs < 1e11) {
      for (let d = 10; d >= 0; d--) { const t = String(Number(n.toFixed(d))); if (!/e/i.test(t) && t.length <= 11) return t.replace(".", dec); }
    }
    for (let k = 9; k >= 0; k--) { const t = n.toExponential(k).replace(/\.?0+e/, "e"); const m = /^(-?[\d.]+)e([+-])(\d+)$/.exec(t); const out = `${m[1]}E${m[2]}${m[3].padStart(2, "0")}`; if (out.length <= 11 || k === 0) return out.replace(".", dec); }
    return s;
  }
  function integerPart(tokens, digits, thousands, loc) {
    // tokens: the placeholders and literals of the integer part; digits: "1234" (or "" for 0)
    const out = []; let di = digits.length - 1, lastPh = -1;
    tokens.forEach((k, i) => { if (k.t === "ph") lastPh = i; });
    const firstPh = tokens.findIndex(k => k.t === "ph");
    for (let i = tokens.length - 1; i >= 0; i--) {
      const k = tokens[i];
      if (k.t === "ph") {
        if (di >= 0) { out.push({ ch: digits[di--], digit: true }); }
        else if (k.c === "0") out.push({ ch: "0", digit: true });
        else if (k.c === "?") out.push({ ch: " ", digit: false });
        if (i === firstPh) while (di >= 0) out.push({ ch: digits[di--], digit: true });
      } else if (k.t === "lit") out.push({ ch: k.v, digit: false });
      else if (k.t === "pct") out.push({ ch: "%", digit: false });
    }
    if (firstPh < 0) { while (di >= 0) out.push({ ch: digits[di--], digit: true }); }
    out.reverse();
    if (thousands) {                                                         // a separator after every third digit from the right
      let n = 0;
      for (let i = out.length - 1; i > 0; i--) { if (out[i].digit && ++n % 3 === 0 && out[i - 1].digit) out.splice(i, 0, { ch: loc.thousands, digit: false }); }
    }
    void lastPh;
    return out.map(o => o.ch).join("");
  }
  function formatNumber(sec, n, loc, wasNegative) {
    const toks = sec.toks;
    const pct = toks.filter(k => k.t === "pct").length;
    // commas right after the last placeholder of the integer part scale by 1000; commas between placeholders group digits
    const phIdx = toks.map((k, i) => k.t === "ph" ? i : -1).filter(i => i >= 0);
    const decAt = toks.findIndex(k => k.t === "dec");
    const intEnd = decAt < 0 ? toks.length : decAt;
    const lastPh = Math.max(-1, ...phIdx);
    let scale = 0, thousands = false;
    const body = [];
    toks.forEach((k, i) => {
      if (k.t === "comma") { const before = phIdx.some(j => j < i), after = phIdx.some(j => j > i && j < intEnd); if (before && after) thousands = true; else if (before && i > lastPh) scale++; else body.push({ t: "lit", v: loc.thousands }); }
      else body.push(k);
    });
    let x = Math.abs(n) * Math.pow(100, pct ? 1 : 0) / Math.pow(1000, scale);
    if (pct > 1) x = Math.abs(n) * Math.pow(100, pct) / Math.pow(1000, scale);
    const dI = body.findIndex(k => k.t === "dec");
    const intTokens = dI < 0 ? body : body.slice(0, dI), decTokens = dI < 0 ? [] : body.slice(dI + 1);
    const decPh = decTokens.filter(k => k.t === "ph").length;
    let s = fixed(x, decPh), [ip, dp = ""] = s.split(".");
    if (ip === "0" && intTokens.some(k => k.t === "ph")) ip = "";
    const intStr = integerPart(intTokens, ip, thousands, loc);
    let out = intStr;
    if (dI >= 0) {
      out += loc.decimal;
      const lastSig = dp.split("").reduce((a, ch, i) => ch !== "0" ? i : a, -1);
      let di = 0;
      for (const k of decTokens) {
        if (k.t === "ph") { const d = dp[di] || "0"; if (k.c === "0") out += d; else if (di > lastSig) out += k.c === "?" ? " " : ""; else out += d; di++; }
        else if (k.t === "lit") out += k.v; else if (k.t === "pct") out += "%";
      }
    }
    return (wasNegative ? "-" : "") + out;
  }
  function formatScientific(sec, n, loc, wasNegative) {
    const toks = sec.toks, eI = toks.findIndex(k => k.t === "exp");
    const mant = toks.slice(0, eI), expToks = toks.slice(eI + 1), expDigits = Math.max(1, expToks.filter(k => k.t === "ph").length);
    const dI = mant.findIndex(k => k.t === "dec"), decPh = dI < 0 ? 0 : mant.slice(dI + 1).filter(k => k.t === "ph").length, intPh = (dI < 0 ? mant : mant.slice(0, dI)).filter(k => k.t === "ph").length || 1;
    const x = Math.abs(n); let exp = x === 0 ? 0 : Math.floor(Math.log10(x)) - (intPh - 1), m = x === 0 ? 0 : x / Math.pow(10, exp);
    m = Number(fixed(m, decPh)); if (m >= Math.pow(10, intPh)) { m /= 10; exp++; }
    const text = formatNumber({ toks: mant }, m, loc, false);
    const sign = exp < 0 ? "-" : toks[eI].sign === "+" ? "+" : "";
    return (wasNegative ? "-" : "") + text + "E" + sign + String(Math.abs(exp)).padStart(expDigits, "0") + toks.slice(eI + 1).filter(k => k.t === "lit").map(k => k.v).join("");
  }
  function formatFraction(sec, n, loc, wasNegative) {
    const toks = sec.toks, sI = toks.findIndex(k => k.t === "slash");
    const left = toks.slice(0, sI), right = toks.slice(sI + 1);
    const nd = Math.max(1, right.filter(k => k.t === "ph").length), maxQ = Math.pow(10, nd) - 1;
    const numPh = left.filter(k => k.t === "ph"), hasWhole = numPh.length > 1;
    const x = Math.abs(n); const whole = hasWhole ? Math.floor(x) : 0, frac = x - whole;
    let bp = 0, bq = 1, best = Math.abs(frac);
    for (let q = 1; q <= maxQ; q++) { const p = Math.round(frac * q); const e = Math.abs(frac - p / q); if (e < best - 1e-12) { best = e; bp = p; bq = q; } }
    if (bp === bq) { bp = 0; bq = 1; if (hasWhole) { return (wasNegative ? "-" : "") + String(whole + 1); } }
    const w = hasWhole ? (whole || bp === 0 ? String(whole) : "") : "";
    const fr = bp === 0 ? " ".repeat(String(bq).length + nd + 1) : `${bp}/${bq}`;
    const padLen = nd * 2 + 1, frText = bp === 0 ? " ".repeat(padLen) : fr.padStart(Math.min(padLen, fr.length));
    return (wasNegative ? "-" : "") + (w && bp !== 0 ? w + " " + frText : w && bp === 0 ? w + frText : frText);
  }

  // ------------------------------------------------------------------ dates and times
  function formatDate(sec, serial, loc) {
    const names = NAMES[loc.locale] || NAMES.en;
    const day = Math.floor(serial), frac = serial - day, secs = Math.round(frac * 86400);
    const parts = E.dateOf(day), H = Math.floor(secs / 3600) % 24, Mi = Math.floor(secs / 60) % 60, S = secs % 60;
    const ampm = sec.toks.some(k => k.t === "ampm");
    let out = "";
    for (const k of sec.toks) {
      switch (k.t) {
        case "date": {
          if (k.u === "y") out += k.n <= 2 ? String(parts.y % 100).padStart(2, "0") : String(parts.y);
          else if (k.u === "m" && !k.minutes) out += k.n === 1 ? parts.m : k.n === 2 ? String(parts.m).padStart(2, "0") : k.n === 3 ? names.months[parts.m - 1].slice(0, 3) : k.n === 4 ? names.months[parts.m - 1] : names.months[parts.m - 1][0].toUpperCase();
          else if (k.u === "m") out += k.n === 1 ? Mi : String(Mi).padStart(2, "0");
          else if (k.u === "d") out += k.n === 1 ? parts.d : k.n === 2 ? String(parts.d).padStart(2, "0") : k.n === 3 ? names.days[parts.dow].slice(0, 3) : names.days[parts.dow];
          else if (k.u === "h") { const h = ampm ? (H % 12 || 12) : H; out += k.n === 1 ? h : String(h).padStart(2, "0"); }
          else if (k.u === "s") out += k.n === 1 ? S : String(S).padStart(2, "0");
          break;
        }
        case "elapsed": { const total = serial * 24; out += String(Math.floor(k.u === "h" ? total : k.u === "m" ? total * 60 : total * 3600)).padStart(k.n, "0"); break; }
        case "ampm": out += H < 12 ? (k.long ? names.am : "A") : (k.long ? names.pm : "P"); break;
        case "lit": out += k.v; break;
        case "ph": out += ""; break;
        case "dec": out += "."; break;
        case "slash": out += "/"; break;
        default: break;
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ the entry point
  function chooseSection(secs, n) {
    const conds = secs.some(s => s.cond);
    if (conds) {
      for (let i = 0; i < secs.length; i++) { const c = secs[i].cond; if (c && ({ "<": n < c.n, ">": n > c.n, "<=": n <= c.n, ">=": n >= c.n, "=": n === c.n, "<>": n !== c.n })[c.op]) return { sec: secs[i], abs: false }; }
      const rest = secs.find(s => !s.cond) || secs[secs.length - 1];
      return { sec: rest, abs: false };
    }
    if (secs.length === 1) return { sec: secs[0], abs: false };
    if (secs.length === 2) return n < 0 ? { sec: secs[1], abs: true } : { sec: secs[0], abs: false };
    return n > 0 ? { sec: secs[0], abs: false } : n < 0 ? { sec: secs[1], abs: true } : { sec: secs[2], abs: false };
  }
  function format(value, code, opts) {
    opts = opts || {};
    const loc = { decimal: opts.decimal || ".", thousands: opts.thousands || ",", locale: opts.locale || "en" };
    const po = { codeDecimal: opts.codeDecimal || ".", codeThousands: opts.codeThousands || "," };
    if (value == null || value === "") return { text: "", color: null };
    if (typeof value === "boolean") return { text: value ? "TRUE" : "FALSE", color: null };
    if (typeof value === "object") return { text: value.err || "", color: null };
    if (!code || code === "General") return { text: typeof value === "number" ? general(value, loc.decimal) : String(value), color: null };
    const { sections } = parse(code, po);
    if (typeof value === "string") {
      const sec = sections.length >= 4 ? sections[3] : sections.find(s => s.hasText) || null;
      if (!sec) return { text: value, color: null };
      return { text: sec.toks.map(k => k.t === "text" ? value : k.t === "lit" ? k.v : "").join(""), color: sec.color };
    }
    const { sec, abs } = chooseSection(sections, value);
    const n = abs ? Math.abs(value) : value, neg = n < 0;
    let text;
    switch (sec.kind) {
      case "general": text = sec.toks.map(k => k.t === "general" ? general(n, loc.decimal) : k.t === "lit" ? k.v : "").join(""); break;
      case "date": text = n < 0 ? "#".repeat(8) : formatDate(sec, n, loc); break;
      case "sci": text = formatScientific(sec, n, loc, neg); break;
      case "fraction": text = formatFraction(sec, n, loc, neg); break;
      case "literal": text = (neg ? "-" : "") + sec.toks.map(k => k.t === "lit" ? k.v : k.t === "pct" ? "%" : "").join(""); break;
      case "text": text = sec.toks.map(k => k.t === "lit" ? k.v : k.t === "text" ? general(n, loc.decimal) : "").join(""); break;
      default: text = formatNumber(sec, n, loc, neg);
    }
    return { text, color: sec.color };
  }
  const isDateFormat = code => { try { return parse(code || "", { codeDecimal: ".", codeThousands: "," }).sections.some(s => s.kind === "date"); } catch (e) { return false; } };

  // the formats offered in the menus: [id, group, code, example value]
  const PRESETS = [
    ["general", "general", "General", 1234.5], ["number", "number", "0.00", 1234.5], ["thousands", "number", "#,##0.00", 1234.5], ["integer", "number", "#,##0", 1234.5],
    ["currency-usd", "currency", '"$"#,##0.00', 1234.5], ["currency-eur", "currency", '#,##0.00\\ "€"', 1234.5], ["currency-red", "currency", '"$"#,##0.00;[Red]-"$"#,##0.00', -1234.5], ["accounting", "currency", '_("$"* #,##0.00_);_("$"* -#,##0.00_)', 1234.5],
    ["percent", "percent", "0%", 0.256], ["percent2", "percent", "0.00%", 0.256],
    ["date-it", "date", "dd/mm/yyyy", 46357], ["date-us", "date", "mm/dd/yyyy", 46357], ["date-iso", "date", "yyyy-mm-dd", 46357], ["date-long", "date", "d mmmm yyyy", 46357], ["date-full", "date", "dddd d mmmm yyyy", 46357], ["date-short", "date", "d mmm yy", 46357],
    ["time", "time", "hh:mm", 0.75], ["time-s", "time", "hh:mm:ss", 0.75], ["time-ampm", "time", "h:mm AM/PM", 0.75], ["datetime", "time", "dd/mm/yyyy hh:mm", 46357.75], ["elapsed", "time", "[h]:mm:ss", 1.5],
    ["scientific", "scientific", "0.00E+00", 12345.678], ["fraction", "fraction", "# ?/?", 1.5], ["fraction2", "fraction", "# ??/??", 1.3333], ["text", "text", "@", 1234.5]
  ];

  E.numfmt = { format, parse, isDateFormat, general, PRESETS, NAMES };
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

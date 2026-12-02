// Dates and times, as Excel's serial numbers (1900 system, with its famous 29 February 1900).
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};
  const { ERR, isErr, toNum, toStr, MISSING } = E;
  const define = E.define, S = E.defineScalar;
  const DAY = 86400000, BASE = Date.UTC(1899, 11, 30);

  // year, month (1-12), day -> serial; months and days outside their range roll over, as in DATE(2026,14,1)
  function serialOf(y, m, d) {
    if (y >= 0 && y < 1900) y += 1900;
    const ms = Date.UTC(y, m - 1, d);
    const serial = Math.round((ms - BASE) / DAY);
    return serial < 61 ? serial - 1 : serial;                       // before 1 March 1900 Excel counts one day less
  }
  // serial -> { y, m, d } (UTC fields of the date)
  function dateOf(serial) {
    const n = Math.floor(serial);
    const ms = n >= 61 ? BASE + n * DAY : Date.UTC(1899, 11, 31) + n * DAY;
    const dt = new Date(ms);
    // Excel calls 1 January 1900 a Sunday (it was a Monday): before 1 March 1900 the weekdays are one day behind the calendar
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), dow: n >= 61 ? dt.getUTCDay() : ((n - 1) % 7 + 7) % 7 };
  }
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  E.serialOf = serialOf; E.dateOf = dateOf;
  const bad = n => n < 0 || n >= 2958466;                           // Excel's limits: 1 Jan 1900 .. 31 Dec 9999
  const fromLocal = d => serialOf(d.getFullYear(), d.getMonth() + 1, d.getDate());

  define("TODAY", { min: 0, max: 0, volatile: true, fn: (a, ctx) => fromLocal(ctx.env.now()) });
  define("NOW", { min: 0, max: 0, volatile: true, fn: (a, ctx) => { const d = ctx.env.now(); return fromLocal(d) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; } });
  S("DATE", { min: 3, max: 3, fn: (y, m, d) => { y = Math.trunc(toNum(y)); m = Math.trunc(toNum(m)); d = Math.trunc(toNum(d)); const e = [y, m, d].find(isErr); if (e) return e; if (y < 0 || y > 9999) return ERR.NUM; const s = serialOf(y, m, d); return bad(s) ? ERR.NUM : s; } });
  const part = (name, pick) => S(name, { min: 1, max: 1, fn: v => { v = toNum(v); if (isErr(v)) return v; if (bad(v)) return ERR.NUM; return pick(dateOf(v), v); } });
  part("YEAR", p => p.y); part("MONTH", p => p.m); part("DAY", p => p.d);
  S("WEEKDAY", { min: 1, max: 2, fn: (v, type) => {
    v = toNum(v); const t = type === undefined || type === MISSING ? 1 : toNum(type); if (isErr(v)) return v; if (isErr(t)) return t; if (bad(v)) return ERR.NUM;
    const dow = dateOf(v).dow;                                       // 0 = Sunday
    if (t === 1 || t === 17) return dow + 1; if (t === 2 || t === 11) return (dow + 6) % 7 + 1; if (t === 3) return (dow + 6) % 7;
    return ERR.NUM;
  } });
  S("EDATE", { min: 2, max: 2, fn: (v, k) => { v = toNum(v); k = Math.trunc(toNum(k)); if (isErr(v)) return v; if (isErr(k)) return k; const p = dateOf(v), months = p.y * 12 + p.m - 1 + k, y = Math.floor(months / 12), m = months % 12 + 1; return serialOf(y, m, Math.min(p.d, daysIn(y, m))); } });
  S("EOMONTH", { min: 2, max: 2, fn: (v, k) => { v = toNum(v); k = Math.trunc(toNum(k)); if (isErr(v)) return v; if (isErr(k)) return k; const p = dateOf(v), months = p.y * 12 + p.m - 1 + k, y = Math.floor(months / 12), m = months % 12 + 1; return serialOf(y, m, daysIn(y, m)); } });
  S("DAYS", { min: 2, max: 2, fn: (end, start) => { end = toNum(end); start = toNum(start); return isErr(end) ? end : isErr(start) ? start : Math.trunc(end) - Math.trunc(start); } });
  S("DATEDIF", { min: 3, max: 3, fn: (s, e, unit) => {
    s = toNum(s); e = toNum(e); unit = toStr(unit); const x = [s, e, unit].find(isErr); if (x) return x;
    if (s > e) return ERR.NUM;
    const a = dateOf(s), b = dateOf(e);
    let years = b.y - a.y - (b.m < a.m || (b.m === a.m && b.d < a.d) ? 1 : 0);
    let months = (b.y - a.y) * 12 + b.m - a.m - (b.d < a.d ? 1 : 0);
    switch (unit.toUpperCase()) {
      case "Y": return years; case "M": return months; case "D": return Math.trunc(e) - Math.trunc(s);
      case "YM": return months % 12;
      case "MD": { let d = b.d - a.d; if (d < 0) { const pm = b.m === 1 ? 12 : b.m - 1, py = b.m === 1 ? b.y - 1 : b.y; d += daysIn(py, pm); } return d; }
      case "YD": return Math.trunc(e) - serialOf(a.y + years, a.m, a.d);
      default: return ERR.NUM;
    }
  } });
  define("NETWORKDAYS", { min: 2, max: 3, fn: (a, ctx) => {
    let s = toNum(E.one(a[0], ctx)), e = toNum(E.one(a[1], ctx)); if (isErr(s)) return s; if (isErr(e)) return e;
    const hol = new Set(); if (a[2] !== undefined && a[2] !== MISSING) { const r = E.numbers([a[2]], ctx); if (r.error) return r.error; r.nums.forEach(n => hol.add(Math.trunc(n))); }
    s = Math.trunc(s); e = Math.trunc(e); const sign = s <= e ? 1 : -1; if (sign < 0) [s, e] = [e, s];
    let n = 0; for (let d = s; d <= e; d++) { const dow = dateOf(d).dow; if (dow !== 0 && dow !== 6 && !hol.has(d)) n++; }
    return sign * n;
  } });
  S("TIME", { min: 3, max: 3, fn: (h, m, s) => { h = Math.trunc(toNum(h)); m = Math.trunc(toNum(m)); s = Math.trunc(toNum(s)); const x = [h, m, s].find(isErr); if (x) return x; const t = h * 3600 + m * 60 + s; if (t < 0 || h > 32767) return ERR.NUM; return (t % 86400) / 86400; } });
  const clock = (name, pick) => S(name, { min: 1, max: 1, fn: v => { v = toNum(v); if (isErr(v)) return v; if (v < 0) return ERR.NUM; const secs = Math.round((v - Math.floor(v)) * 86400) % 86400; return pick(secs); } });
  clock("HOUR", s => Math.floor(s / 3600)); clock("MINUTE", s => Math.floor(s / 60) % 60); clock("SECOND", s => s % 60);
  S("DATEVALUE", { min: 1, max: 1, fn: t => { t = toStr(t); if (isErr(t)) return t; const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(t); if (!m) return ERR.VALUE; const y = +m[1], mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > daysIn(y, mo)) return ERR.VALUE; return serialOf(y, mo, d); } });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);

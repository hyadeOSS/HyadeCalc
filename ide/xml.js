// A small, fast XML reader for the parts of an .xlsx file: elements, attributes, text. No DOM needed, so the same
// code runs in the page and in Node tests. Namespaces are kept in the names; use local() / find() to ignore them.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HyadeCalcXml = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  class XmlError extends Error { constructor(message, pos) { super(message); this.pos = pos; } }
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const unescape = s => s.indexOf("&") < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e[0] === "#") { const n = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ""; }
    return ENT[e];
  });
  // OOXML escapes control characters in text as _x000D_
  const unescapeXlsx = s => s.indexOf("_x") < 0 ? s : s.replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  const local = name => { const i = name.indexOf(":"); return i < 0 ? name : name.slice(i + 1); };

  const TAG = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w:.\-]*)((?:\s+[\w:.\-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const ATTR = /([\w:.\-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  function attrs(src) { const out = {}; if (!src) return out; ATTR.lastIndex = 0; let m; while ((m = ATTR.exec(src))) out[m[1]] = unescape(m[2] !== undefined ? m[2] : m[3]); return out; }

  // parse(text) -> { name, attrs, children: [elements], text }
  function parse(text) {
    if (typeof text !== "string") throw new XmlError("no text", 0);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rootEl = { name: "#root", attrs: {}, children: [], text: "" }, stack = [rootEl];
    let last = 0, m, depthOk = true;
    TAG.lastIndex = 0;
    while ((m = TAG.exec(text))) {
      const top = stack[stack.length - 1];
      if (m.index > last) { const t = text.slice(last, m.index); if (t.trim() !== "" || top.children.length === 0) top.text += unescape(t); }
      last = TAG.lastIndex;
      if (m[3] === undefined) { if (m[1] !== undefined) top.text += m[1]; continue; }      // CDATA adds text; comments and declarations are skipped
      if (m[2] === "/") {
        if (stack.length < 2 || stack[stack.length - 1].name !== m[3]) throw new XmlError(`unexpected </${m[3]}>`, m.index);
        stack.pop();
      } else {
        const el = { name: m[3], attrs: attrs(m[4]), children: [], text: "" };
        top.children.push(el);
        if (m[5] !== "/") { stack.push(el); if (stack.length > 400) depthOk = false; }
      }
      if (!depthOk) throw new XmlError("too deep", m.index);
    }
    if (stack.length !== 1) throw new XmlError(`<${stack[stack.length - 1].name}> is never closed`, text.length);
    if (rootEl.children.length !== 1) throw new XmlError("no root element", 0);
    return rootEl.children[0];
  }
  const child = (el, name) => el && el.children.find(c => local(c.name) === name) || null;
  const kids = (el, name) => el ? el.children.filter(c => local(c.name) === name) : [];
  // the first descendant (depth first) with that local name
  function find(el, name) { if (!el) return null; for (const c of el.children) { if (local(c.name) === name) return c; const d = find(c, name); if (d) return d; } return null; }
  function findAll(el, name, out) { out = out || []; if (!el) return out; for (const c of el.children) { if (local(c.name) === name) out.push(c); findAll(c, name, out); } return out; }
  const textOf = el => el ? el.text + el.children.map(textOf).join("") : "";
  return { parse, attrs, unescape, unescapeXlsx, local, child, kids, find, findAll, textOf, XmlError };
});

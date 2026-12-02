// A small PDF writer: every page is one JPEG picture covering the page. Pure, works in Node and in the browser.
//   const bytes = HyadeCalcPdf.build([{ width: 595.28, height: 841.89, jpeg: Uint8Array, pxWidth, pxHeight }], { title })
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HyadeCalcPdf = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const enc = new TextEncoder();
  const num = n => String(Math.round(n * 1000) / 1000);
  // PDF strings: UTF-16BE with a BOM keeps any title safe
  const hexString = s => { let h = "FEFF"; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, "0"); return `<${h.toUpperCase()}>`; };
  const pdfDate = d => `D:${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}${String(d.getUTCSeconds()).padStart(2, "0")}Z`;

  function build(pages, options) {
    options = options || {};
    if (!pages || !pages.length) throw new Error("A PDF needs at least one page");
    const chunks = []; let length = 0; const offsets = [];
    const push = data => { const b = typeof data === "string" ? enc.encode(data) : data; chunks.push(b); length += b.length; };
    const object = (id, body, stream) => {
      offsets[id] = length;
      if (stream) { push(`${id} 0 obj\n<< ${body} /Length ${stream.length} >>\nstream\n`); push(stream); push("\nendstream\nendobj\n"); }
      else push(`${id} 0 obj\n${body}\nendobj\n`);
    };
    // object numbers: 1 catalog, 2 pages, 3 info, then per page: page, contents, image
    push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    const kids = pages.map((p, i) => `${4 + i * 3} 0 R`).join(" ");
    object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
    object(3, `<< /Producer ${hexString("HyadeCalc")}${options.title ? ` /Title ${hexString(String(options.title))}` : ""} /CreationDate (${pdfDate(options.date || new Date())}) >>`);
    pages.forEach((p, i) => {
      const id = 4 + i * 3, w = num(p.width), h = num(p.height);
      object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${id + 1} 0 R >>`);
      const content = enc.encode(`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`);
      object(id + 1, "", content);
      object(id + 2, `/Type /XObject /Subtype /Image /Width ${p.pxWidth} /Height ${p.pxHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, p.jpeg);
    });
    const count = 3 + pages.length * 3, xref = length;
    let table = `xref\n0 ${count + 1}\n0000000000 65535 f \n`;
    for (let id = 1; id <= count; id++) table += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
    push(table + `trailer\n<< /Size ${count + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(length); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  }
  const PAPER = { A4: [595.276, 841.89], A3: [841.89, 1190.551], Letter: [612, 792] };
  return { build, PAPER };
});

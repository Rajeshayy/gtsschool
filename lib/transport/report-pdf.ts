export function renderReportPdf(title: string, pages: string[][]): Buffer {
  const special = new Map([["—", 151], ["–", 150], ["’", 146], ["‘", 145], ["“", 147], ["”", 148], ["•", 149]]);
  const encode = (value: string) => Array.from(value, char =>
    (special.get(char) ?? char.charCodeAt(0)).toString(16).padStart(2, "0")
  ).join("");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
  ];
  pages.forEach((page, index) => {
    const contents = `BT /F1 10 Tf 36 806 Td <${encode(title)}> Tj 0 -20 Td /F1 9 Tf 13 TL\n` +
      page.map(line => `<${encode(line)}> Tj T*`).join("\n") +
      `\nET\nBT /F1 9 Tf 36 34 Td <${encode(`Page ${index + 1} of ${pages.length}`)}> Tj ET\n`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(contents)} >>\nstream\n${contents}endstream`,
    );
  });
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n` +
    offsets.map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

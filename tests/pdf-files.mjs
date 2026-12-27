// Writes PDF files for tests, with the parts that a reader has to know.
import { createHash } from "node:crypto";

const md5 = (...parts) =>
  createHash("md5").update(Buffer.concat(parts)).digest();
function rc4(key, data) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  let [i, j] = [0, 0];
  return Buffer.from(data, "latin1").map((byte) => {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    return byte ^ s[(s[i] + s[j]) & 255];
  });
}
const filling = Buffer.from(
  "28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A",
  "hex",
);
const hex = (buffer) => "<" + buffer.toString("hex") + ">";
/** The oldest way to lock a PDF, which every reader knows. */
function lock(password) {
  const user = Buffer.concat([Buffer.from(password), filling]).subarray(0, 32);
  const owner = rc4(md5(user).subarray(0, 5), user.toString("latin1"));
  const rights = Buffer.from([0xfc, 0xff, 0xff, 0xff]);
  const key = md5(user, owner, rights, Buffer.from([0])).subarray(0, 5);
  const known = rc4(key, filling.toString("latin1"));
  return {
    entry: `<< /Filter /Standard /V 1 /R 2 /P -4 /O ${hex(owner)} /U ${hex(known)} >>`,
    data: (id, text) =>
      rc4(
        md5(key, Buffer.from([id & 255, id >> 8, 0, 0, 0])).subarray(0, 10),
        text,
      ).toString("latin1"),
  };
}
/** Joins objects, which are named, to a file. References are written as {name}. */
function write(objects, { password, info } = {}) {
  const names = Object.keys(objects);
  const ref = (text) =>
    text.replace(/\{(\w+)\}/g, (_, name) => {
      const at = names.indexOf(name);
      if (at < 0) throw Error("No object " + name);
      return at + 1 + " 0 R";
    });
  const key = password && lock(password);
  let text = "%PDF-1.5\n";
  const places = names.map((name, i) => {
    const at = text.length;
    const object = objects[name];
    const body =
      typeof object === "string"
        ? ref(object)
        : `<< ${ref(object.head ?? "")} /Length ${object.stream.length} >>\nstream\n${key ? key.data(i + 1, object.stream) : object.stream}\nendstream`;
    text += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  if (key) {
    places.push(text.length);
    text += `${places.length} 0 obj\n${key.entry}\nendobj\n`;
  }
  const table = text.length;
  text += `xref\n0 ${places.length + 1}\n0000000000 65535 f \n`;
  text += places
    .map((at) => String(at).padStart(10, "0") + " 00000 n \n")
    .join("");
  const locked = key ? `/Encrypt ${places.length} 0 R /ID [<00> <00>]` : "";
  text += `trailer\n<< /Size ${places.length + 1} /Root 1 0 R ${info ? "/Info " + ref("{info}") : ""} ${locked} >>\nstartxref\n${table}\n%%EOF\n`;
  return Buffer.from(text, "latin1");
}
const page = (more, content = "") => [
  `<< /Type /Page /Parent {tree} ${more} >>`,
  { stream: content },
];
const line = (text, y = 700, font = "F1") =>
  `BT /${font} 24 Tf 60 ${y} Td (${text}) Tj ET`;
/** A line on each page, and a script that must not run. */
export function pdf(lines, { password, padding = 0 } = {}) {
  const objects = {
    root: "<< /Type /Catalog /Pages {tree} /OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> >>",
    tree: `<< /Type /Pages /Count ${lines.length} /Kids [${lines.map((_, i) => `{page${i}}`).join(" ")}] >>`,
    font: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    padding: { stream: " ".repeat(padding) },
  };
  lines.forEach((text, i) => {
    [objects["page" + i], objects["text" + i]] = page(
      `/MediaBox [0 0 595 842] /Contents {text${i}} /Resources << /Font << /F1 {font} >> >>`,
      line(text),
    );
  });
  return write(objects, { password });
}
/** A green square as JPEG 2000. */
const green = Buffer.from(
  [
    "AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAxxanAyaAAAABZpaGRyAAAAIAAAACAA",
    "AwcHAQAAAAxTY29scgIAAAAADEhMaW5vAhAAAG1udHJSR0IgWFlaIAfOAAIACQAGADEAAGFjc3BN",
    "U0ZUAAAAAElFQyBzUkdCAAAAAAAAAAAAAAAAAAD21gABAAAAANMtSFAgIAAAAAAAAAAAAAAAAAAA",
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEWNwcnQAAAFQAAAAM2Rlc2MAAAGEAAAA",
    "bHd0cHQAAAHwAAAAFGJrcHQAAAIEAAAAFHJYWVoAAAIYAAAAFGdYWVoAAAIsAAAAFGJYWVoAAAJA",
    "AAAAFGRtbmQAAAJUAAAAcGRtZGQAAALEAAAAiHZ1ZWQAAANMAAAAhnZpZXcAAAPUAAAAJGx1bWkA",
    "AAP4AAAAFG1lYXMAAAQMAAAAJHRlY2gAAAQwAAAADHJUUkMAAAQ8AAAIDGdUUkMAAAQ8AAAIDGJU",
    "UkMAAAQ8AAAIDHRleHQAAAAAQ29weXJpZ2h0IChjKSAxOTk4IEhld2xldHQtUGFja2FyZCBDb21w",
    "YW55AABkZXNjAAAAAAAAABJzUkdCIElFQzYxOTY2LTIuMQAAAAAAAAAAAAAAEnNSR0IgSUVDNjE5",
    "NjYtMi4xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABY",
    "WVogAAAAAAAA81EAAQAAAAEWzFhZWiAAAAAAAAAAAAAAAAAAAAAAWFlaIAAAAAAAAG+iAAA49QAA",
    "A5BYWVogAAAAAAAAYpkAALeFAAAY2lhZWiAAAAAAAAAkoAAAD4QAALbPZGVzYwAAAAAAAAAWSUVD",
    "IGh0dHA6Ly93d3cuaWVjLmNoAAAAAAAAAAAAAAAWSUVDIGh0dHA6Ly93d3cuaWVjLmNoAAAAAAAA",
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGRlc2MAAAAAAAAALklFQyA2",
    "MTk2Ni0yLjEgRGVmYXVsdCBSR0IgY29sb3VyIHNwYWNlIC0gc1JHQgAAAAAAAAAAAAAALklFQyA2",
    "MTk2Ni0yLjEgRGVmYXVsdCBSR0IgY29sb3VyIHNwYWNlIC0gc1JHQgAAAAAAAAAAAAAAAAAAAAAA",
    "AAAAAABkZXNjAAAAAAAAACxSZWZlcmVuY2UgVmlld2luZyBDb25kaXRpb24gaW4gSUVDNjE5NjYt",
    "Mi4xAAAAAAAAAAAAAAAsUmVmZXJlbmNlIFZpZXdpbmcgQ29uZGl0aW9uIGluIElFQzYxOTY2LTIu",
    "MQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAdmlldwAAAAAAE6T+ABRfLgAQzxQAA+3MAAQTCwAD",
    "XJ4AAAABWFlaIAAAAAAATAlWAFAAAABXH+dtZWFzAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAC",
    "jwAAAAJzaWcgAAAAAENSVCBjdXJ2AAAAAAAABAAAAAAFAAoADwAUABkAHgAjACgALQAyADcAOwBA",
    "AEUASgBPAFQAWQBeAGMAaABtAHIAdwB8AIEAhgCLAJAAlQCaAJ8ApACpAK4AsgC3ALwAwQDGAMsA",
    "0ADVANsA4ADlAOsA8AD2APsBAQEHAQ0BEwEZAR8BJQErATIBOAE+AUUBTAFSAVkBYAFnAW4BdQF8",
    "AYMBiwGSAZoBoQGpAbEBuQHBAckB0QHZAeEB6QHyAfoCAwIMAhQCHQImAi8COAJBAksCVAJdAmcC",
    "cQJ6AoQCjgKYAqICrAK2AsECywLVAuAC6wL1AwADCwMWAyEDLQM4A0MDTwNaA2YDcgN+A4oDlgOi",
    "A64DugPHA9MD4APsA/kEBgQTBCAELQQ7BEgEVQRjBHEEfgSMBJoEqAS2BMQE0wThBPAE/gUNBRwF",
    "KwU6BUkFWAVnBXcFhgWWBaYFtQXFBdUF5QX2BgYGFgYnBjcGSAZZBmoGewaMBp0GrwbABtEG4wb1",
    "BwcHGQcrBz0HTwdhB3QHhgeZB6wHvwfSB+UH+AgLCB8IMghGCFoIbgiCCJYIqgi+CNII5wj7CRAJ",
    "JQk6CU8JZAl5CY8JpAm6Cc8J5Qn7ChEKJwo9ClQKagqBCpgKrgrFCtwK8wsLCyILOQtRC2kLgAuY",
    "C7ALyAvhC/kMEgwqDEMMXAx1DI4MpwzADNkM8w0NDSYNQA1aDXQNjg2pDcMN3g34DhMOLg5JDmQO",
    "fw6bDrYO0g7uDwkPJQ9BD14Peg+WD7MPzw/sEAkQJhBDEGEQfhCbELkQ1xD1ERMRMRFPEW0RjBGq",
    "EckR6BIHEiYSRRJkEoQSoxLDEuMTAxMjE0MTYxODE6QTxRPlFAYUJxRJFGoUixStFM4U8BUSFTQV",
    "VhV4FZsVvRXgFgMWJhZJFmwWjxayFtYW+hcdF0EXZReJF64X0hf3GBsYQBhlGIoYrxjVGPoZIBlF",
    "GWsZkRm3Gd0aBBoqGlEadxqeGsUa7BsUGzsbYxuKG7Ib2hwCHCocUhx7HKMczBz1HR4dRx1wHZkd",
    "wx3sHhYeQB5qHpQevh7pHxMfPh9pH5Qfvx/qIBUgQSBsIJggxCDwIRwhSCF1IaEhziH7IiciVSKC",
    "Iq8i3SMKIzgjZiOUI8Ij8CQfJE0kfCSrJNolCSU4JWgllyXHJfcmJyZXJocmtyboJxgnSSd6J6sn",
    "3CgNKD8ocSiiKNQpBik4KWspnSnQKgIqNSpoKpsqzysCKzYraSudK9EsBSw5LG4soizXLQwtQS12",
    "Last4S4WLkwugi63Lu4vJC9aL5Evxy/+MDUwbDCkMNsxEjFKMYIxujHyMioyYzKbMtQzDTNGM38z",
    "uDPxNCs0ZTSeNNg1EzVNNYc1wjX9Njc2cjauNuk3JDdgN5w31zgUOFA4jDjIOQU5Qjl/Obw5+To2",
    "OnQ6sjrvOy07azuqO+g8JzxlPKQ84z0iPWE9oT3gPiA+YD6gPuA/IT9hP6I/4kAjQGRApkDnQSlB",
    "akGsQe5CMEJyQrVC90M6Q31DwEQDREdEikTORRJFVUWaRd5GIkZnRqtG8Ec1R3tHwEgFSEtIkUjX",
    "SR1JY0mpSfBKN0p9SsRLDEtTS5pL4kwqTHJMuk0CTUpNk03cTiVObk63TwBPSU+TT91QJ1BxULtR",
    "BlFQUZtR5lIxUnxSx1MTU19TqlP2VEJUj1TbVShVdVXCVg9WXFapVvdXRFeSV+BYL1h9WMtZGllp",
    "WbhaB1pWWqZa9VtFW5Vb5Vw1XIZc1l0nXXhdyV4aXmxevV8PX2Ffs2AFYFdgqmD8YU9homH1Ykli",
    "nGLwY0Njl2PrZEBklGTpZT1lkmXnZj1mkmboZz1nk2fpaD9olmjsaUNpmmnxakhqn2r3a09rp2v/",
    "bFdsr20IbWBtuW4SbmtuxG8eb3hv0XArcIZw4HE6cZVx8HJLcqZzAXNdc7h0FHRwdMx1KHWFdeF2",
    "Pnabdvh3VnezeBF4bnjMeSp5iXnnekZ6pXsEe2N7wnwhfIF84X1BfaF+AX5ifsJ/I3+Ef+WAR4Co",
    "gQqBa4HNgjCCkoL0g1eDuoQdhICE44VHhauGDoZyhteHO4efiASIaYjOiTOJmYn+imSKyoswi5aL",
    "/IxjjMqNMY2Yjf+OZo7OjzaPnpAGkG6Q1pE/kaiSEZJ6kuOTTZO2lCCUipT0lV+VyZY0lp+XCpd1",
    "l+CYTJi4mSSZkJn8mmia1ZtCm6+cHJyJnPedZJ3SnkCerp8dn4uf+qBpoNihR6G2oiailqMGo3aj",
    "5qRWpMelOKWpphqmi6b9p26n4KhSqMSpN6mpqhyqj6sCq3Wr6axcrNCtRK24ri2uoa8Wr4uwALB1",
    "sOqxYLHWskuywrM4s660JbSctRO1irYBtnm28Ldot+C4WbjRuUq5wro7urW7LrunvCG8m70VvY++",
    "Cr6Evv+/er/1wHDA7MFnwePCX8Lbw1jD1MRRxM7FS8XIxkbGw8dBx7/IPci8yTrJuco4yrfLNsu2",
    "zDXMtc01zbXONs62zzfPuNA50LrRPNG+0j/SwdNE08bUSdTL1U7V0dZV1tjXXNfg2GTY6Nls2fHa",
    "dtr724DcBdyK3RDdlt4c3qLfKd+v4DbgveFE4cziU+Lb42Pj6+Rz5PzlhOYN5pbnH+ep6DLovOlG",
    "6dDqW+rl63Dr++yG7RHtnO4o7rTvQO/M8Fjw5fFy8f/yjPMZ86f0NPTC9VD13vZt9vv3ivgZ+Kj5",
    "OPnH+lf65/t3/Af8mP0p/br+S/7c/23//wAAAABqcDJj/0//UQAvAAAAAAAgAAAAIAAAAAAAAAAA",
    "AAAAIAAAACAAAAAAAAAAAAADBwEBBwEBBwEB/1IADAAAAAEBBQQEAAD/XAAjIncedup26na8bwBv",
    "AG7iZ0xnTGdkUANQA1BFV9JX0ldh/2QAEQABS2FrYWR1LXY1LjIuMf+QAAoAAAAAAC4AAf+Tx9gE",
    "ByHH8AYJezzP7AYHJcyAgICAgICAgICAgICAgID/2Q==",
  ].join(""),
  "base64",
).toString("latin1");
/** Contents, links, layers, a file, names of pages, and pages of all kinds. */
export function richPdf() {
  const fonts = "/Font << /F1 {font} /F2 {chinese} >>";
  const objects = {
    root: "<< /Type /Catalog /Pages {tree} /Outlines {outline} /PageLabels << /Nums [0 << /S /r >> 2 << /S /D >>] >> /Names << /EmbeddedFiles << /Names [(notes.txt) {file}] >> >> /OCProperties << /OCGs [{layer} {plan}] /D << /Order [{layer} {plan}] /ON [{layer}] /OFF [{plan}] >> >> >>",
    tree: "<< /Type /Pages /Count 4 /Kids [{cover} {second} {wide} {turned}] >>",
    info: "<< /Title (Dane tekstowe) /Author (Ada Example) /CreationDate (D:20240914120000+02'00') /Producer (Test) >>",
    outline: "<< /Type /Outlines /First {one} /Last {two} /Count 2 >>",
    one: "<< /Title (First part) /Parent {outline} /Next {two} /Dest [{cover} /Fit] /First {below} /Last {below} /Count -1 >>",
    below:
      "<< /Title (Deep inside) /Parent {one} /Dest [{wide} /XYZ 0 300 null] >>",
    two: "<< /Title (Last part) /Parent {outline} /Prev {one} /Dest [{turned} /Fit] >>",
    font: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    // Neither the font nor its table is in the file.
    chinese:
      "<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor {look} >>] >>",
    look: "<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [-25 -254 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 880 /StemV 93 >>",
    layer: "<< /Type /OCG /Name (Walls) >>",
    plan: "<< /Type /OCG /Name (Pipes) >>",
    file: "<< /Type /Filespec /F (notes.txt) /Desc (What was said) /EF << /F {notes} >> >>",
    green: {
      head: "/Type /XObject /Subtype /Image /Width 32 /Height 32 /Filter /JPXDecode",
      stream: green,
    },
    notes: { head: "/Type /EmbeddedFile", stream: "Hello from inside" },
  };
  const link = (y, action) =>
    `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [60 ${y} 260 ${y + 24}] ${action} >>`;
  [objects.cover, objects.coverText] = page(
    `/MediaBox [0 0 595 842] /Contents {coverText} /Resources << ${fonts} /Properties << /L1 {layer} /L2 {plan} >> >> /Annots [${link(596, "/Dest [{wide} /XYZ 0 300 null]")} ${link(546, "/A << /S /URI /URI (https://example.com/spec) >>")} ${link(496, "/A << /S /URI /URI (javascript:alert\\(1\\)) >>")} ${link(446, "/A << /S /JavaScript /JS (app.alert\\(2\\)) >>")}]`,
    [
      line("Cover page"),
      line("To the wide page", 600),
      line("The web", 550),
      `BT /F2 24 Tf 60 400 Td <4E2D6587> Tj ET`,
      "/OC /L1 BDC 1 0 0 rg 60 200 100 100 re f EMC",
      "/OC /L2 BDC 0 0 1 rg 300 200 100 100 re f EMC",
    ].join("\n"),
  );
  [objects.second, objects.secondText] = page(
    `/MediaBox [0 0 595 842] /Contents {secondText} /Resources << ${fonts} >>`,
    `BT /F1 24 Tf 60 700 Td (These words go on exam-) Tj 0 -30 Td (ple in the next line, Page) Tj ET`,
  );
  [objects.wide, objects.wideText] = page(
    `/MediaBox [0 0 842 595] /Contents {wideText} /Resources << ${fonts} /XObject << /I1 {green} >> >>`,
    line("A wide PAGE", 270) + " q 100 0 0 100 400 100 cm /I1 Do Q",
  );
  [objects.turned, objects.turnedText] = page(
    `/MediaBox [0 0 595 842] /Rotate 90 /Contents {turnedText} /Resources << ${fonts} >>`,
    line("Turned page"),
  );
  return write(objects, { info: true });
}

/** Turns a text into the texts of several sticky notes. */
export const separators = [
  "lines",
  "blank",
  "bullets",
  "commas",
  "tabs",
  "own",
] as const;
export type Separator = (typeof separators)[number];
export const mostNotes = 500;
const longest = 5000;

/** What starts an entry of a list: signs, numbers, letters and check boxes. */
const bullet =
  /^\s*(?:[-*+•◦‣▪●○·–—]|\d{1,3}[.)]|[a-z][.)])(?:\s*\[[ xX]?\])?\s+/;
function bullets(text: string) {
  const notes: string[] = [];
  let open = false;
  for (const line of text.split("\n"))
    if (bullet.test(line)) {
      notes.push(line.replace(bullet, ""));
      open = true;
      // A line without a sign goes on with the entry above it.
    } else if (open && line.trim())
      notes.push(notes.pop() + "\n" + line.trim());
    else if (line.trim()) notes.push(line);
    else open = false;
  return notes;
}
export function split(text: string, by: Separator, own = "") {
  const clean = text.replace(/\r\n?/g, "\n");
  const parts = {
    lines: () => clean.split("\n"),
    blank: () => clean.split(/\n[^\S\n]*\n\s*/),
    bullets: () => bullets(clean),
    commas: () => clean.split(/[,;\n]/),
    tabs: () => clean.split(/[\t\n]/),
    // People write a tab or a new line as programs do.
    own: () => {
      const sign = own.replaceAll("\\n", "\n").replaceAll("\\t", "\t");
      return sign ? clean.split(sign) : [clean];
    },
  }[by]();
  return parts.map((part) => part.trim().slice(0, longest)).filter(Boolean);
}
/** The separator a copied text most likely has. */
export function guess(text: string): Separator {
  const lines = text.split(/\r\n?|\n/);
  const full = lines.filter((line) => line.trim());
  if (
    full.filter((line) => bullet.test(line)).length * 2 >= full.length &&
    full.length
  )
    return "bullets";
  if (text.includes("\t")) return "tabs";
  if (split(text, "blank").length > 1) return "blank";
  if (full.length === 1 && split(text, "commas").length > 2) return "commas";
  return "lines";
}

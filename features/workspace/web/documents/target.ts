import type { PDFDocumentProxy } from "pdfjs-dist";

/** Where a link or an entry of the contents leads. */
export type Target = { page: number; x?: number; y?: number };

/** What a destination in the document stands for. */
export async function targetOf(
  pdf: PDFDocumentProxy,
  dest: unknown,
): Promise<Target | undefined> {
  try {
    const known =
      typeof dest === "string" ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(known)) return;
    const [ref, kind, ...at] = known;
    const page = typeof ref === "number" ? ref : await pdf.getPageIndex(ref);
    if (!(page >= 0 && page < pdf.numPages)) return;
    const number = (x: unknown) => (typeof x === "number" ? x : undefined);
    const [x, y] =
      { XYZ: [at[0], at[1]], FitR: [at[0], at[3]] }[kind?.name as string] ??
      (/^FitB?H$/.test(kind?.name) ? [undefined, at[0]] : []);
    return { page: page + 1, x: number(x), y: number(y) };
  } catch {
    return;
  }
}

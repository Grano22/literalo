import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

/** Draws one page as large as asked for, such as for a small picture of it. */
export function paintPage(
  page: PDFPageProxy,
  scaleOf: (size: { width: number; height: number }) => number,
  turn = 0,
) {
  const rotation = (page.rotate + turn) % 360;
  const scale = scaleOf(page.getViewport({ scale: 1, rotation }));
  const viewport = page.getViewport({ scale, rotation });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const drawing = page.render({ canvas, viewport });
  return {
    canvas,
    done: drawing.promise.then(() => canvas),
    cancel: () => drawing.cancel(),
  };
}
const inch = 150 / 72;
/**
 * Prints pictures of the pages, because the page may not open the file in a
 * frame. Returns false when it was stopped.
 */
export async function printPdf(
  pdf: PDFDocumentProxy,
  turn: number,
  progress: (page: number) => boolean,
) {
  const holder = document.createElement("div");
  holder.className = "pdf-print";
  /** Pages of the same size share a rule. */
  const sizes = new Map<string, { size: string[]; name: string }>();
  const addresses: string[] = [];
  const rules = new CSSStyleSheet();
  const clean = () => {
    holder.remove();
    addresses.forEach((x) => URL.revokeObjectURL(x));
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      (x) => x !== rules,
    );
  };
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      if (!progress(n)) return (clean(), false);
      const page = await pdf.getPage(n);
      let size: string[] = [];
      const { done } = paintPage(
        page,
        ({ width, height }) => {
          size = [width, height].map((x) => x.toFixed(1) + "pt");
          return Math.min(inch, 5000 / Math.max(width, height));
        },
        turn,
      );
      const canvas = await done;
      const blob = await new Promise<Blob | null>((ready) =>
        canvas.toBlob(ready, "image/jpeg", 0.92),
      );
      if (!blob) throw Error("No picture");
      canvas.width = canvas.height = 0;
      const image = new Image();
      image.alt = "";
      image.src = URL.createObjectURL(blob);
      addresses.push(image.src);
      const key = size.join();
      if (!sizes.has(key)) sizes.set(key, { size, name: "sheet" + sizes.size });
      image.className = sizes.get(key)!.name;
      holder.append(image);
      await image.decode();
      page.cleanup();
    }
    rules.replaceSync(
      [...sizes.values()]
        .map(
          ({ size, name }) =>
            `@page ${name}{size:${size.join(" ")};margin:0}.pdf-print .${name}{page:${name};width:${size[0]};height:calc(${size[1]} - 1px)}`,
        )
        .join(""),
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, rules];
    document.body.append(holder);
    addEventListener("afterprint", clean, { once: true });
    print();
    return true;
  } catch (error) {
    clean();
    throw error;
  }
}

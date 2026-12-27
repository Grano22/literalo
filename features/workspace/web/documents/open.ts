import {
  getDocument,
  PasswordResponses,
  PDFWorker,
  type PDFDocumentProxy,
} from "pdfjs-dist";

/** The size that a PDF calls 100 % has 72 points for each inch. */
export const unit = 96 / 72;
export type Opened = { pdf: PDFDocumentProxy; close(): void };

/**
 * Reads a PDF in a worker of its own. Nothing in it runs, and it loads nothing
 * but the tables, fonts and decoders that Literalo brings along.
 */
export async function openPdf(
  data: ArrayBuffer,
  /** Asks for the password. Without it a locked file is refused. */
  ask?: (wrong: boolean) => Promise<string>,
): Promise<Opened> {
  const port = new Worker(new URL("./pdf.worker", import.meta.url), {
    type: "module",
  });
  const worker = PDFWorker.create({ port });
  const library = new URL("/library/pdf/", location.origin).href;
  const task = getDocument({
    ...{ data, worker },
    ...{ enableXfa: false, useWorkerFetch: true, cMapPacked: true },
    // The same letters on every computer, read by the worker.
    useSystemFonts: false,
    cMapUrl: library + "cmaps/",
    standardFontDataUrl: library + "fonts/",
    wasmUrl: library + "wasm/",
    iccUrl: library + "wasm/",
  });
  if (ask)
    task.onPassword = (update: (password: string) => void, reason: number) =>
      void ask(reason === PasswordResponses.INCORRECT_PASSWORD).then(update);
  const close = () => {
    void task.destroy().catch(() => {});
    worker.destroy();
    port.terminate();
  };
  try {
    return { pdf: await task.promise, close };
  } catch (error) {
    close();
    throw error;
  }
}
export async function loadPdf(
  address: string,
  ask?: (wrong: boolean) => Promise<string>,
) {
  const response = await fetch(address);
  if (!response.ok) throw Error(String(response.status));
  const data = await response.arrayBuffer();
  return { size: data.byteLength, ...(await openPdf(data, ask)) };
}

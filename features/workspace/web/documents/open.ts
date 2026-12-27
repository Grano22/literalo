import {
  getDocument,
  PasswordException,
  PasswordResponses,
  PDFWorker,
  type PDFDocumentProxy,
} from "pdfjs-dist";

/** The size that a PDF calls 100 % has 72 points for each inch. */
export const unit = 96 / 72;
export type Opened = {
  pdf: PDFDocumentProxy;
  /** What opened it, if it was locked. */
  password?: string;
  close(): void;
};
type Key = {
  password?: string;
  /** Asks for the password. Without it a locked file is refused. */
  ask?: (wrong: boolean) => Promise<string>;
};
/**
 * What opened the files at these addresses. It is only kept in memory, so it
 * is gone when the page is loaded again, such as after signing out.
 */
const passwords = new Map<string, string>();
/** The file is fine, but its password is missing or wrong. */
export const isLocked = (error: unknown) => error instanceof PasswordException;

/**
 * Reads a PDF in a worker of its own. Nothing in it runs, and it loads nothing
 * but the tables, fonts and decoders that Literalo brings along.
 */
export async function openPdf(
  data: ArrayBuffer,
  { password, ask }: Key = {},
): Promise<Opened> {
  const port = new Worker(new URL("./pdf.worker", import.meta.url), {
    type: "module",
  });
  const worker = PDFWorker.create({ port });
  const library = new URL("/library/pdf/", location.origin).href;
  const task = getDocument({
    ...{ data, worker, password },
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
      void ask(reason === PasswordResponses.INCORRECT_PASSWORD).then(
        (entered) => update((password = entered)),
      );
  const close = () => {
    void task.destroy().catch(() => {});
    worker.destroy();
    port.terminate();
  };
  try {
    const pdf = await task.promise;
    return { pdf, password, close };
  } catch (error) {
    close();
    throw error;
  }
}
export async function loadPdf(address: string, key: Key = {}) {
  const response = await fetch(address);
  if (!response.ok) throw Error(String(response.status));
  const data = await response.arrayBuffer();
  const size = data.byteLength;
  const password = key.password ?? passwords.get(address);
  const opened = await openPdf(data, { ...key, password });
  if (opened.password !== undefined) passwords.set(address, opened.password);
  return { size, ...opened };
}

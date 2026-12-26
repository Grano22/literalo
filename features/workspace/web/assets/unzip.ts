import {
  maxArchiveFiles,
  maxAssetSize,
} from "../../../../packages/shared/files";

export type Entry = {
  name: string;
  /** The name with its folders. */
  path: string;
  bytes: Uint8Array<ArrayBuffer>;
};
/** How many files, and how many bytes each and all of them may have. */
export type Limits = { files: number; size: number; all: number };
const usual: Limits = {
  files: maxArchiveFiles,
  size: maxAssetSize,
  all: Infinity,
};
const hidden = /(^|\/)(__MACOSX\/|\.[^./]|Thumbs\.db$)/;

/** Unpacks at most `limit` bytes, whatever size the archive claims. */
async function inflate(data: Uint8Array<ArrayBuffer>, limit: number) {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      void reader.cancel().catch(() => {});
      return;
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
/** Reads the files of a ZIP archive. Names lose their folders. */
export async function unzip(archive: ArrayBuffer, limits = usual) {
  let room = limits.all;
  const view = new DataView(archive);
  let end = archive.byteLength - 22;
  const first = Math.max(0, end - 65535);
  while (end >= first && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < first) throw Error("Not a ZIP archive");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries: Entry[] = [];
  const skipped: string[] = [];
  let left = 0;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw Error("Damaged archive");
    const encrypted = view.getUint16(at + 8, true) & 1;
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const nameSize = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const path = new TextDecoder()
      .decode(new Uint8Array(archive, at + 46, nameSize))
      .replaceAll("\\", "/");
    at +=
      46 +
      nameSize +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
    if (path.endsWith("/") || hidden.test(path)) continue;
    const name = path.split("/").pop()!;
    if (entries.length >= limits.files) {
      left++;
      continue;
    }
    try {
      if (encrypted || (method !== 0 && method !== 8)) throw Error();
      const start =
        local +
        30 +
        view.getUint16(local + 26, true) +
        view.getUint16(local + 28, true);
      const data = new Uint8Array(archive, start, packed);
      const most = Math.min(limits.size, room);
      const bytes =
        method === 8
          ? await inflate(data, most)
          : packed <= most
            ? data.slice()
            : undefined;
      if (bytes) {
        room -= bytes.length;
        entries.push({ name, path, bytes });
      } else skipped.push(name);
    } catch {
      skipped.push(name);
    }
  }
  return { entries, skipped, left };
}

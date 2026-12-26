import {
  endingOf,
  isArchive,
  maxModelSize,
  modelEndings,
  modelType,
  type AssetFormat,
} from "../../../../packages/shared/files";
import { unzip } from "../assets/unzip";

export type ModelFile = { path: string; bytes: Uint8Array<ArrayBuffer> };
/** What a model is made of, and which of the files is the model itself. */
export type ModelFiles = { main: ModelFile; all: ModelFile[] };
/** Some archives are one model with its pictures and buffers. */
const limits = { files: 1000, size: maxModelSize, all: 4 * maxModelSize };

/** Those that hold most of a model are preferred when there are several. */
const order = Object.keys(modelEndings);
export async function openArchive(
  archive: ArrayBuffer,
): Promise<ModelFiles | undefined> {
  const { entries } = await unzip(archive, limits);
  const all = entries.map(({ path, bytes }) => ({ path, bytes }));
  const rank = ({ path }: ModelFile) => order.indexOf(endingOf(path));
  const depth = ({ path }: ModelFile) => path.split("/").length;
  const models = all
    .filter(({ path, bytes }) => modelType(path, bytes))
    .sort(
      (a, b) =>
        depth(a) - depth(b) ||
        rank(a) - rank(b) ||
        b.bytes.length - a.bytes.length,
    );
  return models.length ? { main: models[0], all } : undefined;
}
/** Whether an archive holds one model and only what belongs to it. */
export function isOneModel({ all, main }: ModelFiles) {
  const parts =
    /^(bin|mtl|png|jpe?g|webp|avif|gif|bmp|tga|dds|ktx2|tiff?|txt|md|html|pdf|json|url)$/;
  return all.every((file) => file === main || parts.test(endingOf(file.path)));
}
export async function openModel(
  name: string,
  type: AssetFormat,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<ModelFiles> {
  if (type === "model/x-zip" && isArchive(bytes)) {
    const found = await openArchive(bytes.buffer);
    if (!found) throw Error("No model in the archive");
    return found;
  }
  const main = { path: name, bytes };
  return { main, all: [main] };
}

const parts = (path: string) =>
  path
    .replaceAll("\\", "/")
    .split("/")
    .filter((x) => x && x !== ".");
/** Finds a file by the name that a model gives, which may be from elsewhere. */
export function findFile({ main, all }: ModelFiles, wanted: string) {
  let name = wanted;
  try {
    name = decodeURIComponent(wanted);
  } catch {}
  const folder = parts(main.path).slice(0, -1);
  const full: string[] = [];
  for (const part of [...folder, ...parts(name)])
    if (part === "..") full.pop();
    else full.push(part);
  const path = full.join("/").toLowerCase();
  const last = parts(name).at(-1)?.toLowerCase();
  const pathOf = (x: ModelFile) => parts(x.path).join("/").toLowerCase();
  return (
    all.find((x) => pathOf(x) === path) ??
    all.find((x) => parts(x.path).at(-1)?.toLowerCase() === last)
  );
}

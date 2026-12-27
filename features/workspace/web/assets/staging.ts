import { signal } from "@angular/core";
import {
  assetType,
  isArchive,
  isModel,
  maxArchiveFiles,
  maxArchiveSize,
  maxAssetSize,
  isPhoto,
  maxModelSize,
  modelType,
  mostBytes,
  textEnding,
  type AssetFormat,
  type Item,
  type origins,
} from "../../../../packages/shared";
import type { Workspace } from "../workspace";
import { isOneModel, openArchive } from "../models/files";
import { sendFile } from "./send";
import { unzip } from "./unzip";

type Origin = (typeof origins)[number];
export type Staged = {
  key: number;
  title: string;
  name: string;
  type: AssetFormat;
  content: string;
  size: number;
  /** Large files are sent in parts, and their record only names them. */
  bytes?: Uint8Array<ArrayBuffer>;
  /** An address to look at it before it is stored. */
  preview?: string;
  origin: Origin;
  source: string;
  problem?: string;
};
const endings: Record<AssetFormat, string> = {
  "image/avif": "avif",
  "image/webp": "webp",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "font/woff2": "woff2",
  "font/ttf": "ttf",
  "font/otf": "otf",
  "model/gltf-binary": "glb",
  "model/gltf+json": "gltf",
  "model/obj": "obj",
  "model/vnd.fbx": "fbx",
  "model/stl": "stl",
  "model/ply": "ply",
  "model/3mf": "3mf",
  "model/vnd.collada+xml": "dae",
  "model/vnd.usdz+zip": "usdz",
  "model/x-3ds": "3ds",
  "model/x-zip": "zip",
};
const reasons: Record<string, string> = {
  address: $localize`Enter a full address that starts with https://`,
  blocked: $localize`This address is not on the public internet, so it cannot be fetched.`,
  missing: $localize`There is no file at this address.`,
  large: $localize`The file is larger than 2 MiB. Pictures and PDF have up to 50 MiB, ZIP files 20 MiB and 3D models 100 MiB.`,
  page: $localize`This address leads to a web page. Copy the address of the file itself.`,
  failed: $localize`The file could not be fetched. Check the address, or download it and upload it here.`,
};
export function toBase64(bytes: Uint8Array<ArrayBuffer>) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(new Blob([bytes]));
  });
}

/** Files that were read and checked, but not saved yet. */
export class Staging {
  files = signal<Staged[]>([]);
  problems = signal<string[]>([]);
  busy = signal(false);
  /** How much of the files is sent, from 0 to 1. */
  sent = signal<number | undefined>(undefined);
  private next = 0;
  constructor(private store: Workspace) {}

  async add(files: File[]) {
    await this.work(async () => {
      for (const file of files) {
        if (file.size > maxModelSize) this.report(file.name, reasons.large);
        else
          await this.read(
            file.name,
            new Uint8Array(await file.arrayBuffer()),
            "Upload",
          );
      }
    });
  }
  /** Returns whether something was fetched. */
  async fetch(url: string) {
    let fetched = false;
    await this.work(async () => {
      const response = await fetch("/assets/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!response.ok) {
        const { problem } = await response.json().catch(() => ({}));
        this.problems.set([
          response.status === 429
            ? $localize`Too many downloads. Try again in a moment.`
            : (reasons[problem] ?? reasons.failed),
        ]);
        return;
      }
      const name = decodeURIComponent(response.headers.get("X-File-Name")!);
      const before = this.files().length;
      await this.read(
        name,
        new Uint8Array(await response.arrayBuffer()),
        "Web address",
        url,
      );
      fetched = this.files().length > before;
    });
    return fetched;
  }
  private async work(run: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.problems.set([]);
    try {
      await run();
    } catch {
      this.problems.update((all) => [...all, reasons.failed]);
    } finally {
      this.busy.set(false);
    }
  }
  private report(name: string, reason: string) {
    this.problems.update((all) => [...all, name + " · " + reason]);
  }
  private async read(
    name: string,
    bytes: Uint8Array<ArrayBuffer>,
    origin: Origin,
    source = "",
  ) {
    if (isArchive(bytes) && !modelType(name, bytes)) {
      try {
        const model = await openArchive(bytes.buffer);
        if (model && isOneModel(model))
          return this.stage(name, bytes, origin, source, "model/x-zip");
        if (bytes.length > maxArchiveSize)
          return this.report(name, reasons.large);
        const { entries, skipped, left } = await unzip(bytes.buffer, {
          ...{ files: maxArchiveFiles, all: 2 * maxModelSize },
          size: maxModelSize,
        });
        for (const entry of entries)
          await this.stage(entry.name, entry.bytes, "ZIP archive", source);
        for (const entry of skipped)
          this.report(entry, $localize`Encrypted, damaged or too large.`);
        if (left)
          this.report(
            name,
            $localize`Only the first 100 files were read. Left out: ${left}:count:.`,
          );
        if (!entries.length && !skipped.length)
          this.report(name, $localize`This archive holds no files.`);
      } catch {
        this.report(name, $localize`This archive is damaged.`);
      }
    } else await this.stage(name, bytes, origin, source);
  }
  private async stage(
    name: string,
    bytes: Uint8Array<ArrayBuffer>,
    origin: Origin,
    source: string,
    type = assetType(name, bytes),
  ) {
    if (!bytes.length) return this.report(name, $localize`This file is empty.`);
    if (bytes.length > mostBytes(type)) return this.report(name, reasons.large);
    const large = isModel(type) || bytes.length > maxAssetSize;
    if (!type)
      return this.report(
        name,
        $localize`Not supported. Use a picture, 3D model, SVG, PDF, font, text or diagram source.`,
      );
    const title = name.replace(/\.[^.]*$/, "").slice(0, 200) || name;
    const content = large ? "" : await toBase64(bytes);
    this.files.update((all) => [
      ...all,
      {
        key: this.next++,
        title,
        // The ending follows the content, so downloads open correctly.
        name:
          title +
          "." +
          (type === "text/plain" ? textEnding(name) : endings[type]),
        type,
        content,
        ...(large && { bytes }),
        ...(large &&
          isPhoto(type) && {
            preview: URL.createObjectURL(new Blob([bytes], { type })),
          }),
        size: bytes.length,
        origin,
        source,
      },
    ]);
  }
  drop(key: number) {
    const { preview } = this.files().find((file) => file.key === key) ?? {};
    if (preview) URL.revokeObjectURL(preview);
    this.files.update((all) => all.filter((file) => file.key !== key));
  }
  rename(key: number, title: string) {
    this.files.update((all) =>
      all.map((file) => (file.key === key ? { ...file, title } : file)),
    );
  }
  /**
   * Saves one after another and returns the IDs. What fails stays, so nothing
   * is chosen twice.
   */
  async save(parent: string, shared: Item["data"]) {
    const saved: string[] = [];
    if (this.busy()) return saved;
    this.busy.set(true);
    for (const staged of this.files()) {
      const { title, name, type, content, bytes, origin, source, key } = staged;
      const data: Item["data"] = { ...shared, Origin: origin };
      if (!data.Source && source) data.Source = source;
      const blob = bytes && (await sendFile(bytes, (x) => this.sent.set(x)));
      this.sent.set(undefined);
      const problem =
        bytes && !blob
          ? $localize`The file could not be sent. Check the connection, then try again.`
          : await this.store.create({
              kind: "Asset",
              parent,
              title: title.trim() || name,
              data,
              file: { name, type, content, ...(blob && { blob }) },
            });
      if (problem)
        this.files.update((all) =>
          all.map((file) => (file.key === key ? { ...file, problem } : file)),
        );
      else {
        this.drop(key);
        saved.push(this.store.latest);
      }
    }
    this.busy.set(false);
    return saved;
  }
}

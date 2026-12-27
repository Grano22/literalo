/** The largest side of a picture that is stored, in pixels. */
const largest = 2400;
/** Vector and embedded pictures below this size stay as they are. */
const small = 100_000;
/** About as many pixels fit into a file, so that nothing is tried in vain. */
const affordable = 12_000_000;
/** How many pixels each unit of the board gets when many pictures share. */
export function densityOf(sizes: Iterable<{ width: number; height: number }>) {
  let area = 0;
  for (const { width, height } of sizes) area += width * height;
  return Math.min(2, Math.sqrt(affordable / Math.max(area, 1)));
}
/** A picture and how large it is shown on the board. */
export type Embedded = Map<
  string,
  { href: string; width: number; height: number }
>;

export async function loadImage(address: string) {
  const image = new Image();
  image.src = address;
  await image.decode();
  return image;
}
/** Vector pictures may come without a size. */
export const sizeOf = ({ naturalWidth, naturalHeight }: HTMLImageElement) =>
  naturalWidth && naturalHeight
    ? { width: naturalWidth, height: naturalHeight }
    : { width: 300, height: 300 };
type Drawn = HTMLImageElement | HTMLCanvasElement;
/** Paints a picture so that its longer side has at most this many pixels. */
function smaller(image: Drawn, most: number) {
  const { width, height } = "naturalWidth" in image ? sizeOf(image) : image;
  const by = Math.min(1, most / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * by));
  canvas.height = Math.max(1, Math.round(height * by));
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}
const dataOf = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
/** The browser compresses it beside everything else, so nothing stops. */
const packed = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.86));
/** Makes a photo that is too large smaller. Other files stay. */
export async function shrunk(file: File, limit: number): Promise<File> {
  if (file.size <= limit || !/^image\/(?!svg)/.test(file.type)) return file;
  const image = await loadImage(await dataOf(file)).catch(() => undefined);
  if (!image) return file;
  const canvas = smaller(image, largest);
  const blob = await packed(canvas);
  return blob && blob.size < file.size
    ? new File([blob], file.name, { type: blob.type })
    : file;
}

/**
 * Loads the pictures of a board once. The result writes them into a file with
 * as many pixels for each unit of the board as asked for.
 */
export async function prepare(
  wanted: Map<string, { width: number; height: number }>,
  addressOf: (asset: string) => { address: string; type: string } | undefined,
  /** Draws what is no picture by itself, such as the page of a document. */
  paint: (key: string, most: number) => Promise<Drawn | undefined>,
  /** The most pixels for each unit of the board that will be asked for. */
  finest = 2,
): Promise<(density: number) => Promise<Embedded>> {
  const all = await Promise.all(
    [...wanted].map(async ([asset, size]) => {
      const longer = Math.max(size.width, size.height);
      const drawn = await paint(asset, Math.min(largest, longer * finest));
      if (drawn) return { asset, size, image: drawn };
      const found = addressOf(asset);
      if (!found) throw Error(asset);
      const { address, type } = found;
      const image = await loadImage(address);
      // It came from a file like this one, so nothing is compressed twice.
      if (address.startsWith("data:") && address.length < small * 1.4)
        return { asset, size, image, href: address };
      if (type !== "image/svg+xml" || address.startsWith("data:"))
        return { asset, size, image };
      const text = await (await fetch(address)).text();
      return text.length < small
        ? {
            asset,
            size,
            image,
            href: "data:image/svg+xml," + encodeURIComponent(text),
          }
        : { asset, size, image };
    }),
  );
  return async (density) => {
    const made: Embedded = new Map();
    // A few at a time, so that the screen stays alive and memory small.
    for (let i = 0; i < all.length; i += 4)
      await Promise.all(
        all.slice(i, i + 4).map(async ({ asset, size, image, href }) => {
          // Keeps the order, whichever is done first.
          made.set(asset, { ...size, href: href ?? "" });
          if (href) return;
          const most = Math.max(size.width, size.height) * density;
          const blob = await packed(smaller(image, Math.min(largest, most)));
          if (!blob) throw Error(asset);
          made.set(asset, { ...size, href: await dataOf(blob) });
        }),
      );
    return made;
  };
}
const embedded =
  /<image id="picture-([0-9a-f-]{36}(?:-\d+)?)"[^>]*? href="(data:(image\/(?:webp|png|jpeg|svg\+xml))[;,][^"<]*)"/g;
/** The pictures that a saved file brings along, for assets that are gone. */
export const imagesIn = (svg: string) =>
  new Map(
    [...svg.matchAll(embedded)].map(([, asset, address, type]) => [
      asset,
      { address, type },
    ]),
  );

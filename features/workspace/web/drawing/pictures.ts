type Entry = {
  image?: HTMLImageElement;
  /** Copies in sizes that are powers of two, which paint much faster. */
  sizes: Map<number, HTMLCanvasElement>;
  failed?: boolean;
};
const largest = 2048;

/**
 * Pictures for the canvas. Each is loaded once and painted from a copy that is
 * about as large as it is needed.
 */
export class Pictures {
  private all = new Map<string, Entry>();
  private waiting = new Set<string>();
  private timer?: ReturnType<typeof setTimeout>;
  constructor(private arrived: (keys: ReadonlySet<string>) => void) {}
  stop() {
    clearTimeout(this.timer);
    this.all.clear();
  }
  /** Loads again what is asked for next, such as after a connection failed. */
  forget(key: string) {
    this.all.delete(key);
  }
  /**
   * The picture, or nothing while it loads. The size is the longer side in
   * pixels of the screen.
   */
  get(
    key: string,
    source: () => Promise<string | undefined>,
    size: number,
  ): CanvasImageSource | undefined {
    let entry = this.all.get(key);
    if (!entry) {
      this.all.set(key, (entry = { sizes: new Map() }));
      void this.load(key, entry, source);
    }
    const { image, sizes } = entry;
    if (!image) return;
    if (size > largest) return image;
    const step = 2 ** Math.ceil(Math.log2(Math.max(16, size)));
    let copy = sizes.get(step);
    if (!copy) {
      const { naturalWidth, naturalHeight } = image;
      const by = step / Math.max(naturalWidth, naturalHeight, 1);
      copy = document.createElement("canvas");
      copy.width = Math.max(1, Math.round(naturalWidth * by));
      copy.height = Math.max(1, Math.round(naturalHeight * by));
      const context = copy.getContext("2d")!;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, copy.width, copy.height);
      // Sizes from before the last zoom are of no use any more.
      if (sizes.size > 3) sizes.delete(sizes.keys().next().value!);
      sizes.set(step, copy);
    }
    return copy;
  }
  failed(key: string) {
    return !!this.all.get(key)?.failed;
  }
  private async load(
    key: string,
    entry: Entry,
    source: () => Promise<string | undefined>,
  ) {
    try {
      const address = await source();
      if (!address) throw Error(key);
      const image = new Image();
      image.src = address;
      await image.decode();
      entry.image = image;
    } catch {
      entry.failed = true;
    }
    // Many arrive together, and the board is painted once for all of them.
    this.waiting.add(key);
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      const keys = this.waiting;
      this.waiting = new Set();
      this.arrived(keys);
    }, 16);
  }
}

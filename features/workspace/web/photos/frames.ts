/** Not every browser has it yet, and its types are not known either. */
type Decoder = {
  tracks: {
    ready: Promise<void>;
    selectedTrack: { frameCount: number } | null;
  };
  completed: Promise<void>;
  decode(options: { frameIndex: number }): Promise<{ image: VideoFrame }>;
  close(): void;
};
type Make = new (init: { data: ArrayBuffer; type: string }) => Decoder;

/** The single pictures of an animated one. */
export class Frames {
  private constructor(
    private decoder: Decoder,
    readonly count: number,
  ) {}
  static async open(data: ArrayBuffer, type: string) {
    const make = (globalThis as { ImageDecoder?: Make }).ImageDecoder;
    if (!make) return;
    const decoder = new make({ data, type });
    try {
      await decoder.tracks.ready;
      await decoder.completed;
      const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
      if (count > 1) return new Frames(decoder, count);
    } catch {}
    decoder.close();
    return;
  }
  /** The caller closes the picture. */
  async get(index: number) {
    const { image } = await this.decoder.decode({ frameIndex: index });
    const time = (image.duration ?? 0) / 1000;
    return { image, time: time < 20 ? 100 : time };
  }
  stop() {
    this.decoder.close();
  }
}

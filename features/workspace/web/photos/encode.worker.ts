/** Writes a picture as a file, without keeping the page busy. */
addEventListener(
  "message",
  async ({ data }: MessageEvent<{ image: ImageBitmap; type: string }>) => {
    const { image, type } = data;
    try {
      const canvas = new OffscreenCanvas(image.width, image.height);
      canvas.getContext("bitmaprenderer")!.transferFromImageBitmap(image);
      postMessage(await canvas.convertToBlob({ type, quality: 0.92 }));
    } catch {
      postMessage(null);
    }
  },
);

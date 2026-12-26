const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function checksum(bytes: Uint8Array) {
  let sum = -1;
  for (const byte of bytes) sum = table[(sum ^ byte) & 255] ^ (sum >>> 8);
  return ~sum >>> 0;
}
/** Puts files into an archive without making them smaller. */
export function zip(files: { name: string; bytes: Uint8Array }[]) {
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let at = 0;
  const record = (sign: number, sizes: [bytes: 2 | 4, value: number][]) => {
    const all: [2 | 4, number][] = [[4, sign], ...sizes];
    const view = new DataView(
      new ArrayBuffer(all.reduce((n, [x]) => n + x, 0)),
    );
    let place = 0;
    for (const [size, value] of all) {
      if (size === 2) view.setUint16(place, value, true);
      else view.setUint32(place, value, true);
      place += size;
    }
    return new Uint8Array(view.buffer);
  };
  for (const { name, bytes } of files) {
    const title = new TextEncoder().encode(name);
    // Version, names in UTF-8, stored, the first day that can be written.
    const about: [2 | 4, number][] = [
      [2, 20],
      [2, 0x800],
      [2, 0],
      [2, 0],
      [2, 33],
      [4, checksum(bytes)],
      [4, bytes.length],
      [4, bytes.length],
      [2, title.length],
      [2, 0],
    ];
    const head = record(0x04034b50, about);
    parts.push(head, title, bytes);
    index.push(
      record(0x02014b50, [
        [2, 20],
        ...about,
        [2, 0],
        [2, 0],
        [2, 0],
        [4, 0],
        [4, at],
      ]),
      title,
    );
    at += head.length + title.length + bytes.length;
  }
  const size = index.reduce((n, x) => n + x.length, 0);
  const count = files.length;
  const end = record(0x06054b50, [
    [2, 0],
    [2, 0],
    [2, count],
    [2, count],
    [4, size],
    [4, at],
    [2, 0],
  ]);
  const whole = new Uint8Array(at + size + end.length);
  let place = 0;
  for (const part of [...parts, ...index, end]) {
    whole.set(part, place);
    place += part.length;
  }
  return whole;
}

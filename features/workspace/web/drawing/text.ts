/** Breaks text into lines, the same way on the board and in saved files. */
export const lineHeight = 1.25;
export const font = "system-ui, sans-serif";
const ruler =
  typeof OffscreenCanvas === "undefined"
    ? null
    : new OffscreenCanvas(1, 1).getContext("2d");
const widths = new Map<string, number>();
export function textWidth(text: string, size: number) {
  let width = widths.get(text);
  if (width === undefined) {
    if (ruler) ruler.font = "100px " + font;
    width = ruler?.measureText(text).width ?? text.length * 56;
    if (widths.size > 5000) widths.clear();
    widths.set(text, width);
  }
  return (width * size) / 100;
}
export function wrap(text: string, width: number, size: number) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (let word of paragraph.split(/(?<= )/)) {
      if (line && textWidth(line + word.trimEnd(), size) > width) {
        lines.push(line.trimEnd());
        line = "";
      }
      // A word that is longer than the line is cut.
      while (word.length > 1 && textWidth(word.trimEnd(), size) > width) {
        let end = word.length - 1;
        while (end > 1 && textWidth(word.slice(0, end), size) > width) end--;
        lines.push(word.slice(0, end));
        word = word.slice(end);
      }
      line += word;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
/** The largest size at which a text still fits. */
export function largest(text: string, width: number, height: number) {
  let [low, high] = [4, Math.max(4, Math.min(width, height) / 2.6)];
  while (high - low > 0.5) {
    const size = (low + high) / 2;
    const lines = wrap(text, width, size);
    const whole = text
      .split(/\s+/)
      .every((word) => textWidth(word, size) <= width);
    if (whole && lines.length * size * lineHeight <= height) low = size;
    else high = size;
  }
  return low;
}

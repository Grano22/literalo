import type { Boxed, Of, Piece } from "./board";

// In which order a board is read, by agents and in presentations.

type Frame = Of<"frame">;
type Place = Pick<Boxed, "x" | "y" | "height">;
/** The smallest frame around the middle of each object. */
export function framesOf(pieces: Piece[]) {
  const frames = pieces
    .filter((x): x is Frame => x.type === "frame")
    .sort((a, b) => a.width * a.height - b.width * b.height);
  const found = new Map<number, Frame>();
  for (const piece of pieces) {
    if (piece.type === "link") continue;
    const x = piece.x + piece.width / 2;
    const y = piece.y + piece.height / 2;
    const frame = frames.find(
      (it) =>
        it.id !== piece.id &&
        it.width * it.height > piece.width * piece.height &&
        x >= it.x &&
        x <= it.x + it.width &&
        y >= it.y &&
        y <= it.y + it.height,
    );
    if (frame) found.set(piece.id, frame);
  }
  return found;
}
/** Row by row from the top left, like a person reads. */
export function inOrder<T extends Place>(pieces: T[]) {
  const rows: T[][] = [];
  for (const piece of [...pieces].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const [first] = rows.at(-1) ?? [];
    if (first && piece.y < first.y + first.height / 2) rows.at(-1)!.push(piece);
    else rows.push([piece]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}

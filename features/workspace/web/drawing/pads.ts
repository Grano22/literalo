import type { Of } from "./pieces";

/** How many notes a stack still gives. */
export const left = (pad: Of<"pad">) =>
  pad.endless ? Infinity : pad.notes.length + 1;
/** What lies under the top note. Nothing when that is the last one. */
export function under(pad: Of<"pad">): Of<"pad"> | undefined {
  if (!pad.notes.length && !pad.endless) return;
  const { text: _, notes, ...rest } = pad;
  const [text, ...others] = notes;
  return { ...rest, notes: others, ...(text && { text }) };
}
/** Takes the top note, which then lies where the stack is. */
export function takeOff(pad: Of<"pad">, id: number, z: number) {
  // The note is new, so it gets an author of its own.
  const { notes: _, endless: __, group: ___, author: ____, ...look } = pad;
  const note: Of<"note"> = { ...look, type: "note", id, z };
  return { note, rest: under(pad) };
}

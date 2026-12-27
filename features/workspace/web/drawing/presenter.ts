import { signal } from "@angular/core";
import type { Editor } from "./editor";
import type { Step } from "./steps";
import type { View } from "./view";

/** After this time without a move, the buttons and the pointer hide. */
const patience = 2500;

/** Shows a board to others, step by step. */
export class Presenter {
  steps = signal<{ all: Step[]; at: number } | null>(null);
  /** Nobody moved the pointer for a while. */
  idle = signal(false);
  private motion = 0;
  private quiet?: ReturnType<typeof setTimeout>;
  /** Where the view was before. */
  private before?: { x: number; y: number; scale: number };
  constructor(
    private editor: Editor,
    private ended: () => void,
  ) {}
  /** Returns false when there is nothing to show. */
  start(all: Step[], at = 0) {
    if (!all.length) return false;
    const { editor } = this;
    const { view } = editor;
    editor.wrote();
    editor.mind.pick([]);
    this.before ??= { ...middleOf(view), scale: view.scale };
    view.covered = 0;
    this.steps.set({ all, at: Math.min(at, all.length - 1) });
    this.awake();
    this.look();
    return true;
  }
  go(at: number) {
    const steps = this.steps();
    if (!steps) return;
    if (at >= steps.all.length) return this.finish();
    this.steps.set({ ...steps, at: Math.max(0, at) });
    this.look();
  }
  step(by: number) {
    this.go((this.steps()?.at ?? 0) + by);
  }
  finish() {
    if (!this.steps()) return;
    this.stop();
    this.steps.set(null);
    const { renderer, view } = this.editor;
    renderer.show = undefined;
    renderer.again();
    if (this.before) {
      view.scale = this.before.scale;
      view.center(this.before);
      this.before = undefined;
    }
    this.ended();
  }
  /** Brings the step into view, again after the window changed. */
  look(moving = true) {
    const steps = this.steps();
    if (!steps) return;
    const { all, at } = steps;
    const { box, most, slide, shows, clear, light } = all[at];
    const { renderer, view } = this.editor;
    renderer.show = { shows, clear, light, clip: slide && box };
    renderer.again();
    cancelAnimationFrame(this.motion);
    const from = { x: view.x, y: view.y, scale: view.scale };
    view.fit(box, most, slide ? 0 : undefined);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (moving && !slide && !still) this.glide(from);
  }
  /** Moves the view smoothly from where it was. */
  private glide(from: { x: number; y: number; scale: number }) {
    const { view } = this.editor;
    const to = { x: view.x, y: view.y, scale: view.scale };
    const [a, b] = [from, to].map((x) => middleOf({ ...view, ...x } as View));
    const start = performance.now();
    const move = () => {
      const t = Math.min(1, (performance.now() - start) / 420);
      const part = t * t * (3 - 2 * t);
      view.scale = from.scale * (to.scale / from.scale) ** part;
      view.center({
        x: a.x + (b.x - a.x) * part,
        y: a.y + (b.y - a.y) * part,
      });
      if (t < 1) this.motion = requestAnimationFrame(move);
    };
    move();
  }
  awake() {
    clearTimeout(this.quiet);
    this.idle.set(false);
    this.quiet = setTimeout(() => this.idle.set(true), patience);
  }
  stop() {
    cancelAnimationFrame(this.motion);
    clearTimeout(this.quiet);
  }
}
const middleOf = ({ x, y, width, height, scale }: View) => ({
  x: x + width / scale / 2,
  y: y + height / scale / 2,
});

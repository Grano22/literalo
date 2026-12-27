import type { Box, Point } from "./path";

/** The part of the endless board that the window shows. */
export class View {
  x = 0;
  y = 0;
  scale = 1;
  width = 0;
  height = 0;
  /** How many pixels at the left a panel covers. */
  covered = 0;
  changed = () => {};

  toWorld = ({ x, y }: Point): Point => ({
    x: this.x + x / this.scale,
    y: this.y + y / this.scale,
  });
  toScreen = ({ x, y }: Point): Point => ({
    x: (x - this.x) * this.scale,
    y: (y - this.y) * this.scale,
  });
  get box(): Box {
    const { x, y, scale } = this;
    return { x, y, width: this.width / scale, height: this.height / scale };
  }
  /** The part that no panel covers. */
  get free(): Box {
    const { x, width, ...box } = this.box;
    const by = this.covered / this.scale;
    return { ...box, x: x + by, width: width - by };
  }
  pan(x: number, y: number) {
    this.x += x / this.scale;
    this.y += y / this.scale;
    this.changed();
  }
  /** Zooms while one place of the screen stays where it is. */
  zoom(scale: number, at = { x: this.width / 2, y: this.height / 2 }) {
    const place = this.toWorld(at);
    this.scale = Math.min(8, Math.max(0.02, scale));
    this.x = place.x - at.x / this.scale;
    this.y = place.y - at.y / this.scale;
    this.changed();
  }
  center({ x, y }: Point) {
    this.x = x - this.width / this.scale / 2;
    this.y = y - this.height / this.scale / 2;
    this.changed();
  }
  fit(box: Box, most = 1, edge = 64) {
    const wide = this.width - this.covered;
    const room = Math.min(edge, wide / 10, this.height / 10) * 2;
    const scale = Math.min(
      most,
      (wide - room) / Math.max(box.width, 1),
      (this.height - room) / Math.max(box.height, 1),
    );
    this.scale = Math.min(8, Math.max(0.02, scale));
    this.show({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  /** Brings a place into the middle of what no panel covers. */
  show({ x, y }: Point) {
    this.center({ x: x - this.covered / this.scale / 2, y });
  }
}

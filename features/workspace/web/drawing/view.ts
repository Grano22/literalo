import type { Box, Point } from "./path";

/** The part of the endless board that the window shows. */
export class View {
  x = 0;
  y = 0;
  scale = 1;
  width = 0;
  height = 0;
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
  fit(box: Box, most = 1) {
    const room = Math.min(64, this.width / 10, this.height / 10) * 2;
    const scale = Math.min(
      most,
      (this.width - room) / Math.max(box.width, 1),
      (this.height - room) / Math.max(box.height, 1),
    );
    this.scale = Math.min(8, Math.max(0.02, scale));
    this.center({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
}

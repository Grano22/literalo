/**
 * How a picture lies on the screen. X and y are the place of the picture in
 * the middle of the view. Places on the screen are in its pixels, from there.
 */
export type View = {
  x: number;
  y: number;
  /** Pixels of the screen for each one of the picture. */
  zoom: number;
  /** Degrees to the right. */
  angle: number;
  flipX: boolean;
  flipY: boolean;
};
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Area = Point & Size;
export const least = 0.01;
export const most = 64;

const turned = (angle: number) => {
  // Sine and cosine are not exact, but a quarter has to be.
  const quarter = angle / 90;
  if (Number.isInteger(quarter)) {
    const i = ((quarter % 4) + 4) % 4;
    return { cos: [1, 0, -1, 0][i], sin: [0, 1, 0, -1][i] };
  }
  const radians = (angle * Math.PI) / 180;
  return { cos: Math.cos(radians), sin: Math.sin(radians) };
};
/** From a way on the screen to a way on the picture. */
export function inverse({ zoom, angle, flipX, flipY }: View) {
  const { cos, sin } = turned(angle);
  const [x, y] = [(flipX ? -1 : 1) / zoom, (flipY ? -1 : 1) / zoom];
  return { xx: cos * x, xy: sin * x, yx: -sin * y, yy: cos * y };
}
export function toPicture(view: View, { x, y }: Point): Point {
  const by = inverse(view);
  return {
    x: view.x + by.xx * x + by.xy * y,
    y: view.y + by.yx * x + by.yy * y,
  };
}
export function toScreen(view: View, place: Point): Point {
  const { cos, sin } = turned(view.angle);
  const x = (place.x - view.x) * view.zoom * (view.flipX ? -1 : 1);
  const y = (place.y - view.y) * view.zoom * (view.flipY ? -1 : 1);
  return { x: cos * x - sin * y, y: sin * x + cos * y };
}
/** Keeps what is at a place of the screen there. */
export function zoomed(view: View, zoom: number, at: Point = { x: 0, y: 0 }) {
  const next = { ...view, zoom: Math.min(most, Math.max(least, zoom)) };
  const [before, after] = [toPicture(view, at), toPicture(next, at)];
  next.x += before.x - after.x;
  next.y += before.y - after.y;
  return next;
}
/** Some of the picture always stays in the middle of the view. */
export function moved(view: View, by: Point, { width, height }: Size): View {
  const { x, y } = toPicture(view, { x: -by.x, y: -by.y });
  return {
    ...view,
    x: Math.min(width, Math.max(0, x)),
    y: Math.min(height, Math.max(0, y)),
  };
}
/** The size of the box around a picture that is turned. */
export function around({ width, height }: Size, angle: number): Size {
  const { cos, sin } = turned(angle);
  const [c, s] = [Math.abs(cos), Math.abs(sin)];
  return { width: width * c + height * s, height: width * s + height * c };
}
/** Shows all of it. Photos are not made larger, but icons and drawings are. */
export function fitted(view: View, size: Size, screen: Size, vector: boolean) {
  const box = around(size, view.angle);
  const all = Math.min(screen.width / box.width, screen.height / box.height);
  const icon = Math.max(size.width, size.height) <= 128;
  const zoom =
    vector || all < 1
      ? all
      : icon
        ? Math.max(1, Math.min(16, Math.floor(all)))
        : 1;
  return {
    ...view,
    x: size.width / 2,
    y: size.height / 2,
    zoom: Math.min(most, Math.max(least, zoom)),
  };
}
/** The part of the picture that covers the screen, with straight sides. */
export function covered(view: View, { width, height }: Size): Area {
  const corners = [-1, 1].flatMap((x) =>
    [-1, 1].map((y) =>
      toPicture(view, { x: (x * width) / 2, y: (y * height) / 2 }),
    ),
  );
  const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
/** Mirrored as it is seen, so that a turned picture leans the other way. */
export const mirrored = (view: View, way: "flipX" | "flipY"): View => ({
  ...view,
  angle: -view.angle,
  [way]: !view[way],
});

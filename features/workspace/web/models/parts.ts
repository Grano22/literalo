import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  Object3D,
  Sphere,
  Vector3,
  type InterleavedBufferAttribute,
} from "three";
import type { Triangles } from "./geometry";

export const directions = ["all", "x", "y", "z"] as const;
export type Direction = (typeof directions)[number];
type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** Plain numbers, whatever way the file packs them. */
export function numbersOf(attribute: Attribute, width = 3) {
  const { count, itemSize } = attribute;
  const whole = attribute.array;
  if (
    attribute instanceof BufferAttribute &&
    itemSize === width &&
    whole instanceof Float32Array &&
    !attribute.normalized
  )
    return whole.slice();
  const numbers = new Float32Array(count * width);
  for (let i = 0; i < count; i++)
    for (let j = 0; j < Math.min(width, itemSize); j++)
      numbers[i * width + j] = attribute.getComponent(i, j);
  return numbers;
}
export const trianglesOf = ({
  attributes,
  index,
}: BufferGeometry): Triangles => ({
  position: numbersOf(attributes["position"]),
  ...(index && { index: Uint32Array.from(index.array) }),
});

/** Shares the corners of a mesh, but draws only some of its triangles. */
function piece(mesh: Mesh, triangles: number[]) {
  const { geometry } = mesh;
  const { index, groups } = geometry;
  const next = new BufferGeometry();
  next.attributes = geometry.attributes;
  const corners = new Uint32Array(triangles.length * 3);
  const many = Array.isArray(mesh.material);
  let group = 0;
  triangles.forEach((triangle, i) => {
    for (let j = 0; j < 3; j++) {
      const at = triangle * 3 + j;
      corners[i * 3 + j] = index ? index.getX(at) : at;
    }
    if (!many) return;
    // Triangles come in the order of the groups, so each group stays whole.
    while (
      group < groups.length - 1 &&
      triangle * 3 >= groups[group].start + groups[group].count
    )
      group++;
    const material = groups[group]?.materialIndex ?? 0;
    const last = next.groups.at(-1);
    if (last?.materialIndex === material) last.count += 3;
    else next.addGroup(i * 3, 3, material);
  });
  next.setIndex(new BufferAttribute(corners, 1));
  // The box of all corners would put every part in the same place.
  const box = new Box3();
  const point = new Vector3();
  const position = geometry.attributes["position"];
  for (const corner of corners)
    box.expandByPoint(point.fromBufferAttribute(position, corner));
  next.boundingBox = box;
  next.boundingSphere = box.getBoundingSphere(new Sphere());
  return next;
}
export function cutUp(mesh: Mesh, of: Uint32Array, count: number) {
  const lists: number[][] = Array.from({ length: count }, () => []);
  of.forEach((part, triangle) => lists[part].push(triangle));
  return lists.map((triangles) => {
    const next = new Mesh(piece(mesh, triangles), mesh.material);
    next.name = mesh.name;
    return next;
  });
}

type Part = { mesh: Object3D; center: Vector3 };
/** Moves parts away from the middle, without changing the model itself. */
export class Explosion {
  private parts: Part[] = [];
  private middle = new Vector3();
  amount = 0;
  direction: Direction = "all";
  /** Remembers where all parts are now. */
  measure(meshes: Mesh[], middle: Vector3) {
    this.middle.copy(middle);
    this.parts = meshes.map((mesh) => {
      const { geometry } = mesh;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const center = geometry
        .boundingBox!.getCenter(new Vector3())
        .applyMatrix4(mesh.matrixWorld);
      return { mesh, center };
    });
  }
  /** Runs after places are computed and before they are drawn. */
  apply() {
    if (!this.amount) return;
    const way = new Vector3();
    for (const { mesh, center } of this.parts) {
      way.subVectors(center, this.middle).multiplyScalar(this.amount);
      const { direction } = this;
      if (direction !== "all")
        way.set(
          direction === "x" ? way.x : 0,
          direction === "y" ? way.y : 0,
          direction === "z" ? way.z : 0,
        );
      for (const x of [
        mesh,
        ...mesh.children.filter((y) => y.userData["line"]),
      ]) {
        x.matrixWorld.elements[12] += way.x;
        x.matrixWorld.elements[13] += way.y;
        x.matrixWorld.elements[14] += way.z;
      }
    }
  }
}

/**
 * Work on the triangles of a mesh, without the page or a graphics library.
 * It takes long for large models, so a worker does it.
 */
export type Triangles = {
  /** Three numbers for each corner. */
  position: Float32Array;
  /** Three corners for each triangle, or all in their order. */
  index?: Uint32Array;
};
const cornersOf = ({ position, index }: Triangles) =>
  index?.length ?? position.length / 3;

/** Corners at the same place get one number, whatever else tells them apart. */
export function weld({ position }: Triangles) {
  const count = position.length / 3;
  // Bits instead of values, so that both zeros have to be made the same.
  const clean = new Float32Array(position.length);
  for (let i = 0; i < position.length; i++) clean[i] = position[i] + 0;
  const bits = new Uint32Array(clean.buffer);
  let size = 16;
  while (size < count * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const found = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const [a, b, c] = [bits[i * 3], bits[i * 3 + 1], bits[i * 3 + 2]];
    let at =
      Math.imul(a, 0x9e3779b1) ^
      Math.imul(b, 0x85ebca6b) ^
      Math.imul(c, 0xc2b2ae35);
    at = (at ^ (at >>> 15)) & (size - 1);
    for (;;) {
      const known = table[at];
      if (known < 0) {
        table[at] = i;
        found[i] = i;
        break;
      }
      const k = known * 3;
      if (bits[k] === a && bits[k + 1] === b && bits[k + 2] === c) {
        found[i] = known;
        break;
      }
      at = (at + 1) & (size - 1);
    }
  }
  return found;
}

/** Which loose part each triangle belongs to. Large parts come first. */
export function looseParts(mesh: Triangles, most: number) {
  const { index } = mesh;
  const same = weld(mesh);
  const parent = Uint32Array.from(same);
  const root = (x: number) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  const corners = cornersOf(mesh);
  const at = (i: number) => (index ? index[i] : i);
  for (let i = 0; i + 2 < corners; i += 3) {
    const a = root(same[at(i)]);
    for (const j of [i + 1, i + 2]) {
      const b = root(same[at(j)]);
      if (a !== b) parent[b] = a;
    }
  }
  const triangles = Math.floor(corners / 3);
  const sizes = new Map<number, number>();
  const roots = new Uint32Array(triangles);
  for (let i = 0; i < triangles; i++) {
    const x = (roots[i] = root(same[at(i * 3)]));
    sizes.set(x, (sizes.get(x) ?? 0) + 1);
  }
  const order = [...sizes].sort((a, b) => b[1] - a[1]).map(([x]) => x);
  // Dust, such as thousands of screws, stays together in the last part.
  const part = new Map(order.map((x, i) => [x, Math.min(i, most - 1)]));
  return {
    count: Math.min(order.length, most),
    of: roots.map((x) => part.get(x)!),
  };
}

/** Lines where the surface ends or bends by more than an angle in degrees. */
export function edges(mesh: Triangles, angle: number) {
  const { position, index } = mesh;
  const same = weld(mesh);
  const corners = cornersOf(mesh);
  const limit = Math.cos((angle * Math.PI) / 180);
  const triangles = Math.floor(corners / 3);
  const normals = new Float32Array(triangles * 3);
  let size = 16;
  while (size < corners * 2) size *= 2;
  // Each side is kept with the first triangle that has it, until the next.
  const from = new Int32Array(size).fill(-1);
  const to = new Int32Array(size);
  const owner = new Int32Array(size);
  const lines: number[] = [];
  const at = (i: number) => (index ? index[i] : i);
  const add = (a: number, b: number) => {
    for (const x of [a * 3, b * 3])
      lines.push(position[x], position[x + 1], position[x + 2]);
  };
  for (let t = 0; t < triangles; t++) {
    const a = same[at(t * 3)];
    const b = same[at(t * 3 + 1)];
    const c = same[at(t * 3 + 2)];
    if (a === b || b === c || a === c) continue;
    const [i, j, k] = [a * 3, b * 3, c * 3];
    const ux = position[j] - position[i];
    const uy = position[j + 1] - position[i + 1];
    const uz = position[j + 2] - position[i + 2];
    const vx = position[k] - position[i];
    const vy = position[k + 1] - position[i + 1];
    const vz = position[k + 2] - position[i + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    const n = t * 3;
    normals[n] = nx / length;
    normals[n + 1] = ny / length;
    normals[n + 2] = nz / length;
    for (let side = 0; side < 3; side++) {
      const p = side === 0 ? a : side === 1 ? b : c;
      const q = side === 0 ? b : side === 1 ? c : a;
      const low = Math.min(p, q);
      const high = Math.max(p, q);
      let slot = Math.imul(low, 0x9e3779b1) ^ Math.imul(high, 0x85ebca6b);
      slot = (slot ^ (slot >>> 15)) & (size - 1);
      while (from[slot] >= 0 && (from[slot] !== low || to[slot] !== high))
        slot = (slot + 1) & (size - 1);
      if (from[slot] < 0) {
        from[slot] = low;
        to[slot] = high;
        owner[slot] = t;
        continue;
      }
      const other = owner[slot] * 3;
      if (owner[slot] < 0) continue;
      const flat =
        normals[n] * normals[other] +
        normals[n + 1] * normals[other + 1] +
        normals[n + 2] * normals[other + 2];
      if (flat < limit) add(low, high);
      owner[slot] = -1;
    }
  }
  // Those with one triangle are the rim of the surface.
  for (let slot = 0; slot < size; slot++)
    if (from[slot] >= 0 && owner[slot] >= 0) add(from[slot], to[slot]);
  return new Float32Array(lines);
}

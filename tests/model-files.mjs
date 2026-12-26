// Writes small 3D files, so that no model of others is needed for the tests.
const corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
/** Six sides of four corners, moved along X. */
function box(shift) {
  const position = [];
  const normal = [];
  const uv = [];
  const index = [];
  for (let axis = 0; axis < 3; axis++)
    for (const side of [0, 1]) {
      const first = position.length / 3;
      for (const [u, v] of corners) {
        const place = [0, 0, 0];
        place[axis] = side;
        place[(axis + 1) % 3] = u;
        place[(axis + 2) % 3] = v;
        position.push(place[0] + shift, place[1], place[2]);
        normal.push(...[0, 1, 2].map((x) => (x === axis ? side * 2 - 1 : 0)));
        uv.push(u, v);
      }
      const turn = side ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      index.push(...turn.map((x) => first + x));
    }
  return { position, normal, uv, index };
}
/** One mesh of boxes that do not touch each other. */
export function boxes(count) {
  const all = { position: [], normal: [], uv: [], index: [] };
  for (let i = 0; i < count; i++) {
    const one = box(i * 2);
    const first = all.position.length / 3;
    all.position.push(...one.position);
    all.normal.push(...one.normal);
    all.uv.push(...one.uv);
    all.index.push(...one.index.map((x) => first + x));
  }
  return {
    position: new Float32Array(all.position),
    normal: new Float32Array(all.normal),
    uv: new Float32Array(all.uv),
    index: new Uint32Array(all.index),
  };
}
const views = ["position", "normal", "uv", "index"];
/**
 * A glTF file in its parts. The texture is an address or a picture, and the
 * encoder of Meshopt makes it a compressed one.
 */
export function gltf(mesh, { image, encoder } = {}) {
  const chunks = [];
  let length = 0;
  const add = (bytes) => {
    const at = length;
    chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    length += bytes.byteLength;
    const gap = -length & 3;
    chunks.push(Buffer.alloc(gap));
    length += gap;
    return { buffer: 0, byteOffset: at, byteLength: bytes.byteLength };
  };
  const wide = { position: 12, normal: 12, uv: 8, index: 4 };
  const count = (name) => mesh[name].byteLength / wide[name];
  const bufferViews = views.map((name) => {
    if (!encoder) return add(mesh[name]);
    const mode = name === "index" ? "TRIANGLES" : "ATTRIBUTES";
    const [n, byteStride] = [count(name), wide[name]];
    const packed = encoder.encodeGltfBuffer(mesh[name], n, byteStride, mode);
    const EXT_meshopt_compression = {
      ...add(packed),
      ...{ byteStride, count: n, mode },
    };
    return {
      ...{ buffer: 1, byteLength: mesh[name].byteLength },
      ...(name !== "index" && { byteStride }),
      extensions: { EXT_meshopt_compression },
    };
  });
  const texture = Buffer.isBuffer(image)
    ? { bufferView: bufferViews.push(add(image)) - 1, mimeType: "image/png" }
    : image && { uri: image };
  const places = [0, 1, 2].map((i) =>
    [...mesh.position].filter((_, at) => at % 3 === i),
  );
  const float = (bufferView, type) => ({
    ...{ bufferView, type, componentType: 5126 },
    count: count(views[bufferView]),
  });
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { mesh: 0, name: "Boxes" },
      { mesh: 0, name: "Above", translation: [0, 2, 0] },
    ],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            ...{ indices: 3, material: 0 },
          },
        ],
      },
    ],
    materials: [
      {
        name: "Paint",
        pbrMetallicRoughness: {
          ...(texture && { baseColorTexture: { index: 0 } }),
          ...{ metallicFactor: 0.2, roughnessFactor: 0.6 },
        },
      },
    ],
    ...(texture && { images: [texture], textures: [{ source: 0 }] }),
    ...(encoder && {
      extensionsUsed: ["EXT_meshopt_compression"],
      extensionsRequired: ["EXT_meshopt_compression"],
    }),
    accessors: [
      {
        ...float(0, "VEC3"),
        min: places.map((x) => Math.min(...x)),
        max: places.map((x) => Math.max(...x)),
      },
      float(1, "VEC3"),
      float(2, "VEC2"),
      {
        ...{ bufferView: 3, type: "SCALAR", componentType: 5125 },
        count: count("index"),
      },
    ],
    bufferViews,
    buffers: [
      { byteLength: length },
      ...(encoder
        ? [
            {
              byteLength: views.reduce((sum, x) => sum + mesh[x].byteLength, 0),
              extensions: { EXT_meshopt_compression: { fallback: true } },
            },
          ]
        : []),
    ],
  };
  return { json, bin: Buffer.concat(chunks) };
}
/** The same as one file. */
export function glb(mesh, options) {
  const { json, bin } = gltf(mesh, options);
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc(-text.length & 3, " ")]);
  const head = (...numbers) => {
    const bytes = Buffer.alloc(numbers.length * 4);
    numbers.forEach((x, i) => bytes.writeUInt32LE(x, i * 4));
    return bytes;
  };
  return Buffer.concat([
    head(0x46546c67, 2, 28 + text.length + bin.length),
    ...[head(text.length, 0x4e4f534a), text],
    ...[head(bin.length, 0x004e4942), bin],
  ]);
}
export function obj({ position, uv, index }, materials) {
  const lines = [];
  if (materials) lines.push("mtllib " + materials, "usemtl Paint");
  for (let i = 0; i < position.length; i += 3)
    lines.push("v " + position.slice(i, i + 3).join(" "));
  for (let i = 0; i < uv.length; i += 2)
    lines.push("vt " + uv.slice(i, i + 2).join(" "));
  for (let i = 0; i < index.length; i += 3)
    lines.push(
      "f " +
        [...index.slice(i, i + 3)].map((x) => `${x + 1}/${x + 1}`).join(" "),
    );
  return Buffer.from(lines.join("\n") + "\n");
}
export function stl({ position, index }) {
  const bytes = Buffer.alloc(84 + (index.length / 3) * 50);
  bytes.writeUInt32LE(index.length / 3, 80);
  for (let i = 0; i < index.length; i++)
    for (let axis = 0; axis < 3; axis++)
      bytes.writeFloatLE(
        position[index[i] * 3 + axis],
        84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12 + axis * 4,
      );
  return bytes;
}

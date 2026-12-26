import {
  Group,
  LoadingManager,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  type AnimationClip,
  type BufferGeometry,
  type Object3D,
  type WebGLRenderer,
} from "three";
import { modelEndings, endingOf } from "../../../../packages/shared/files";
import { findFile, type ModelFiles } from "./files";

export type Loaded = {
  root: Object3D;
  animations: AnimationClip[];
  /** Files that the model names, but that are not here. */
  missing: string[];
  /** Most programs that make these files have Z pointing up. */
  zUp: boolean;
  /** Whether pictures begin at the top, as in glTF. */
  topDown: boolean;
  dispose(): void;
};
const pictures =
  /\.(png|jpe?g|webp|avif|gif|bmp|tga|dds|ktx2?|tiff?|psd|exr|hdr)$/i;
const white =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAsTj2FAAAAABJRU5ErkJggg==";
const decoded = (text: string) =>
  Uint8Array.from(atob(text), (x) => x.charCodeAt(0));
/** Addresses inside of the text of a model, such as pictures. */
function fromData(address: string) {
  const [, type = "", coded, data] =
    /^data:([^;,]*)[^,]*?(;base64)?,([^]*)$/.exec(address) ?? [];
  const bytes = coded
    ? decoded(data)
    : new TextEncoder().encode(decodeURIComponent(data ?? ""));
  return new Blob([bytes], { type });
}

/** Reads a model. Nothing outside of its own files is ever asked for. */
export async function loadModel(
  files: ModelFiles,
  renderer: WebGLRenderer,
  changed: () => void,
): Promise<Loaded> {
  const urls: string[] = [];
  const missing = new Set<string>();
  const cleaners: (() => void)[] = [];
  const address = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    return url;
  };
  const known = new Map<string, string>();
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    if (url.startsWith("blob:")) return url;
    let found = known.get(url);
    if (found) return found;
    if (url.startsWith("data:")) found = address(fromData(url));
    else {
      const file = findFile(files, url);
      if (!file) missing.add(url.split(/[\\/]/).pop() || url);
      // White lets the color of the material be seen.
      const bytes =
        file?.bytes ?? (pictures.test(url) ? decoded(white) : undefined);
      found = address(new Blob(bytes ? [bytes] : []));
    }
    known.set(url, found);
    return found;
  });
  manager.onProgress = manager.onLoad = changed;
  // A picture that is here but cannot be read is named as well.
  manager.onError = (url) => {
    const [name = url] = [...known].find(([, x]) => x === url) ?? [];
    if (!/^(data|blob):/.test(name))
      missing.add(name.split(/[\\/]/).pop() || name);
  };

  const { main } = files;
  const bytes = main.bytes;
  // Loaders keep what they get, and some want a buffer of its own.
  const buffer = () =>
    bytes.byteLength === bytes.buffer.byteLength
      ? bytes.buffer
      : bytes.slice().buffer;
  const text = () => new TextDecoder().decode(bytes);
  const surface = (geometry: BufferGeometry) => {
    const vertexColors = geometry.hasAttribute("color");
    const color = vertexColors ? "#ffffff" : "#c9cfcd";
    if (geometry.index || !("isPointCloud" in geometry.userData))
      return new Mesh(
        geometry,
        new MeshStandardMaterial({ color, vertexColors, roughness: 0.6 }),
      );
    const material = new PointsMaterial({ color, vertexColors, size: 0.005 });
    return new Points(geometry, material);
  };
  async function read(): Promise<[Object3D, AnimationClip[]?]> {
    const type = modelEndings[endingOf(main.path)];
    switch (type) {
      case "model/gltf-binary":
      case "model/gltf+json": {
        const [{ GLTFLoader }, { draco, basis, meshopt }] = await Promise.all([
          import("three/examples/jsm/loaders/GLTFLoader.js"),
          import("./decoders"),
        ]);
        const loader = new GLTFLoader(manager);
        const [first, second] = [draco(), basis(renderer, manager)];
        cleaners.push(first.stop, second.stop);
        loader.setDRACOLoader(first.loader);
        loader.setKTX2Loader(second.loader);
        loader.setMeshoptDecoder(meshopt);
        const { scene, animations } = await loader.parseAsync(buffer(), "");
        return [scene, animations];
      }
      case "model/obj": {
        const [{ OBJLoader }, { MTLLoader }] = await Promise.all([
          import("three/examples/jsm/loaders/OBJLoader.js"),
          import("three/examples/jsm/loaders/MTLLoader.js"),
        ]);
        const loader = new OBJLoader(manager);
        const source = text();
        const name = /^\s*mtllib\s+(.+?)\s*$/m.exec(source)?.[1];
        const library = name && findFile(files, name);
        if (library) {
          const materials = new MTLLoader(manager).parse(
            new TextDecoder().decode(library.bytes),
            "",
          );
          materials.preload();
          loader.setMaterials(materials);
        } else if (name) missing.add(name);
        return [loader.parse(source)];
      }
      case "model/vnd.fbx": {
        const { FBXLoader } =
          await import("three/examples/jsm/loaders/FBXLoader.js");
        const group = new FBXLoader(manager).parse(buffer(), "");
        return [group, group.animations];
      }
      case "model/stl": {
        const { STLLoader } =
          await import("three/examples/jsm/loaders/STLLoader.js");
        return [surface(new STLLoader(manager).parse(buffer()))];
      }
      case "model/ply": {
        const { PLYLoader } =
          await import("three/examples/jsm/loaders/PLYLoader.js");
        const geometry = new PLYLoader(manager).parse(buffer());
        if (!geometry.index) geometry.userData["isPointCloud"] = true;
        return [surface(geometry)];
      }
      case "model/3mf": {
        const { ThreeMFLoader } =
          await import("three/examples/jsm/loaders/3MFLoader.js");
        return [new ThreeMFLoader(manager).parse(buffer())];
      }
      case "model/vnd.collada+xml": {
        const { ColladaLoader } =
          await import("three/examples/jsm/loaders/ColladaLoader.js");
        const found = new ColladaLoader(manager).parse(text(), "");
        if (!found) throw Error("Not a Collada file");
        return [found.scene, found.scene.animations];
      }
      case "model/vnd.usdz+zip": {
        const { USDLoader } =
          await import("three/examples/jsm/loaders/USDLoader.js");
        const group = new USDLoader(manager).parse(buffer()) as Group;
        return [group, group.animations];
      }
      case "model/x-3ds": {
        const { TDSLoader } =
          await import("three/examples/jsm/loaders/TDSLoader.js");
        return [new TDSLoader(manager).parse(buffer(), "")];
      }
    }
    throw Error("Unknown kind of model");
  }
  const dispose = () => {
    for (const clean of cleaners) clean();
    for (const url of urls) URL.revokeObjectURL(url);
  };
  try {
    const [root, animations = []] = await read();
    const zUp = /\.(stl|3mf|3ds)$/i.test(main.path);
    return {
      root,
      animations,
      zUp,
      topDown: /\.(glb|gltf)$/i.test(main.path),
      dispose,
      get missing() {
        return [...missing];
      },
    };
  } catch (error) {
    dispose();
    throw missing.size ? new Missing([...missing]) : error;
  }
}
/** The model cannot be shown without these files. */
export class Missing extends Error {
  constructor(readonly names: string[]) {
    super("Missing files: " + names.join(", "));
  }
}

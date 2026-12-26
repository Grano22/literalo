import {
  AnimationMixer,
  Box2,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  GridHelper,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MOUSE,
  NeutralToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Spherical,
  SRGBColorSpace,
  Texture,
  Timer,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
  type AnimationClip,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ModelFiles } from "./files";
import type { Triangles } from "./geometry";
import type { Job } from "./geometry.worker";
import { loadModel, type Loaded } from "./load";
import {
  cutUp,
  Explosion,
  numbersOf,
  trianglesOf,
  type Direction,
} from "./parts";
import {
  maps,
  standard,
  Surfaces,
  type MapName,
  type Matcap,
  type Surface,
} from "./surfaces";
import { Walk } from "./walk";

/** Everything that can be set. The page only changes these values. */
export type Look = {
  view: "3d" | "both" | "2d";
  walking: boolean;
  pace: number;
  flat: boolean;
  surface: Surface;
  matcap: Matcap;
  matcapColor: string;
  repeats: number;
  wire: boolean;
  wireColor: string;
  edges: boolean;
  edgeColor: string;
  edgeAngle: number;
  needles: boolean;
  needleColor: string;
  needleSize: number;
  grid: boolean;
  turning: boolean;
  turnSpeed: number;
  explode: number;
  direction: Direction;
  /** Cuts meshes into the parts that do not touch each other. */
  loose: boolean;
  background: string;
  light: number;
  lightTurn: number;
  zUp: boolean;
  /** What is seen in 2D. */
  material: number;
  map: MapName | "checker" | "nothing";
  clip: number;
  playing: boolean;
};
export const usualLook: Look = {
  ...{ view: "3d", walking: false, pace: 1, flat: false },
  ...{ surface: "final", matcap: "clay", matcapColor: "#cdbca9", repeats: 1 },
  ...{ wire: false, wireColor: "#0f968b", edges: false, edgeColor: "#17302a" },
  ...{ edgeAngle: 25, needles: false, needleColor: "#d4337b", needleSize: 2 },
  ...{ grid: true, turning: false, turnSpeed: 1, explode: 0, direction: "all" },
  ...{ loose: false, background: "#eef2f0", light: 1, lightTurn: 0 },
  ...{ zUp: false, material: 0, map: "base", clip: 0, playing: false },
};
export type Facts = {
  triangles: number;
  corners: number;
  parts: number;
  size: [number, number, number];
  materials: string[];
  /** Which textures each material has. */
  maps: MapName[][];
  textures: number;
  clips: string[];
  uvs: boolean;
  missing: string[];
};
export const sides = [
  "right",
  "left",
  "top",
  "bottom",
  "front",
  "back",
] as const;
export type Side = (typeof sides)[number];
export const sideWays: Record<Side, [number, number, number]> = {
  right: [1, 0, 0],
  left: [-1, 0, 0],
  top: [0, 1, 0],
  bottom: [0, -1, 0],
  front: [0, 0, 1],
  back: [0, 0, -1],
};
/** What belongs to the model, what is drawn over it, and what is hidden. */
const layers = { model: 0, extras: 1, lines: 2, hidden: 31 };
const mostParts = 300;
/** More needles than this would only be a color. */
const mostNeedles = 200_000;

type LineKind = "edges" | "needles";

/** Shows one model. It draws only when something changed. */
export class ModelEngine {
  look: Look = { ...usualLook };
  facts?: Facts;
  /** Called after each picture, such as to turn the ball with the axes. */
  drawn = () => {};
  /** Called while something is computed. */
  working = (_: boolean) => {};
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private upright = new Group();
  private flatScene = new Scene();
  private eye = new PerspectiveCamera(45, 1, 0.01, 1000);
  private flatEye = new OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  private flatLook = new OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private orbit: OrbitControls;
  private flatOrbit: OrbitControls;
  private walk = new Walk(this.eye);
  private surfaces = new Surfaces();
  private explosion = new Explosion();
  private wire = new MeshBasicMaterial({ wireframe: true, toneMapped: false });
  private lines = {
    edges: new LineBasicMaterial({ toneMapped: false }),
    needles: new LineBasicMaterial({ toneMapped: false }),
  };
  /** Gives white surfaces a shape, which light from all sides does not. */
  private sun = new DirectionalLight();
  private grid?: GridHelper;
  private loaded?: Loaded;
  private mixer?: AnimationMixer;
  private meshes: Mesh[] = [];
  /** The real materials of each mesh, always as a list. */
  private real = new Map<Mesh, MeshStandardMaterial[]>();
  private cut = new Map<Mesh, Mesh[]>();
  private materials: MeshStandardMaterial[] = [];
  private box = new Box3();
  private radius = 1;
  private timer = new Timer();
  private frame = 0;
  private ended = false;
  private worker?: Worker;
  private jobs = new Map<number, (found: never) => void>();
  private next = 0;
  private width = 1;
  private height = 1;
  private flight?: { from: Spherical; to: Spherical; at: number };

  constructor(
    private canvas: HTMLCanvasElement,
    private solid: HTMLElement,
    private flat: HTMLElement,
  ) {
    const renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer = renderer;
    renderer.toneMapping = NeutralToneMapping;
    renderer.autoClear = false;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setScissorTest(true);
    this.scene.matrixWorldAutoUpdate = false;
    this.sun.layers.enableAll();
    this.scene.add(this.upright, this.sun);
    const maker = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.scene.environment = maker.fromScene(room, 0.04).texture;
    room.dispose();
    maker.dispose();

    this.orbit = new OrbitControls<PerspectiveCamera | OrthographicCamera>(
      this.eye,
      solid,
    );
    this.orbit.zoomToCursor = true;
    this.flatOrbit = new OrbitControls(this.flatLook, flat);
    Object.assign(this.flatOrbit, { enableRotate: false, zoomToCursor: true });
    this.flatOrbit.mouseButtons = {
      LEFT: MOUSE.PAN,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: MOUSE.PAN,
    };
    this.flatOrbit.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN };
    for (const orbit of [this.orbit, this.flatOrbit]) {
      orbit.enableDamping = true;
      orbit.addEventListener("change", this.redraw);
    }
    this.orbit.addEventListener("start", () => (this.flight = undefined));
    solid.addEventListener("pointerdown", this.press);
    solid.addEventListener("pointermove", this.drag);
    solid.addEventListener("wheel", this.wheel, { passive: false });
    canvas.addEventListener("webglcontextrestored", this.redraw);
  }

  // Loading
  async load(files: ModelFiles) {
    const loaded = await loadModel(files, this.renderer, this.redraw);
    if (this.ended) return void loaded.dispose();
    this.loaded = loaded;
    const { root, animations } = loaded;
    this.look.zUp = loaded.zUp;
    this.surfaces.topDown.value = loaded.topDown;
    const known = new Map<Material, MeshStandardMaterial>();
    const asStandard = (old: Material) => {
      let real = known.get(old);
      if (!real) {
        known.set(old, (real = standard(old)));
        real.polygonOffset = true;
        real.polygonOffsetFactor = real.polygonOffsetUnits = 1;
      }
      return real;
    };
    let corners = 0;
    let triangles = 0;
    root.traverse((x) => {
      const mesh = x as Mesh;
      const { geometry } = mesh;
      if (!geometry?.attributes["position"]) return;
      corners += geometry.attributes["position"].count;
      // Points and lines have no surface, so they always look the same.
      if (!mesh.isMesh) return void mesh.layers.set(layers.extras);
      if (!geometry.attributes["normal"]) geometry.computeVertexNormals();
      triangles += Math.floor(
        (geometry.index ?? geometry.attributes["position"]).count / 3,
      );
      const real = [mesh.material].flat().map(asStandard);
      this.real.set(mesh, real);
      mesh.material = Array.isArray(mesh.material) ? real : real[0];
      this.meshes.push(mesh);
    });
    if (!corners) throw Error("The file holds no model");
    this.materials = [...known.values()];
    this.upright.add(root);
    this.mixer = animations.length ? new AnimationMixer(root) : undefined;
    const textures = new Set<Texture>();
    const mapsOf = (material: MeshStandardMaterial) =>
      (Object.keys(maps) as MapName[]).filter((name) => {
        const texture = material[maps[name]];
        if (texture) textures.add(texture);
        return !!texture;
      });
    const mapNames = this.materials.map(mapsOf);
    this.stand();
    const { x, y, z } = this.box.getSize(new Vector3());
    this.facts = {
      ...{ triangles, corners, parts: this.meshes.length },
      size: [x, y, z],
      materials: this.materials.map((x) => x.name),
      maps: mapNames,
      textures: textures.size,
      clips: animations.map((x: AnimationClip) => x.name),
      uvs: this.meshes.some((x) => !!x.geometry.attributes["uv"]),
      missing: loaded.missing,
    };
    this.set({ loose: this.meshes.length === 1 });
    this.fit();
    return this.facts;
  }
  /** Puts the model upright in the middle and measures it. */
  private stand() {
    const { upright } = this;
    upright.position.set(0, 0, 0);
    upright.rotation.x = this.look.zUp ? -Math.PI / 2 : 0;
    upright.updateMatrixWorld(true);
    this.box.setFromObject(upright);
    const middle = this.box.getCenter(new Vector3());
    upright.position.sub(middle);
    upright.updateMatrixWorld(true);
    this.box.translate(middle.negate());
    this.radius = this.box.getSize(new Vector3()).length() / 2 || 1;
    this.explosion.measure(this.shown, new Vector3());
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.dispose();
    }
    // Fields of 1, 2 or 5, so that sizes can be read from them.
    const wide = (this.radius * 2) / 8;
    const ten = 10 ** Math.floor(Math.log10(wide));
    const field = ten * ([1, 2, 5].find((x) => x * ten >= wide) ?? 10);
    this.grid = new GridHelper(field * 24, 24, "#7d918b", "#b9c8c2");
    this.grid.position.y = this.box.min.y - this.radius * 0.002;
    this.grid.layers.set(layers.extras);
    this.scene.add(this.grid);
  }
  /** The meshes as they are drawn: whole, or cut into loose parts. */
  private get shown() {
    return this.meshes.flatMap((mesh) =>
      this.look.loose ? (this.cut.get(mesh) ?? mesh) : mesh,
    );
  }

  // Settings
  set(changes: Partial<Look>) {
    const before = this.look;
    const look = (this.look = { ...before, ...changes });
    const changed = (...keys: (keyof Look)[]) =>
      keys.some((key) => look[key] !== before[key]);
    if (!this.loaded) return;
    this.surfaces.matcap = look.matcap;
    this.surfaces.light.value.set(look.matcapColor);
    this.surfaces.repeats.value = look.repeats;
    this.wire.color.set(look.wireColor);
    this.lines.edges.color.set(look.edgeColor);
    this.lines.needles.color.set(look.needleColor);
    const turn = (look.lightTurn * Math.PI) / 180;
    this.scene.environmentIntensity = look.light * 0.5;
    this.scene.environmentRotation.y = turn;
    this.sun.intensity = look.light * 1.5;
    this.sun.position.set(Math.sin(turn - 0.6), 1.1, Math.cos(turn - 0.6));
    this.grid!.visible = look.grid;
    this.explosion.amount = look.explode;
    this.explosion.direction = look.direction;
    if (changed("zUp")) {
      this.stand();
      this.fit();
    }
    if (changed("walking", "flat")) this.navigate(before);
    this.walk.pace = this.radius * 0.8 * look.pace;
    this.orbit.autoRotate = look.turning;
    this.orbit.autoRotateSpeed = look.turnSpeed * 2;
    if (changed("clip", "playing")) this.play();
    this.dress();
    if (look.loose && look.explode && !this.cut.size) void this.separate();
    if (changed("loose")) this.arrange();
    const stopped = before.playing && !look.playing;
    if (look.edges && (stopped || changed("edges", "edgeAngle", "loose")))
      void this.outline();
    if (look.needles && (stopped || changed("needles", "needleSize", "loose")))
      this.prick();
    for (const mesh of this.shown)
      for (const line of mesh.children)
        if (line.userData["line"])
          line.visible = this.lineShown(mesh, line.userData["line"]);
    if (changed("material", "map", "view", "repeats")) this.spread();
    this.redraw();
  }
  /** Gives every mesh the material that shows what is asked for. */
  private dress() {
    for (const mesh of this.shown) {
      const real = this.real.get(mesh)!;
      const next = real.map((x) => this.surfaces.of(x, this.look.surface));
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
    }
  }
  private play() {
    const { mixer, loaded, look } = this;
    if (!mixer || !loaded) return;
    const action = mixer.clipAction(loaded.animations[look.clip]);
    if (!action.isRunning()) {
      mixer.stopAllAction();
      action.play();
    }
    mixer.timeScale = look.playing ? 1 : 0;
  }

  // Work that takes long
  private ask<T>(job: Omit<Job, "id"> & object): Promise<T> {
    this.worker ??= this.employ();
    const id = this.next++;
    this.working(true);
    return new Promise((resolve) => {
      this.jobs.set(id, resolve);
      const { position, index } = job.mesh;
      const transfer = [position.buffer, ...(index ? [index.buffer] : [])];
      this.worker!.postMessage({ ...job, id }, transfer as ArrayBuffer[]);
    });
  }
  private employ() {
    const worker = new Worker(new URL("./geometry.worker", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }) => {
      this.jobs.get(data.id)?.(data.found as never);
      this.jobs.delete(data.id);
      if (!this.jobs.size) this.working(false);
    };
    return worker;
  }
  /** Cuts all meshes into loose parts, once. */
  private async separate() {
    for (const mesh of this.meshes) this.cut.set(mesh, [mesh]);
    const most = Math.max(2, Math.floor(mostParts / this.meshes.length));
    await Promise.all(
      this.meshes.map(async (mesh) => {
        // What bends or is drawn many times has to stay whole.
        if (bends(mesh) || "isInstancedMesh" in mesh) return;
        const found = await this.ask<{ count: number; of: Uint32Array }>({
          ...{ task: "parts", most },
          mesh: trianglesOf(mesh.geometry),
        } as never);
        if (this.ended || found.count < 2) return;
        const parts = cutUp(mesh, found.of, found.count);
        for (const part of parts) {
          this.real.set(part, this.real.get(mesh)!);
          part.layers.set(layers.hidden);
          mesh.add(part);
        }
        this.cut.set(mesh, parts);
      }),
    );
    if (this.ended) return;
    this.arrange();
    this.set({});
    if (this.look.edges) void this.outline();
    if (this.look.needles) this.prick();
    // Whoever shows the number of parts learns that there are more now.
    this.working(this.jobs.size > 0);
  }
  /** Shows either the meshes or their parts. */
  private arrange() {
    const shown = new Set(this.shown);
    for (const mesh of new Set([
      ...this.meshes,
      ...[...this.cut.values()].flat(),
    ])) {
      mesh.layers.set(shown.has(mesh) ? layers.model : layers.hidden);
      for (const line of mesh.children)
        if (line.userData["line"])
          line.layers.set(shown.has(mesh) ? layers.lines : layers.hidden);
    }
    this.scene.updateMatrixWorld(true);
    this.explosion.measure(this.shown, new Vector3());
    if (this.facts) this.facts.parts = this.shown.length;
    this.dress();
    this.redraw();
  }
  get partCount() {
    return this.shown.length;
  }
  private lay(mesh: Mesh, kind: LineKind, position: Float32Array) {
    this.unlay(mesh, kind);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    const lines = new LineSegments(geometry, this.lines[kind]);
    lines.userData["line"] = kind;
    lines.layers.set(layers.lines);
    lines.visible = this.lineShown(mesh, kind);
    mesh.add(lines);
  }
  private unlay(mesh: Mesh, kind?: LineKind) {
    for (const line of [...mesh.children]) {
      const own = line.userData["line"];
      if (!own || (kind && own !== kind)) continue;
      mesh.remove(line);
      (line as LineSegments).geometry.dispose();
    }
  }
  /** Lines are computed for one moment, so they wait while a mesh bends. */
  private lineShown(mesh: Mesh, kind: LineKind) {
    return this.look[kind] && !(this.look.playing && bends(mesh));
  }
  /** A mesh that bends is taken as it stands now. */
  private standing(mesh: Mesh): Triangles {
    const triangles = trianglesOf(mesh.geometry);
    if (bends(mesh)) {
      const point = new Vector3();
      for (let i = 0; i < triangles.position.length / 3; i++)
        mesh.getVertexPosition(i, point).toArray(triangles.position, i * 3);
    }
    return triangles;
  }
  private outlined = 0;
  private async outline() {
    const turn = ++this.outlined;
    const { edgeAngle: angle } = this.look;
    await Promise.all(
      this.shown.map(async (mesh) => {
        const job = { task: "edges", angle, mesh: this.standing(mesh) };
        const found = await this.ask<Float32Array>(job as never);
        // Another angle was asked for meanwhile.
        if (this.ended || turn !== this.outlined) return;
        this.lay(mesh, "edges", found);
      }),
    );
    this.redraw();
  }
  private prick() {
    const { shown, radius, look } = this;
    const all = shown.reduce(
      (sum, { geometry }) =>
        sum + (geometry.index ?? geometry.attributes["position"]).count,
      0,
    );
    const step = Math.ceil(all / mostNeedles);
    const [point, way] = [new Vector3(), new Vector3()];
    for (const mesh of shown) {
      const { index, attributes } = mesh.geometry;
      const normals = attributes["normal"];
      const scale = mesh.getWorldScale(new Vector3()).length() / Math.sqrt(3);
      const length = (radius * look.needleSize) / 100 / (scale || 1);
      const seen = new Set<number>();
      const count = (index ?? normals).count;
      for (let i = 0; i < count; i += step) seen.add(index ? index.getX(i) : i);
      const lines = new Float32Array(seen.size * 6);
      let at = 0;
      for (const corner of seen) {
        mesh.getVertexPosition(corner, point);
        way.fromBufferAttribute(normals, corner);
        point.toArray(lines, at);
        point.addScaledVector(way, length).toArray(lines, at + 3);
        at += 6;
      }
      this.lay(mesh, "needles", lines);
    }
  }
  /** Lays the UVs of a material over its texture. */
  private spread() {
    const { flatScene, look } = this;
    for (const old of [...flatScene.children] as Mesh[]) {
      flatScene.remove(old);
      old.geometry.dispose();
      if (old.material !== this.wire) (old.material as Material).dispose();
    }
    const real = this.materials[look.material];
    if (!real || look.view === "3d") return;
    const { map } = look;
    const texture =
      map === "checker"
        ? this.surfaces.checker
        : map === "nothing"
          ? null
          : real[maps[map]];
    const paper = new MeshBasicMaterial({
      map: texture ?? null,
      color: texture ? "#ffffff" : "#dde5e1",
      toneMapped: false,
      depthTest: false,
      side: 2,
    });
    const covered = new Box2();
    for (const mesh of this.meshes) {
      const { geometry } = mesh;
      const { uv, uv1 } = geometry.attributes;
      const source = texture?.channel === 1 ? (uv1 ?? uv) : uv;
      const own = this.real.get(mesh)!;
      if (!source || !own.includes(real)) continue;
      const sheet = new BufferGeometry();
      const places = flatten(source);
      sheet.setAttribute("position", new BufferAttribute(places, 3));
      const point = new Vector2();
      for (let i = 0; i < places.length; i += 3)
        covered.expandByPoint(point.set(places[i], places[i + 1]));
      sheet.setIndex(geometry.index);
      if (own.length > 1) {
        const all = geometry.index;
        const corners = geometry.groups
          .filter((x) => own[x.materialIndex ?? 0] === real)
          .flatMap(({ start, count }) =>
            Array.from({ length: count }, (_, i) =>
              all ? all.getX(start + i) : start + i,
            ),
          );
        sheet.setIndex(corners);
      }
      const layout = new Mesh(sheet, this.wire);
      layout.frustumCulled = false;
      flatScene.add(layout);
    }
    // UVs may lie beside the picture, which goes on there. Some are far away.
    const tile = (x: number, up: boolean) =>
      Math.max(
        -8,
        Math.min(8, up ? Math.ceil(x - 0.001) : Math.floor(x + 0.001)),
      );
    const { min, max } = covered;
    const [left, low] = [
      Math.min(0, tile(min.x, false)),
      Math.min(0, tile(min.y, false)),
    ];
    const [right, high] = [
      Math.max(1, tile(max.x, true)),
      Math.max(1, tile(max.y, true)),
    ];
    const page = new Mesh(new PlaneGeometry(right - left, high - low), paper);
    page.position.set((left + right) / 2, (low + high) / 2, -1);
    const { position, uv } = page.geometry.attributes;
    const topDown = this.loaded!.topDown;
    for (let i = 0; i < position.count; i++) {
      const v = position.getY(i) + page.position.y;
      const x = position.getX(i) + page.position.x;
      const turned = map === "checker" && topDown ? 1 - v : v;
      const times = map === "checker" ? look.repeats : 1;
      uv.setXY(i, x * times, turned * times);
    }
    page.renderOrder = -1;
    flatScene.add(page);
    // Then the picture stands as it does in other programs.
    flatScene.scale.y = topDown ? -1 : 1;
    this.sheet = covered.isEmpty()
      ? new Box2(new Vector2(0, 0), new Vector2(1, 1))
      : new Box2(
          new Vector2(tile(min.x, false), tile(min.y, false)),
          new Vector2(tile(max.x, true), tile(max.y, true)),
        );
    const key = [look.material, look.view].join();
    if (key !== this.laid) this.fitFlat();
    this.laid = key;
  }
  private laid = "";
  private sheet = new Box2(new Vector2(0, 0), new Vector2(1, 1));
  /** Shows all of the UV layout. */
  private fitFlat() {
    const { sheet, flatLook, flatOrbit, flatScene } = this;
    const middle = sheet.getCenter(new Vector2());
    const size = sheet.getSize(new Vector2());
    flatLook.zoom = 1 / Math.max(size.x, size.y, 0.001);
    const y = middle.y * flatScene.scale.y;
    flatLook.position.set(middle.x, y, 5);
    flatOrbit.target.set(middle.x, y, 0);
    flatLook.updateProjectionMatrix();
    flatOrbit.update();
  }

  // Looking around
  private get camera() {
    return this.look.flat && !this.look.walking ? this.flatEye : this.eye;
  }
  private get distance() {
    const half = (this.eye.fov * Math.PI) / 360;
    const { x: aspect } = this.area;
    return (
      (this.radius * 1.08) /
      Math.sin(Math.atan(Math.tan(half) * Math.min(1, aspect)))
    );
  }
  /** The shape of the part of the picture that shows the model. */
  private get area() {
    const width = this.look.view === "both" ? this.width / 2 : this.width;
    return { width, height: this.height, x: width / this.height };
  }
  /** Shows all of the model. */
  fit() {
    const { orbit, camera } = this;
    const way = camera.position.clone().sub(orbit.target);
    if (!way.lengthSq() || this.first) way.set(0.75, 0.5, 1);
    this.first = false;
    orbit.target.set(0, 0, 0);
    this.flight = undefined;
    for (const eye of [this.eye, this.flatEye]) {
      eye.position.copy(way).setLength(this.distance);
      eye.lookAt(orbit.target);
    }
    this.flatEye.zoom = 1;
    this.fitFlat();
    this.shape();
    orbit.update();
    this.redraw();
  }
  private first = true;
  private shape() {
    const { x: aspect } = this.area;
    const { radius } = this;
    this.eye.aspect = aspect;
    this.eye.near = radius / 500;
    this.eye.far = radius * 200;
    this.eye.updateProjectionMatrix();
    const half = this.distance * Math.tan((this.eye.fov * Math.PI) / 360);
    Object.assign(this.flatEye, {
      ...{
        left: -half * aspect,
        right: half * aspect,
        top: half,
        bottom: -half,
      },
      ...{ near: -radius * 100, far: radius * 200 },
    });
    this.flatEye.updateProjectionMatrix();
    const both = this.look.view === "both";
    const shape = (both ? this.width / 2 : this.width) / this.height;
    const [w, h] = shape > 1 ? [0.56 * shape, 0.56] : [0.56, 0.56 / shape];
    Object.assign(this.flatLook, { left: -w, right: w, top: h, bottom: -h });
    this.flatLook.updateProjectionMatrix();
  }
  private navigate(before: Look) {
    const { orbit, eye, flatEye, look } = this;
    this.flight = undefined;
    if (look.walking && !before.walking && before.flat) this.copyTo(eye);
    if (!look.walking && before.walking) {
      // Turning goes on around what is in front.
      const way = new Vector3(0, 0, -1).applyQuaternion(eye.quaternion);
      const far = Math.max(this.radius * 0.5, eye.position.length());
      orbit.target.copy(eye.position).addScaledVector(way, far);
      if (look.flat) this.copyTo(flatEye);
    } else if (!look.walking && look.flat !== before.flat)
      this.copyTo(look.flat ? flatEye : eye);
    orbit.object = this.camera;
    orbit.enabled = !look.walking;
    this.walk.stop();
    this.shape();
    if (!look.walking) orbit.update();
  }
  /** Keeps what is seen when the kind of view changes. */
  private copyTo(next: PerspectiveCamera | OrthographicCamera) {
    const { eye, flatEye, orbit } = this;
    const from = next === eye ? flatEye : eye;
    const way = from.position.clone().sub(orbit.target);
    const usual = this.distance;
    if (next === flatEye) {
      flatEye.zoom = usual / way.length();
      way.setLength(usual);
    } else way.setLength(usual / flatEye.zoom);
    next.position.copy(orbit.target).add(way);
    next.quaternion.copy(from.quaternion);
  }
  /** Turns the view around the model by angles, as with the mouse. */
  turn(x: number, y: number) {
    if (this.look.walking) {
      this.walk.look(x * 250, y * 250);
      return this.redraw();
    }
    const { orbit, camera } = this;
    const way = camera.position.clone().sub(orbit.target);
    const place = new Spherical().setFromVector3(way);
    place.theta -= x;
    place.phi -= y;
    place.makeSafe();
    this.flight = undefined;
    camera.position.copy(orbit.target).add(way.setFromSpherical(place));
    orbit.update();
    this.redraw();
  }
  zoom(by: number) {
    const { orbit, camera } = this;
    if (this.look.walking) this.walk.go(0, 0, (by - 1) * 2);
    else if (camera === this.flatEye) {
      this.flatEye.zoom /= by;
      this.flatEye.updateProjectionMatrix();
    } else
      camera.position.sub(orbit.target).multiplyScalar(by).add(orbit.target);
    if (!this.look.walking) orbit.update();
    this.redraw();
  }
  move(x: number, y: number) {
    const { orbit, camera } = this;
    const way = new Vector3(x, y, 0)
      .applyQuaternion(camera.quaternion)
      .multiplyScalar(this.radius);
    camera.position.add(way);
    orbit.target.add(way);
    orbit.update();
    this.redraw();
  }
  /** Flies to one side of the model. */
  face(side: Side) {
    if (this.look.walking) return;
    const { orbit, camera } = this;
    const way = camera.position.clone().sub(orbit.target);
    const from = new Spherical().setFromVector3(way);
    const to = new Spherical().setFromVector3(new Vector3(...sideWays[side]));
    // From above and below, the front stays at the lower edge.
    if (side === "top" || side === "bottom") to.theta = 0;
    to.radius = from.radius;
    to.makeSafe();
    const round = Math.PI * 2;
    to.theta =
      from.theta + (((to.theta - from.theta + round * 1.5) % round) - Math.PI);
    this.flight = {
      from,
      to,
      at: matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 0,
    };
    this.redraw();
  }
  key(event: KeyboardEvent, down: boolean) {
    if (!this.look.walking) return false;
    const used = this.walk.press(event, down);
    if (used) this.redraw();
    return used;
  }
  rest() {
    this.walk.stop();
  }
  private press = (event: PointerEvent) => {
    if (this.look.walking) this.solid.setPointerCapture(event.pointerId);
  };
  private drag = (event: PointerEvent) => {
    if (!this.look.walking || !event.buttons) return;
    // A second finger goes forward and back instead.
    if (event.isPrimary) this.walk.look(event.movementX, event.movementY);
    else this.walk.go(0, 0, event.movementY / 200);
    this.redraw();
  };
  private wheel = (event: WheelEvent) => {
    if (!this.look.walking) return;
    event.preventDefault();
    this.walk.go(0, 0, Math.sign(event.deltaY) * 0.15);
    this.redraw();
  };
  /** Where the six sides are on the screen, from -1 to 1, and how near. */
  axes() {
    const turned = this.camera.quaternion.clone().invert();
    return sides.map((side) => {
      const { x, y, z } = new Vector3(...sideWays[side]).applyQuaternion(
        turned,
      );
      return { side, x, y: -y, near: z };
    });
  }

  // Drawing
  resize(width: number, height: number) {
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.shape();
    this.draw();
  }
  readonly redraw = () => {
    if (this.ended || this.frame) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      this.timer.update(now);
      // After a rest the first step is not as long as the rest.
      const seconds = Math.min(0.1, this.timer.getDelta());
      const { look, walk, flight, orbit } = this;
      let more = false;
      if (look.walking && walk.moving) {
        walk.step(seconds);
        more = true;
      }
      if (flight) {
        flight.at = Math.min(1, flight.at + seconds * 3);
        const t = 1 - (1 - flight.at) ** 3;
        const { from, to } = flight;
        const at = new Spherical(
          from.radius,
          from.phi + (to.phi - from.phi) * t,
          from.theta + (to.theta - from.theta) * t,
        );
        this.camera.position.setFromSpherical(at).add(orbit.target);
        if (flight.at === 1) this.flight = undefined;
        more = true;
      }
      // This asks for the next picture by itself while it still moves.
      if (!look.walking) orbit.update(seconds);
      this.flatOrbit.update(seconds);
      if (this.mixer && look.playing) {
        this.mixer.update(seconds);
        more = true;
      }
      if (look.turning && !look.walking && look.view !== "2d") more = true;
      this.draw();
      if (more) this.redraw();
    });
  };
  private draw() {
    const { renderer, scene, look, width, height, camera } = this;
    if (!this.loaded) return;
    const both = look.view === "both";
    const half = both ? Math.floor(width / 2) : width;
    const part = (x: number, w: number, color: string) => {
      renderer.setViewport(x, 0, w, height);
      renderer.setScissor(x, 0, w, height);
      renderer.setClearColor(new Color(color), 1);
      renderer.clear();
    };
    if (look.view !== "2d") {
      part(0, half, look.background);
      // Parts that were moved are put back before they move again.
      scene.updateMatrixWorld(look.explode > 0);
      this.explosion.apply();
      camera.layers.set(layers.extras);
      if (look.surface !== "none") camera.layers.enable(layers.model);
      renderer.render(scene, camera);
      if (look.wire) {
        camera.layers.set(layers.model);
        scene.overrideMaterial = this.wire;
        const { environment } = scene;
        scene.environment = null;
        renderer.render(scene, camera);
        scene.environment = environment;
        scene.overrideMaterial = null;
      }
      // Last, because the wireframe has a line at the same place.
      if (look.edges || look.needles) {
        camera.layers.set(layers.lines);
        renderer.render(scene, camera);
      }
    }
    if (look.view !== "3d") {
      part(both ? half : 0, both ? width - half : width, "#ffffff");
      renderer.render(this.flatScene, this.flatLook);
    }
    this.drawn();
  }
  /** The model as a picture, as it is seen now. */
  picture() {
    this.draw();
    return new Promise<Blob | null>((done) => this.canvas.toBlob(done));
  }
  stop() {
    this.ended = true;
    cancelAnimationFrame(this.frame);
    this.worker?.terminate();
    this.orbit.dispose();
    this.flatOrbit.dispose();
    this.solid.removeEventListener("pointerdown", this.press);
    this.solid.removeEventListener("pointermove", this.drag);
    this.solid.removeEventListener("wheel", this.wheel);
    this.canvas.removeEventListener("webglcontextrestored", this.redraw);
    const textures = new Set<Texture>();
    this.scene.traverse((x: Object3D) => (x as Mesh).geometry?.dispose());
    for (const material of this.materials) {
      for (const value of Object.values(material))
        if (value instanceof Texture) textures.add(value);
      material.dispose();
    }
    for (const texture of textures) {
      (texture.image as Partial<ImageBitmap> | undefined)?.close?.();
      texture.dispose();
    }
    this.scene.environment?.dispose();
    this.surfaces.dispose();
    this.loaded?.dispose();
    this.renderer.dispose();
    // Browsers allow only a few of these at the same time.
    this.renderer.forceContextLoss();
  }
}
const bends = (mesh: Mesh) =>
  !!(mesh as SkinnedMesh).isSkinnedMesh || !!mesh.morphTargetInfluences?.length;
const flatten = (uv: Parameters<typeof numbersOf>[0]) => {
  const pairs = numbersOf(uv, 2);
  const places = new Float32Array((pairs.length / 2) * 3);
  for (let i = 0; i < pairs.length / 2; i++) {
    places[i * 3] = pairs[i * 2];
    places[i * 3 + 1] = pairs[i * 2 + 1];
  }
  return places;
};

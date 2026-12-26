import {
  CanvasTexture,
  Color,
  DoubleSide,
  Matrix3,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  type Material,
} from "three";

export const surfaces = [
  "final",
  "base",
  "metalness",
  "roughness",
  "specular",
  "normalMap",
  "occlusion",
  "emission",
  "matcap",
  "normals",
  "uv",
  "xray",
  "none",
] as const;
export type Surface = (typeof surfaces)[number];
export const matcaps = ["clay", "metal", "pearl"] as const;
export type Matcap = (typeof matcaps)[number];
/** The textures of a material, which can also be seen in 2D. */
export const maps = {
  base: "map",
  metalness: "metalnessMap",
  roughness: "roughnessMap",
  normalMap: "normalMap",
  occlusion: "aoMap",
  emission: "emissiveMap",
  opacity: "alphaMap",
} as const;
export type MapName = keyof typeof maps;
type Old = Material &
  Omit<Partial<MeshStandardMaterial>, keyof Material> & { shininess?: number };

/** Every material as metalness and roughness, which all views are made from. */
export function standard(material: Material): MeshStandardMaterial {
  const old = material as Old;
  if (old.isMeshStandardMaterial) return old as MeshStandardMaterial;
  const next = new MeshStandardMaterial({
    name: old.name,
    color: old.color ?? "#ffffff",
    map: old.map ?? null,
    alphaMap: old.alphaMap ?? null,
    aoMap: old.aoMap ?? null,
    normalMap: old.normalMap ?? null,
    bumpMap: old.bumpMap ?? null,
    bumpScale: old.bumpScale ?? 1,
    emissive: old.emissive ?? "#000000",
    emissiveMap: old.emissiveMap ?? null,
    emissiveIntensity: old.emissiveIntensity ?? 1,
    opacity: old.opacity,
    transparent: old.transparent,
    alphaTest: old.alphaTest,
    side: old.side,
    vertexColors: old.vertexColors,
    flatShading: old.flatShading ?? false,
    metalness: 0,
    // The usual step from the size of a highlight to a roughness.
    roughness:
      old.shininess === undefined
        ? 0.8
        : Math.sqrt(2 / (Math.max(0, old.shininess) + 2)),
  });
  if (old.normalScale) next.normalScale.copy(old.normalScale);
  return next;
}

const vertex = /* glsl */ `
#include <common>
#include <color_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#ifndef USE_UV1
attribute vec2 uv1;
#endif
varying vec2 vUv0;
varying vec2 vUv1st;
varying vec3 vFacing;
varying vec3 vOwn;
varying vec3 vToEye;
void main() {
  vUv0 = uv;
  vUv1st = uv1;
  #include <color_vertex>
  #include <morphinstance_vertex>
  #include <morphcolor_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  vOwn = objectNormal;
  #include <defaultnormal_vertex>
  vFacing = transformedNormal;
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vToEye = isPerspectiveMatrix(projectionMatrix) ? -mvPosition.xyz : vec3(0.0, 0.0, 1.0);
}`;
const fragment = /* glsl */ `
#include <common>
#include <color_pars_fragment>
struct Place { mat3 turn; int channel; bool there; };
uniform sampler2D baseMap, dataMap, checker;
uniform Place basePlace, dataPlace;
uniform vec3 tint, extra, light;
uniform float amount, cut, repeats;
uniform bool topDown;
varying vec2 vUv0;
varying vec2 vUv1st;
varying vec3 vFacing;
varying vec3 vOwn;
varying vec3 vToEye;
vec2 at(Place place) {
  return (place.turn * vec3(place.channel == 1 ? vUv1st : vUv0, 1.0)).xy;
}
vec3 shown(vec3 color) { return linearToOutputTexel(vec4(color, 1.0)).rgb; }
void main() {
  vec4 base = vec4(tint, 1.0);
  if (basePlace.there) base *= texture2D(baseMap, at(basePlace));
  #if defined(USE_COLOR_ALPHA)
    base *= vColor;
  #elif defined(USE_COLOR)
    base.rgb *= vColor;
  #endif
  if (base.a < cut) discard;
  vec4 data = dataPlace.there ? texture2D(dataMap, at(dataPlace)) : vec4(1.0);
  vec3 N = normalize(vFacing) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 V = normalize(vToEye);
  vec4 result = vec4(1.0);
  #if MODE == 1
    result.rgb = shown(base.rgb);
  #elif MODE == 2
    result.rgb = vec3(data.b * amount);
  #elif MODE == 3
    result.rgb = vec3(data.g * amount);
  #elif MODE == 4
    // How much is mirrored when looking straight at it.
    result.rgb = shown(mix(extra, base.rgb, data.b * amount));
  #elif MODE == 5
    result.rgb = dataPlace.there ? data.rgb : vec3(0.5, 0.5, 1.0);
  #elif MODE == 6
    result.rgb = vec3(dataPlace.there ? mix(1.0, data.r, amount) : 1.0);
  #elif MODE == 7
    result.rgb = shown(min(extra * data.rgb * amount, vec3(1.0)));
  #elif MODE == 8
    // A small studio that moves with the eye.
    float sun = max(dot(N, normalize(vec3(-0.45, 0.65, 0.75))), 0.0);
    float sky = N.y * 0.5 + 0.5;
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 H = normalize(V + normalize(vec3(-0.45, 0.65, 0.75)));
    float shine = max(dot(N, H), 0.0);
    #if STYLE == 1
      float bands = smoothstep(-0.1, 0.35, N.y) * 0.7 + smoothstep(0.5, 0.55, N.y) * 0.35 + smoothstep(-0.55, -0.75, N.y) * 0.25;
      result.rgb = light * (0.12 + bands) + pow(shine, 60.0) * 0.8 + rim * 0.35;
    #elif STYLE == 2
      vec3 play = 0.5 + 0.5 * cos(6.2832 * (dot(N, V) * 0.9 + vec3(0.0, 0.33, 0.67)));
      result.rgb = mix(light * (0.45 + 0.5 * sun), play, 0.18 + rim * 0.4) + pow(shine, 40.0) * 0.35;
    #else
      result.rgb = light * (0.22 + 0.62 * sun + 0.2 * sky) + pow(shine, 14.0) * 0.1 + rim * 0.12;
    #endif
    result.rgb = shown(min(result.rgb, vec3(1.0)));
  #elif MODE == 9
    result.rgb = normalize(vOwn) * 0.5 + 0.5;
  #elif MODE == 10
    float side = 0.72 + 0.28 * max(dot(N, V), 0.0);
    result.rgb = shown(texture2D(checker, vec2(vUv0.x, topDown ? 1.0 - vUv0.y : vUv0.y) * repeats).rgb) * side;
  #elif MODE == 11
    float edge = pow(1.0 - abs(dot(N, V)), 1.6);
    result = vec4(shown(light), 0.05 + 0.6 * edge);
  #endif
  gl_FragColor = result;
}`;

/** Fields with a name and a color each show where a part of the UVs went. */
function drawChecker() {
  const canvas = new OffscreenCanvas(1024, 1024);
  const context = canvas.getContext("2d")!;
  const cell = 128;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 46px system-ui, sans-serif";
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const dark = (x + y) % 2;
      context.fillStyle = `hsl(${(x * 45 + y * 12) % 360} 55% ${dark ? 48 : 82}%)`;
      context.fillRect(x * cell, y * cell, cell, cell);
      context.fillStyle = dark ? "#ffffff" : "#17302a";
      const name = "ABCDEFGH"[y] + (x + 1);
      context.fillText(name, (x + 0.5) * cell, (y + 0.54) * cell);
    }
  context.strokeStyle = "#17302a";
  context.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    context.strokeRect(i * cell, -4, 0, 1032);
    context.strokeRect(-4, i * cell, 1032, 0);
  }
  const texture: Texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
const empty = new Texture();
const place = (texture?: Texture | null) => {
  texture?.updateMatrix();
  return {
    turn: texture?.matrix ?? new Matrix3(),
    channel: texture?.channel ?? 0,
    there: !!texture,
  };
};

/** Makes and keeps the materials that show one side of the real ones. */
export class Surfaces {
  private made = new Map<string, ShaderMaterial>();
  private drawn?: Texture;
  matcap: Matcap = "clay";
  /** Shared by all, so a change needs no new materials. */
  readonly light = { value: new Color("#c9b8a6") };
  readonly glow = { value: new Color("#0f968b") };
  readonly repeats = { value: 1 };
  readonly topDown = { value: false };

  get checker() {
    return (this.drawn ??= drawChecker());
  }
  of(real: MeshStandardMaterial, surface: Surface): Material {
    if (surface === "final" || surface === "none") return real;
    const style = surface === "matcap" ? matcaps.indexOf(this.matcap) : 0;
    const key = [real.id, surface, style].join();
    let found = this.made.get(key);
    if (!found) this.made.set(key, (found = this.make(real, surface, style)));
    return found;
  }
  private make(real: MeshStandardMaterial, surface: Surface, style: number) {
    const { map } = real;
    const physical = real as Partial<MeshPhysicalMaterial>;
    const ior = physical.ior ?? 1.5;
    const mirrored = ((ior - 1) / (ior + 1)) ** 2;
    const extra =
      surface === "emission"
        ? real.emissive
        : (physical.specularColor?.clone() ?? new Color("#ffffff"))
            .multiplyScalar(mirrored)
            .multiplyScalar(physical.specularIntensity ?? 1);
    const [data, amount] = {
      metalness: [real.metalnessMap, real.metalness] as const,
      specular: [real.metalnessMap, real.metalness] as const,
      roughness: [real.roughnessMap, real.roughness] as const,
      normalMap: [real.normalMap, 1] as const,
      occlusion: [real.aoMap, real.aoMapIntensity] as const,
      emission: [real.emissiveMap, real.emissiveIntensity] as const,
    }[surface as string] ?? [null, 1];
    const xray = surface === "xray";
    return new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      defines: { MODE: surfaces.indexOf(surface), STYLE: style },
      uniforms: {
        baseMap: { value: map ?? empty },
        dataMap: { value: data ?? empty },
        checker: { value: surface === "uv" ? this.checker : empty },
        basePlace: { value: place(map) },
        dataPlace: { value: place(data) },
        tint: { value: real.color },
        extra: { value: extra },
        light: xray ? this.glow : this.light,
        amount: { value: amount },
        // Leaves stay leaves, but glass is shown like everything else.
        cut: { value: real.alphaTest || (real.transparent && map ? 0.05 : 0) },
        repeats: this.repeats,
        topDown: this.topDown,
      },
      vertexColors: real.vertexColors,
      side: xray ? DoubleSide : real.side,
      transparent: xray,
      depthWrite: !xray,
      depthTest: !xray,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
  }
  dispose() {
    for (const material of this.made.values()) material.dispose();
    this.made.clear();
    this.drawn?.dispose();
  }
}

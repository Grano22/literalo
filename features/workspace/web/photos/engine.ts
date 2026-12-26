import {
  around,
  covered,
  inverse,
  toPicture,
  type Area,
  type Point,
  type Size,
  type View,
} from "./view";

/** Something that can be painted at any size. */
export type Source = Size & {
  image: CanvasImageSource;
  /** Vector pictures have no pixels, so they are painted anew when enlarged. */
  vector: boolean;
};
export const channels = [
  ...(["all", "gray", "red", "green", "blue", "alpha", "clipped"] as const),
];
export const grids = ["none", "pixels", "thirds", "squares"] as const;
export type Look = {
  exposure: number;
  brightness: number;
  contrast: number;
  gamma: number;
  highlights: number;
  shadows: number;
  saturation: number;
  temperature: number;
  tint: number;
  hue: number;
  inverted: boolean;
  /** Shows the picture without the changes above. */
  original: boolean;
  channel: (typeof channels)[number];
  grid: (typeof grids)[number];
  gridSize: number;
  gridColor: string;
  /** Behind transparent parts. */
  behind: "checker" | "color";
  background: string;
  smooth: boolean;
};
export const unchanged = {
  ...{ exposure: 0, brightness: 0, contrast: 0, gamma: 1, highlights: 0 },
  ...{ shadows: 0, saturation: 0, temperature: 0, tint: 0, hue: 0 },
  inverted: false,
};
export const usualLook: Look = {
  ...unchanged,
  ...{ original: false, channel: "all" },
  ...{ grid: "none", gridSize: 100, gridColor: "#ff3b6b" },
  ...{ behind: "checker", background: "#ffffff", smooth: false },
};
export type Counts = {
  red: Uint32Array;
  green: Uint32Array;
  blue: Uint32Array;
  light: Uint32Array;
  all: number;
};

const vertex = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0.0, 1.0); }`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D overview, detail;
uniform vec2 size, middle, along, across, origin;
uniform vec4 region;
uniform float zoom, squares, dots;
uniform vec4 levels, tones;
uniform vec3 hue, stage, behind, line;
uniform int channel, grid;
uniform bool crisp, checker, inverted, file;
out vec4 color;

vec3 linear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 coded(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float lightOf(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/* levels: exposure, brightness, contrast, gamma. tones: highlights, shadows,
   temperature, tint. hue: cosine and sine of the hue, saturation. */
vec3 changed(vec3 c) {
  vec3 warm = vec3(1.0 + tones.z * 0.4, 1.0 - tones.w * 0.3, 1.0 - tones.z * 0.4);
  c = coded(clamp(linear(c) * exp2(levels.x) * warm, 0.0, 1.0));
  float l = lightOf(c);
  c += tones.x * 0.5 * l * l * (1.0 - l * 0.5) + tones.y * 0.5 * (1.0 - l) * (1.0 - l) * (0.5 + l * 0.5);
  c = (c - 0.5) * levels.z + 0.5 + levels.y;
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / levels.w));
  float gray = lightOf(c);
  vec3 axis = vec3(0.57735);
  c = c * hue.x + cross(axis, c) * hue.y + axis * dot(axis, c) * (1.0 - hue.x);
  c = clamp(mix(vec3(gray), c, hue.z), 0.0, 1.0);
  return inverted ? 1.0 - c : c;
}
float ruled(vec2 place) {
  vec2 away = abs(fract(place + 0.5) - 0.5);
  return min(away.x, away.y);
}
void main() {
  vec2 screen = gl_FragCoord.xy - origin;
  vec2 p = middle + along * screen.x + across * screen.y;
  vec2 dx = along, dy = across;
  vec2 inside = min(p, size - p);
  // The edge is as wide as one pixel of the screen.
  float cover = clamp(min(inside.x, inside.y) * zoom + 0.5, 0.0, 1.0);
  vec2 near = clamp(crisp ? floor(p) + 0.5 : p, vec2(0.0), size);
  vec2 there = (near - region.xy) / max(region.zw, vec2(1e-6));
  bool detailed = region.z > 0.0 && all(greaterThanEqual(there, vec2(0.0))) && all(lessThanEqual(there, vec2(1.0)));
  vec4 found = detailed
    ? textureGrad(detail, there, vec2(0.0), vec2(0.0))
    : textureGrad(overview, near / size, dx / size, dy / size);
  float alpha = found.a;
  vec3 c = changed(alpha > 0.0 ? min(found.rgb / alpha, 1.0) : vec3(0.0));
  if (channel == 1) c = vec3(lightOf(c));
  else if (channel == 2) c = c.rrr;
  else if (channel == 3) c = c.ggg;
  else if (channel == 4) c = c.bbb;
  else if (channel == 5) { c = vec3(alpha); alpha = 1.0; }
  else if (channel == 6) {
    float top = max(max(c.r, c.g), c.b);
    if (top < 0.5 / 255.0) c = vec3(0.1, 0.3, 1.0);
    else if (top > 254.5 / 255.0) c = vec3(1.0, 0.15, 0.1);
    else c = vec3(lightOf(c));
  }
  if (file) { color = vec4(c, alpha * cover); return; }
  vec2 tiles = floor(screen / (9.0 * dots));
  vec3 under = checker ? mix(vec3(1.0), vec3(0.87, 0.9, 0.885), mod(tiles.x + tiles.y, 2.0)) : behind;
  c = mix(under, c, alpha);
  float away = 1e6;
  if (grid == 1 && zoom >= 6.0) away = ruled(p) * zoom;
  else if (grid == 2) {
    vec2 third = abs(p - size / 3.0), other = abs(p - size / 1.5);
    away = min(min(third.x, third.y), min(other.x, other.y)) * zoom;
  } else if (grid == 3 && squares * zoom >= 4.0) away = ruled(p / squares) * squares * zoom;
  c = mix(c, line, clamp(0.5 * dots + 0.5 - away, 0.0, 1.0) * (grid == 1 ? 0.55 : 0.85));
  color = vec4(mix(stage, c, cover), 1.0);
}`;
const names = [
  ...["overview", "detail", "size", "middle", "along", "across", "origin"],
  ...["region", "zoom", "squares", "dots", "levels", "tones", "hue", "stage"],
  ...["behind", "line", "channel", "grid", "crisp", "checker", "inverted"],
  "file",
];
const colorOf = (text: string) =>
  [1, 3, 5].map((at) => parseInt(text.slice(at, at + 2), 16) / 255);
/** The whole picture is kept up to this size. Above it, parts are painted. */
const largest = 4096;
const block = 2048;
/** Milliseconds without a change until the visible part is painted sharp. */
const settled = 70;

/** Shows a picture of any size with one picture for the whole and one part. */
export class PhotoEngine {
  look: Look = usualLook;
  view: View = {
    ...{ x: 0, y: 0, zoom: 1, angle: 0 },
    ...{ flipX: false, flipY: false },
  };
  /** Told after the picture changed, with what its colors are now. */
  counted: (counts: Counts) => void = () => {};
  private gl: WebGL2RenderingContext;
  private at: Record<string, WebGLUniformLocation | null> = {};
  private overview: WebGLTexture | null = null;
  private detail: WebGLTexture | null = null;
  /** Where the sharp part is on the picture. */
  private region: Area | undefined;
  private source?: Source;
  private canvas2d = document.createElement("canvas");
  private one = document.createElement("canvas");
  private frame = 0;
  private count = true;
  private timer = 0;
  private limit = largest;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) throw Error("No WebGL");
    this.gl = gl;
    this.one.width = this.one.height = 1;
    canvas.addEventListener("webglcontextlost", this.lost);
    canvas.addEventListener("webglcontextrestored", this.restored);
    this.prepare();
  }
  private lost = (event: Event) => event.preventDefault();
  private restored = () => {
    this.prepare();
    if (this.source) this.show(this.source);
  };
  private prepare() {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [kind, text] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(
        gl
          .getAttachedShaders(program)!
          .map((x) => gl.getShaderInfoLog(x))
          .join(),
      );
    gl.useProgram(program);
    for (const name of names)
      this.at[name] = gl.getUniformLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const wide = new Float32Array([-1, -1, 3, -1, -1, 3]);
    gl.bufferData(gl.ARRAY_BUFFER, wide, gl.STATIC_DRAW);
    const place = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.limit = Math.min(largest, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    const texture = (unit: number, small: number) => {
      const made = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, made);
      for (const [name, value] of [
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_MIN_FILTER, small],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      ])
        gl.texParameteri(gl.TEXTURE_2D, name, value);
      return made;
    };
    this.overview = texture(0, gl.LINEAR_MIPMAP_LINEAR);
    this.detail = texture(1, gl.LINEAR);
    gl.uniform1i(this.at["overview"], 0);
    gl.uniform1i(this.at["detail"], 1);
  }

  /** Paints a part of the picture, with this many pixels for each of it. */
  private paint({ x, y, width, height }: Area, scale: number) {
    const { canvas2d, source } = this;
    canvas2d.width = Math.max(1, Math.round(width * scale));
    canvas2d.height = Math.max(1, Math.round(height * scale));
    const context = canvas2d.getContext("2d")!;
    context.imageSmoothingQuality = "high";
    context.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
    context.drawImage(source!.image, 0, 0, source!.width, source!.height);
    return canvas2d;
  }
  private load(unit: number, texture: WebGLTexture | null) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      ...([0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE] as const),
      this.canvas2d,
    );
  }
  /** Takes another picture, or another frame of the same one. */
  show(source: Source) {
    this.source = source;
    const { gl, limit } = this;
    const longest = Math.max(source.width, source.height);
    const scale = source.vector
      ? Math.min(limit, 2048) / longest
      : Math.min(1, limit / longest);
    this.paint({ x: 0, y: 0, ...sizeOf(source) }, scale);
    this.load(0, this.overview);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.region = undefined;
    this.count = true;
    this.redraw();
  }
  set(changes: Partial<Look>) {
    this.look = { ...this.look, ...changes };
    this.count = true;
    this.redraw();
  }
  turn(view: View) {
    this.view = view;
    this.redraw();
  }
  resize({ width, height }: Size) {
    const { canvas } = this;
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    this.redraw();
  }
  redraw = () => {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
      if (this.count) this.countColors();
      this.count = false;
      clearTimeout(this.timer);
      this.timer = window.setTimeout(this.sharpen, settled);
    });
  };
  /** Whether the picture for the whole has every pixel that can be seen. */
  private get enough() {
    const { source, view, limit } = this;
    return (
      !source!.vector &&
      view.zoom >= 1 &&
      Math.max(source!.width, source!.height) <= limit
    );
  }
  private sharpen = () => {
    if (!this.source || this.enough) return;
    this.region = this.part(this.view, this.canvas);
    this.draw();
  };
  /** Paints what a view needs, so that its pixels match those of the screen. */
  private part(view: View, screen: Size): Area | undefined {
    const { source, limit } = this;
    let area = covered(view, screen);
    let scale = source!.vector ? view.zoom : Math.min(1, view.zoom);
    if (scale === 1) {
      const [x, y] = [Math.floor(area.x), Math.floor(area.y)];
      area = {
        ...{ x, y },
        width: Math.ceil(area.x + area.width) - x,
        height: Math.ceil(area.y + area.height) - y,
      };
    }
    scale = Math.min(scale, limit / area.width, limit / area.height);
    this.paint(area, scale);
    this.load(1, this.detail);
    return area;
  }
  private draw(
    view = this.view,
    screen: Size = this.canvas,
    region = this.region,
    look = this.look,
    file = false,
  ) {
    const { gl, at, source } = this;
    if (!source || !screen.width || !screen.height) return;
    gl.viewport(0, 0, screen.width, screen.height);
    const by = inverse(view);
    // Files are read from the first line on, but the screen starts below.
    const up = file ? 1 : -1;
    gl.uniform2f(at["size"], source.width, source.height);
    // One to one, the pixels of both have to begin at the same place.
    const half = { x: screen.width / 2, y: screen.height / 2 };
    const middle = file ? view : this.aligned(view, half);
    gl.uniform2f(at["middle"], middle.x, middle.y);
    gl.uniform2f(at["origin"], half.x, half.y);
    gl.uniform2f(at["along"], by.xx, by.yx);
    gl.uniform2f(at["across"], by.xy * up, by.yy * up);
    const { x = 0, y = 0, width = 0, height = 0 } = region ?? {};
    gl.uniform4f(at["region"], x, y, width, height);
    gl.uniform1f(at["zoom"], view.zoom);
    const dots = window.devicePixelRatio || 1;
    gl.uniform1f(at["dots"], dots);
    const now = look.original ? { ...look, ...unchanged } : look;
    gl.uniform4f(
      at["levels"],
      now.exposure,
      now.brightness * 0.5,
      now.contrast < 0 ? 1 + now.contrast : 1 + now.contrast * 2,
      now.gamma,
    );
    gl.uniform4f(
      at["tones"],
      ...([now.highlights, now.shadows, now.temperature, now.tint] as const),
    );
    const hue = (now.hue * Math.PI) / 180;
    const full =
      now.saturation < 0 ? 1 + now.saturation : 1 + now.saturation * 2;
    gl.uniform3f(at["hue"], Math.cos(hue), Math.sin(hue), full);
    gl.uniform1i(at["inverted"], +now.inverted);
    gl.uniform1i(at["channel"], channels.indexOf(now.channel));
    gl.uniform1i(at["grid"], grids.indexOf(now.grid));
    gl.uniform1f(at["squares"], Math.max(1, now.gridSize));
    gl.uniform3fv(at["line"], colorOf(now.gridColor));
    gl.uniform3fv(at["stage"], colorOf("#e4eae7"));
    gl.uniform3fv(at["behind"], colorOf(now.background));
    gl.uniform1i(at["checker"], +(now.behind === "checker"));
    gl.uniform1i(at["file"], +file);
    gl.uniform1i(
      at["crisp"],
      +(!source.vector && !now.smooth && view.zoom >= 2),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private aligned(view: View, half: Point): View {
    if (view.angle % 90 || (view.zoom !== 1 && !this.enough)) return view;
    if (view.zoom % 1) return view;
    const corner = toPicture(view, { x: -half.x, y: -half.y });
    const near = (x: number) => Math.round(x * view.zoom) / view.zoom;
    return {
      ...view,
      x: view.x + near(corner.x) - corner.x,
      y: view.y + near(corner.y) - corner.y,
    };
  }

  /** Draws into memory and hands out the pixels, from the first line on. */
  private pixels(
    view: View,
    screen: Size,
    region: Area | undefined,
    look: Look,
  ) {
    const { gl } = this;
    const { width, height } = screen;
    const [target, buffer] = [gl.createTexture(), gl.createFramebuffer()];
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(
      ...([gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D] as const),
      ...([target, 0] as const),
    );
    this.draw(view, screen, region, look, true);
    const pixels = new Uint8ClampedArray(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(buffer);
    gl.deleteTexture(target);
    return pixels;
  }
  /** Looks at a small picture, because each pixel more changes nothing. */
  private countColors() {
    const { source, look } = this;
    if (!source || this.gl.isContextLost()) return;
    const zoom = Math.min(1, 384 / Math.max(source.width, source.height));
    const screen = {
      width: Math.max(1, Math.floor(source.width * zoom)),
      height: Math.max(1, Math.floor(source.height * zoom)),
    };
    const middle = { x: source.width / 2, y: source.height / 2 };
    const view = { ...middle, zoom, angle: 0, flipX: false, flipY: false };
    const pixels = this.pixels(view, screen, undefined, {
      ...look,
      channel: "all",
    });
    const counts = {
      ...{ red: new Uint32Array(256), green: new Uint32Array(256) },
      ...{ blue: new Uint32Array(256), light: new Uint32Array(256), all: 0 },
    };
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
      if (pixels[i + 3] < 128) continue;
      counts.all++;
      counts.red[r]++;
      counts.green[g]++;
      counts.blue[b]++;
      counts.light[(r * 0.2126 + g * 0.7152 + b * 0.0722 + 0.5) | 0]++;
    }
    this.counted(counts);
  }
  /** Where the pointer is on the picture, when it is on it. */
  under(at: Point): Point | undefined {
    const { source, view, canvas } = this;
    if (!source) return;
    const half = { x: canvas.width / 2, y: canvas.height / 2 };
    const { x, y } = toPicture(this.aligned(view, half), at);
    if (x < 0 || y < 0 || x >= source.width || y >= source.height) return;
    return { x: Math.floor(x), y: Math.floor(y) };
  }
  /** The color that the file has there, before any change. */
  colorAt({ x, y }: Point) {
    const context = this.one.getContext("2d", { willReadFrequently: true })!;
    const { image, width, height } = this.source!;
    context.clearRect(0, 0, 1, 1);
    context.drawImage(image, -x, -y, width, height);
    return [...context.getImageData(0, 0, 1, 1).data];
  }
  /** The whole picture as it is seen, but without grid and background. */
  async picture(type: string): Promise<Blob | null> {
    const { source, view } = this;
    if (!source) return null;
    // Vector pictures have no size in pixels, and small ones would be coarse.
    const zoom = source.vector
      ? Math.max(1, 2048 / Math.max(source.width, source.height))
      : 1;
    const box = around(source, view.angle);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(box.width * zoom));
    canvas.height = Math.max(1, Math.round(box.height * zoom));
    const context = canvas.getContext("2d");
    if (!context) return null;
    if (type === "image/jpeg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    const middle = { x: source.width / 2, y: source.height / 2 };
    const whole = { ...view, ...middle, zoom };
    const part = document.createElement("canvas");
    for (let y = 0; y < canvas.height; y += block)
      for (let x = 0; x < canvas.width; x += block) {
        part.width = Math.min(block, canvas.width - x);
        part.height = Math.min(block, canvas.height - y);
        const place = toPicture(whole, {
          x: x + part.width / 2 - canvas.width / 2,
          y: y + part.height / 2 - canvas.height / 2,
        });
        const here = { ...whole, ...place };
        const region =
          this.enough && !source.vector ? undefined : this.part(here, part);
        const pixels = this.pixels(here, part, region, this.look);
        part
          .getContext("2d")!
          .putImageData(new ImageData(pixels, part.width, part.height), 0, 0);
        context.drawImage(part, x, y);
        // The page stays usable between two parts.
        await new Promise((done) => setTimeout(done));
      }
    this.region = undefined;
    this.redraw();
    return encoded(canvas, type);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    this.canvas.removeEventListener("webglcontextrestored", this.restored);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.source = undefined;
  }
}
const sizeOf = ({ width, height }: Size): Size => ({ width, height });

/**
 * The page itself would write PNG and JPEG only while it has nothing else to
 * do, which takes seconds when it is busy.
 */
async function encoded(canvas: HTMLCanvasElement, type: string) {
  const image = await createImageBitmap(canvas);
  const worker = new Worker(new URL("./encode.worker", import.meta.url), {
    type: "module",
  });
  try {
    return await new Promise<Blob | null>((done, failed) => {
      worker.onmessage = ({ data }) => done(data);
      worker.onerror = failed;
      worker.postMessage({ image, type }, [image]);
    });
  } finally {
    worker.terminate();
  }
}

/** What is inside of a vector picture. Nothing of it is put into the page. */
export type Layer = {
  id: number;
  tag: string;
  /** What the file calls it, or the beginning of its text. */
  name: string;
  children: Layer[];
};
const space = "http://www.w3.org/2000/svg";
const silent =
  /^(defs|style|script|metadata|title|desc|clipPath|mask|marker|pattern|filter|linearGradient|radialGradient|symbol|namedview)$/;
/** Pixels of one unit. */
const units: Record<string, number> = {
  ...{ "": 1, px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 9.6 / 2.54 },
  ...{ em: 16, rem: 16 },
};
const lengthOf = (text: string | null) => {
  const [, number, unit] =
    /^\s*([\d.e+-]+)([a-z]*)\s*$/i.exec(text ?? "") ?? [];
  const value = Number(number) * (units[unit?.toLowerCase()] ?? NaN);
  return value > 0 && isFinite(value) ? value : undefined;
};

export class Vector {
  readonly width: number;
  readonly height: number;
  readonly layers: Layer[];
  readonly facts: { name: string; value: string }[];
  /** How many shapes, texts and so on there are. */
  readonly elements: number;
  readonly fonts: string[];
  readonly hidden = new Set<number>();
  /** The one that others step back for. */
  only?: number;
  private root: Element;
  private nodes: Element[] = [];

  constructor(text: string) {
    const page = new DOMParser().parseFromString(text, "image/svg+xml");
    this.root = page.documentElement;
    if (this.root.localName !== "svg" || page.querySelector("parsererror"))
      throw Error("No SVG");
    const box = (this.root.getAttribute("viewBox") ?? "")
      .split(/[\s,]+/)
      .map(Number);
    const [, , wide, high] =
      box.length === 4 && box[2] > 0 && box[3] > 0 ? box : [];
    const [width, height] = ["width", "height"].map((x) =>
      lengthOf(this.root.getAttribute(x)),
    );
    const ratio = wide && high ? wide / high : 2;
    this.width = width ?? (height ? height * ratio : (wide ?? 300));
    this.height = height ?? this.width / ratio;
    this.layers = this.read(this.root);
    const all = [...this.root.querySelectorAll("*")];
    this.elements = all.length;
    const fonts = all.flatMap((x) => [
      x.getAttribute("font-family") ?? "",
      ...[
        ...(x.getAttribute("style") ?? "").matchAll(/font-family:([^;]+)/g),
      ].map(([, name]) => name),
    ]);
    this.fonts = [
      ...new Set(
        fonts
          .map((x) => x.split(",")[0].replace(/["']/g, "").trim())
          .filter(Boolean),
      ),
    ].slice(0, 30);
    const own = (name: string) =>
      [...this.root.children]
        .find((x) => x.localName === name)
        ?.textContent?.trim() ?? "";
    this.facts = [
      { name: "title", value: own("title") },
      { name: "desc", value: own("desc") },
      { name: "viewBox", value: this.root.getAttribute("viewBox") ?? "" },
      { name: "width", value: this.root.getAttribute("width") ?? "" },
      { name: "height", value: this.root.getAttribute("height") ?? "" },
      ...[...this.root.attributes]
        .filter(
          (x) => /(^|:)version$/.test(x.name) || x.name.endsWith("docname"),
        )
        .map(({ name, value }) => ({ name, value })),
      ...all
        .filter(
          (x) =>
            x.namespaceURI?.startsWith("http://purl.org/dc/") &&
            !x.children.length,
        )
        .slice(0, 30)
        .map((x) => ({ name: x.nodeName, value: x.textContent?.trim() ?? "" })),
    ]
      .filter((x) => x.value)
      .map((x) => ({ ...x, value: x.value.slice(0, 2000) }));
  }
  private read(parent: Element): Layer[] {
    return [...parent.children]
      .filter((x) => x.namespaceURI === space && !silent.test(x.localName))
      .map((x) => {
        const id = this.nodes.push(x) - 1;
        // Text has parts that nobody thinks of as layers.
        const whole = /^(text|foreignObject)$/.test(x.localName);
        const children = whole ? [] : this.read(x);
        return { id, tag: x.localName, name: nameOf(x), children };
      });
  }
  /** An address of the picture with only what is to be seen. */
  address() {
    const changed = new Map<Element, string | null>();
    const style = (x: Element, more: string) => {
      if (!changed.has(x)) changed.set(x, x.getAttribute("style"));
      x.setAttribute("style", (x.getAttribute("style") ?? "") + ";" + more);
    };
    for (const id of this.hidden)
      style(this.nodes[id], "display:none !important");
    const only = this.only === undefined ? undefined : this.nodes[this.only];
    for (let x = only; x && x !== this.root; x = x.parentElement ?? undefined)
      for (const other of x.parentElement?.children ?? [])
        if (other !== x && !silent.test(other.localName))
          style(other, "opacity:0.12 !important");
    // Without a size in pixels some browsers do not paint it.
    const before = ["width", "height"].map((x) => this.root.getAttribute(x));
    this.root.setAttribute("width", String(this.width));
    this.root.setAttribute("height", String(this.height));
    if (!this.root.hasAttribute("viewBox") && before.every((x) => !x))
      this.root.setAttribute("viewBox", `0 0 ${this.width} ${this.height}`);
    const text = new XMLSerializer().serializeToString(this.root);
    ["width", "height"].forEach((x, i) => {
      if (before[i] === null) this.root.removeAttribute(x);
      else this.root.setAttribute(x, before[i]);
    });
    for (const [x, value] of changed)
      if (value === null) x.removeAttribute("style");
      else x.setAttribute("style", value);
    // Other addresses make the canvas unreadable when there is HTML inside.
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text);
  }
}
function nameOf(x: Element) {
  const label = [...x.attributes].find((a) => /^[\w-]+:label$/.test(a.name));
  const title = [...x.children].find((y) => y.localName === "title");
  const text = x.localName === "text" ? x.textContent : "";
  return (
    label?.value ||
    x.getAttribute("data-name") ||
    x.getAttribute("aria-label") ||
    title?.textContent ||
    text ||
    x.id
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/** Lists the fields of XMP, which is a tree of names and values. */
export function readXmp(text: string): [name: string, value: string][] {
  const page = new DOMParser().parseFromString(
    // Some fill the rest of the space for it with nothing.
    text.slice(0, text.lastIndexOf(">") + 1).replace(/^[^<]+/, ""),
    "application/xml",
  );
  if (page.querySelector("parsererror")) return [];
  const found: [string, string][] = [];
  const add = (name: string, value: string | null | undefined) => {
    if (value?.trim() && found.length < 500)
      found.push([name, value.trim().slice(0, 2000)]);
  };
  const rdf = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
  const walk = (x: Element, path: string) => {
    for (const a of x.attributes)
      if (a.namespaceURI !== rdf && !/^(xmlns|xml)(:|$)/.test(a.name))
        add(path ? `${path} / ${a.name}` : a.name, a.value);
    const own = [...x.children];
    if (!own.length && path) add(path, x.textContent);
    // Values of a list belong together.
    const items = own.filter((y) => y.nodeName === "rdf:li");
    if (
      items.length &&
      items.every((y) => !y.children.length && y.attributes.length < 2)
    )
      return add(path, items.map((y) => y.textContent?.trim()).join(", "));
    for (const y of own)
      walk(
        y,
        y.namespaceURI === rdf
          ? path
          : path
            ? `${path} / ${y.nodeName}`
            : y.nodeName,
      );
  };
  for (const x of page.getElementsByTagNameNS(rdf, "Description")) {
    if (x.parentElement?.localName === "RDF") walk(x, "");
  }
  return found;
}

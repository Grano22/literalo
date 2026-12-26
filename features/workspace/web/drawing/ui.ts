import { loadFont } from "./fonts";
import { readable } from "./pieces";

/**
 * Interface components as real HTML. They are made of plain data, so text of
 * people never becomes markup.
 */
export type Tree =
  | string
  /** A box with a class, and maybe the part of the room that it takes. */
  | { cls: string; children: Tree[]; part?: number }
  /** A line drawing in a square of 24. */
  | { d: string };
const el = (cls: string, ...children: Tree[]): Tree => ({ cls, children });
const share = (cls: string, part: number, ...children: Tree[]): Tree => ({
  cls,
  children,
  part,
});
const signs = {
  down: { d: "m6 9 6 6 6-6" },
  right: { d: "m9 6 6 6-6 6" },
  left: { d: "m15 6-6 6 6 6" },
  check: { d: "m5 12 5 5L20 7" },
  search: { d: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5" },
  close: { d: "M6 6l12 12M18 6 6 18" },
  info: { d: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01" },
  day: { d: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
  dots: { d: "M5 12h.01M12 12h.01M19 12h.01" },
};
/** A line that begins with a star is the selected one. */
const parts = (lines: string[]) =>
  lines.map((line) => ({
    on: /^\*\s*/.test(line),
    text: line.replace(/^\*\s*/, ""),
  }));
const on = (cls: string, active: boolean) => cls + (active ? " on" : "");
const number = (text = "", usual: number) => {
  const value = parseFloat(text.replace(/[^\d.-]+/g, " "));
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : usual;
};
const button =
  (kind: string) =>
  ([text = ""]: string[]) =>
    el("fill button " + kind, text);
const field = (label: string, ...inner: Tree[]) =>
  el("stack", el("label", label), ...inner);

type Component = {
  group: "Actions" | "Forms" | "Content" | "Navigation" | "Overlays";
  width: number;
  height: number;
  view: (lines: string[]) => Tree;
};
/** A new component is one entry here, and its name in ui-panel.ts. */
export const components = {
  button: {
    group: "Actions",
    width: 120,
    height: 36,
    view: button("primary"),
  },
  secondary: {
    group: "Actions",
    width: 120,
    height: 36,
    view: button("secondary"),
  },
  outline: {
    group: "Actions",
    width: 120,
    height: 36,
    view: button("outline"),
  },
  danger: { group: "Actions", width: 120, height: 36, view: button("danger") },
  toggles: {
    group: "Actions",
    width: 240,
    height: 36,
    view: (l) =>
      el(
        "fill segments",
        ...parts(l).map((x) => el(on("segment", x.on), x.text)),
      ),
  },
  input: {
    group: "Forms",
    width: 280,
    height: 64,
    view: ([label = "", hint = ""]) =>
      field(label, el("input muted", el("grow", hint))),
  },
  textarea: {
    group: "Forms",
    width: 280,
    height: 116,
    view: ([label = "", ...hint]) =>
      field(label, el("input area muted", hint.join("\n"))),
  },
  select: {
    group: "Forms",
    width: 240,
    height: 64,
    view: ([label = "", value = ""]) =>
      field(label, el("input", el("grow", value), signs.down)),
  },
  search: {
    group: "Forms",
    width: 280,
    height: 36,
    view: ([hint = ""]) =>
      el("fill input muted", signs.search, el("grow", hint)),
  },
  date: {
    group: "Forms",
    width: 240,
    height: 64,
    view: ([label = "", value = ""]) =>
      field(label, el("input", signs.day, el("grow", value))),
  },
  checkboxes: {
    group: "Forms",
    width: 240,
    height: 80,
    view: (l) =>
      el(
        "stack",
        ...parts(l).map((x) =>
          el(
            "row",
            el(on("box", x.on), ...(x.on ? [signs.check] : [])),
            x.text,
          ),
        ),
      ),
  },
  radios: {
    group: "Forms",
    width: 240,
    height: 80,
    view: (l) =>
      el(
        "stack",
        ...parts(l).map((x) => el("row", el(on("box round", x.on)), x.text)),
      ),
  },
  switches: {
    group: "Forms",
    width: 280,
    height: 68,
    view: (l) =>
      el(
        "stack",
        ...parts(l).map((x) =>
          el("row", el("grow", x.text), el(on("switch", x.on), el("knob"))),
        ),
      ),
  },
  slider: {
    group: "Forms",
    width: 260,
    height: 48,
    view: ([label = "", value]) =>
      el(
        "stack",
        el("row", el("label grow", label), el("muted", value ?? "")),
        el("track", share("bar", number(value, 50)), el("thumb")),
      ),
  },
  form: {
    group: "Forms",
    width: 340,
    height: 330,
    view: ([title = "", hint = "", ...rest]) =>
      el(
        "fill card",
        el("title", title),
        el("muted", hint),
        ...rest.slice(0, -1).map((x) => field(x, el("input"))),
        el("push"),
        el("button primary wide", rest.at(-1) ?? ""),
      ),
  },
  card: {
    group: "Content",
    width: 320,
    height: 180,
    view: ([title = "", hint = "", ...rest]) =>
      el(
        "fill card",
        el("title", title),
        el("muted", hint),
        ...rest.map((x) => el("text", x)),
      ),
  },
  metric: {
    group: "Content",
    width: 220,
    height: 120,
    view: ([name = "", value = "", note = ""]) =>
      el(
        "fill card",
        el("label", name),
        el("number", value),
        el("small muted", note),
      ),
  },
  table: {
    group: "Content",
    width: 460,
    height: 180,
    view: (l) =>
      el(
        "fill table",
        ...l.map((line, i) =>
          el(
            i ? "cells" : "cells head",
            ...line.split("|").map((x) => el("cell", x.trim())),
          ),
        ),
      ),
  },
  chart: {
    group: "Content",
    width: 340,
    height: 220,
    view: ([title = "", ...rest]) => {
      const values = rest.map((line) => {
        const [, name = line, value = "0"] =
          /^(.*?)\s*(-?[\d.]+)\s*$/.exec(line) ?? [];
        return { name, value: Math.max(0, parseFloat(value) || 0) };
      });
      const most = Math.max(1, ...values.map((x) => x.value));
      return el(
        "fill card",
        el("title", title),
        el(
          "chart",
          ...values.map((x) =>
            el(
              "column",
              el("space", share("pillar", (x.value / most) * 100)),
              el("small muted", x.name),
            ),
          ),
        ),
      );
    },
  },
  badges: {
    group: "Content",
    width: 260,
    height: 26,
    view: (l) =>
      el("row", ...parts(l).map((x) => el(on("badge", x.on), x.text))),
  },
  person: {
    group: "Content",
    width: 240,
    height: 44,
    view: ([name = "", note = ""]) =>
      el(
        "row",
        el(
          "avatar",
          name
            .split(/\s+/)
            .slice(0, 2)
            .map((x) => [...x][0] ?? "")
            .join("")
            .toUpperCase(),
        ),
        el("grow", el("label", name), el("small muted", note)),
      ),
  },
  alert: {
    group: "Content",
    width: 380,
    height: 76,
    view: ([title = "", ...text]) =>
      el(
        "fill card flat",
        el(
          "row top",
          signs.info,
          el("grow", el("label", title), el("muted", text.join("\n"))),
        ),
      ),
  },
  progress: {
    group: "Content",
    width: 280,
    height: 40,
    view: ([label = "", value]) =>
      el(
        "stack",
        el("row", el("label grow", label), el("muted", value ?? "")),
        el("track", share("bar", number(value, 50))),
      ),
  },
  accordion: {
    group: "Content",
    width: 380,
    height: 170,
    view: (l) =>
      el(
        "stack none",
        ...parts(l).map((x) => {
          const [title, ...text] = x.text.split("|");
          return el(
            "fold",
            el("row", el("label grow", title.trim()), signs.down),
            ...(x.on ? [el("muted", text.join("|").trim())] : []),
          );
        }),
      ),
  },
  loading: {
    group: "Content",
    width: 280,
    height: 72,
    view: () =>
      el(
        "row",
        el("avatar"),
        el("grow stack", share("bone", 90), share("bone", 60)),
      ),
  },
  topbar: {
    group: "Navigation",
    width: 720,
    height: 56,
    view: ([name = "", ...rest]) =>
      el(
        "fill bar-top",
        el("logo"),
        el("title", name),
        ...parts(rest).map((x) => el(on("link", x.on), x.text)),
        el("grow"),
        el("avatar tiny"),
      ),
  },
  sidebar: {
    group: "Navigation",
    width: 230,
    height: 320,
    view: ([name = "", ...rest]) =>
      el(
        "fill side",
        el("row", el("logo"), el("title", name)),
        ...parts(rest).map((x) =>
          /^-+$/.test(x.text)
            ? el("line")
            : el(on("entry", x.on), el("dot"), x.text),
        ),
      ),
  },
  tabs: {
    group: "Navigation",
    width: 300,
    height: 38,
    view: (l) =>
      el("fill tabs", ...parts(l).map((x) => el(on("tab", x.on), x.text))),
  },
  breadcrumb: {
    group: "Navigation",
    width: 300,
    height: 22,
    view: (l) =>
      el(
        "row small-gap",
        ...l.flatMap((x, i) => [
          ...(i ? [signs.right] : []),
          el(i === l.length - 1 ? "" : "muted", x),
        ]),
      ),
  },
  pagination: {
    group: "Navigation",
    width: 300,
    height: 36,
    view: (l) =>
      el(
        "row small-gap",
        el("page", signs.left),
        ...parts(l).map((x) =>
          el(on("page", x.on), /^\.+$/.test(x.text) ? signs.dots : x.text),
        ),
        el("page", signs.right),
      ),
  },
  steps: {
    group: "Navigation",
    width: 460,
    height: 32,
    view: (l) => {
      const all = parts(l);
      const now = Math.max(
        0,
        all.findIndex((x) => x.on),
      );
      return el(
        "row",
        ...all.flatMap((x, i) => [
          ...(i ? [el("line grow")] : []),
          el(on("step", i <= now), i < now ? signs.check : String(i + 1)),
          el(i === now ? "label" : "muted", x.text),
        ]),
      );
    },
  },
  dialog: {
    group: "Overlays",
    width: 420,
    height: 190,
    view: ([title = "", text = "", ...rest]) =>
      el(
        "fill card",
        el("row", el("title grow", title), signs.close),
        el("muted", text),
        el("push"),
        el(
          "row end",
          ...rest.map((x, i) =>
            el("button " + (i === rest.length - 1 ? "primary" : "outline"), x),
          ),
        ),
      ),
  },
  menu: {
    group: "Overlays",
    width: 220,
    height: 190,
    view: (l) =>
      el(
        "fill card menu",
        ...parts(l).map((x) => {
          if (/^-+$/.test(x.text)) return el("line");
          const [name, keys = ""] = x.text.split("|");
          return el(
            on("entry", x.on),
            el("grow", name.trim()),
            el("small muted", keys.trim()),
          );
        }),
      ),
  },
  command: {
    group: "Overlays",
    width: 420,
    height: 240,
    view: ([hint = "", ...rest]) =>
      el(
        "fill card menu",
        el("find muted", signs.search, el("grow", hint)),
        ...parts(rest).map((x) =>
          el(on("entry", x.on), signs.right, el("grow", x.text)),
        ),
      ),
  },
  toast: {
    group: "Overlays",
    width: 340,
    height: 72,
    view: ([title = "", text = "", action = ""]) =>
      el(
        "fill card flat",
        el(
          "row",
          el("grow", el("label", title), el("small muted", text)),
          ...(action ? [el("button outline low", action)] : []),
        ),
      ),
  },
  tooltip: {
    group: "Overlays",
    width: 140,
    height: 32,
    view: ([text = ""]) => el("fill tip", text),
  },
} satisfies Record<string, Component>;
export type ComponentId = keyof typeof components;
export const isComponent = (id: string): id is ComponentId =>
  Object.hasOwn(components, id);

/** What the look of a component depends on. */
export type Ui = {
  component: string;
  text?: string;
  width: number;
  height: number;
  color?: string;
  dark?: boolean;
  /** Shown instead of a component of the library. */
  tree?: Tree;
  /** What it lies on, and the line around that. */
  fill?: string;
  edge?: { color: string; stroke: number; dash?: string };
};
export const styles = `
.ui{--bg:#fff;--fg:#18181b;--soft:#f4f4f5;--dim:#71717a;--line:#e4e4e7;box-sizing:border-box;color:var(--fg);font:400 14px/20px Inter,system-ui,sans-serif;letter-spacing:0;overflow:hidden;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere}
.ui.dark{--bg:#18181b;--fg:#fafafa;--soft:#27272a;--dim:#a1a1aa;--line:#3f3f46}
.ui.dark{border-radius:12px;background:var(--bg)}.ui.dark:not(:has(>.fill)){padding:0 10px}
.ui div{box-sizing:border-box;min-width:0}
.ui svg{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ui .fill{width:100%;height:100%}
.ui .grow{flex:1}.ui .push{flex:1;min-height:0}
.ui .stack{display:flex;flex-direction:column;gap:8px}.ui .stack.none{gap:0}
.ui .row{display:flex;align-items:center;gap:10px}.ui .row.top{align-items:flex-start}.ui .row.end{justify-content:flex-end}.ui .small-gap{gap:6px}
.ui .label,.ui .title{font-weight:600}.ui .title{font-size:16px;line-height:24px}
.ui .muted{color:var(--dim)}.ui .small{font-size:12px;line-height:16px}
.ui .number{font-size:28px;font-weight:700;line-height:36px}
.ui .button{display:flex;align-items:center;justify-content:center;min-height:36px;border:1px solid transparent;border-radius:8px;font-weight:600;padding:0 16px;white-space:nowrap}
.ui .button.fill{min-height:0}.ui .button.low{min-height:30px;padding:0 12px}.ui .button.wide{width:100%}
.ui .primary{background:var(--main);color:var(--on)}.ui .secondary{background:var(--soft)}.ui .outline{border-color:var(--line);background:var(--bg)}.ui .danger{background:#dc2626;color:#fff}
.ui .input{display:flex;align-items:center;gap:8px;min-height:36px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 12px}
.ui .input.fill{min-height:0}.ui .input.area{align-items:flex-start;min-height:88px;padding:8px 12px}
.ui .box{display:flex;flex:none;align-items:center;justify-content:center;width:18px;height:18px;border:1px solid var(--dim);border-radius:5px;background:var(--bg)}
.ui .box svg{width:14px;height:14px;stroke-width:3}.ui .box.on{border-color:var(--main);background:var(--main);color:var(--on)}
.ui .box.round{border-radius:50%}.ui .box.round.on{border-width:5px;background:var(--bg)}
.ui .switch{flex:none;width:36px;height:20px;border-radius:10px;background:var(--line);padding:2px}.ui .switch.on{background:var(--main);padding-left:18px}
.ui .knob{width:16px;height:16px;border-radius:50%;background:#fff}
.ui .track{display:flex;align-items:center;height:8px;border-radius:4px;background:var(--soft)}.ui .bar{height:8px;border-radius:4px;background:var(--main)}
.ui .thumb{flex:none;width:18px;height:18px;border:2px solid var(--main);border-radius:50%;background:var(--bg);margin-left:-9px}
.ui .card{display:flex;flex-direction:column;gap:8px;border:1px solid var(--line);border-radius:12px;background:var(--bg);padding:20px}.ui .card.flat{justify-content:center;padding:12px 16px}
.ui .card.menu{gap:2px;padding:6px}
.ui .entry{display:flex;align-items:center;gap:10px;min-height:32px;border-radius:6px;padding:4px 10px}.ui .entry.on{background:var(--soft);font-weight:600}
.ui .find{display:flex;align-items:center;gap:8px;min-height:38px;border-bottom:1px solid var(--line);margin-bottom:4px;padding:0 10px 4px}
.ui .line{height:1px;background:var(--line);margin:4px 0}
.ui .table{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:12px;background:var(--bg);overflow:hidden}
.ui .cells{display:flex;flex:1;align-items:center;border-top:1px solid var(--line)}.ui .cells.head{border-top:0;background:var(--soft);color:var(--dim);font-weight:600}
.ui .cell{flex:1;padding:6px 14px}
.ui .chart{display:flex;flex:1;gap:10px;min-height:0}.ui .column{display:flex;flex:1;flex-direction:column;align-items:center;gap:6px}
.ui .space{display:flex;flex:1;align-items:flex-end;width:100%;min-height:0}.ui .pillar{width:100%;min-height:2px;border-radius:5px 5px 0 0;background:var(--main)}
.ui .badge{border:1px solid var(--line);border-radius:7px;background:var(--bg);font-size:12px;font-weight:600;line-height:18px;padding:2px 9px;white-space:nowrap}.ui .badge.on{border-color:var(--main);background:var(--main);color:var(--on)}
.ui .avatar{display:flex;flex:none;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;background:var(--soft);font-weight:600}.ui .avatar.tiny{width:32px;height:32px}
.ui .fold{border-bottom:1px solid var(--line);padding:12px 0}
.ui .bone{height:14px;border-radius:5px;background:var(--soft)}
.ui .bar-top{display:flex;align-items:center;gap:18px;border:1px solid var(--line);border-radius:12px;background:var(--bg);padding:0 18px}
.ui .logo{flex:none;width:24px;height:24px;border-radius:7px;background:var(--main)}
.ui .link{color:var(--dim)}.ui .link.on{color:var(--fg);font-weight:600}
.ui .side{display:flex;flex-direction:column;gap:4px;border:1px solid var(--line);border-radius:12px;background:var(--bg);padding:16px 10px}.ui .side .row{margin-bottom:10px;padding:0 8px}
.ui .dot{flex:none;width:14px;height:14px;border:2px solid var(--dim);border-radius:4px}.ui .on .dot{border-color:var(--main);background:var(--main)}
.ui .tabs,.ui .segments{display:flex;gap:4px;border-radius:9px;background:var(--soft);padding:4px}
.ui .tab,.ui .segment{display:flex;flex:1;align-items:center;justify-content:center;border-radius:6px;color:var(--dim);font-weight:600}.ui .tab.on{background:var(--bg);color:var(--fg)}
.ui .segments{gap:0;border:1px solid var(--line);background:var(--bg);overflow:hidden;padding:0}.ui .segment{border-radius:0}.ui .segment.on{background:var(--soft);color:var(--fg)}
.ui .page{display:flex;align-items:center;justify-content:center;min-width:34px;height:34px;border:1px solid transparent;border-radius:8px}.ui .page.on{border-color:var(--line);background:var(--bg);font-weight:600}
.ui .step{display:flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;border:1px solid var(--line);border-radius:50%;color:var(--dim);font-size:13px;font-weight:600}.ui .step.on{border-color:var(--main);background:var(--main);color:var(--on)}
.ui .tip{display:flex;align-items:center;justify-content:center;border-radius:8px;background:var(--fg);color:var(--bg);font-size:12px;padding:0 10px}
.ui.board{--fg:#17302a;--dim:rgb(23 48 42/72%);--line:rgb(23 48 42/16%);--edge:1px solid var(--line);--inset:-1px}.ui.night{--fg:#fff;--dim:rgb(255 255 255/82%);--line:rgb(255 255 255/34%)}
.ui .ticket{display:flex;flex-direction:column;gap:9px;outline:var(--edge);outline-offset:var(--inset);border-radius:12px;background:var(--bg);overflow:hidden;padding:14px 15px}
.ui .ticket>div{flex:none}.ui .ticket>.push{flex:1;margin-top:-9px}.ui .marked{padding-right:22px}
.ui .kind{display:flex;flex:none;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;background:var(--main);color:var(--on)}.ui .kind svg{width:14px;height:14px}
.ui .linked{display:flex;align-items:center;gap:4px;border-radius:999px;background:var(--main);color:var(--on);font-size:11px;font-weight:600;line-height:16px;margin-left:auto;padding:2px 8px}.ui .linked svg{width:12px;height:12px}
.ui .strong,.ui .person{font-weight:600}
.ui .heading{font-size:15px;font-weight:600;line-height:21px}
.ui .about{font-size:13px;line-height:19px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:8;overflow:hidden}
.ui .wrap{display:flex;flex-wrap:wrap;gap:5px}.ui .between{align-items:center;justify-content:space-between;gap:8px}
.ui .chip,.ui .tag{border-radius:6px;font-size:12px;line-height:18px;padding:1px 8px}.ui .chip{font-weight:600}.ui .tag{border:1px solid var(--line);color:var(--dim)}
.ui .gray{background:#e2e8e5;color:#334640}.ui .red{background:#ffd9dd;color:#8a1a30}.ui .orange{background:#ffe3c2;color:#7a3b00}.ui .yellow{background:#fff0a8;color:#5c4700}.ui .green{background:#c9f2dc;color:#07553f}.ui .blue{background:#d3e6ff;color:#17458c}.ui .purple{background:#e6dcff;color:#4d2f8f}
.ui .people{display:flex;gap:12px;border-top:1px solid var(--line);padding-top:9px}.ui .people .row{flex:1}
.ui .avatar.mini{width:28px;height:28px;background:var(--main);color:var(--on);font-size:11px}
`.trim();

const viewOf = ({ component, text = "", tree }: Ui): Tree =>
  tree ??
  (isComponent(component)
    ? (components[component] as Component).view(text.split("\n"))
    : { cls: "fill card", children: [component] });
/** The color of the component itself decides that of the words on it. */
const variables = (ui: Ui): Record<string, string> => {
  const { color = "#18181b", dark, width, height, fill, edge } = ui;
  // Ink would not be seen on a dark surface.
  const ink = color === "#18181b" || color === "#17302a";
  const main = dark && ink ? "#fafafa" : color;
  return {
    "--main": main,
    "--on": readable(main) === "#ffffff" ? "#ffffff" : "#18181b",
    width: width + "px",
    height: height + "px",
    ...(fill && { "--bg": fill }),
    ...(edge && {
      // It lies inside and takes no room, so it never moves the words.
      "--inset": -edge.stroke + "px",
      "--edge": `${edge.stroke}px ${edge.dash ?? "solid"} ${edge.color}`,
    }),
  };
};
const classOf = ({ dark, fill }: Ui) =>
  fill
    ? "ui board" + (readable(fill) === "#ffffff" ? " night" : "")
    : dark
      ? "ui dark"
      : "ui";

function build(tree: Tree): Node {
  if (typeof tree === "string") return document.createTextNode(tree);
  if ("d" in tree) {
    const space = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(space, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(space, "path");
    path.setAttribute("d", tree.d);
    svg.append(path);
    return svg;
  }
  const element = document.createElement("div");
  element.className = tree.cls;
  if (tree.part !== undefined)
    element.style[tree.cls === "pillar" ? "height" : "width"] = tree.part + "%";
  element.append(...tree.children.map(build));
  return element;
}
let sheet: CSSStyleSheet | undefined;
/** The component as elements that the styles of the page do not reach. */
export function elementOf(ui: Ui) {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(styles);
  }
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  root.adoptedStyleSheets = [sheet];
  const element = document.createElement("div");
  element.className = classOf(ui);
  for (const [name, value] of Object.entries(variables(ui)))
    element.style.setProperty(name, value);
  element.append(build(viewOf(ui)));
  root.append(element);
  return host;
}
const escape = (text: string) =>
  // Characters that XML forbids would break the whole file.
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
function markup(tree: Tree): string {
  if (typeof tree === "string") return escape(tree);
  if ("d" in tree)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${tree.d}"/></svg>`;
  const { cls, children, part } = tree;
  const style =
    part === undefined
      ? ""
      : ` style="${cls === "pillar" ? "height" : "width"}:${Math.round(part * 10) / 10}%"`;
  return `<div class="${cls}"${style}>${children.map(markup).join("")}</div>`;
}
/** How high it gets when nothing is cut off. */
export async function heightOf(ui: Ui, place: Element) {
  await Promise.all([loadFont("Inter"), loadFont("Inter", true)]);
  const host = elementOf(ui);
  const inner = host.shadowRoot!.firstElementChild as HTMLElement;
  inner.style.height = "auto";
  host.style.position = "absolute";
  host.style.visibility = "hidden";
  place.append(host);
  const { offsetHeight } = inner;
  host.remove();
  return offsetHeight;
}
/** The component as a part of an SVG file. It needs the styles beside it. */
export function markupOf(ui: Ui) {
  const style = Object.entries(variables(ui))
    .map(([name, value]) => name + ":" + escape(value))
    .join(";");
  return `<foreignObject width="${ui.width}" height="${ui.height}"><div xmlns="http://www.w3.org/1999/xhtml" class="${classOf(ui)}" style="${style}">${markup(viewOf(ui))}</div></foreignObject>`;
}

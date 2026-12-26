import type { Editor } from "./editor";
import type { Point } from "./path";

/**
 * Connects a canvas with the editor: pointer, wheel and fingers. It listens
 * by itself, so the page is not checked for changes on every movement.
 */
export function listen(canvas: HTMLElement, editor: Editor) {
  const { view } = editor;
  const fingers = new Map<number, Point>();
  let panning: Point | null = null;
  let space = false;
  let pinch: { far: number; middle: Point } | null = null;
  let box = canvas.getBoundingClientRect();
  const at = ({ clientX, clientY }: MouseEvent): Point => ({
    x: clientX - box.left,
    y: clientY - box.top,
  });
  const press = (event: PointerEvent) => {
    // Pens report more often than the screen is painted.
    const all = event.getCoalescedEvents?.() ?? [];
    return {
      point: view.toWorld(at(event)),
      points: (all.length ? all : [event]).map((x) => view.toWorld(at(x))),
      shift: event.shiftKey,
      alt: event.altKey,
      free: event.ctrlKey || event.metaKey,
    };
  };
  const cursor = () => {
    canvas.style.cursor = panning ? "grabbing" : space ? "grab" : editor.cursor;
  };
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return {
      far: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  };
  const on = {
    pointerdown(event: PointerEvent) {
      box = canvas.getBoundingClientRect();
      canvas.setPointerCapture(event.pointerId);
      canvas.focus({ preventScroll: true });
      if (event.pointerType === "touch")
        fingers.set(event.pointerId, at(event));
      if (fingers.size === 2) {
        editor.cancel();
        panning = null;
        pinch = spread();
        return;
      }
      if (fingers.size > 2) return;
      if (event.button === 1 || space || editor.tool === "hand") {
        event.preventDefault();
        panning = at(event);
      } else if (!event.button) editor.down(press(event));
      cursor();
    },
    pointermove(event: PointerEvent) {
      if (fingers.has(event.pointerId)) fingers.set(event.pointerId, at(event));
      if (pinch && fingers.size === 2) {
        const next = spread();
        view.pan(
          pinch.middle.x - next.middle.x,
          pinch.middle.y - next.middle.y,
        );
        view.zoom((view.scale * next.far) / pinch.far, next.middle);
        pinch = next;
        return;
      }
      if (panning) {
        const next = at(event);
        view.pan(panning.x - next.x, panning.y - next.y);
        panning = next;
        return;
      }
      if (!pinch) editor.drag(press(event));
      cursor();
    },
    pointerup(event: PointerEvent) {
      fingers.delete(event.pointerId);
      // The finger that stays must not start to draw.
      if (pinch) {
        if (!fingers.size) pinch = null;
        return;
      }
      if (panning) panning = null;
      else editor.up(press(event));
      cursor();
    },
    pointercancel(event: PointerEvent) {
      fingers.delete(event.pointerId);
      if (!fingers.size) pinch = null;
      panning = null;
      editor.cancel();
    },
    pointerleave() {
      editor.table.leave();
      if (!editor.hovered) return;
      editor.hovered = editor.mind.hovered = undefined;
      editor.refresh();
    },
    pointerenter() {
      box = canvas.getBoundingClientRect();
    },
    dblclick(event: MouseEvent) {
      if (editor.tool !== "select") return;
      const point = view.toWorld(at(event));
      if (editor.table.barPressed) return;
      const piece = editor.scene.at(point, 8 / view.scale);
      if (piece) editor.write(piece.id, point);
      // The dots of a selection lie outside of it.
      else if (!editor.handleAt(point)) editor.newText(point);
    },
  };
  /** Also over the toolbars, but lists with much content scroll by themselves. */
  const wheel = (event: WheelEvent) => {
    if ((event.target as Element).closest(".board-pop, .board-options")) return;
    event.preventDefault();
    box = canvas.getBoundingClientRect();
    const step = event.deltaMode === 1 ? 20 : 1;
    if (event.ctrlKey || event.metaKey) {
      const by = Math.max(-60, Math.min(60, event.deltaY * step));
      view.zoom(view.scale * Math.exp(-by * 0.008), at(event));
    } else if (event.shiftKey && !event.deltaX)
      view.pan(event.deltaY * step, 0);
    else view.pan(event.deltaX * step, event.deltaY * step);
  };
  const stage = canvas.parentElement!;
  stage.addEventListener("wheel", wheel, { passive: false });
  for (const [name, run] of Object.entries(on))
    canvas.addEventListener(name, run as EventListener, { passive: false });
  return {
    /** The space key turns every tool into the hand. */
    space(held: boolean) {
      space = held;
      cursor();
    },
    cursor,
    stop() {
      stage.removeEventListener("wheel", wheel);
      for (const [name, run] of Object.entries(on))
        canvas.removeEventListener(name, run as EventListener);
    },
  };
}

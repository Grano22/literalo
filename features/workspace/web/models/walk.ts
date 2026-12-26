import { Euler, Vector3, type PerspectiveCamera } from "three";

const ways: Record<string, [number, number, number]> = {
  KeyW: [0, 0, -1],
  ArrowUp: [0, 0, -1],
  KeyS: [0, 0, 1],
  ArrowDown: [0, 0, 1],
  KeyA: [-1, 0, 0],
  ArrowLeft: [-1, 0, 0],
  KeyD: [1, 0, 0],
  ArrowRight: [1, 0, 0],
  KeyE: [0, 1, 0],
  KeyQ: [0, -1, 0],
};
/** Goes through a model like a person: keys move, dragging looks around. */
export class Walk {
  private keys = new Set<string>();
  private fast = false;
  private angle = new Euler(0, 0, 0, "YXZ");
  /** How far one second goes. */
  pace = 1;
  constructor(private camera: PerspectiveCamera) {}
  /** Returns whether the key means something here. */
  press(event: KeyboardEvent, down: boolean) {
    this.fast = event.shiftKey;
    if (!(event.code in ways) || event.metaKey || event.ctrlKey || event.altKey)
      return false;
    if (down) this.keys.add(event.code);
    else this.keys.delete(event.code);
    return true;
  }
  stop() {
    this.keys.clear();
  }
  get moving() {
    return this.keys.size > 0;
  }
  look(x: number, y: number) {
    const { camera, angle } = this;
    angle.setFromQuaternion(camera.quaternion);
    angle.y -= x * 0.004;
    angle.x = Math.max(-1.55, Math.min(1.55, angle.x - y * 0.004));
    angle.z = 0;
    camera.quaternion.setFromEuler(angle);
  }
  go(x: number, y: number, z: number) {
    const way = new Vector3(x, 0, z).applyQuaternion(this.camera.quaternion);
    way.y += y;
    this.camera.position.addScaledVector(way, this.pace);
  }
  step(seconds: number) {
    const sum = [0, 0, 0];
    for (const key of this.keys) ways[key].forEach((x, i) => (sum[i] += x));
    const by = seconds * (this.fast ? 3 : 1);
    this.go(sum[0] * by, sum[1] * by, sum[2] * by);
  }
}

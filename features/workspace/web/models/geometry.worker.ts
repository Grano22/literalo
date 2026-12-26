import { edges, looseParts, type Triangles } from "./geometry";

export type Job = { id: number; mesh: Triangles } & (
  { task: "edges"; angle: number } | { task: "parts"; most: number }
);
addEventListener("message", ({ data }: MessageEvent<Job>) => {
  const { id, mesh } = data;
  if (data.task === "edges") {
    const found = edges(mesh, data.angle);
    postMessage({ id, found }, { transfer: [found.buffer] });
  } else {
    const found = looseParts(mesh, data.most);
    postMessage({ id, found }, { transfer: [found.of.buffer] });
  }
});

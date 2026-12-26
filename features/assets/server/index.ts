import { z } from "zod";
import { leakyBuckets, pool, Busy } from "../../../packages/shared/resilience";
import { fetchFile, Refused } from "./fetch-file";

const input = z.object({ url: z.string().trim().min(1).max(2000) });
/** Fetches files from the web, because the browser may not reach other sites. */
export function assets(fetching = fetchFile) {
  const perUser = leakyBuckets(20, 0.5);
  const downloads = pool(4, 16, 10_000);
  return async (request: Request, user: string) => {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    if (Number(request.headers.get("content-length") ?? Infinity) > 4096)
      return new Response(null, { status: 413 });
    const body = input.safeParse(await request.json().catch(() => null));
    if (!body.success)
      return Response.json({ problem: "address" }, { status: 422 });
    const wait = perUser(user);
    if (wait)
      return new Response(null, {
        status: 429,
        headers: { "Retry-After": String(wait) },
      });
    try {
      const { name, bytes } = await downloads.run(() =>
        fetching(body.data.url),
      );
      return new Response(Buffer.from(bytes), {
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": "attachment",
          "X-File-Name": encodeURIComponent(name),
        },
      });
    } catch (error) {
      if (error instanceof Busy) return new Response(null, { status: 503 });
      const problem = error instanceof Refused ? error.problem : "failed";
      return Response.json({ problem }, { status: 422 });
    }
  };
}

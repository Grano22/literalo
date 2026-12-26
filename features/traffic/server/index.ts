import { writeFileSync } from "node:fs";
import { totalmem } from "node:os";
import { Busy, leakyBuckets, pool } from "../../../packages/shared/resilience";

const MB = 1024 * 1024;
export const maxBody = 10 * MB;
const refuse = (status: 429 | 503, seconds: number) =>
  new Response(null, {
    status,
    headers: { "Retry-After": String(Math.max(1, seconds)) },
  });

/** Asks the system to end other processes first. Usually needs privileges. */
export function preferSurvival() {
  try {
    writeFileSync("/proc/self/oom_score_adj", "-500");
  } catch {}
}

export function traffic(onExhausted: () => void) {
  const configured = Number(process.env.LITERALO_MEMORY_MB);
  const limit =
    configured > 0
      ? configured * MB
      : Math.min(4096 * MB, (process.constrainedMemory() || totalmem()) * 0.8);
  const comfortable = limit * 0.75;
  let overloaded = false;
  let behind = false;
  let last = performance.now();
  let collected = 0;
  let criticalSince = 0;
  setInterval(() => {
    const now = performance.now();
    const lag = now - last - 250;
    last = now;
    let used = process.memoryUsage.rss();
    if (used > comfortable && now - collected > 1000) {
      Bun.gc(true);
      Bun.shrink();
      collected = now;
      used = process.memoryUsage.rss();
    }
    // Leaves a gap between both levels, so the state does not flap.
    const next = used > (overloaded ? comfortable * 0.9 : comfortable);
    if (next !== overloaded)
      console.warn(
        next
          ? "Memory is low. Refusing requests until it recovers."
          : "Memory recovered. Accepting requests.",
      );
    overloaded = next;
    behind = lag > 1000;
    if (used <= limit) criticalSince = 0;
    else if (!criticalSince) criticalSince = now;
    else if (now - criticalSince > 5000) onExhausted();
  }, 250).unref();

  const everyone = pool(64, 256);
  let bodies = 0;
  /** Bounds the work and request bodies of all clients together. */
  async function admit(req: Request, work: () => Response | Promise<Response>) {
    if (overloaded || behind) return refuse(503, 2);
    const declared = req.headers.get("content-length");
    const size =
      declared === null
        ? req.headers.has("transfer-encoding")
          ? maxBody
          : 0
        : Number(declared);
    if (size > maxBody) return new Response(null, { status: 413 });
    if (bodies + size > Math.min(64 * MB, limit / 4)) return refuse(503, 1);
    bodies += size;
    try {
      return await everyone.run(work);
    } catch (error) {
      if (error instanceof Busy) return refuse(503, error.retryAfter);
      throw error;
    } finally {
      bodies -= size;
    }
  }

  const known = leakyBuckets(120, 30);
  const anonymous = leakyBuckets(120, 30);
  const active = new Map<string, ReturnType<typeof pool>>();
  /** Keeps one client from taking the capacity of the others. */
  async function perClient(
    client: string | undefined,
    work: () => Response | Promise<Response>,
  ) {
    const wait = client ? known(client) : anonymous("");
    if (wait) return refuse(429, wait);
    const key = client ?? "";
    const own = active.get(key) ?? pool(8, 32);
    active.set(key, own);
    try {
      return await own.run(work);
    } catch (error) {
      if (error instanceof Busy) return refuse(429, error.retryAfter);
      throw error;
    } finally {
      if (own.idle()) active.delete(key);
    }
  }

  const streams = new Map<string, number>();
  let open = 0;
  /** Event streams stay open, so they are counted instead of pooled. */
  function stream(client: string) {
    const count = streams.get(client) ?? 0;
    if (count >= 16 || open >= 512) return;
    streams.set(client, count + 1);
    open++;
    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      open--;
      const left = streams.get(client)! - 1;
      if (left) streams.set(client, left);
      else streams.delete(client);
    };
  }
  return { admit, perClient, stream, refuse };
}

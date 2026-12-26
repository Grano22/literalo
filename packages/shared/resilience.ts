/** The work was refused because a limit is reached. Retrying later is safe. */
export class Busy extends Error {
  constructor(readonly retryAfter = 1) {
    super("Busy");
  }
}
/** An external service failed repeatedly and is not being called right now. */
export class Unavailable extends Error {}

/** Leaky buckets by key. Returns 0 when admitted, else seconds to wait. */
export function leakyBuckets(
  capacity: number,
  perSecond: number,
  now = () => performance.now(),
) {
  const buckets = new Map<string, { level: number; at: number }>();
  const left = (bucket: { level: number; at: number }, time: number) =>
    Math.max(0, bucket.level - ((time - bucket.at) / 1000) * perSecond);
  return (key: string) => {
    const time = now();
    const bucket = buckets.get(key);
    const level = bucket ? left(bucket, time) : 0;
    if (level + 1 > capacity)
      return Math.ceil((level + 1 - capacity) / perSecond);
    // The longest unused buckets come first, so empty ones are dropped cheaply.
    buckets.delete(key);
    buckets.set(key, { level: level + 1, at: time });
    for (const [old, value] of buckets) {
      if (buckets.size <= 10_000 && left(value, time) > 0) break;
      buckets.delete(old);
    }
    return 0;
  };
}

/** Runs a bounded number of jobs and keeps a bounded number waiting. */
export function pool(size: number, waiting: number, patience = 2000) {
  let running = 0;
  const queue: (() => void)[] = [];
  async function enter() {
    if (running < size) {
      running++;
      return;
    }
    if (queue.length >= waiting) throw new Busy();
    await new Promise<void>((resolve, reject) => {
      const turn = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        queue.splice(queue.indexOf(turn), 1);
        reject(new Busy());
      }, patience);
      queue.push(turn);
    });
  }
  return {
    idle: () => running === 0,
    async run<T>(work: () => T | Promise<T>) {
      await enter();
      try {
        return await work();
      } finally {
        // A waiting job takes over the place directly.
        const next = queue.shift();
        if (next) next();
        else running--;
      }
    },
  };
}

/** Stops calling a failing service and probes it with increasing delays. */
export function breaker({
  failures = 3,
  cooldown = 2000,
  longest = 10_000,
  timeout = 30_000,
  onTimeout = () => {},
  now = () => performance.now(),
} = {}) {
  let failed = 0;
  let until = 0;
  let probing = false;
  return async function run<T>(work: () => Promise<T>): Promise<T> {
    const probe = failed >= failures;
    if (probe && (probing || now() < until))
      throw new Unavailable("Circuit open");
    if (probe) probing = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        work(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            onTimeout();
            reject(new Unavailable("Timed out"));
          }, timeout);
        }),
      ]);
      failed = 0;
      return result;
    } catch (error) {
      failed++;
      const delay = Math.min(longest, cooldown * 2 ** (failed - failures));
      if (failed >= failures)
        until = now() + delay * (0.75 + Math.random() / 4);
      throw error;
    } finally {
      clearTimeout(timer);
      if (probe) probing = false;
    }
  };
}

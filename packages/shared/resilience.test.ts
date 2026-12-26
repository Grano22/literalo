import { expect, test } from "bun:test";
import { breaker, Busy, leakyBuckets, pool, Unavailable } from "./resilience";

test("a leaky bucket admits a burst, refuses and drains per key", () => {
  let time = 0;
  const take = leakyBuckets(3, 1, () => time);
  expect([take("a"), take("a"), take("a")]).toEqual([0, 0, 0]);
  expect(take("a")).toBe(1);
  expect(take("b")).toBe(0);
  time = 1000;
  expect(take("a")).toBe(0);
  expect(take("a")).toBe(1);
});

test("a pool bounds running and waiting work", async () => {
  const work = pool(2, 1, 50);
  let running = 0;
  let peak = 0;
  const job = () =>
    work.run(async () => {
      peak = Math.max(peak, ++running);
      await Bun.sleep(10);
      running--;
    });
  const results = await Promise.allSettled([job(), job(), job(), job()]);
  expect(results.map((x) => x.status)).toEqual([
    "fulfilled",
    "fulfilled",
    "fulfilled",
    "rejected",
  ]);
  expect(peak).toBe(2);
  expect(work.idle()).toBe(true);
  const slow = pool(1, 1, 5);
  const first = slow.run(() => Bun.sleep(30));
  expect(slow.run(async () => {})).rejects.toBeInstanceOf(Busy);
  await first;
  expect(slow.idle()).toBe(true);
});

test("a breaker opens, probes once, backs off and closes", async () => {
  let time = 0;
  let calls = 0;
  let down = true;
  const run = breaker({ failures: 2, cooldown: 100, now: () => time });
  const call = () =>
    run(async () => {
      calls++;
      if (down) throw Error("down");
      return "ok";
    }).catch((error) => error);
  await call();
  await call();
  expect(await call()).toBeInstanceOf(Unavailable);
  expect(calls).toBe(2);
  time = 100;
  const [probe, other] = await Promise.all([call(), call()]);
  expect(probe.message).toBe("down");
  expect(other).toBeInstanceOf(Unavailable);
  time = 200;
  expect(await call()).toBeInstanceOf(Unavailable);
  down = false;
  time = 300;
  expect(await call()).toBe("ok");
  expect(await call()).toBe("ok");
});

test("a breaker gives up on hanging work", async () => {
  let reset = 0;
  const run = breaker({ timeout: 5, onTimeout: () => reset++ });
  expect(run(() => new Promise(() => {}))).rejects.toBeInstanceOf(Unavailable);
  await Bun.sleep(20);
  expect(reset).toBe(1);
});

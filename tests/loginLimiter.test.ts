import { describe, expect, it } from "vitest";
import { clientKey, createLoginLimiter, type LimiterConfig } from "../lib/loginLimiter";

const SEC = 1000;
const MIN = 60 * SEC;

function setup(config: Partial<LimiterConfig> = {}) {
  let t = 1_000_000;
  const limiter = createLoginLimiter(
    {
      freeAttempts: 5,
      baseLockMs: 30 * SEC,
      maxLockMs: 60 * MIN,
      globalMaxFailures: 1000,
      ...config,
    },
    () => t,
  );
  return {
    limiter,
    advance: (ms: number) => (t += ms),
    /** n counted (failed) attempts; returns how many were allowed. */
    fail: (key: string, n = 1) => {
      let allowed = 0;
      for (let i = 0; i < n; i++) if (limiter.attempt(key).allowed) allowed++;
      return allowed;
    },
  };
}

describe("createLoginLimiter: per client", () => {
  it("allows the first five failures, then locks for 30 s", () => {
    const { limiter, fail, advance } = setup();
    expect(fail("a", 5)).toBe(5);
    const locked = limiter.attempt("a");
    expect(locked).toEqual({ allowed: false, retryAfterMs: 30 * SEC, scope: "client" });
    advance(30 * SEC - 1);
    expect(limiter.check("a").allowed).toBe(false);
    advance(1);
    expect(limiter.check("a").allowed).toBe(true);
  });

  it("does not count attempts refused while locked", () => {
    const { limiter, fail, advance } = setup();
    fail("a", 5);
    expect(fail("a", 10)).toBe(0);
    advance(30 * SEC);
    // 6th counted failure → 60 s, not a longer lock from the refused ones.
    fail("a");
    expect(limiter.check("a")).toMatchObject({ allowed: false, retryAfterMs: 60 * SEC });
  });

  it("doubles the lock per failure up to the cap", () => {
    const { limiter, fail, advance } = setup();
    fail("a", 5);
    const locks: number[] = [];
    for (let i = 0; i < 10; i++) {
      const d = limiter.check("a");
      if (d.allowed) throw new Error("expected a lock");
      locks.push(d.retryAfterMs / SEC);
      advance(d.retryAfterMs);
      fail("a");
    }
    expect(locks).toEqual([30, 60, 120, 240, 480, 960, 1920, 3600, 3600, 3600]);
  });

  it("keeps clients apart", () => {
    const { limiter, fail } = setup();
    fail("a", 5);
    expect(limiter.check("a").allowed).toBe(false);
    expect(limiter.check("b").allowed).toBe(true);
  });

  it("forgets a client on success", () => {
    const { limiter, fail } = setup();
    fail("a", 4);
    limiter.attempt("a");
    limiter.succeeded("a");
    expect(fail("a", 5)).toBe(5);
  });

  it("forgets a client after a day without failures", () => {
    const { fail, advance } = setup();
    fail("a", 5);
    advance(24 * 60 * MIN + 1);
    expect(fail("a", 5)).toBe(5);
  });

  it("drops the least recently failed client beyond maxClients", () => {
    const { limiter, fail } = setup({ maxClients: 2 });
    fail("a", 5);
    fail("b", 5);
    fail("c", 5);
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("b").allowed).toBe(false);
    expect(limiter.check("c").allowed).toBe(false);
  });
});

describe("createLoginLimiter: global cap", () => {
  it("locks everyone once the window is full, until the oldest failure ages out", () => {
    const { limiter, fail, advance } = setup({ globalMaxFailures: 20, globalWindowMs: 15 * MIN });
    // 20 clients with one failure each: no client lock, but the global cap is hit.
    for (let i = 0; i < 19; i++) {
      fail(`ip-${i}`);
      advance(SEC);
    }
    fail("ip-19");
    expect(limiter.check("fresh")).toEqual({
      allowed: false,
      retryAfterMs: 15 * MIN - 19 * SEC,
      scope: "global",
    });
    advance(15 * MIN - 19 * SEC);
    expect(limiter.check("fresh").allowed).toBe(true);
  });

  it("does not count successful attempts", () => {
    const { limiter } = setup({ globalMaxFailures: 3 });
    for (let i = 0; i < 10; i++) {
      expect(limiter.attempt("admin").allowed).toBe(true);
      limiter.succeeded("admin");
    }
  });
});

describe("clientKey", () => {
  it("uses the last X-Forwarded-For entry", () => {
    expect(clientKey(new Headers({ "x-forwarded-for": "6.6.6.6, 192.168.1.20" }))).toBe(
      "192.168.1.20",
    );
    expect(clientKey(new Headers({ "x-forwarded-for": "::ffff:10.0.0.5" }))).toBe(
      "::ffff:10.0.0.5",
    );
  });

  it("falls back to X-Real-IP, then a shared bucket", () => {
    expect(clientKey(new Headers({ "x-real-ip": "10.0.0.7" }))).toBe("10.0.0.7");
    expect(clientKey(new Headers())).toBe("unknown");
  });
});

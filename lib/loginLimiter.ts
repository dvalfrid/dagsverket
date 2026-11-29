/**
 * In-memory limiter for admin PIN attempts. A 4-digit PIN is 10 000 guesses,
 * so without a limit any device on the LAN gets through in minutes.
 *
 * - Per client: the first `freeAttempts` failures are free; from then on each
 *   failure locks that client for `baseLockMs`, doubling per failure up to
 *   `maxLockMs`. A success, or `forgetAfterMs` without failures, resets it.
 * - Globally: at most `globalMaxFailures` failures per `globalWindowMs`, across
 *   all clients. The client key comes from a header any client can set, so this
 *   cap is what actually bounds a brute force; the price is that it locks out
 *   the real admin too while it lasts.
 *
 * Every attempt is counted when it starts (before bcrypt runs) and forgiven on
 * success, so parallel requests cannot slip past the limit. Single process
 * only, which is all the NAS deployment runs. No Next imports: unit-tested.
 */

export interface LimiterConfig {
  freeAttempts: number;
  baseLockMs: number;
  maxLockMs: number;
  forgetAfterMs: number;
  globalMaxFailures: number;
  globalWindowMs: number;
  /** Clients remembered at once; the oldest is dropped beyond this. */
  maxClients: number;
}

export const DEFAULT_LIMITER_CONFIG: LimiterConfig = {
  freeAttempts: 5,
  baseLockMs: 30_000,
  maxLockMs: 60 * 60_000,
  forgetAfterMs: 24 * 60 * 60_000,
  globalMaxFailures: 20,
  globalWindowMs: 15 * 60_000,
  maxClients: 1000,
};

export type LimitDecision =
  { allowed: true } | { allowed: false; retryAfterMs: number; scope: "client" | "global" };

interface ClientState {
  failures: number;
  lockedUntil: number;
  lastFailure: number;
}

export interface LoginLimiter {
  /** Whether `key` may try now, without counting anything. */
  check(key: string): LimitDecision;
  /** Check, and if allowed count the attempt as a failure until {@link succeeded}. */
  attempt(key: string): LimitDecision;
  /** The attempt by `key` was right: forget its failures and the attempt. */
  succeeded(key: string): void;
}

export function createLoginLimiter(
  config: Partial<LimiterConfig> = {},
  now: () => number = Date.now,
): LoginLimiter {
  const cfg = { ...DEFAULT_LIMITER_CONFIG, ...config };
  const clients = new Map<string, ClientState>();
  /** Timestamps of recent failures, oldest first, at most globalMaxFailures. */
  let global: number[] = [];

  function current(key: string, t: number): ClientState | undefined {
    const state = clients.get(key);
    if (state && t - state.lastFailure > cfg.forgetAfterMs) {
      clients.delete(key);
      return undefined;
    }
    return state;
  }

  function check(key: string): LimitDecision {
    const t = now();
    global = global.filter((at) => t - at < cfg.globalWindowMs);
    if (global.length >= cfg.globalMaxFailures) {
      return { allowed: false, retryAfterMs: global[0] + cfg.globalWindowMs - t, scope: "global" };
    }
    const state = current(key, t);
    if (state && state.lockedUntil > t) {
      return { allowed: false, retryAfterMs: state.lockedUntil - t, scope: "client" };
    }
    return { allowed: true };
  }

  function attempt(key: string): LimitDecision {
    const decision = check(key);
    if (!decision.allowed) return decision;

    const t = now();
    global.push(t);
    if (global.length > cfg.globalMaxFailures) global.shift();

    const state = current(key, t) ?? { failures: 0, lockedUntil: 0, lastFailure: t };
    state.failures += 1;
    state.lastFailure = t;
    const over = state.failures - cfg.freeAttempts;
    if (over >= 0) {
      state.lockedUntil = t + Math.min(cfg.maxLockMs, cfg.baseLockMs * 2 ** over);
    }
    clients.delete(key); // re-insert so Map order is least recently failed first
    clients.set(key, state);
    if (clients.size > cfg.maxClients) {
      const oldest = clients.keys().next().value;
      if (oldest !== undefined) clients.delete(oldest);
    }
    return decision;
  }

  function succeeded(key: string): void {
    clients.delete(key);
    global.pop();
  }

  return { check, attempt, succeeded };
}

/**
 * The client a request comes from: the last `X-Forwarded-For` entry. Next's
 * server sets the header to the socket address when the client sent none, and
 * a reverse proxy appends the address it saw, so the last entry is the most
 * trustworthy one. A client talking to Next directly can still forge it; the
 * global cap covers that.
 */
export function clientKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const last = forwarded?.split(",").pop()?.trim();
  return last || headers.get("x-real-ip")?.trim() || "unknown";
}

const globalForLimiter = globalThis as unknown as { dvAdminLimiter?: LoginLimiter };

/** The process-wide limiter for `POST /api/admin/session`. */
export const adminLoginLimiter =
  globalForLimiter.dvAdminLimiter ?? (globalForLimiter.dvAdminLimiter = createLoginLimiter());

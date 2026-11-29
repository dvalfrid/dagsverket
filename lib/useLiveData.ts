"use client";

import { useEffect } from "react";
import useSWR, { mutate, type SWRConfiguration } from "swr";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** The rest of the JSON error body, e.g. `retryAfter` on a 429. */
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

async function jsonFetcher<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.error ?? res.statusText, res.status);
  }
  return res.json();
}

/** Window event fired after every mutating apiFetch, so a page can show "Saved" or the error. */
export const SAVE_EVENT = "dagsverket:save";
export interface SaveEventDetail {
  url: string;
  ok: boolean;
  message?: string;
}

function announce(detail: SaveEventDetail) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<SaveEventDetail>(SAVE_EVENT, { detail }));
  }
}

/** Fire a mutating request and return the parsed body (throws ApiError on failure). */
export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, ...rest } = init;
  const method = rest.method ?? (json ? "POST" : "GET");
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      method,
      headers: { "content-type": "application/json", accept: "application/json", ...rest.headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch (err) {
    if (method !== "GET") announce({ url, ok: false, message: (err as Error).message });
    throw err;
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const error = new ApiError(body.error ?? res.statusText, res.status, body);
    if (method !== "GET") announce({ url, ok: false, message: error.message });
    throw error;
  }
  if (method !== "GET") announce({ url, ok: true });
  return res.json().catch(() => ({}) as T);
}

const KEY_PREFIX: Record<string, string> = {
  people: "/api/people",
  chores: "/api/chores",
  calendar: "/api/calendar",
  shopping: "/api/shopping",
  meals: "/api/meals",
  profiles: "/api/profiles",
  devices: "/api/devices",
};

let sseStarted = false;

function startSse() {
  if (sseStarted || typeof window === "undefined") return;
  sseStarted = true;

  const connect = () => {
    const es = new EventSource("/api/stream");
    es.addEventListener("invalidate", (event) => {
      try {
        const { keys } = JSON.parse((event as MessageEvent).data) as { keys: string[] };
        const prefixes = keys.map((k) => KEY_PREFIX[k]).filter(Boolean);
        if (prefixes.length) {
          mutate(
            (swrKey) => typeof swrKey === "string" && prefixes.some((p) => swrKey.startsWith(p)),
            undefined,
            { revalidate: true },
          );
        }
      } catch {
        /* ignore malformed event */
      }
    });
    es.onerror = () => {
      es.close();
      setTimeout(connect, 3000);
    };
  };

  connect();
}

/**
 * SWR bound to the SSE invalidation stream. Polls as a fallback so a wall
 * display recovers even if the stream drops.
 */
export function useLiveData<T>(key: string | null, config?: SWRConfiguration<T>) {
  useEffect(startSse, []);
  return useSWR<T>(key, jsonFetcher, {
    revalidateOnFocus: true,
    refreshInterval: 60_000,
    keepPreviousData: true,
    ...config,
  });
}

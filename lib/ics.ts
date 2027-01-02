import ical, { type CalendarComponent, type CalendarResponse, type VEvent } from "node-ical";
import { z } from "zod";

export interface ParsedEvent {
  externalId: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location: string | null;
  notes: string | null;
}

const DAY_MS = 86_400_000;

function isVEvent(c: CalendarComponent | undefined): c is VEvent {
  return c?.type === "VEVENT";
}

type Dateish = string | number | Date;

function asText(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === "string") return v || null;
  if (typeof v === "object" && "val" in (v as Record<string, unknown>)) {
    const val = (v as { val: unknown }).val;
    return val ? String(val) : null;
  }
  return String(v) || null;
}

/* ------------------------------------------------------------------ */
/* Fetching                                                            */
/* ------------------------------------------------------------------ */

/** Abort a feed request that has not finished (headers and body) in this time. */
export const FETCH_TIMEOUT_MS = 15_000;
/** Largest feed body we read; a family calendar is far below this. */
export const MAX_FEED_BYTES = 5 * 1024 * 1024;

/**
 * A feed fetch failure. The message is shown in the admin console
 * (`CalendarFeed.lastError`) and may be logged, so it never contains the URL:
 * a share link grants read access to the calendar.
 */
export class IcsFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IcsFetchError";
  }
}

/**
 * Parse and check a feed URL: only `http:` and `https:` are fetched;
 * `webcal:` / `webcals:` (what calendar apps hand out) mean `https:`.
 * Throws {@link IcsFetchError} for anything else.
 */
export function normalizeFeedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/^webcals?:/i, "https:"));
  } catch {
    throw new IcsFetchError("invalid feed URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new IcsFetchError("unsupported URL scheme (use https, http or webcal)");
  }
  return url;
}

/** Zod schema for a feed URL in a request body; stores the normalized form. */
export const feedUrlSchema = z
  .string()
  .trim()
  .transform((raw, ctx) => {
    try {
      return normalizeFeedUrl(raw).href;
    } catch (err) {
      ctx.issues.push({ code: "custom", message: (err as Error).message, input: raw });
      return z.NEVER;
    }
  });

export interface FetchIcsOptions {
  timeoutMs?: number;
  maxBytes?: number;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
}

/**
 * Download a feed as text with a timeout and a body-size cap. Errors are
 * {@link IcsFetchError}s with URL-free messages.
 */
export async function fetchIcsText(url: string, opts: FetchIcsOptions = {}): Promise<string> {
  const { timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_FEED_BYTES, fetchImpl = fetch } = opts;
  const target = normalizeFeedUrl(url);

  try {
    const res = await fetchImpl(target, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
      headers: { accept: "text/calendar, text/plain;q=0.9, */*;q=0.1" },
    });
    if (!res.ok) throw new IcsFetchError(`feed responded with HTTP ${res.status}`);

    const tooLarge = () =>
      new IcsFetchError(`feed is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => {});
      throw tooLarge();
    }
    if (!res.body) return "";

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder("utf-8").decode(body);
  } catch (err) {
    if (err instanceof IcsFetchError) throw err;
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new IcsFetchError(`feed did not respond within ${Math.round(timeoutMs / 1000)} s`);
    }
    // undici puts the host in `cause.message`; keep only the error code.
    const code = (err as { cause?: { code?: unknown } })?.cause?.code;
    throw new IcsFetchError(
      typeof code === "string" ? `could not reach feed (${code})` : "could not reach feed",
    );
  }
}

/**
 * Fetch an ICS feed and return concrete event instances overlapping
 * [windowStart, windowEnd]. Recurring events are expanded; RECURRENCE-ID
 * overrides and EXDATEs are respected. Good enough for a family calendar;
 * not a full RFC 5545 implementation.
 */
export async function fetchIcsEvents(
  url: string,
  windowStart: Date,
  windowEnd: Date,
  opts?: FetchIcsOptions,
): Promise<ParsedEvent[]> {
  return parseIcsEvents(await fetchIcsText(url, opts), windowStart, windowEnd);
}

/** Same as {@link fetchIcsEvents} but from raw ICS text (used in tests). */
export function parseIcsEvents(text: string, windowStart: Date, windowEnd: Date): ParsedEvent[] {
  return expandCalendar(ical.sync.parseICS(text), windowStart, windowEnd);
}

function expandCalendar(data: CalendarResponse, windowStart: Date, windowEnd: Date): ParsedEvent[] {
  const out: ParsedEvent[] = [];

  for (const component of Object.values(data)) {
    if (!isVEvent(component) || !component.start) continue;
    const ev = component;

    const uid = String(ev.uid ?? "");
    const allDay = ev.datetype === "date";
    const baseStart = new Date(ev.start);
    const baseEnd = ev.end
      ? new Date(ev.end)
      : new Date(baseStart.getTime() + (allDay ? DAY_MS : 3_600_000));
    const durationMs = Math.max(0, baseEnd.getTime() - baseStart.getTime());

    const push = (
      start: Date,
      end: Date,
      suffix?: string,
      instance: Omit<VEvent, "recurrences"> = ev,
    ) => {
      if (end.getTime() < windowStart.getTime() || start.getTime() > windowEnd.getTime()) return;
      out.push({
        externalId: suffix ? `${uid}#${suffix}` : uid,
        title: asText(instance.summary ?? ev.summary) ?? "(utan titel)",
        start,
        end,
        allDay,
        location: asText(instance.location ?? ev.location),
        notes: asText(instance.description ?? ev.description),
      });
    };

    if (!ev.rrule) {
      push(baseStart, baseEnd);
      continue;
    }

    const exdates = new Set(
      Object.values(ev.exdate ?? {}).map((d) => new Date(d).toISOString().slice(0, 10)),
    );
    for (const occ of ev.rrule.between(
      new Date(windowStart.getTime() - durationMs),
      windowEnd,
      true,
    )) {
      const instant = occ.toISOString();
      const dayKey = instant.slice(0, 10);
      if (exdates.has(dayKey)) continue;

      // node-ical keys DATE overrides by local YYYY-MM-DD and DATE-TIME by exact instant.
      const override = ev.recurrences?.[allDay ? occ.toLocaleDateString("en-CA") : instant];
      if (override?.status === "CANCELLED") continue;
      if (override) {
        const os = new Date(override.start as Dateish);
        const oe = override.end
          ? new Date(override.end as Dateish)
          : new Date(os.getTime() + durationMs);
        push(os, oe, dayKey, override);
      } else {
        push(occ, new Date(occ.getTime() + durationMs), dayKey);
      }
    }
  }

  return out;
}

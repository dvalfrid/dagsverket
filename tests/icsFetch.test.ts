import { describe, expect, it } from "vitest";
import { feedUrlSchema, fetchIcsText, IcsFetchError, normalizeFeedUrl } from "../lib/ics";

const SECRET_URL = "https://calendar.example.com/share/s3cr3t-token/basic.ics";

function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(c);
      controller.close();
    },
  });
}

function fakeFetch(res: Response | ((init?: RequestInit) => Promise<Response>)): typeof fetch {
  return ((_url: unknown, init?: RequestInit) =>
    typeof res === "function" ? res(init) : Promise.resolve(res)) as typeof fetch;
}

async function failure(p: Promise<unknown>): Promise<IcsFetchError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(IcsFetchError);
  expect((err as Error).message).not.toContain("s3cr3t");
  expect((err as Error).message).not.toContain("example.com");
  return err as IcsFetchError;
}

describe("normalizeFeedUrl", () => {
  it("keeps https and http", () => {
    expect(normalizeFeedUrl(SECRET_URL).href).toBe(SECRET_URL);
    expect(normalizeFeedUrl("http://nas.local/cal.ics").protocol).toBe("http:");
  });

  it("maps webcal and webcals to https", () => {
    expect(normalizeFeedUrl("webcal://calendar.example.com/a.ics").href).toBe(
      "https://calendar.example.com/a.ics",
    );
    expect(normalizeFeedUrl("WEBCALS://calendar.example.com/a.ics").protocol).toBe("https:");
  });

  it("rejects other schemes and garbage", () => {
    for (const bad of ["file:///etc/passwd", "ftp://x/a.ics", "data:text/calendar,x", "nope"]) {
      expect(() => normalizeFeedUrl(bad)).toThrow(IcsFetchError);
    }
  });
});

describe("feedUrlSchema", () => {
  it("stores webcal links as https", () => {
    expect(feedUrlSchema.parse(" webcal://calendar.example.com/a.ics ")).toBe(
      "https://calendar.example.com/a.ics",
    );
  });

  it("fails validation for a file: URL", () => {
    expect(feedUrlSchema.safeParse("file:///etc/passwd").success).toBe(false);
  });
});

describe("fetchIcsText", () => {
  const enc = new TextEncoder();

  it("returns the body of a small feed", async () => {
    const text = await fetchIcsText(SECRET_URL, {
      fetchImpl: fakeFetch(new Response("BEGIN:VCALENDAR\r\nEND:VCALENDAR")),
    });
    expect(text).toContain("BEGIN:VCALENDAR");
  });

  it("refuses a file: URL without fetching", async () => {
    let called = false;
    await failure(
      fetchIcsText("file:///etc/passwd", {
        fetchImpl: fakeFetch(async () => {
          called = true;
          return new Response("");
        }),
      }),
    );
    expect(called).toBe(false);
  });

  it("rejects a declared Content-Length above the cap", async () => {
    const res = new Response("x", { headers: { "content-length": "999999" } });
    const err = await failure(
      fetchIcsText(SECRET_URL, { maxBytes: 1000, fetchImpl: fakeFetch(res) }),
    );
    expect(err.message).toMatch(/larger than/);
  });

  it("stops reading a streamed body once it passes the cap", async () => {
    const chunk = enc.encode("x".repeat(400));
    const res = new Response(streamOf([chunk, chunk, chunk]));
    const err = await failure(
      fetchIcsText(SECRET_URL, { maxBytes: 1000, fetchImpl: fakeFetch(res) }),
    );
    expect(err.message).toMatch(/larger than/);
  });

  it("reports an HTTP error status", async () => {
    const err = await failure(
      fetchIcsText(SECRET_URL, { fetchImpl: fakeFetch(new Response("", { status: 404 })) }),
    );
    expect(err.message).toBe("feed responded with HTTP 404");
  });

  it("times out a feed that never answers", async () => {
    const hang = fakeFetch(
      (init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const err = await failure(fetchIcsText(SECRET_URL, { timeoutMs: 20, fetchImpl: hang }));
    expect(err.message).toMatch(/did not respond/);
  });

  it("keeps only the error code of a network failure", async () => {
    const down = fakeFetch(async () => {
      throw new TypeError("fetch failed", {
        cause: Object.assign(new Error(`getaddrinfo ENOTFOUND calendar.example.com`), {
          code: "ENOTFOUND",
        }),
      });
    });
    const err = await failure(fetchIcsText(SECRET_URL, { fetchImpl: down }));
    expect(err.message).toBe("could not reach feed (ENOTFOUND)");
  });
});

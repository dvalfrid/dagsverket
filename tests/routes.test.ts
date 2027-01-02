import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { startAdminSession } from "../lib/auth";
import { subscribe } from "../lib/bus";
import { db } from "../lib/db";
import { GET as events } from "../app/api/calendar/events/route";
import { POST as toggle } from "../app/api/chores/toggle/route";
import { GET as me } from "../app/api/device/me/route";
import { POST as pair } from "../app/api/devices/pair/route";
import { POST as prune } from "../app/api/devices/prune/route";
import { POST as meal } from "../app/api/meals/route";
import { POST as toShopping } from "../app/api/meals/[id]/to-shopping/route";
import { GET as shopping, POST as add } from "../app/api/shopping/route";
import { DELETE as remove, PATCH as edit } from "../app/api/shopping/[id]/route";
import { POST as clear } from "../app/api/shopping/clear-checked/route";

// Set the worker's database before any route can import the Prisma singleton.
await vi.hoisted(async () => {
  const { inject } = await import("vitest");
  const url = inject("routeDatabase");
  if (!url) throw new Error("Missing disposable route database");
  process.env.DATABASE_URL = url;
  process.env.AUTH_SECRET = crypto.randomUUID();
});

// Next supplies this per-request state in production. Keep the real cookie signing and verification.
const jar = new Map<string, { value: string }>();
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => jar.get(name),
    set: (name: string, value: string) => jar.set(name, { value }),
  }),
}));

function call(route: typeof me, path: string, method = "GET", body?: unknown, id?: string) {
  const request = new Request(`http://localhost/api/${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const params: Record<string, string> = id ? { id } : {};
  return route(request, { params: Promise.resolve(params) });
}

beforeEach(async () => {
  jar.clear();
  await db.$transaction([
    db.shoppingItem.deleteMany(),
    db.mealPlan.deleteMany(),
    db.device.deleteMany(),
    db.calendarEvent.deleteMany(),
    db.calendarFeed.deleteMany(),
    db.choreCompletion.deleteMany(),
  ]);
});

afterAll(() => db.$disconnect());

it("requires a signed admin session before pruning devices", async () => {
  await db.device.create({ data: {} });
  const request = () => call(prune, "devices/prune", "POST");
  expect((await request()).status).toBe(401);
  jar.set("dv_admin", { value: String(Date.now() + 60_000) });
  expect((await request()).status).toBe(401);
  expect(await db.device.count()).toBe(1);
  await startAdminSession();
  expect(await (await request()).json()).toEqual({ removed: 1 });
});

it("sets a completion once per chore and date and toggles it when done is omitted", async () => {
  const item = { choreId: "bins", date: "2026-06-03" };
  const mark = async (done?: boolean) =>
    (await call(toggle, "chores/toggle", "POST", { ...item, done })).json();
  expect(await mark(true)).toEqual({ ...item, done: true });
  expect(await mark(true)).toEqual({ ...item, done: true });
  expect(await db.choreCompletion.count({ where: item })).toBe(1);
  expect(await mark()).toEqual({ ...item, done: false });
  expect(await mark(false)).toEqual({ ...item, done: false });
  expect(await db.choreCompletion.count()).toBe(0);
  expect(await mark()).toEqual({ ...item, done: true });
});

it("updates the shopping list and publishes each change, including clear-checked", async () => {
  const changes: string[][] = [];
  const unsubscribe = subscribe(({ keys }) => changes.push(keys));
  try {
    const create = async (name: string) => {
      const response = await call(add, "shopping", "POST", { name });
      expect(response.status).toBe(201);
      return response.json();
    };
    const milk = await create("Milk");
    const bread = await create("Bread");
    const patch = await call(edit, `shopping/${milk.id}`, "PATCH", { checked: true }, milk.id);
    expect(await patch.json()).toMatchObject({ id: milk.id, checked: true });
    const cleared = await call(clear, "shopping/clear-checked", "POST");
    expect(await cleared.json()).toEqual({ removed: 1 });
    expect(await (await call(shopping, "shopping")).json()).toEqual([bread]);
    const deleted = await call(remove, `shopping/${bread.id}`, "DELETE", undefined, bread.id);
    expect(deleted.status).toBe(200);
    expect(await db.shoppingItem.count()).toBe(0);
    expect(changes).toEqual(Array(5).fill(["shopping"]));
  } finally {
    unsubscribe();
  }
});

it("returns only events overlapping the requested days and includes their feed ID", async () => {
  const feed = await db.calendarFeed.create({
    data: { name: "Family", url: "https://example.org/calendar.ics" },
  });
  const event = (title: string, start: string, end: string) => ({
    title,
    start: new Date(start),
    end: new Date(end),
    feedId: feed.id,
  });
  await db.calendarEvent.createMany({
    data: [
      event("Before", "2026-06-01", "2026-06-02"),
      event("Overnight", "2026-06-02", "2026-06-03T01:00Z"),
      event("Late", "2026-06-04T23:00Z", "2026-06-05"),
      event("After", "2026-06-05", "2026-06-06"),
    ],
  });
  const response = await call(events, "calendar/events?from=2026-06-03&to=2026-06-04");
  expect((await response.json()).events).toMatchObject([
    { title: "Overnight", feedId: feed.id },
    { title: "Late", feedId: feed.id },
  ]);
});

it("reuses a device cookie, pairs once and prunes only unpaired devices", async () => {
  const current = async () => (await call(me, "device/me")).json();
  const first = await current();
  expect(first.paired).toBe(false);
  expect(jar.has("dv_device")).toBe(true);
  expect(await current()).toEqual(first);
  expect(await db.device.count()).toBe(1);

  const data = { code: first.pairingCode, profileId: "family" };
  expect((await call(pair, "devices/pair", "POST", data)).status).toBe(401);
  await startAdminSession();
  const paired = await call(pair, "devices/pair", "POST", data);
  expect(await paired.json()).toMatchObject({ id: first.device.id, profileId: "family" });
  expect((await call(pair, "devices/pair", "POST", data)).status).toBe(404);
  await db.device.create({ data: {} });
  const pruned = await call(prune, "devices/prune", "POST");
  expect(await pruned.json()).toEqual({ removed: 1 });
  expect(await db.device.findMany()).toMatchObject([{ id: first.device.id, pairingCode: null }]);
  expect(await current()).toMatchObject({ paired: true, profile: { id: "family" } });
});

it("upserts by date and slot and turns nonempty ingredient lines into shopping items", async () => {
  const data = { date: "2026-06-03", title: "Pasta" };
  expect((await call(meal, "meals", "POST", data)).status).toBe(401);
  expect(await db.mealPlan.count()).toBe(0);
  await startAdminSession();
  const save = async (title: string, slot: string, notes?: string) => {
    const result = await call(meal, "meals", "POST", { date: "2026-06-03", slot, title, notes });
    expect(result.status).toBe(201);
    return result.json();
  };
  const first = await save("Pasta", "dinner");
  const updated = await save("Soup", "dinner", "500 g - carrots\n\n2 st · onions\n salt");
  expect(updated.id).toBe(first.id);
  expect((await save("Salad", "lunch")).id).not.toBe(first.id);
  expect(await db.mealPlan.count()).toBe(2);
  const response = await call(
    toShopping,
    `meals/${first.id}/to-shopping`,
    "POST",
    undefined,
    first.id,
  );
  expect(await response.json()).toEqual({ added: 3 });
  expect(await (await call(shopping, "shopping")).json()).toMatchObject([
    { name: "carrots", quantity: "500 g", category: "Soup" },
    { name: "onions", quantity: "2 st", category: "Soup" },
    { name: "salt", quantity: null, category: "Soup" },
  ]);
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  readDeviceId: vi.fn(),
  writeDeviceId: vi.fn(),
}));

vi.mock("../lib/db", () => ({
  db: { device: { findUnique: mocks.findUnique, update: mocks.update, create: mocks.create } },
}));
vi.mock("../lib/auth", () => ({
  readDeviceId: mocks.readDeviceId,
  writeDeviceId: mocks.writeDeviceId,
}));

import { ensureDevice } from "../lib/device";

const NOW = new Date("2026-12-23T12:00:00Z");

function knownDevice(lastSeenAt: Date | null) {
  mocks.readDeviceId.mockResolvedValue("dev1");
  mocks.findUnique.mockResolvedValue({ id: "dev1", userAgent: "iPad", lastSeenAt });
}

describe("ensureDevice cookie renewal", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renews the cookie when the device was last seen on an earlier day", async () => {
    knownDevice(new Date("2026-12-22T12:00:00Z"));
    await ensureDevice();
    expect(mocks.writeDeviceId).toHaveBeenCalledExactlyOnceWith("dev1");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("does not renew again the same day, but still records the visit", async () => {
    knownDevice(new Date("2026-12-23T11:59:00Z"));
    await ensureDevice();
    expect(mocks.writeDeviceId).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { lastSeenAt: NOW, userAgent: "iPad" } }),
    );
  });

  it("renews once a day for a screen that polls every minute", async () => {
    let lastSeenAt = NOW;
    mocks.readDeviceId.mockResolvedValue("dev1");
    mocks.findUnique.mockImplementation(async () => ({ id: "dev1", userAgent: null, lastSeenAt }));
    mocks.update.mockImplementation(async ({ data }: { data: { lastSeenAt: Date } }) => {
      lastSeenAt = data.lastSeenAt;
    });
    for (let minute = 1; minute <= 3 * 24 * 60; minute++) {
      vi.setSystemTime(NOW.getTime() + minute * 60_000);
      await ensureDevice();
    }
    expect(mocks.writeDeviceId).toHaveBeenCalledTimes(3);
  });

  it("renews when the device has never been seen", async () => {
    knownDevice(null);
    await ensureDevice();
    expect(mocks.writeDeviceId).toHaveBeenCalledExactlyOnceWith("dev1");
  });

  it("sets the cookie for a newly registered device", async () => {
    mocks.readDeviceId.mockResolvedValue(null);
    mocks.findUnique.mockResolvedValue(null);
    mocks.create.mockResolvedValue({ id: "new1" });
    await ensureDevice();
    expect(mocks.writeDeviceId).toHaveBeenCalledExactlyOnceWith("new1");
  });
});

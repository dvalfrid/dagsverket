import { describe, expect, it } from "vitest";
import { shiftedWeekStart } from "../lib/weekNav";

describe("shiftedWeekStart", () => {
  it("returns this week's Monday at offset 0", () => {
    expect(shiftedWeekStart("2026-11-29", 0)).toBe("2026-11-23");
  });

  it("steps whole weeks back and forward", () => {
    expect(shiftedWeekStart("2026-11-29", -1)).toBe("2026-11-16");
    expect(shiftedWeekStart("2026-11-25", 1)).toBe("2026-11-30");
  });

  it("crosses a year boundary", () => {
    expect(shiftedWeekStart("2026-12-30", 1)).toBe("2027-01-04");
  });
});

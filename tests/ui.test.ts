import { describe, expect, it } from "vitest";
import { inputClass } from "../components/ui";

const classes = (s: string) => s.split(/\s+/);

describe("inputClass", () => {
  it("is full width by default", () => {
    expect(classes(inputClass())).toContain("w-full");
    expect(classes(inputClass("flex-1"))).toContain("w-full");
    expect(classes(inputClass("min-w-40"))).toContain("w-full");
  });

  it("drops w-full when the caller sets a width", () => {
    const c = classes(inputClass("w-14 text-center"));
    expect(c).toContain("w-14");
    expect(c).not.toContain("w-full");
    expect(classes(inputClass("py-1 w-40"))).not.toContain("w-full");
  });
});

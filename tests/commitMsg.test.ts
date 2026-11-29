import { describe, expect, it } from "vitest";
import { isValidSubject } from "../scripts/check-commit-msg";

describe("isValidSubject", () => {
  it.each([
    "feat(calendar): add day view",
    "fix: stop minting a device per poll",
    "feat!: drop the v1 widget format",
    "build(deps): bump the npm group",
    "chore(main): release 0.2.0",
    'Revert "feat(calendar): add day view"',
    "Merge branch 'main' into feat/x",
  ])("accepts %s", (s) => {
    expect(isValidSubject(s)).toBe(true);
  });

  it.each([
    "Add day view",
    "feat(calendar): Add day view",
    "feat(calendar): add day view.",
    "feature(calendar): add day view",
    "feat(Calendar): add day view",
    "feat(calendar):add day view",
    "",
  ])("rejects %s", (s) => {
    expect(isValidSubject(s)).toBe(false);
  });
});

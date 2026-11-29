/**
 * Conventional Commits check, shared by the local `commit-msg` hook
 * (lefthook.yml) and CI (.github/workflows/ci.yml). Release Please builds the
 * changelog and the version from commit subjects and silently drops any that
 * don't match, so a bad subject is caught here rather than at release time.
 *
 *   npx tsx scripts/check-commit-msg.ts <file>          # commit-msg hook
 *   npx tsx scripts/check-commit-msg.ts --subject "…"   # one subject (CI)
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const COMMIT_TYPES = [
  "feat",
  "fix",
  "perf",
  "docs",
  "refactor",
  "test",
  "build",
  "ci",
  "chore",
  "style",
] as const;

const PATTERN = new RegExp(
  String.raw`^(${COMMIT_TYPES.join("|")})(\([a-z0-9][a-z0-9-]*\))?!?: [^A-Z\s].*[^.\s]$`,
);

// Git's own merge/revert/fixup subjects. (Release Please's "chore(main): release
// x.y.z" already matches the pattern.)
const EXEMPT = /^(Merge |Revert "|fixup! |squash! |amend! )/;

/** Whether a commit subject (first line) is acceptable. */
export function isValidSubject(subject: string): boolean {
  const s = subject.trim();
  return EXEMPT.test(s) || PATTERN.test(s);
}

function fail(subject: string): never {
  console.error(`Commit subject is not a Conventional Commit:\n  ${subject}\n`);
  console.error("Expected: <type>(<scope>): <subject>   e.g. feat(calendar): add day view");
  console.error(`  type: ${COMMIT_TYPES.join(" ")}`);
  console.error("  subject: imperative, lower-case start, no trailing period");
  process.exit(1);
}

function main(argv: string[]) {
  const subject =
    argv[0] === "--subject"
      ? (argv[1] ?? "")
      : (readFileSync(argv[0], "utf8")
          .split(/\r?\n/)
          .find((line) => line.trim() && !line.startsWith("#")) ?? "");
  if (!isValidSubject(subject)) fail(subject);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}

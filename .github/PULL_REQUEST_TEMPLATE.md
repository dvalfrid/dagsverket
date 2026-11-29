## Summary

<!-- What does this change for the user, and why? -->

Closes #

## Verified in the running app

<!-- Which screens and edge cases did you check with `npm run dev`? Say what you did not check. -->

## Checklist

- [ ] Commit subjects (and this PR title) follow [Conventional Commits](https://www.conventionalcommits.org/) — `type(scope): subject`
- [ ] `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build` pass locally
- [ ] Logic in `lib/` has tests; a bug fix has a test that failed before the fix
- [ ] Schema change ships with its migration
- [ ] New strings are in both `messages/sv.json` and `messages/en.json`
- [ ] No guardrail weakened ([STANDARDS.md — Security guardrails](../STANDARDS.md#security-guardrails)); a new open (non-admin) endpoint is called out above
- [ ] No new dependency, or it is approved and listed in STANDARDS.md
- [ ] Docs updated if needed (`README.md`, `ROADMAP.md`, `CLAUDE.md`, `docs/architecture.md`)

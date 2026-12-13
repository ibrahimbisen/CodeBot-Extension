# Repository guidance

This repository has the CodeBot browser extension. It was split from
[ibrahimbisen/CodeBot](https://github.com/ibrahimbisen/CodeBot); the full rules are in that repository's
AGENTS.md. Use ASD-STE100 Simplified Technical English for all text you write.

- Do not change `packages/` here (or `apps/auth-api` where it is present). They are copies. Change them in the Mac
  app repository, then run `bun scripts/sync-shared-packages.ts <target> <path to this checkout>` there and commit
  the result here.
- Wire protocols are shared with the Mac app: keep the Team API support window of the Mac app repository.
- Check with `bun run typecheck` before you push.

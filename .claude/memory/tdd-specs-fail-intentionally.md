---
name: tdd-specs-fail-intentionally
description: "web/testing/tdd/ holds WIP specs written before implementation — failures there may be intentional, not regressions"
metadata: 
  volatility: normal
  lastVerified: 2026-12-16
  node_type: memory
  type: project
  originSessionId: cbb915fc-14e9-4764-93c1-fc8e361ec3e4
---

Work-in-progress TDD specs in `web/testing/tdd/` (sometimes as uncommitted local modifications) are written *ahead* of the implementation, so some intentionally fail. The 8 committed specs there run with the normal suite. A known gap with no test yet: BG-E-I-PROD-9 (`increaseProductQtyViaBuilding` does not update `requirements`), listed as broken in `docs/testing/building-groups-operations.md`.

**Why:** Prevents misdiagnosing pre-existing TDD failures as regressions caused by unrelated changes.

**How to apply:** Before blaming a test failure on your change, check `git status`/`git diff` for user-modified files under `web/testing/tdd/` — if the failing test is in a locally-modified WIP spec, report it as pre-existing rather than fixing or reverting it.

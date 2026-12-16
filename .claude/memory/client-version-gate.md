---
name: client-version-gate
description: "The API's version gate is an exact PROTOCOL_VERSION match, and why build-time constants travel as VITE_ vars rather than a Vite define"
metadata:
  node_type: memory
  type: project
  volatility: normal
  lastVerified: 2026-12-16
---

Since v0.7.0 (#674) the gate is `backend/src/common/guards/version-gate.guard.ts`: a request's
`X-Planner-Version` (or the older `X-App-Version`) must equal `PROTOCOL_VERSION` from
`common/src/types/protocol.ts` exactly, or the route answers 426. Routes opt out with
`@SkipVersionGate()` (health, version, metrics, telemetry, events, one legacy share route). The old
older-than design with `MIN_CLIENT_VERSION` and read-only `X-Planner-Client-Outdated` is gone; the
web client still carries dead handling for those (`web/src/utils/api.ts`).

Rules that still bind, because breaking them is silent:

- Bump `PROTOCOL_VERSION` only for a real wire change. Every bump 426s every open tab until it reloads.
- A refused write must never touch local state. The fix is a reload, and anything else loses work.
- A new request header goes into CORS `allowedHeaders` (`backend/src/config/cors.ts`). A miss only
  shows in a browser, as an opaque "Failed to fetch".

**Vite `define` does not reach Vitest.** A `define`d global is replaced only in the client
environment, so under Vitest every module touching it dies on a `ReferenceError` before a test runs,
and `environments.ssr.define` does not fix it. Build-time constants travel as `process.env.VITE_*`
set in `vite.config.mts` and read as `import.meta.env.VITE_*`.

`plannerVersion` in `web/src/config/config.ts` is a property of a plan, not a client version, and
must not be reused for this. See [[export-import-chain-invariants]].

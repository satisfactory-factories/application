---
name: awesome-sink-plan
description: "The July 2026 auto-sink + byproduct routing plan was not what shipped: #558 shipped sinks as counted buildings; byproduct routing and parser sinkPoints never started"
metadata:
  node_type: memory
  type: project
  volatility: durable
  lastVerified: 2026-12-16
---

`.claude/plans/awesome-sink-and-byproduct-routing.md` (approved 2026-07-21) proposed a plan-level
`autoSink` and a `byProductRouting` divert mode. Neither was built. What shipped instead was #558
(2026-08-25): per-item AWESOME Sink and Dimensional Depot building counts in `disposal.ts`, the
sink-as-building model that plan had set aside, with follow-ups #605 and #801.

Still unbuilt from that plan: byproduct routing (phase 3) and a parser `sinkPoints` field (phase 4).
Sinkability is still the hand-kept list in `sinkable.ts`.

**How to apply:** read the plan doc for byproduct routing ideas, but check `disposal.ts` first,
because its sink model is the one in the code. One branch per phase still applies
([[feedback-scope-plans-per-session]]).

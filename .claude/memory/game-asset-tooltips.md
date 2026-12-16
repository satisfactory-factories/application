---
name: game-asset-tooltips
description: Why game images had no tooltips for so long — VImg eats a `title`, and a three-root component drops it silently
metadata:
  volatility: durable
  lastVerified: 2026-12-16
  node_type: memory
  type: project
---

Every game image in the planner went without a hover tooltip until 2026-08-09, and the reason it
stayed unnoticed is that both halves fail silently.

`GameAssetContent` renders a `v-img` plus two `v-icon` fallbacks (FICSMAS, unknown) as **three root
nodes**. Vue only passes fallthrough attributes to a single-root component, so a `title` set on
`<game-asset>` was dropped with no warning in production. Putting the `title` directly on the
`v-img` does not work either: Vuetify renders its own root and forwards attributes to the inner
`<img>`, which does not exist until the image has loaded. The fix is a single wrapping `<span>`, sized entirely by the image and `display: inline-flex; vertical-align:
middle` so it neither adds a line box nor baseline-aligns (baseline alignment drops icons a few
pixels inside chips).

Since a58be8c1 the span carries `data-hover-tooltip` (plus `data-hover-link` / `-note`) rather than
a `title`, and one delegated `<hover-tooltip />` in `layouts/default.vue` renders them all. The
single-root wrapper is still what makes the attribute land.

**How to apply:** when an attribute set on a component appears to vanish, count the roots in its
template before anything else. Same class of bug as the vuedraggable `data-draggable` trap in
[[factory-groups-invariant]] — one is a lost `title`, the other is drag silently doing nothing.

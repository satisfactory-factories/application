---
name: perf-devtools-sync-watcher
description: "Why big-plan edits used to hang: devtools' deep+sync watcher and full-plan deep watchers; fixed by clone-run-commit and event-driven persistence. Don't reintroduce either"
metadata:
  node_type: memory
  type: project
  volatility: durable
  lastVerified: 2026-12-16
---

History from July 2026, kept for the two traps that would bring the hang back.

**Devtools made every write O(plan size).** With Vue Devtools connected, Pinia's plugin calls
`store.$subscribe(cb, { detached: true, flush: 'sync' })`, a deep watch on the whole store. Every
reactive write inside `calculateFactories` then deep-traversed every tab, so cost grew roughly
quadratically with plan size (minutes on a 72-factory plan, measured then; the engine alone took
milliseconds). `vite-plugin-vue-devtools` injected the same backend into every dev page, so it is
opt-in via `VITE_DEVTOOLS=true` in `vite.config.mts`. Don't re-enable it unconditionally.

**The fix is clone-run-commit.** `calculateFactory` / `calculateFactories` run the engine on a
plain clone and `applyDiff` (`utils/factory-management/commit.ts`) writes only real changes back
through the reactive objects, so a no-op recalc fires no watchers. `factoryUpdated` is emitted only
for changed factories (plus the directly calculated one). `setFactories` copies `inputs` into
`previousInputs` rather than aliasing them, or the diff commit corrupts. The dev hook
`window.__sfWatchCounter` and `web/testing/browser/reactivity.e2e.mjs` measure watcher fires.

**Full-plan deep watchers were the second hang.** Persistence used to deep-watch and stringify the
whole plan on every flush. It is now event-driven (`schedulePersist` on `factoryUpdated`,
`tabEdited`, `calculationsCompleted`) with a 5s compare-and-save interval and `pagehide` /
`visibilitychange` flushes as the safety net. A new deep watch over all factories brings the
cost straight back. `Graph.vue` still has one (`watch(factories, ...)`), left for the graph rebuild.

The rest of the old cost was rendering every factory card at once, which #743 (one factory at a
time) and #752 (new loader) removed. Related: [[project-graph-rebuild-plan]].

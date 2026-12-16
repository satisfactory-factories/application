---
name: dependency-modernization-plan
description: What still binds from the 2026 dependency upgrades - TS capped at 6.0, the neostandard/ESLint 10 workaround, VNumberInput defaults, Node 24 in CI
metadata:
  node_type: memory
  type: project
  volatility: hot
  lastVerified: 2026-12-16
---

The phased upgrade programme started 2026-07-19 is done through Vuetify 4 (#490), ESLint 10 (#466),
Vite 8, Vitest 5, express 5 / mongoose 9 under NestJS 12, and Jest 30. What still binds:

- **TypeScript stays on 6.0.x.** TS 7 (Go-native) had no stable programmatic API, and
  typescript-eslint peers `<6.1.0`, ts-jest `<7`. Recheck those peers before trying 7.
- **neostandard still peers on ESLint 9** while ESLint 10 is installed. `web/eslint.config.mjs`
  swaps in `@stylistic/eslint-plugin` and patches the rule configs; it all comes out once
  neostandard supports ESLint 10.
- **Vue 3.6 and Node 26 in CI are not done.** Every workflow and `.nvmrc` are on Node 24. Node 26
  runs the backend fine since jsonwebtoken 9.0.3.
- **VNumberInput:** `precision` defaults to 0, so the global default `precision: null` lives in both
  `src/plugins/vuetify.ts` and `src/utils/ui-test-bootstrap.ts` (keep them in sync). Never use
  `v-model.number` on it, and see [[vnumberinput-clamping]] for `:max`.
- `calculateFactory` re-runs itself once when a building-group sync changes item amounts (the
  `groupResync` mode flag).

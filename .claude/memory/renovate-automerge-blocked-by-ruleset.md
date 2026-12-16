---
name: renovate-automerge-blocked-by-ruleset
description: Renovate merges its own green patch/minor PRs (the ruleset bypasses it); a green Renovate PR that sits is a major, a group, or behind main
metadata:
  type: project
  volatility: normal
  lastVerified: 2026-12-16
---

`renovate.json` automerges patch, minor and pre-1.0 updates once green, and it works: the
`Human review required` ruleset lists the Renovate app as an always-bypass actor, and since
2026-10-02 it requires 0 approvals anyway. Renovate has merged its own PRs every month since
August 2026.

An earlier version of this memory (2026-09-21) said the ruleset blocked automerge. That was wrong;
the eslint patch that sat green for eight days had some other cause.

**How to apply:** a green Renovate PR that is still open is usually a major, a grouped monorepo
bump, or behind `main`. Read its status checks before assuming anything is broken. When asked to
"clear up the dependencies", one sweep branch applying every open bump (as in #694) is still the
fastest route. Related: [[renovate-catalog-lockfile-mismatch]].

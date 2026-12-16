---
name: backend-deploy-and-prod-drift
description: "The API box's compose file and update script are hand-mirrored in backend/ and synced by nothing; the port ruling; how the deploy path broke silently before #439"
metadata:
  node_type: memory
  type: project
  volatility: normal
  lastVerified: 2026-12-16
---

Deploys have been automated since #439 (merged 2026-07-27). `docs/deployment.md` is the
authoritative description of the chain: read it rather than re-deriving. Since 2026-07-28 the hook
waits for the deploy and answers 200 or 500, so a green Actions run does mean the deploy worked.

**Still true, and still silent:** `/root/docker/docker-compose.yml` and `/root/update.sh` on the API
box are mirrored in `backend/` but synced by nothing. A repo-side change to either is inert until
copied over by hand. Whether the box's healthcheck probes `/health` like the repo's copy is something
only the box can answer.

**The port ruling (2026-07-27):** 3000 is the web app and 3001 is the API, fixed. The gameData
fixture `web/testing/global-setup.ts` also binds 3001 and silently skips when it is taken, so
running the backend during a `web` test run 404s the suite. If that ever bites, move the fixture to
its own port, never the API. `PORT` overrides the app's port for local work; nothing deployed sets it.

**Why:** before #439, three breakages piled up unseen (an image that could not build from `backend/`,
a port moved in one place only, a hook that answered 200 before deploying). The pattern to remember:
the deploy path has little test coverage, so its breakages accumulate until someone needs to ship.

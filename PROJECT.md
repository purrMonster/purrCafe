---
project: purrCafe
status: active
status_reason: v1.1.0 released and running on percolator from the fleet repo's stack; its panels still need their sources connected
resume_trigger: n/a
last_activity: 2026-12-24
last_reviewed: 2026-12-24
repo: https://github.com/purrMonster/purrCafe
related: ["[[purrbrews]]"]
tags: [project]
---

# purrCafe

## What it is
A small, private household dashboard for the purrBrews fleet: Home Assistant sensors and switches, the month's budget (Actual Budget), per-person IMAP inboxes, fleet reachability (Gatus) and a directory of self-hosted services, plus a wall-display view with no personal data. Runs behind a reverse proxy with forward-auth SSO (Traefik + Authelia).
Stack: plain Node 22 server, plain JS front end, 4 runtime deps, Docker image on GHCR, Python deployment helpers.

## Current state
| Area | State | Evidence |
|---|---|---|
| Code | built: all settings externalised to `.env` + untracked JSON | [main @ 7eedb49](https://github.com/purrMonster/purrCafe/commit/7eedb4980acbf633b039de8e8ae942698f144999), [CHANGELOG 1.1.0](CHANGELOG.md) |
| Release | v1.1.0, image `ghcr.io/purrmonster/purrcafe:1.1.0` (amd64); `:edge` from main | [release v1.1.0](https://github.com/purrMonster/purrCafe/releases/tag/v1.1.0), [runbook 2026-10-14 "Released v1.1.0"](docs/runbook.md#2026-10-14--released-v110) |
| Deployment | 1.1.0 on percolator since the 2026-11-24/25 rebuild, from the fleet repo's own `stacks/apps/purrcafe`, not this repo's Compose files; no panels connected as of 2026-11-25 | [fleet runbook, phases 5 to 8](https://github.com/purrMonster/purrbrews-containers/blob/main/runbook.md), [fleet stack](https://github.com/purrMonster/purrbrews-containers/blob/main/stacks/apps/purrcafe/README.md); version inferred: 1.1.0 is the only release published |
| Tests / CI | passing: 26 server + 7 helper tests (re-run 2026-12-24); `ci` and `image` green on main 2026-10-15 | [ci.yml](.github/workflows/ci.yml), [image.yml](.github/workflows/image.yml), [Actions](https://github.com/purrMonster/purrCafe/actions) |

## Open points
1. Connect the panels on percolator: Home Assistant token, Actual Sync ID and token, Gatus access, and each person's mailbox, per the [fleet stack's README](https://github.com/purrMonster/purrbrews-containers/blob/main/stacks/apps/purrcafe/README.md). Owner step.
2. No live verification of 1.1.0 with real integrations yet ([runbook](docs/runbook.md)).
3. Gatus is reachable now but will be turned off; the fleet panel then has no source (see Decisions to remake).
4. Home Assistant: entities and allowed actions still to choose. The October weather-only selection was on the install that the rebuild replaced.
5. Not yet verified: signed-in browser session, budget totals against the Actual client, personal mailbox connections, a dedicated wall account ([VERIFICATION](docs/VERIFICATION.md)).
6. Delete the four merged remote branches listed below (to-do; owner's call when).

## Branches
- `ci/image-and-tests`: merged as PR #2, 0 commits ahead of main. Stale; delete (open point 6).
- `docs/readme-badges-screenshot`: merged as PR #3, 0 ahead. Stale; delete.
- `release/v1.1.0`: merged as PR #4, 0 ahead. Stale; delete.
- `docs/runbook-v1.1.0`: merged as PR #5, 0 ahead. Stale; delete.

## Key decisions
- 2026-10-03 · Actual reached over the shared Docker network backend instead of its public HTTPS URL · [HANDOFF Oct 3](docs/HANDOFF.md)
- 2026-10-14 · No environment-specific values in code; household config untracked, only `*.example.json` · [runbook cleanup entry](docs/runbook.md#2026-10-14--verification-and-cleanup-branch-cleanupconfig-and-hygiene)
- 2026-10-14 · Stop tracking vendored `SKILLS/` reference repos · [runbook cleanup entry](docs/runbook.md#2026-10-14--verification-and-cleanup-branch-cleanupconfig-and-hygiene)
- 2026-10-14 · Publish to GHCR, amd64 only; `:edge` from main, versioned tags from `vX.Y.Z` only; deploy pinned releases, never `:edge` · [runbook CI entry](docs/runbook.md#2026-10-14--ci-and-image-publishing-branch-ciimage-and-tests)
- 2026-10-14 · Keep the image unslimmed (option A, ~110 MB pull); distroless not worth losing the shell · [runbook CI entry](docs/runbook.md#2026-10-14--ci-and-image-publishing-branch-ciimage-and-tests)
- 2026-10-14 · Standalone `deploy/` stack for image-only installs · [commit 312913e](https://github.com/purrMonster/purrCafe/commit/312913e)
- 2026-12-24 · Everything named `purrbrews-dashboard` becomes `purrcafe`: npm package (PR #8), Compose service, Traefik router and helper `SERVICE`. The Compose project (`purrbrews-cafe`) and the `dashboard-data` volume keep their names, so saved data is reused · [runbook rename entry](docs/runbook.md#2026-12-24--finished-the-purrcafe-rename-branch-claudeproject-thread-6p38do)

## How to resume
1. Orient: README, newest [runbook](docs/runbook.md) entry, `git log -10`, Actions status.
2. Connect integrations on percolator one at a time, through the fleet repo's stack (open point 1).
3. Write a dated runbook entry with evidence for each.

## Decisions to remake
- Fleet panel source: it reads Gatus, which is being turned off. Pick a replacement or hide the panel (empty Gatus settings already show a setup state) before Gatus goes.
- `FLEET_NODES`: chosen against the pre-rebuild fleet; re-check the node names when connecting the fleet panel.
- [HANDOFF.md](docs/HANDOFF.md) and [VERIFICATION.md](docs/VERIFICATION.md) are historical; decide whether to keep them in `docs/` or move them to an archive folder once 1.1.0 is verified.

## Questions for Roastmaster
- What replaces Gatus for the fleet panel, or should the panel go?

## Card history
- 2026-10-23 · created by Claude (Opus 5.5)
- 2026-10-23 · updated by Claude (Opus 5.5): owner answers applied (status active, 1.0.0 still running, Gatus to be turned off, branch cleanup as to-do, package rename in PR #8)
- 2026-12-24 · updated by Claude (Opus 5.6): rename finished; percolator now on 1.1.0 from the fleet repo's stack; migration steps dropped

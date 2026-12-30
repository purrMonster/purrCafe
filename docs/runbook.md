# Runbook

## 2026-12-30 — Released 0.1.3; version numbers restarted (branch `claude/project-thread-javu8b`)

- The owner chose 0.1.3 for this release and "0.<version num>" for the older ones, as in meowGram the day before. So 1.0.0 is 0.1.0, 1.1.0 is 0.1.1 and 1.2.0 is 0.1.2. Entries below use the first numbers.
- The old image tags `:1.1.0` and `:1.2.0` stay on GHCR next to `:0.1.1` and `:0.1.2`, because the fleet still pins one. `:1.1` and `:1.2` stay too.
- Tools that compare versions read 1.2.0 as newer than 0.1.3. Don't merge a Dependabot PR that moves purrCafe to 1.x.

## 2026-12-29 — Redesigned as the cat-shaped house (branch `claude/project-thread-javu8b`)

- Why: the owner asked for the purrBrews house design and picked this direction from three drafts. It replaces the rules of 2026-12-24 below.
- Rules to keep: one light per page, set on `body`. Glass only for panels and navigation, never on glass. No warning colour. No inline styles: the content policy blocks them. One item at a time in the "needs you" card, and one filled button per screen.
- What is a window: every `light`, `switch`, `fan` and `media_player` in `home.json`, at most four on a floor. Everything else is a row under "Around the house".
- The cat sleeps only when at least one source was read, none failed or is out of date, and nothing needs anyone.
- Evidence: 37 server and 7 helper tests pass. Fictional data in Chromium at 1280, 1024, 390 and 320 px (the last with text at twice the size), light and dark: no sideways scrolling, no console errors, every control at least 48 px high, lowest measured text contrast 4.8:1 on the brightest light.
- Not checked: real connections, a real phone or tablet, Safari and Firefox.

## 2026-12-25 — Release 1.2.0 prepared (branch `claude/project-thread-57601q`)

- PR 12 is merged, with PRs 8 to 11 in it, and so is the UI rework (PR 14). `package.json`, the lockfile and the sample `.env` files now say 1.2.0; the changelog's 1.2.0 section is the release notes.
- Not checked: any real connection. The panels were tested with stand-ins only.

**Where we stopped / next step:** merge, then create release `v1.2.0` on the merge commit. That publishes `:1.2.0`, `:1.2` and `:latest`. Then pin its digest in the fleet repo.

## 2026-12-24 — Reworked the UI (branch `claude/project-thread-inip9f`)

- Why: the owner asked for a rework, using four design skills (critique, frontend taste, UI/UX, typography).
- Main findings on the old pages, with 13 devices and 14 apps: 2,700 px tall on a laptop and 4,900 on a phone; the wall display needed two screens; late bills and overdue backups looked like everything else because terracotta was also the colour of links and buttons; every light needed two buttons; the three top cards stretched to the tallest one.
- Kept: the cat, the wordmark, the illustration, the green and terracotta, the page addresses, the page links and their names, all privacy rules.
- Rules to keep: green for what can be used or is on, terracotta only for what needs attention. Panels 20 px corners, controls 12 px. Colours only as tokens at the top of `app/app.css`; the dark set is there twice on purpose.
- `app/app.css` is now the whole live stylesheet. The mockups keep the old one in `previews/styles.css`.
- A device command shows at once and holds for up to 15 seconds, because the server keeps a Home Assistant reading for 10.
- The fixture (`verification/ui-fixture.mjs`) has situations: `FIXTURE=no-budget|calm|setup|errors`.
- Evidence: 37 server and 7 helper tests pass. Fictional data at 320 to 1440 px, light and dark: no sideways scrolling, no console errors, lowest text contrast 5.4:1, every control at least 44 px.
- Not checked: real Home Assistant, tabbyTally, luwak or mail; a real tablet or phone; Safari and Firefox.
- Undo: revert the merge. No data or settings change.

**Where we stopped / next step:** review the pull request. New panels, such as tasks, use `panel()`, `notice()` and `row()` in `app/app.js`.

## 2026-12-24 — tabbyTally, luwak, vacuum and scripts (branch `claude/project-thread-57601q`)

- Why: he runs tabbyTally and luwak now and asked for them in the dashboard, and for the most use out of it.
- `server/companions.mjs` reads tabbyTally's `/api/briefing` and luwak's `/v1/briefing/spoken`. Both exist for this and only read; neither app needs a change.
- Choices: the tabbyTally key is per person, saved encrypted in `data/tally/`, because the ledger is one person's. luwak's counts go to admins, and to the wall only with `LUWAK_WALL=true`. Both load after the page, since luwak can take 18 seconds.
- A home action must now fit its kind of device (`ACTIONS` in `server/security.mjs`).
- Evidence: 34 server tests pass, 7 of them new, against stand-ins with the two apps' real response shapes. Overview, settings and wall checked with fictional data at 390 to 1440 px, no console errors and no sideways scrolling.
- Not checked: the real tabbyTally, luwak or Home Assistant.
- Undo: revert, and delete `data/tally/`.

**Where we stopped / next step:** he asked for one pull request, so the branch now also holds the mail fix, the rename and the backup card below. Merge it, release 1.2.0, pin it in the fleet repo, then connect the real apps.

## 2026-12-24 — Patched the vulnerable mail libraries (branch `claude/project-thread-r209w7`)

- Why: `npm audit --omit=dev` reported 8 vulnerabilities (5 high, 3 moderate). CI blocks on high ones.
- mailparser 3.9.33 → 3.15.9; es-toolkit, ip-address and semver updated in the lockfile only. imapflow stays at 2.2.1: it has no advisory, and leaving it keeps the mailbox connection code unchanged.
- `overrides` in `package.json` forces domutils 4.1.2 under htmlparser2 10.1.0, which asks for `^3.2.2`. Remove the override once html-to-text accepts an htmlparser2 with a fixed domutils.
- Evidence, on Node 22.16.0: the audit reports 0; 27 server tests (one new, for HTML-only mail) and 7 helper tests pass. Twelve sample messages gave the same output on the old and new parser, except 20,000 nested tags: the old one failed, the new one returns no text.
- Undo: revert the commit and run `npm ci`. No data or settings change.
- Not checked: a real mailbox, or a real Actual sync.

**Where we stopped / next step:** merge, then open a few real messages in the mail drawer on the next deployment. Reaching percolator needs a new release; `:1.1.0` still has the old libraries.

## 2026-12-24 — Finished the purrCafe rename (branch `claude/project-thread-6p38do`)

- Renamed `purrbrews-dashboard` to `purrcafe` in both Compose files (service, Traefik router and service, local image tag), `SERVICE` in `deployment/common.py`, and the npm package (the commit from PR #8, merged into this branch).
- Kept on purpose: the Compose project `purrbrews-cafe` and the volume `dashboard-data` (renaming either would start with empty data), and the old commands in `VERIFICATION.md`, which is historical.
- percolator is not affected. Per the fleet repo's runbook it was set up again on 2026-11-24, and purrCafe has run there since 2026-11-25 from that repo's own `stacks/apps/purrcafe`. The project card still said 1.0.0; corrected.
- Anyone running this repo's Compose files needs `--remove-orphans` once (DEPLOYMENT.md → "Renamed Compose service").
- Evidence: 26 server and 7 helper tests pass, and `docker compose config` accepts both files. Swapping the old Compose file for the new one with a stand-in image left both containers running on the same volume; adding `--remove-orphans` removed the old one and kept the volume.
- Not verified: the swap with the real image behind Traefik, and percolator itself (read from the fleet repo's notes, not from the node).
- Undo: revert the merge, then `docker compose up -d --remove-orphans` wherever the new file was started.

**Where we stopped / next step:** PR open for review. Merging it also covers PR #8. After that: connect the panels on percolator (PROJECT.md, open point 1).

## 2026-12-24 — Real backup times on the backup card

- The card's text was hardcoded. It now lists each configured backup with its time and state, read from Gatus external endpoints (`GATUS_BACKUP_KEYS`). The fleet's morning check sends the readings; that half is in purrbrews-containers.
- Why Gatus: Café already reads it, so there is no new service or connection. If Gatus is ever turned off, as the project card planned on 2026-10-23, this card and the fleet panel both need another source.
- The backup's age travels as the result's duration, because Gatus stamps pushed results itself and has no field for another time.
- Not checked: the live fleet.
- To undo: empty `GATUS_BACKUP_KEYS`, or revert this change.

**Where we stopped / next step:** merge, release a new version, then update the image pin in purrbrews-containers.

## 2026-10-14 — Released v1.1.0

- He created tag `v1.1.0` on `a540211` and the GitHub release by hand; this session isn't allowed to push tags or create releases.
- The image workflow on the tag succeeded. GHCR now has `1.1.0`, `1.1`, `latest`, `edge` and `sha-*`; the package is public.
- Pulled `:1.1.0` anonymously and ran it read-only. It came up healthy, with labels `version=1.1.0` and `revision=a540211`.

**Where we stopped / next step:** percolator is still on the pre-cleanup deployment. Migrate it per the release notes (copy `services.json` aside before pulling, add the new `.env` settings, `CAFE_IMAGE=ghcr.io/purrmonster/purrcafe:1.1.0`, `docker compose pull && up -d`, `verify.py`). Not yet verified: a live deployment of 1.1.0 with real integrations.

## 2026-10-14 — Release 1.1.0 prepared (branch `release/v1.1.0`)

- Bumped `package.json` and `package-lock.json` to 1.1.0. Added `CHANGELOG.md`; its 1.1.0 section is the release notes.
- PR #3 is merged: README screenshot fixed, badges added. The GHCR package is public; `:edge` and `:sha-4ed5bea` are published.

**Where we stopped / next step:** merge this PR, then tag `v1.1.0` on the merge commit (only on his go-ahead). That publishes `:1.1.0`, `:1.1` and `:latest`. Create the GitHub release from the CHANGELOG section, then migrate percolator.

## 2026-10-14 — CI and image publishing (branch `ci/image-and-tests`)

- Added `.github/workflows/ci.yml`. It runs on PRs and main: server tests, helper tests, `npm audit` (high and above), then an image build with the tests run inside it.
- Added `.github/workflows/image.yml`, which publishes `ghcr.io/purrmonster/purrcafe` for amd64.
  - A push to main publishes `:edge` and `:sha-<short>`.
  - A `vX.Y.Z` tag publishes `:X.Y.Z`, `:X.Y` and `:latest`, after checking that the tag matches `package.json`.
  - Release images are kept separate from edge builds.
- All actions are pinned to commit SHAs. actionlint is clean.
- Image size: kept as-is on purpose (option A). About 589 MB on disk and about 110 MB to pull. Most of it is the Node base image plus Actual's dependencies. A distroless base would save 100–150 MB but drops the shell; not worth it.
- `CAFE_IMAGE` selects the release to pull; leaving it unset still builds locally.

**Where we stopped / next step:** merge the PR and confirm the first `:edge` push and the package's visibility. Then the release: bump `package.json` to 1.1.0, tag `v1.1.0`, and write release notes that include the migration steps.

## 2026-10-14 — Verification and cleanup (branch `cleanup/config-and-hygiene`)

- Verified: 21 server + 6 helper tests passed on `main`. `npm audit` flagged critical handlebars 4.7.9 (via `@actual-app/core`); bumped to 4.7.10.
- Stopped tracking `SKILLS/` (76 MB of vendored third-party repos the app never loads).
- Removed hardcoded values from code. All of these are now settings:
  - IMAP host: `MAIL_IMAP_HOST`, `MAIL_IMAP_PORT`, `MAIL_PROVIDER_NAME`.
  - Fleet node list: `FLEET_NODES`; empty shows every Gatus endpoint.
  - Locale, time zone and currency: `LOCALE`, `TIMEZONE`, `BUDGET_CURRENCY`. Defaults are neutral and currency is now required with Actual.
  - Dashboard hostname: `PUBLIC_HOSTNAME`, shared by Traefik and the origin check.
  - Traefik wiring: `PROXY_NETWORK`, `TRAEFIK_ENTRYPOINT`, `TRAEFIK_AUTH_MIDDLEWARE`.
  - Deployment helpers no longer name the container, compose files, fleet paths, the proxy container or the Actual backend.
- Household config (`config/services.json`, `config/home.json`) is no longer tracked; only `*.example.json` are. The image ships no household config.
- Moved previews to `previews/`, docs and images to `docs/`, shared CSS to `app/styles.css`. Static files now resolve from the app root, not the working directory. The healthcheck follows `PORT`.
- Evidence: 26 server tests and 7 helper tests pass; all 26 also pass inside the built image with no network and a read-only filesystem. Smoke container: healthy, `/healthz` 200, `/api/session` 401. Fixture UI checked at desktop and phone widths with no console errors.
- Not verified: a live deployment with the new settings. That needs the migration steps in DEPLOYMENT.md on the server.

**Where we stopped / next step:** PR open for review. After merge: migrate `.env` on the server (DEPLOYMENT.md → "Migrating"), then start the Docker image stage (image size, multi-arch, registry, tags), then the release.

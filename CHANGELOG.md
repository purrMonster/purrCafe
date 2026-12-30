# Changelog

**Version numbers restarted on 2026-12-30.** Every version is now 0.1.x: 1.0.0 is 0.1.0, 1.1.0 is 0.1.1, and 1.2.0 is 0.1.2. So 0.1.3 is newer than 1.2.0. The images are the same files under both numbers, and inside the older ones the version still reads 1.1.0 or 1.2.0.

## 0.1.3 — 2026-12-30

### Redesigned
- New look for every live page, shared with tabbyTally: one warm light, frosted panels, one typeface. Night is its own design. It replaces the green look of 0.1.2.
- The home screen is a cat-shaped house. Each light, switch, fan or media player is a window that is lit while it is on, and pressing it switches it. The cat sleeps when everything was checked and nothing needs you.
- What needs you (late bills, limits passed, machines offline, backups overdue) comes one at a time in one card. Sources that could not be checked are named there instead of passing for good news.
- New pages with their own addresses: `/money`, `/machines` (with backups) and `/apps`. The overview's panels moved there. The inbox lists messages by day.
- The wall display shows the clock beside the house. Its link moved to Settings.
- Warnings are an icon and heavier text, not a colour.

### Removed
- The light and dark button: the look follows the device. A choice saved earlier is cleared.
- The Bricolage Grotesque font, the armchair illustration and the page footer.

### Upgrading
- No settings change. If the reverse proxy lists allowed paths, add `/money`, `/machines` and `/apps`.
- If an app in `services.json` has "tabbyTally" in its name and a URL, bills and limits link straight to it. Otherwise they lead to the Money page.

## 0.1.2 — 2026-12-25 (first published as 1.2.0)

### Added
- **Your money**, from tabbyTally: balance, the lowest point ahead, spending, what is due and limits. Each person connects their own key in Settings and sees only their own card. It takes the budget card's place when Actual isn't configured. New setting: `TALLY_URL`.
- **Today, from luwak**: its counts-only briefing above the cards, for admins, and on the wall with `LUWAK_WALL=true`. New settings: `LUWAK_URL`, `LUWAK_SPEAK_KEY`.
- Home actions for vacuums (`start`, `return_to_base`) and scripts (`activate`). They stay off until an entity lists them.
- The backup card shows when each machine last backed up, read from Gatus external endpoints. Set `GATUS_BACKUP_KEYS` to turn it on ([how](docs/CONFIGURATION.md#backup-times)). Without it the card says, as before, that no backup monitor is connected.

### Redesigned
- New look for every live page: overview, inbox, wall display and settings, in light and dark. Without a choice of their own, people now get the theme their device uses.
- The overview opens with a greeting, luwak's line and what needs attention: late bills, limits passed, machines offline, backups overdue. Each one leads to its panel.
- Lights, switches, fans and media players are one large tile that switches on or off, and it answers at once. If the command fails it goes back and says so.
- The wall display shows a clock and fits a landscape tablet without scrolling.
- On a phone the page links sit at the bottom of the screen, and money and mail come before the app list.
- Panels have plain names: Home, Your money, Budget, Your inbox, Machines, Backups, Apps.
- Two self-hosted fonts (Bricolage Grotesque, Figtree) and Phosphor icons. Still no request leaves your own server.
- `app/styles.css` moved to `previews/styles.css`; only the design mockups use it.

### Security
- mailparser 3.9.33 → 3.15.9, which brings nodemailer 11.1.0. domutils is forced to 4.1.2 under htmlparser2, because no htmlparser2 release that html-to-text accepts uses a fixed version yet.
- es-toolkit, ip-address and semver move to patched versions within their existing ranges.
- Deeply nested HTML mail now gets the "no text preview" message instead of an error.

### Changed
- The Compose service, the Traefik router and service, the locally built image tag and the npm package are now called `purrcafe` instead of `purrbrews-dashboard`. The published image, the Compose project name and the data volume are unchanged.

### Upgrading from 0.1.1
Only if you run this repo's `compose.yaml` or `deploy/compose.yaml`: the container is recreated under its new name, so the first start needs `--remove-orphans`. See [docs/DEPLOYMENT.md → Renamed Compose service](docs/DEPLOYMENT.md#renamed-compose-service).

## 0.1.1 — 2026-10-14 (first published as 1.1.0)

First published release image: `ghcr.io/purrmonster/purrcafe:0.1.1` (linux/amd64).

### Changed
- Every deployment-specific value now comes from `.env` or untracked JSON. Nothing is hardcoded in code:
  - `PUBLIC_HOSTNAME`: a single setting for the Traefik router and the origin check.
  - `MAIL_IMAP_HOST`, `MAIL_IMAP_PORT`, `MAIL_PROVIDER_NAME`: any IMAP server. Mail is hidden until set.
  - `FLEET_NODES`: which Gatus endpoints to show. Empty shows all of them.
  - `TIMEZONE` and `LOCALE`: defaults are now `UTC` and `en`. `BUDGET_CURRENCY` is required once Actual is configured.
  - `PROXY_NETWORK`, `TRAEFIK_ENTRYPOINT`, `TRAEFIK_AUTH_MIDDLEWARE`: Compose wiring, defaulting to the previous values.
  - `CAFE_IMAGE`: which published image to run.
- `config/services.json` and `config/home.json` are no longer tracked; only `*.example.json` are. Missing files mean "nothing configured".
- The deployment helpers share one module and no longer name containers, compose files, server paths or backends.
- New layout: mockups in `previews/`, docs in `docs/`, shared CSS in `app/styles.css`.

### Fixed
- handlebars 4.7.9 → 4.7.10 (critical advisories, via `@actual-app/core`).
- Static files resolve from the app root rather than the working directory.
- The healthcheck follows `PORT`.
- `configure-home.py` no longer appends to `.git/info/exclude` on every run.

### Added
- CI on every PR: server and helper tests, `npm audit`, and the tests run inside a fresh image build.
- Image publishing: `:edge` from main, and `:X.Y.Z` / `:X.Y` / `:latest` from release tags only.

### Upgrading from 0.1.0
Follow [docs/DEPLOYMENT.md → Migrating from the pre-cleanup layout](docs/DEPLOYMENT.md#migrating-from-the-pre-cleanup-layout). In short:
1. Copy `config/services.json` aside **before** `git pull`, then put it back afterwards. Rename `config/home.local.json` to `config/home.json`.
2. In `.env`, add `PUBLIC_HOSTNAME`, `CAFE_IMAGE=ghcr.io/purrmonster/purrcafe:0.1.1`, `TIMEZONE`, `LOCALE`, `BUDGET_CURRENCY`, `MAIL_IMAP_HOST` and `FLEET_NODES` to keep your current behaviour.
3. Delete `compose.cafe.local.yaml`, then run `docker compose pull && docker compose up -d` and `python3 deployment/verify.py`.

The Compose project, the data volume and the encryption key are unchanged, so saved mailboxes and the budget cache carry over.

## 0.1.0 — 2026-10-02 (first called 1.0.0)
Initial private deployment.

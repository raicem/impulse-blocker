---
name: firefox-addon-qa
description: Run feature-focused QA for the Impulse Blocker Firefox extension, including its headless E2E suite and release package.
---

# Firefox add-on QA

Use this skill when testing Impulse Blocker changes that affect extension behavior or the Firefox bundle.

## Run the checks

- Run `npm test -- --runInBand` for unit coverage.
- Run `npm run test:e2e` for extension behavior changes. The suite builds the extension, launches isolated headless Firefox, and tests popup, options, site matching, pause and wait flows, cross-view sync, and migration behavior against local test hosts.
- The E2E script deletes `test-results/e2e-firefox` before writing screenshots. Preserve existing files there before starting and restore them after the run if they belong to the user.
- The suite binds a localhost server and Selenium Manager may need network access for GeckoDriver. A sandbox `listen EPERM` is an environment restriction; retry with the permitted elevated command when available.
- For release confidence, run `npm run release`, inspect the generated `web-ext-artifacts/impulse_blocker-<version>.zip`, and smoke-install that ZIP in isolated Firefox. The build may print a `web-ext update check failed` warning while still producing a valid archive.

## Exercise features individually

Use the E2E groups and unit tests to report each feature separately:

- site add, allow, remove, parent-rule management, and empty-list pass-through
- per-site subdomain scope, nested hosts, legacy defaults, and live updates to open tabs
- popup control visibility, on/off, pause/unpause, cancel, expiry, and cross-tab synchronization
- custom pause durations, validation, ordering, maximum count, reset, and persistence under rapid writes
- wait-before-stop cancellation, delayed actions, escalating attempts, and timer cleanup on status changes
- fresh-install defaults and migrations from stored settings

Prefer isolated headless Firefox and local test hosts. Do not pause or disable the user's live blocker to reach blocked sites; use reversible actions and restore any temporary test entries or settings. Distinguish unit-tested migration/startup behavior from a real browser profile upgrade or restart, and state any Firefox/OS coverage limits.

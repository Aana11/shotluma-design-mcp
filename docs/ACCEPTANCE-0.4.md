# v0.4.0 acceptance report

Date: 2026-11-30 · Platform of this run: Windows 11 (x64), Node.js 24, Playwright-managed Chromium · Branch `feat/0.4.0-art-direction-studio` · Package version still `0.3.0` (no release made).

Reproduce: `npm run build && npx tsx examples/acceptance/build.ts` → `examples/acceptance/report.json` and the sheets in `docs/media/acceptance/`.

## Test material

Fictional demo apps rendered by `examples/gallery/make-sources.ts` (MIT, see `ASSET_LICENSES.md`), so the material is legally distributable. 番迹 screenshots were **not** used.

| Product | Type | Canvas | Visual style | Screens |
|---|---|---|---|---|
| finance | Personal finance (mobile) | 1290×2796 | premium | overview, cards, analytics |
| fitness | Fitness and health (mobile) | 1080×1920 | playful | activity, workout, focus timer |
| reader | Reading and content, Chinese copy (mobile) | 1290×2796 | editorial | article, library, recipe |
| analytics | B2B analytics (desktop, landscape) | 1920×1080 | tech | desktop dashboard, mobile, overview |

## Results

| Product | Candidates (art direction / composition) | Distinct | Candidate gate | Series (3 pages) | Headline on a small thumbnail* |
|---|---|---|---|---|---|
| finance | cinematic-hero / hero-center · typography-driven / type-grid · floating-layers / layered-depth | 3 / 3 | export-ready, 0 warnings | cinematic-hero, export-ready, 0 warnings, one type system | 20.7–28 px |
| fitness | neo-brutalism / split-band · creative-collage / collage-board · organic-art / offset-hero | 3 / 3 | export-ready, 0 warnings | neo-brutalism, export-ready, 0 warnings, one type system | 16.8–25.3 px |
| reader | typography-driven / type-grid · creative-collage / collage-board · feature-focus / offset-hero | 3 / 3 | export-ready, 0 warnings | typography-driven, export-ready, 0 warnings, one type system | 25.3–44.2 px |
| analytics | future-material / diagonal · feature-focus / offset-hero · floating-layers / layered-depth | 3 / 3 | export-ready, 0 warnings | future-material, export-ready, 0 warnings, one type system | 17.3–24.8 px |

\* Headline size when the image is shown 230 px wide (portrait store thumbnail) or 400 px wide (landscape feed card); about 9 px or more reads at a glance.

Across all 24 rendered pages: every original file matched its SHA-256; all 24 protected-pixel comparisons passed; 0 screenshots rotated, tilted, cropped or covered (no grants were given, so tilt/perspective expressions were toned down and reported as `degraded`). Sheets: `docs/media/acceptance/<product>-candidates.jpg` and `<product>-series.jpg`.

Design review of the sheets found and fixed during this run: CJK headlines fell back to Latin fonts and orphaned a character; landscape title zones were too small; collage cut-out lines wrapped; atmosphere layers painted over headlines; callouts collided with the device; a blend-mode layer elsewhere on the page made the fidelity reference render take a different compositing path (fixed in the reference render, the gate itself was not loosened).

## Verification matrix

| Requirement | Status | Evidence |
|---|---|---|
| Artistic range, hierarchy, headline/product relation | Verified on 4 products (visual review) | sheets above |
| Multi-page consistency | Verified (shared combination, palette and headline font per series) | report.json `series` |
| Small-size readability | Verified by measurement (see table) | report.json |
| Screenshot file integrity | Verified (SHA-256 + pixel comparison on every page) | report.json, `tests/rendering/*` |
| No unauthorised rotation / crop / cover / effects | Verified (policy unit tests on 1,440 direction × composition × presentation × canvas combinations; pixel gate) | `tests/unit/art-composer.test.ts`, `v2-primitives.test.ts` |
| Screenshot display: precedence, preference ≠ permission, mismatch notices, export report | Verified | `tests/unit/screen-display.test.ts`, `tests/rendering/screen-display.test.ts` |
| Studio ↔ MCP sync | Verified (live update from a separate process in the browser; tests) | manual run 2026-11-30, `tests/integration/studio.test.ts` |
| Concurrent edits, version restore, crash recovery | Verified (two writers, stale revision, stale lock, interrupted temp file, undo/redo/restore, permission not rolled back) | `tests/unit/collaboration.test.ts` |
| Studio security (loopback, key, cookie, Host/Origin/CSRF, whitelist) | Verified | `tests/integration/studio.test.ts` |
| Pure MCP workflow without UI (recommend, confirm, feedback, edit, validate) | Verified over real stdio | `tests/integration/mcp-stdio.test.ts` |
| Existing plugin / no-UI workflows | Verified: 0.3 example projects produce byte-identical render HTML; packed tarball installs and serves 25 tools; plugin manifests valid | `npm run test:package`, `check:plugin` |
| Browser launch — Windows | **Partly**: command construction tested; Studio verified in a browser opened from the printed link; automatic launch not exercised in this run | `tests/integration/studio.test.ts` |
| Browser launch — macOS, Linux, WSL | **Not verified on those systems** (command construction unit-tested only) | — |
| Studio on macOS / Linux | **Not verified** (CI covers server tests on all three OSes once this branch runs there) | — |
| Studio usability with real users | **Not verified** | — |
| Fonts on macOS / Linux for the composer's stacks | **Not verified** | — |

0.4.0 was released on 2026-12-01 at the maintainer's decision with the open items above still open. CI on PR #6 later ran the full suite on Ubuntu (Node 20 and 22), macOS and Windows: all passed. The manual and real-user items remain to be checked.

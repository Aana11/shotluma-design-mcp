---
name: shotluma-design
description: Use when the user wants to turn screenshots, app UI captures, logos or product images into designed images — App Store / Play Store screenshots, marketing visuals, social posts, product intros, device mockups, banners or a consistent series — and export exact-size PNG/ZIP. Uses the local ShotLuma Design MCP tools (create_project, import_assets, apply_operations, render_preview, validate_design, export_design). Do not use for generating new illustrations or photos from scratch, or for editing the pixels inside a screenshot.
---

# ShotLuma Design

ShotLuma is a local design engine exposed as MCP tools (server `shotluma-design`). **You** make the design decisions (concept, palette, type, copy, composition); the engine stores an editable layered project, renders it in a local headless browser, measures and validates it, and exports pixel-exact files.

## When to use it

- The user provides screenshots/UI captures/logos and wants polished images built around them.
- The user wants a fixed output size (e.g. 1290×2796, 1080×1920, 1920×1080) or a consistent multi-page series.
- The user wants to re-open and adjust a design made earlier (projects are plain folders with `design.json`).

Not for: generating pictures from a prompt, retouching/redrawing a screenshot, or vector illustration work. If the MCP tools are missing or fail to start, switch to the `shotluma-setup` skill.

## Non-negotiable: screenshots stay original

- Import screenshots and logos with `import_assets` (purpose `screenshot` / `logo`). They are copied byte-for-byte and protected.
- Never describe, re-type, recreate or "improve" the text, UI or pixels inside a screenshot, and never substitute a generated image for it. Place the original asset only.
- Protected assets are scaled uniformly, upright, fully visible and unobstructed. Rotation, perspective, crop or covering need the user's explicit permission, recorded with `apply_operations` → `set_asset_protection` (grant + the user's words).
- `render_preview` returns no image by default. Ask before requesting `returnImage: "full"` (it needs `userConsent` quoting the user), because the client may send images to a remote model. Prefer `"layout"` (protected pixels masked) or the measurements.

## Workflow

1. **Locate files.** Ask where the screenshots are and where the project should live if unclear. Paths must be inside an allowed directory: the current workspace, the default workspace (`Documents/ShotLuma`), client roots, or folders granted with `allow`. On `PATH_NOT_ALLOWED`, explain it and offer the `shotluma-setup` skill's "grant a folder" step. Never ask to grant a whole drive or home folder.
2. **Create or open.** `create_project` (name, directory, canvas width/height or several pages) or `open_project` for an existing folder.
3. **Import.** `import_assets` with the right purpose for each file; note the returned asset ids, sizes and aspect ratios.
4. **Decide a visual direction from the task**, not from a fixed house style: derive palette and mood from the user's request, any brand file they give, and the product itself. Read `shotluma://guidelines` once for composition, copy and series rules.
5. **Lay out.** Either `generate_layout` (geometry-only variants, optional) or build directly with `apply_operations` (backgrounds, device/image/text/shape/group layers). Batch related edits in one call; on error nothing is applied.
6. **Check.** `render_preview` → `inspect_design` (real measured bounds, text overflow, overlaps, font fallback) → fix with targeted `apply_operations`. Repeat until clean.
7. **Gate and export.** `validate_design` must show no errors; then `export_design` (`png`, optionally `zip` / `project`). Report the output folder and file names.

## Good habits

- Keep one concept across a series: same background treatment, type scale, device size and text position; vary only the screenshot and copy.
- Short, benefit-led headlines in the user's language; make sure a font that covers that script is available (`inspect_design` reports fallbacks; fonts can be imported with purpose `font`).
- Respect safe margins; avoid text touching edges or devices.
- Do not overwrite exports unless the user asked (`overwrite: true`).
- Use `get_server_info` when the user asks which version is running or something behaves unexpectedly.

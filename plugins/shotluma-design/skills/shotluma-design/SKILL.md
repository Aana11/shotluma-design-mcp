---
name: shotluma-design
description: Use when the user wants to turn screenshots, app UI captures, logos or product images into designed images — App Store / Play Store screenshots, marketing visuals, social posts, product intros, device mockups, banners or a consistent series — and export exact-size PNG/ZIP. Helps choose a visual direction (minimal, premium, tech, playful, editorial, soft, bold, or a mix) and keeps it consistent across a series. Builds and compares art-direction options (cinematic, floating layers, typography driven, product sculpture, collage, brutalism, organic and more), explains how screenshots are shown, and can open the local ShotLuma Studio for visual choices. Uses the local ShotLuma Design MCP tools (create_project, import_assets, list_visual_styles, list_art_directions, generate_candidates, apply_operations, render_preview, validate_design, export_design). Do not use for generating new illustrations or photos from scratch, or for editing the pixels inside a screenshot.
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
2. **Create or open.** `create_project` (name, directory, canvas width/height or several pages) or `open_project` for an existing folder. When the user refers to earlier work without a path, `list_projects` finds it. Only when the user asks to delete a project, use `delete_project` (moves it to a recoverable trash; `confirm` = the exact name). If `open_project` returns a `visualSystem`, that is the agreed design language: reuse it and skip step 4.
3. **Import.** `import_assets` with the right purpose for each file; note the returned asset ids, sizes and aspect ratios.
4. **Agree a visual direction** (see below), then save it with `apply_operations` → `set_visual_system`.
5. **Lay out.** Either `generate_layout` (geometry-only variants; it takes colors, fonts and device treatment from the saved visual system) or build directly with `apply_operations` (backgrounds, device/image/text/shape/group layers). Batch related edits in one call; on error nothing is applied. Read `shotluma://guidelines` once for composition, copy and series rules.
6. **Check.** `render_preview` to look, `inspect_design` to read measured bounds, overflow, overlaps and font fallback (`layerIds` for just the layers you are fixing), then fix with targeted `apply_operations`. Repeat until clean.
7. **Gate and export.** `validate_design` must show no errors; then `export_design` (`png`, optionally `zip` / `project`). Report the output folder and file names.

## Choosing the visual direction

The look (palette, type, background, decoration, device treatment) is separate from the composition. `list_visual_styles` returns the style library — `minimal` 极简主义, `premium` 高端质感, `tech` 科技未来, `playful` 活力创意, `editorial` 编辑排版, `soft` 柔和自然, `bold` 大胆视觉 — plus the `auto`, `custom` and `reference` entry points. Styles are flexible guidance: they never fix a brand's colors, fonts or a product look. Derive concrete colors and fonts from the product, its screenshots and any brand file. `list_layout_styles` / `generate_layout` stay responsible for composition only.

**Skip the questions** when the user already named a style, gave a complete visual spec or brand system, or asked you to just generate. Save the system (`status: "confirmed"`, `confirmation`: their words) and build.

**Otherwise:**

1. Analyse what you know: the product and category, the screenshots' own palette and density, the purpose (store listing, ad, social post, launch), the audience, the market and language, and any brand rules. Call `list_visual_styles` with `detail: "summary"` to match the brief against the styles' `goodFor` and `signals`.
2. Recommend **2–3 directions** as a short numbered list. For each one give the name, one line on the look, and one line on why it fits. Then offer the choices: pick one, mix them (e.g. "1 + 3", the first one dominant), describe their own (custom), share a reference, or "you decide" (auto). Write this as plain text and wait for a plain reply, because client-specific pickers may not exist.
3. **Previews, when the user wants to compare or can't decide.** Build one low-cost preview page per direction with the engine itself. Use `add_page` / `duplicate_page` with `preview: {direction, label}` (e.g. `"A · Minimal"`), keeping the same canvas, screenshot and headline so that only the visual system differs. Each preview must differ from the others in at least three of these: background treatment, palette temperature and contrast, type weight/case/scale, decoration, device frame plus `screenDisplay`, and composition. Render with `render_preview {pageIds, comparisonSheet: true}` and give the user the comparison sheet path (and the per-page paths). Never use an image generator to redraw or imitate screenshots. Previews are only made from the real assets by the deterministic renderer.
4. When the user chooses, mixes or adjusts a direction, run `set_visual_system` with `status: "confirmed"` and `confirmation` set to their words. Fill in the palette roles, heading/body type, background, decoration density, device frame and `screenDisplay`, margins, and a few do/don't `rules`. Remove the unchosen preview pages, and promote a reused one with `update_page {preview: null}` (`export_design` skips preview pages anyway).
5. Generate the full design and the series from the saved system. On later turns, re-edits or new pages, keep following it, and change it only when the user asks (`set_visual_system {patch}`).

For **reference** directions, extract principles such as contrast, palette relationships, type character, density and composition. Never copy another product's logo, trademark, characters or distinctive artwork. For **auto**, state the chosen direction and the reason in one or two sentences before you build.

## Art directions and options

`list_art_directions` describes four combinable dimensions: visual style (above), composition, art direction (space, light, material, type: `cinematic-hero`, `floating-layers`, `typography-driven`, `product-sculpture`, `feature-focus`, `creative-collage`, `future-material`, `neo-brutalism`, `continuous-story`, `organic-art`) and presentation.

1. When the user wants something striking, or is unsure, run `generate_candidates` on the hero page (2–4 options from the same screenshots and copy; give a one-line `rationales` entry per option). Each option must differ in composition and expression; a new color or font is not a new option.
2. Show them: `render_preview {pageIds, comparisonSheet:true}` and give the sheet path, or offer `open_studio`.
3. Record the user's choice with `manage_candidates {action:"select", by:"user", note:"<their words>"}`, or build a mix (`action:"mix"`, e.g. composition of A + art direction of B). Then `compose_series` for the other pages and `promote` the chosen page.
4. Report anything listed in `degraded` in plain words (an expression was toned down because the screenshot may not be tilted, turned, cropped or covered without permission).

## Screenshot display (how a screenshot sits in its device)

- `preserve` (complete, default): rounded screen, whole screenshot kept, nothing cut. `rectangle`: the original rectangle. `rounded`: real device corners cut into the screenshot.
- **Do not ask by default.** If the user said nothing or wants you to just generate, use `preserve`.
- **Recommend when it matters**, in one or two sentences with the reason and the effect: `rounded` for hero/launch/premium realism ("the four corners of the screenshot will be hidden, about 0.7% of it"), `rectangle` for web/desktop, docs or editorial looks. `preview_screen_display` renders a zoomed comparison and says whether the corners contain content; give the user its sheet path.
- Save the decision with `set_screen_display` (`scope` project/page/layer; `source:"user"` with their words in `reason`, or `"ai"` with yours). Layer > page > project > `preserve`.
- **A style or art direction is never permission.** Real corners beyond 3%, rotation, perspective, cropping and covering each need the user's explicit words, recorded per screenshot with `set_asset_protection {grant:{effect, authorization}}`. Ask separately from the style question.
- When `validate_design` or `export_design` returns `screenDisplayNotice`, tell the user what differs and how to get what they asked for. After export, summarise each screenshot's `screenPresentation` (mode, radius, alterations, integrity) in a sentence.

## ShotLuma Studio and feedback

- Offer `open_studio {project}` when the user wants to look, compare, pick, adjust copy/colors, choose the screenshot display visually or leave notes. Give them the returned link; it runs only on their computer.
- Their actions are saved in the project. When they say they are done (or "continue"), call `get_studio_feedback`, act on each open item, then `resolve_studio_feedback` with a short note per item. Never assume you will be notified.
- Studio edits and yours are both versioned: use `expectedRevision`; on `REVISION_CONFLICT` re-read and redo. `manage_history` lists, undoes and restores versions.

## Good habits

- Keep one concept across a series: the same visual system, background treatment, type scale, device size, screen display and text position. Vary only the screenshot and copy.
- Short, benefit-led headlines in the user's language; make sure a font that covers that script is available (`inspect_design` reports fallbacks; fonts can be imported with purpose `font`).
- Respect safe margins; avoid text touching edges or devices.
- Do not overwrite exports unless the user asked (`overwrite: true`).
- Use `get_server_info` when the user asks which version is running or something behaves unexpectedly.

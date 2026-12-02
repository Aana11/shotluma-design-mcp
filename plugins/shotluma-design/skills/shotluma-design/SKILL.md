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

## Interactive workflow

1. Find the screenshots and project folder inside an allowed directory. Use `list_projects` for earlier work; open it with `open_project` and reuse a confirmed visual system. If a path is denied, use the setup skill to grant the specific folder.
2. For a new conversational project pass `workflowMode` to `create_project`. **Explore is the default** when the design direction is open. Portrait, pixel dimensions, three screenshots and one deliverable are functional requirements. A request for “one portrait promo with these three phone screenshots” is explore. **Fast** fits a clear visual spec or an explicit request to generate directly or let you decide. **Guided** fits requested guidance or a consequential ambiguity. Ask at most three key questions in one message, skip answered questions and let the user delegate them. Infer minor details and state relevant assumptions. Use `set_workflow_mode` to reopen an existing direction at the user's request.
3. Import with `import_assets`. Match the brief, product palette and screenshot proportions against `list_visual_styles`, `list_art_directions` and `list_layout_styles`. Style, composition, art direction and screenshot presentation are independent. Reference work can inform visual principles; keep its distinctive branding and artwork separate.
4. In explore, run `generate_candidates` (three by default), then `render_preview` for the active round. Use the same canvas, screenshots and required copy. Check the geometry and differences report and improve any options that look alike. Show real local previews with a short reason and actual screenshot treatment for each. Provide individual paths if the sheet fails, and offer a retry. Respect consent rules for sending screenshot pixels through MCP. Offer both ShotLuma Studio and a plain-chat choice proactively, even when the user did not ask to compare.
5. Wait for the user to choose, mix, request changes, or explicitly delegate. `manage_candidates mix` can combine A's composition with C's direction, or change only visual styles. Show the revised option. Record a chat choice with `select`, `by:"user"` and `note` quoting the user. Record delegation with `by:"ai"` and `delegatedByUser` quoting the user. An assistant recommendation alone leaves export locked. Promote the confirmed page so its editable layers are reused. Use `compose_series` when more pages are required.
6. In fast, save the clear or delegated visual system and build directly. In either path use `apply_operations` or `generate_layout` for targeted refinement, `render_preview` and `inspect_design` for review, then `validate_design` and `export_design`. Report the direction and reason, screenshot treatment, files and editable project path.

## Multiple screenshots

Compare the actual device arrangements using `deviceArrangement`. `list_art_directions` lists rendered layout examples. Use `deviceLayout` to change the arrangement, primary screenshot, relative size or spacing. Keep it when changing only the visual style. Mention reported readability limits and safe alternatives. Selecting a layout or viewing its authorized sample never grants an effect.

## Screenshot display (how a screenshot sits in its device)

- `preserve` (complete, default): rounded screen, whole screenshot kept, nothing cut. `rectangle`: the original rectangle. `rounded`: real device corners cut into the screenshot.
- **Do not ask by default.** If the user said nothing or wants you to just generate, use `preserve`.
- **Recommend when it matters**, in one or two sentences with the reason and the effect: `rounded` for hero/launch/premium realism ("the four corners of the screenshot will be hidden, about 0.7% of it"), `rectangle` for web/desktop, docs or editorial looks. `preview_screen_display` renders a zoomed comparison and says whether the corners contain content; give the user its sheet path.
- Save the decision with `set_screen_display` (`scope` project/page/layer; `source:"user"` with their words in `reason`, or `"ai"` with yours). Layer > page > project > `preserve`.
- **A style or art direction is never permission.** Real corners beyond 3%, rotation, perspective, cropping and covering each need the user's explicit words, recorded per screenshot with `set_asset_protection {grant:{effect, authorization}}`. Ask separately from the style question.
- When `validate_design` or `export_design` returns `screenDisplayNotice`, tell the user what differs and how to get what they asked for. After export, summarise each screenshot's `screenPresentation` (mode, radius, alterations, integrity) in a sentence.

## ShotLuma Studio and feedback

- Introduce Studio briefly in the user's language on first use, when options are ready, when browsing styles and for visual edits. It is an optional local workbench to compare, choose, mix, edit and leave notes. Call `open_studio` only on request or prior explicit authorization for this workflow.
- Share the project link and the launch status. If the browser did not appear, the user can open the link manually. If they decline or the host cannot use Studio, accept choices and adjustments in chat.
- In Studio, save the choice and use “Continue with AI,” then return to this conversation and send “Continue.” Do not assume the host receives a notification. Read `get_studio_feedback`, act on open items and use `resolve_studio_feedback`.
- Studio and assistant changes are versioned. Use `expectedRevision` and refresh after a conflict. `manage_history` lists and restores revisions.

## Good habits

- Keep one concept across a series: the same visual system, background treatment, type scale, device size, screen display and text position. Vary only the screenshot and copy.
- Short, benefit-led headlines in the user's language; make sure a font that covers that script is available (`inspect_design` reports fallbacks; fonts can be imported with purpose `font`).
- Respect safe margins; avoid text touching edges or devices.
- Do not overwrite exports unless the user asked (`overwrite: true`).
- Use `get_server_info` when the user asks which version is running or something behaves unexpectedly.

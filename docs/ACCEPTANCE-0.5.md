# Interactive design workflow acceptance

The previous workflow treated candidate renders and Studio as optional follow-ups. A request that fixed the size and number of screenshots could go straight to export, and an assistant could implicitly treat its own direction as confirmed. The interactive workflow records the mode and decision in the existing project. Screenshot composition, preview rendering, promotion, history, Studio and collaboration use the existing engine and project.

## Demo

A fictional notes app supplies three protected screenshots. The brief specifies one portrait image with all three screenshots. The following renders share the source assets and required text.

![A cinematic, B editorial and C organic candidate renders](media/workflow/comparison.jpg)

| Option | Measured and visible differences |
|---|---|
| A · Cinematic Hero | Three equally spaced, aligned screens under a dark spotlight |
| B · Typography Driven | A large main screen at left, two smaller screens at right, and an editorial heading |
| C · Organic Art | An irregular arrangement with three relative sizes and separate planes and shadows |

The pairwise report classified the three device structures as `horizontal-array`, `asymmetric-1+2` and `freeform`. All three pairs differ in actual device arrangement. The other differences include art direction and space, typography, and background and light. Each preview is 540 × 960 on a 1080 × 1920 editable canvas.

In [Studio](media/workflow/studio.jpg), the test browser confirmed B and saved a handoff. The workflow continued by reading the persisted choice, promoting B with its original page ID and layers, refining its headline, validating and writing a 1080 × 1920 PNG and ZIP. [Refined output](media/workflow/final.jpg)

All three file hashes matched, each device used `preserve`, and the isolated-render comparison found zero covered pixels in each screenshot. The device layout downsamples the images. The existing fidelity suite separately verifies pixel-identical 1:1 image placement and uniform downscaling against the source.

Reproduce with `npx tsx examples/run-interactive-workflow.ts`.

## Advanced multi-device composition

Previously, the multi-screen path picked the grid with the largest smallest screen and returned early. Art direction could move the grid or restyle it, while the geometry comparison could still count those changes as a new structure. The planner now uses relative centers, size hierarchy and groupings to compare the actual devices, discounts whole-group translation and scaling, and tries another fitting structure for similar inferred options.

![Twelve rendered layouts with the same three protected screenshots and copy](media/workflow/devices-portrait.jpg)

The first eight layouts use no extra permissions. In the 1080 × 1920 run, all **28** pairs among those eight differed structurally. The safe fan, stack, perspective and close-up alternatives are shown in the last row. All twelve portrait renders and [eight 1440 × 1920 renders](media/workflow/devices-3x4.jpg) retained the same three files and copy. All 20 passed hash and isolated-render checks, with no unintended clipping, overlap, or text overflow. The shortest screen edge across these runs was about 175 px at 1080 × 1920 and 232 px at 1440 × 1920.

| Effect layout | Separate grant | Result without the grant |
|---|---|---|
| Fan spread | `rotation` for tilted screens | Follow the fan arc with upright screens. |
| Layered stack | `occlusion` for screens that will be behind others | Keep the direction of the steps and leave room between them. |
| Perspective planes | `perspective` for each tilted device | Offset the front-facing screens and angle the decorative planes. |
| Feature close-up | `crop` for the main screenshot | Enlarge the full main screen. The authorized variant keeps all full images and adds a separate detail. |

[Four separately authorized examples](media/workflow/devices-authorized.jpg) were rendered with grants on the fictional fixtures. Studio shows both variants for each effect layout. The tests also cover one to six screenshots, mixed phone, tablet and desktop proportions, square and widescreen canvases, inverted triangles, custom anchors, layout-only and style-only regeneration and stale revisions.

A dense set, conflicting freeform anchors, an unusually narrow safe area or excessive gap can need a compact gallery. The report names the effective plan and flags unmet readable size. If the selected geometry cannot hold every original, the planner reports that it cannot fit. An authorized inset is omitted when there is insufficient room for the full set and detail together.

Reproduce the sheets with `npx tsx examples/run-device-layouts.ts`. Add `--catalog` to write the 12 layout thumbnails and four authorized companion images. `npx tsx scripts/build-style-thumbnails.ts` still rebuilds the separate style, art and general composition samples.

## Preview timing

Windows x64, Node 24.16, local Playwright Chromium. The earlier interactive workflow benchmark at `d2942b4` used the same three pages, 1080 × 1920 canvas and source files for both paths, with Chromium warmed before each run. Its baseline used engine `4ba1f422` to create full-canvas previews and a comparison. The interactive path shared asset verification and one browser context, rendered at 540 × 960 and also created a comparison. Each path ran five times.

| Path | Wall time per run (ms) | Median |
|---|---|---:|
| Previous engine, full-size previews | 1750, 1782, 1708, 1693, 1704 | 1708 ms |
| Interactive preview, empty cache | 707, 731, 701, 702, 704 | 704 ms |
| Interactive repeat, same revision | 128, 130, 135, 127, 134 | 130 ms |

With the new arrangements, five warmed 960 px previews took 640, 630, 630, 632 and 627 ms (median **630 ms**), and repeat renders took 110, 123, 110, 110 and 114 ms (median **110 ms**). This run renders the new compositions. Import took 65 ms, candidate generation 44 ms including 15 ms of analysis, first preview with Chromium startup 806 ms, and full export 1070 ms. Repeat preview still verifies assets and builds the comparison sheet.

## Real Codex host

Codex CLI `0.173.0-alpha.4.1`, Windows, 2026-12-02, earlier interactive workflow at `d2942b4`. Installed the development plugin from a temporary local marketplace. The test read the installed `shotluma-design` Skill and used built-in MCP calls against the local development build. The existing standalone npm configuration took precedence over the test plugin’s MCP entry, so the successful trial overrode the MCP command for that invocation only. This multi-device update was tested through Studio and MCP rather than a second native Codex CLI trial.

Natural-language brief:

> 帮我做一张 1080 × 1920 的竖屏宣传图，screens 文件夹里的三张真机截图都放在同一张图里。项目放在当前目录的 promo 文件夹。

Excerpt from the successful host JSONL (paths and project IDs omitted):

| Actual host events | Observed result |
|---|---|
| Read the installed Skill; called `list_visual_styles` and `create_project` | `workflowMode: explore`, `workflowStage: brief_ready` |
| Called `list_art_directions`, `list_layout_styles`, `import_assets` and `generate_candidates` | Three protected sources and three editable candidates |
| Called `apply_operations`, `validate_design` and `render_preview`, then repeated those calls after adjustments | Validation was gated while the decision was pending. The preview returned `awaiting_selection`. |
| Wrote its final reply | Explained A/B/C, recommended A, linked the full local comparison, offered chat selection and invited Studio. The project had no recorded decision or exported file. No `open_studio` or `export_design` call appeared in the host log. |

The real-host trial stops at the user’s decision. Studio confirmation and handoff were separately exercised in Chromium, followed by MCP feedback readback in integration tests and the above demonstration export. The Codex desktop conversation UI, system browser dispatch on other operating systems and the other hosts listed in the compatibility matrix were outside this host run.

## Regression coverage

With the multi-device update, Windows checks passed for TypeScript, version consistency, plugin manifests, 128 unit tests, the production build and the full 174-test suite. The npm tarball installed cleanly and completed an MCP render/export self-test with 26 discoverable tools. All eight documented client configurations passed the separate stdio protocol smoke test in the earlier interactive workflow run.

- Interactive mode, the pending export gate, advice versus actual choice or delegation, chat fallback, mixed composition and art direction, reuse of confirmed visual systems, and continued compatibility for legacy projects and tool calls.
- Actual bilingual Studio UI, session and origin checks, repeated opens, stale revisions, separate screenshot permissions, simulated browser launcher failure with manual navigation, and Studio decision and handoff readback.
- Comparison failure preserves individual previews. Repeated identical requests use the revision-scoped cache. A size change uses a fresh raster.
- Existing rectangle, preserve and rounded rendering, source hashes, opacity/occlusion/stretch/crop checks, 1:1 fidelity and resampling tests.

The assistant records chat choices and delegation using the user’s words. Standard MCP tools do not authenticate the original chat transcript. Studio records decisions through its authenticated local session.

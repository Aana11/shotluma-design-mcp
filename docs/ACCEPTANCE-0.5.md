# Interactive design workflow acceptance

The previous workflow treated candidate renders and Studio as optional follow-ups. A request that fixed the size and number of screenshots could go straight to export, and an assistant could implicitly treat its own direction as confirmed. The interactive workflow records the mode and decision in the existing project. Screenshot composition, preview rendering, promotion, history, Studio and collaboration use the existing engine and project.

## Demo

A fictional notes app supplies three protected screenshots. The brief specifies one portrait image with all three screenshots. The following renders share the source assets and required text.

![A cinematic, B editorial and C organic candidate renders](media/workflow/comparison.jpg)

| Option | Measured and visible differences |
|---|---|
| A · Cinematic Hero | Centered composition, dark spotlight, sans-serif heading and framed screens |
| B · Typography Driven | Editorial headline, offset device grid, rule and outlined text against a paper-like background |
| C · Organic Art | Asymmetric composition, serif headline, soft textured light and layered organic shapes |

The pairwise report identified differences in composition, art direction and space, typography, and background and light. The largest geometry difference in each pair was 30, 23 or 16 percentage points of a canvas axis. Each preview is 540 × 960 on a 1080 × 1920 editable canvas.

In [Studio](media/workflow/studio.jpg), the test browser confirmed B and saved a handoff. The workflow continued by reading the persisted choice, promoting B with its original page ID and layers, refining its headline, validating and writing a 1080 × 1920 PNG and ZIP. [Refined output](media/workflow/final.jpg)

All three file hashes matched, each device used `preserve`, and the isolated-render comparison found zero covered pixels in each screenshot. The device layout downsamples the images. The existing fidelity suite separately verifies pixel-identical 1:1 image placement and uniform downscaling against the source.

Reproduce with `npx tsx examples/run-interactive-workflow.ts`. Use `npx tsx scripts/build-style-thumbnails.ts` to regenerate the 39 catalog thumbnails from fictional fixtures.

## Preview timing

Windows x64, Node 24.16, local Playwright Chromium. The comparison uses the same three pages, 1080 × 1920 canvas and source files, with Chromium warmed before each run. The baseline uses the previous engine from `4ba1f422` and creates three full-canvas previews and a comparison. The updated engine shares asset verification and one browser context, renders at 540 × 960 and also creates a comparison. Each path ran five times.

| Path | Wall time per run (ms) | Median |
|---|---|---:|
| Previous engine, full-size previews | 1750, 1782, 1708, 1693, 1704 | 1708 ms |
| Interactive preview, empty cache | 707, 731, 701, 702, 704 | 704 ms |
| Interactive repeat, same revision | 128, 130, 135, 127, 134 | 130 ms |

In the illustrated demo, import took 88 ms, candidate generation 50 ms (including 18 ms of asset analysis), first preview with browser startup 946 ms, and full export 1194 ms. Repeat preview still verifies the assets and builds the sheet. Pass the previous build's `dist/index.js` as the second argument of the demo script to repeat the benchmark, for example `npx tsx examples/run-interactive-workflow.ts .tmp <baseline-dist-index>`.

## Real Codex host

Codex CLI `0.173.0-alpha.4.1`, Windows, 2026-12-02. Installed the development plugin from a temporary local marketplace. The test read the installed `shotluma-design` Skill and used built-in MCP calls against the local development build. The existing standalone npm configuration took precedence over the test plugin’s MCP entry, so the successful trial overrode the MCP command for that invocation only. The earlier trial required a shell-based connection to the development server.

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

Windows checks passed for TypeScript, version consistency, plugin manifests, 123 unit tests, the production build and the full 160-test suite. The npm tarball installed cleanly and completed an MCP render/export self-test with 26 discoverable tools. All eight documented client configurations passed the separate stdio protocol smoke test.

- Interactive mode, the pending export gate, advice versus actual choice or delegation, chat fallback, mixed composition and art direction, reuse of confirmed visual systems, and continued compatibility for legacy projects and tool calls.
- Actual bilingual Studio UI, session and origin checks, repeated opens, stale revisions, separate screenshot permissions, simulated browser launcher failure with manual navigation, and Studio decision and handoff readback.
- Comparison failure preserves individual previews. Repeated identical requests use the revision-scoped cache. A size change uses a fresh raster.
- Existing rectangle, preserve and rounded rendering, source hashes, opacity/occlusion/stretch/crop checks, 1:1 fidelity and resampling tests.

The assistant records chat choices and delegation using the user’s words. Standard MCP tools do not authenticate the original chat transcript. Studio records decisions through its authenticated local session.

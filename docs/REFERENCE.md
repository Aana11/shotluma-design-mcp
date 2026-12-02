# ShotLuma Design — reference

Tools, project format, protection model, privacy, security, CLI and configuration. For installation see the [README](../README.md).

## MCP tools

| Tool | Purpose |
|---|---|
| `create_project` | Create `design.json` + `assets/ previews/ exports/` with one or more canvases of any size; optional per-project brand (object or `brand.json` path) and visual system. |
| `list_projects` | Find existing projects (folders with `design.json`) in the allowed directories, newest first, with name, path, page/asset counts and saved visual system. Read-only, no asset validation. |
| `open_project` | Load and schema-validate a project; check every asset exists and matches its SHA-256; report recoverability and the saved visual system. Read-only. |
| `delete_project` | Move a project folder to a `.shotluma-trash` folder next to it (recoverable). Requires `confirm` = the exact project name; allowed root folders are never moved. |
| `import_assets` | Copy files byte-for-byte (PNG, JPEG, WebP, GIF, SVG, TTF/OTF/WOFF/WOFF2) and record id, size, aspect, MIME, SHA-256, purpose (`screenshot`, `logo`, `image`, `background`, `decoration`, `font`) and protection. Never returns image bytes. |
| `list_visual_styles` | Visual style library (the look): `minimal`, `premium`, `tech`, `playful`, `editorial`, `soft`, `bold`, plus the `auto` / `custom` / `reference` direction entry points and the direction workflow. `detail: "summary"` for a cheap overview. Read-only. |
| `list_layout_styles` | Optional composition starting points, device frames and screen display modes. |
| `generate_layout` | Pure-geometry layout variants (`centered`, `side`, `split`, `duo`, `multi`, `grid`, `stagger`, `tilted`, `auto`) returned as editable operations; optionally applied to a page. Colors, fonts and device treatment come from the saved visual system; positions do not depend on it. |
| `apply_operations` | Atomic batch of structured edits: pages (including direction-preview flags), canvas, background, layers (add/update/remove/reorder/group/ungroup), text, frames, asset replacement, brand, visual system, protection grants. All-or-nothing. |
| `inspect_design` | **Read** the design as data (no file written): layer tree with browser-measured bounds, text lines/overflow, font usage, overlaps, screenshot display scale and screen display, asset status, issues. `layerIds` returns just those layers with their full stored spec. |
| `render_preview` | **Look** at the design: same renderer as export. Writes PNGs to `previews/`, returns measurements/font report/issues. `comparisonSheet: true` also writes one side-by-side PNG of the rendered pages for comparing directions. Image content only on request (see privacy). |
| `validate_design` | **Gate** before export: `exportReady` plus errors / warnings / suggestions / info, including pixel-level protected-content verification and visual-system consistency. |
| `export_design` | Exact-size PNG, ZIP and/or an editable project copy. Managed explore and guided require a recorded choice and promotion, and accept only formal pages. Existing unmanaged calls can still explicitly name preview pages. |
| `get_server_info` | Running version, supported project schema version, Node/platform, allowed directories, default workspace, browser status; `selfTest: true` runs a minimal render + PNG export in a temp folder. Read-only. |
| `list_art_directions` | *(0.4)* The four-dimension art-direction system: 10 art directions, 8 compositions, 6 presentations (visual styles via `list_visual_styles`), with principles, fit, primitives and which expressions need a permission. See [ART-DIRECTION.md](ART-DIRECTION.md). |
| `set_workflow_mode` | Reopen or change the workflow on a project at the user's request. Pass `mode`, `userRequest` and ideally `expectedRevision`. |
| `generate_candidates` | Three editable previews by default, sharing canvas, screenshots and required copy in explore. Returns actual layout differences and lists protection adaptations in `degraded`. |
| `manage_candidates` | *(0.4)* `list`, `select` (saves the combination to `visualSystem.art`), `reject`, `promote` (optionally in place of the source page), `mix` (combine dimensions of candidates), `remove`. |
| `compose_series` | *(0.4)* Build or rebuild several pages with one combination (shared light, material, type, palette; `continuous-story` = one panorama across pages). |
| `preview_screen_display` | *(0.4)* Zoomed real-render comparison of original / rectangle / preserve / rounded (now and if permitted) for one device, with the hidden area outlined and an analysis of the screenshot's corners. Writes one sheet to `previews/`. |
| `manage_history` | *(0.4)* `list`, `undo`, `redo`, `restore {revision}`. Append-only: earlier states are saved as new revisions; permissions are not rolled back. |
| `open_studio` / `get_studio_state` / `close_studio` | *(0.4)* Start, inspect and stop the optional local Studio (see [STUDIO.md](STUDIO.md)). |
| `get_studio_feedback` / `resolve_studio_feedback` | *(0.4)* Read the user's persisted Studio notes, choices, mixes, permissions and hand-offs (optional long-poll with `since` + `waitSeconds`); mark them handled with a reply. |

Also: resource `shotluma://guidelines` (design guide), resource `shotluma://visual-styles` (style library as JSON), resource `shotluma://operations` (operation reference), prompt `design_workflow`, and server `instructions` for clients that show them.

## Recommended workflow

- For a new conversation pass `workflowMode` to `create_project`. Use `explore` for an open visual brief, `fast` for a complete visual specification or explicit delegation, and `guided` for requested guidance or a consequential ambiguity. Calls that omit the field use legacy behavior. Reuse an existing confirmed `visualSystem`.
- In explore, import originals, run `generate_candidates`, then call `render_preview` for the active round and comparison. Offer Studio on request or selection in chat. `maxSide` controls raster size (candidate default 960) while `canvasWidth` and `canvasHeight` report the editable canvas. Partial failures include individual files and `previewFailures` or `comparisonFailure`. Returning full images still requires explicit consent.
- Use `manage_candidates select` with `by:"user"` and their words in `note`, or `by:"ai"` and the user's quoted `delegatedByUser`. Then call `promote`, which replaces the source page by default in interactive workflows. The candidate's layers and page ID persist. Mix accepts `composition`, `artDirection`, `presentation`, `secondaryArtDirection` and `visualStyles` (candidate ID or explicit style IDs).
- Related results expose `workflowMode`, `workflowManaged`, `workflowStage`, `requiresUserDecision`, `candidateCount`, `activeCandidateIds`, `nextActions`, `studioRecommendation` and `designDecisionSummary`. Confirmation identifies the selected page, round, decision revision and source. Import, generation, preview and export expose `timingMs`.
- Refine the promoted page, then use `validate_design` and `export_design`. Managed full-project validation records the checked revision. Export reports keep the decision, screenshot presentation, hash and pixel checks. Export results also return the editable project path. `DESIGN_DECISION_REQUIRED` and `CANDIDATE_PREVIEW_ONLY` explain a closed export gate.
- Catalog tools return neutral sample JPEGs via MCP `resources/read` at `shotluma://catalog/{dimension}/{id}`. Studio shows the same sample renders. Use `set_screen_display` to capture display preferences and record any protected edit permission separately.
- `open_studio` reports the listener and browser launcher separately, returns the authenticated local URL and project ID, and supplies a manual link or chat fallback. When the user says “Continue” in chat, read `get_studio_feedback` and resolve handled notes. [Studio guide](STUDIO.md)

### Multi-device input

Pass `combos[].deviceLayout` to `generate_candidates` or `combo.deviceLayout` to `compose_series`. For example, `{ "id": "asymmetric", "primaryAssetId": "as_notes", "heroWeight": 1.65, "gap": 36, "minSide": 160, "frame": "thin" }`. `region` is normalized to the product area after reserving copy. `freeform` accepts `anchors` with `assetId`, `x`, `y` and optional `weight`. `detailCrop` uses normalized source coordinates. Parameters describe placement. Permissions come from the project's asset grants.

`manage_candidates mix` accepts a device layout ID, a candidate ID or a full layout object. You can keep `deviceLayout` unchanged while changing `visualStyles`, or keep the art direction and choose a different arrangement. Candidate results include requested and effective layouts, the main screenshot, smallest screen size, and applied or missing effects. The `deviceArrangement` comparison reports normalized geometry alongside the broader visual comparison. See the `deviceLayouts` catalog and `shotluma://catalog/device/{id}` for rendered examples.

## Example prompt

> 使用 `~/work/shots` 目录中的三张应用截图，制作一张 1080×1920 的极简产品宣传图。自行设计构图、字体、背景及装饰，保留截图中的全部文字和 UI，不裁剪、不拉伸、不重新绘制截图。先生成预览并检查布局，修正问题后导出 PNG，同时保存可重新编辑的设计工程。

> Use the three app screenshots in `~/work/shots` to make a minimal 1080×1920 promo image. Choose the composition, type, background and decoration yourself. Keep every word and UI element of the screenshots: no cropping, stretching or redrawing. Preview and check the layout first, fix problems, then export a PNG and keep the editable project.

The seven designs in [`examples/showcase/`](../examples/showcase) were produced exactly this way over MCP stdio by [`examples/run-showcase.ts`](../examples/run-showcase.ts): single device (1080×1920), two devices side by side (1920×1080), three devices (1290×2796, started from `generate_layout`), landscape product intro with a browser frame (1920×1280), tablet with a 3D frame and Japanese copy (1080×1350), a three-page Chinese series with shared visual system (PNG + ZIP + project copy), and a free composition without presets (1200×1500).

## Design project format

```
project/
├── design.json   complete re-editable design (schemaVersion 1, or 2 when 0.4 features are used)
├── assets/       imported files, byte-identical to the sources (as_<id>.<ext>)
├── previews/     render_preview output
├── exports/      export_design output (timestamped folders, each with shotluma-export-report.json)
└── .shotluma/    0.4: history/ (one snapshot per revision + index), collab.json (Studio notes and
                  choices), backups/ (design.json copies taken before a v1→v2 upgrade), lock
```

**Schema versions.** 0.4 reads v1 and v2. A project is saved as v1 unless it uses a v2 feature (path layers, blend/blur/mask, glass, conic gradients, grain, gradient or vertical text, screen-display preferences, candidates, `visualSystem.art`), so projects edited without them stay readable by 0.3. The first time a project becomes v2 the original `design.json` is copied to `.shotluma/backups/`. 0.3 refuses a v2 project with `SCHEMA_TOO_NEW` instead of silently dropping fields.

```jsonc
{
  "schemaVersion": 1, "id": "pr_x1y2z3", "name": "Promo", "revision": 7,
  "brand": null,                                   // or a brand object (per project)
  "assets": [{
    "id": "as_ab12cd34", "name": "home.png", "file": "assets/as_ab12cd34.png",
    "mime": "image/png", "width": 1080, "height": 2340, "aspectRatio": 0.461538,
    "bytes": 203018, "sha256": "…", "purpose": "screenshot",
    "protection": { "enabled": true, "grants": {} },
    "edges": { "top": ["#f4f5f7", …], "bottom": […], "left": […], "right": […] }
  }],
  "pages": [{
    "id": "pg_…", "name": "Hero", "width": 1080, "height": 1920,
    "background": { "type": "solid", "color": "#F5F2EC" },
    "layers": [
      { "id": "phone", "type": "device", "frame": "phone", "assetId": "as_ab12cd34",
        "x": 245, "y": 610, "width": 590, "height": 1239.4, "rotation": 0, "opacity": 1,
        "frameOptions": { "color": "#1B1B1D", "screenDisplay": "preserve", "screenCorners": "auto", "buttons": true, "depth": 0 } },
      { "id": "headline", "type": "text", "text": "Every idea,\nin one place.",
        "x": 80, "y": 236, "width": 920, "style": { "fontFamily": "Segoe UI, sans-serif", "fontSize": 96, "fontWeight": 800, "color": "#1A1A1A", "align": "center" } }
    ]
  }],
  "audit": [ { "at": "…", "action": "set_asset_protection", "detail": "…" } ]
}
```

- All coordinates are **canvas pixels** of their page; layer order = paint order.
- Layer types: `image`, `text` (with structured word `highlights`, optional box), `shape` (rect, ellipse, pill, triangle, diamond, star, burst, spark, blob, arch, ring, line, arrow, wave), `device`, `group` (children relative to the group).
- Fills are colors or linear/radial gradients; shadows, strokes, opacity, rotation, background patterns (dots, grid, diagonal, waves).
- Ids are stable; asset paths are relative, so a project folder can be moved anywhere and reopened.
- Writes are atomic (temp file + rename, retried on transient Windows locks). Every batch increments `revision`; `expectedRevision` gives optimistic locking. In 0.4 every load-modify-save also holds a cross-process lock (`.shotluma/lock`, stale locks from crashed processes are replaced) and records a history snapshot with who made the change.

## Visual styles and the project visual system

Composition (where things go) and the look (how they feel) are separate. `list_layout_styles` / `generate_layout` handle composition; `list_visual_styles` describes the look.

| Style | 中文 | Typical fit |
|---|---|---|
| `minimal` | 极简主义 | Utilities, clean UIs, thumbnail-legible store screenshots |
| `premium` | 高端质感 | Paid/pro products, finance, wellness, launch heroes |
| `tech` | 科技未来 | Developer, AI, data, security products |
| `playful` | 活力创意 | Consumer, social, lifestyle, campaigns |
| `editorial` | 编辑排版 | Reading, content, education, brand storytelling |
| `soft` | 柔和自然 | Health, calm, home, food, parenting |
| `bold` | 大胆视觉 | Launches, sports, promotions, scroll-stopping ads |

Each style gives suitable scenarios, cues in a brief, visual traits, color, typography, composition, background, decoration and device guidance, things to avoid, and parameter ranges (contrast, headline weight/scale/tracking, margins, decoration density, shape vocabulary, preferred screen display, shadow character). They are guidance, not templates: no style fixes a brand palette, a font, a product category or any product's own visual language, and there is no project-wide default style.

Direction entry points besides the library: `auto` (the AI decides and states why), `custom` (the user describes it), `reference` (principles extracted from something the user shares; logos, trademarks and distinctive artwork are never copied).

**Workflow.** If the user named a style or asked to generate directly, the assistant skips the questions. Otherwise it recommends 2–3 directions in plain text and lets the user pick, mix, describe their own, share a reference or delegate. To compare, it builds one cheap preview page per direction (`preview: {direction, label}`), renders them with this engine (`render_preview {comparisonSheet: true}` writes one side-by-side PNG), and waits for the choice. Screenshots are never redrawn by an image generator. Nothing here depends on client-specific UI.

**Saved system.** The decision is stored in `design.json` as `visualSystem` (via `set_visual_system`): direction, base styles, status and the user's confirmation, palette roles, heading/body/accent type, background, decoration, device frame + `screenDisplay`, margins and rules. `open_project`, `inspect_design` and `generate_layout` read it, so later pages, re-edits and series keep the same design language. `validate_design` adds suggestions (`STYLE_FONT_DRIFT`, `STYLE_DEVICE_DRIFT`) when a confirmed system is not followed.

```json
{ "op": "set_visual_system", "visualSystem": {
  "direction": "preset", "styles": ["premium", "editorial"], "status": "confirmed",
  "confirmation": "User: \"2 + 3, darker\"",
  "palette": { "background": "#111214", "text": "#F3F0EA", "mutedText": "#B8B2A7", "accent": "#C8A46B" },
  "typography": { "heading": { "fontFamily": "Georgia, serif", "fontWeight": 500, "letterSpacing": -0.02 },
                  "body": { "fontFamily": "Inter, sans-serif" } },
  "device": { "frame": "phone", "screenDisplay": "rounded" },
  "decoration": { "density": "low" }, "rules": ["At most one highlighted word per page"] } }
```

(The colors above are an example of what an assistant derives for one product, not a preset.)

## Brand configuration

Optional, per project, never global. Pass an object or a path to a JSON file to `create_project`, or set it later with `{"op":"set_brand"}`:

```json
{
  "name": "Example Product",
  "colors": { "primary": "#2563EB", "background": "#FFFFFF", "text": "#171717" },
  "fonts": { "heading": "sans-serif", "body": "sans-serif" },
  "style": { "keywords": ["minimal", "clean"], "logoProtection": true, "screenshotProtection": true }
}
```

See [`examples/brand.example.json`](../examples/brand.example.json). Without a brand, nothing is themed: the AI picks palette and type from the request and the screenshots (layout output uses neutral placeholders and says so).

## Device frames and screen display

Frames are **program-drawn** (CSS/SVG). No bitmap device mockups, no brand-specific devices. `none`, `thin`, `phone`, `tablet`, `laptop`, `browser`, `window`; options: body `color`, `bezel`, `cornerRadius`, `screenRadius`, `buttons`, `depth` (3D edge), `chromeColor`, `addressText`, `screenColor`, `shadow`, and an authorized `perspective`.

The **screen always takes the screenshot's own aspect ratio**. Frames never force a ratio and never stretch.

Corners are concentric (body radius = display radius + bezel). The user-facing choice is `frameOptions.screenDisplay`:

| `screenDisplay` | 中文 | Result | Screenshot pixels |
|---|---|---|---|
| `rectangle` | 原始矩形展示 | Square display filled edge to edge by the screenshot. The body keeps rounded outer corners only as far as the bezel can hide the display's square corners. | **none cut** |
| `preserve` (default) | 完整保留截图 | Realistically rounded display. The screenshot sits just inside it (inset = r·(1−1/√2)), so its square corners fall within the rounded display. The thin band around it is painted with colors sampled from the screenshot's own edges. | **none cut** |
| `rounded` | 真实设备圆角展示 | Real device display corners applied to the screenshot itself (phone-class ≈ 13.5% of the short side, tablets ≈ 3%, laptop lids top corners only, browser/window bottom corners), body concentric with it. With a screenshot present the display paints nothing of its own, so the anti-aliased corner blends into the bezel or canvas. | corners cut; on protected screenshots **requires the `cornerRadius` grant**, otherwise capped at 3% of the short side and reported as `ROUNDED_DISPLAY_CAPPED` |

**0.4 — who decides:** device layer choice > page (`page.screenDisplay`) > project (`visualSystem.screenDisplayPreference`) > safe default `preserve`, set with `set_screen_display {scope, pageId?, layerId?, mode|null, source, reason}`. A choice is a preference, never a permission. Every read/validate/export result includes `screenPresentation` (requested vs drawn, source, reason, radius, hidden area, alterations, permissions, integrity) and `screenDisplayNotice` when they differ. Details: [ART-DIRECTION.md](ART-DIRECTION.md#screenshot-display).

`screenCorners` (`auto` / `inset` / `clip`) is the older low-level knob and still works: `auto`/`inset` = `preserve`; `clip` rounds the screenshot with the frame's concentric radius exactly as in 0.2. `screenDisplay` wins when both are set. `inspect_design` reports the effective `screenDisplay`, the applied corner radius and, when capped, the requested radius.

## How content protection works

Protection is enforced by the data model and the renderer, not by prompt wording. Screenshots and logos are protected by default.

| Layer | Guarantee |
|---|---|
| Import | Bytes copied verbatim; SHA-256 of source before/after and of the copy must match; never decoded and re-encoded. SVGs with scripts, handlers, entities, `foreignObject` or external references are rejected, never rewritten. |
| Operations | Every batch is checked as a whole. Protected assets may only move, scale uniformly and change stacking order. `fill` stretch is impossible; crop/cover, rotation (including via parent groups), perspective, opacity < 1, and logos inside device screens are rejected unless a matching **grant** (with the user's quoted authorization, recorded in `audit`) exists. |
| Renderer | Assets are served to the browser only from the project, by id, with SHA-256 re-verified on every request (modified file → render refused). Original bytes go straight to Chromium; there is no JPEG/WebP intermediate. |
| Validation / export gate | Protected content cut by the canvas edge → error. Anything painted over it → error (geometric check plus pixel proof). **Pixel proof:** each protected layer is rendered in isolation with identical transforms; every fully opaque pixel of that reference must be identical in the final render, which catches overlapping layers *and* shadows cast onto a screenshot. |
| Source comparison | 1:1 at integer position → the exported region must equal the decoded file **exactly** (tested). Uniform scale → compared to a Lanczos resample by PSNR (resampling is expected; it is never called "identical"). Rotation/perspective → occlusion proof only. |

Three things are reported separately: (1) **file byte integrity** (SHA-256), (2) **rendered content fidelity** (occlusion proof and 1:1 equality), (3) **normal resampling** from scaling or transforms.

Grants (`rotation`, `perspective`, `crop`, `occlusion`, `cornerRadius`) are opt-in effects the user asked for:

```json
{ "op": "set_asset_protection", "assetId": "as_ab12cd34",
  "grant": { "effect": "rotation", "authorization": "User: \"tilt the phone a little\"" } }
```

## Privacy and image transfer

- The server is local and talks to the client over stdio. It opens a network port only while the optional Studio runs, and then only on 127.0.0.1 with a random port and a one-time key. No telemetry, no remote config. See [PRIVACY.md](PRIVACY.md).
- **A local MCP server does not mean the client's model is local.** Anything returned to the client may be uploaded to a remote model.
- `import_assets`, `inspect_design` and `validate_design` never return image bytes.
- `render_preview` writes PNGs to disk and returns **no image** by default.
  - `returnImage: "layout"` returns a downscaled preview with protected screenshots/logos replaced by labelled placeholders.
  - `returnImage: "full"` requires `userConsent` (the user's words). The consent is logged in the project's `audit`. Start the server with `--no-image-return` to disable image return completely.
- Clients that cannot receive images can work entirely from the structured measurements.

## Security model

- File access is limited to `--allow` directories (plus client roots). Paths are realpath-resolved, so symlinks/junctions pointing outside are refused. Project-internal references cannot escape the project (`..`, absolute and drive paths are rejected).
- Chromium runs headless in a fresh context per render. Every request except the renderer's private origin is aborted, and the page has a `default-src 'none'` CSP and contains no script. Colors are schema-validated (hex/rgb only), font names filtered, all text escaped, so project content cannot inject markup or CSS.
- No user-supplied code is executed. `apply_operations` accepts only schema-validated structured operations.
- stdout carries only MCP messages; logs go to stderr without image data or environment values.
- Configurable limits: canvas side/pixels, asset bytes/pixels, layers per page, operations per batch, assets per import, pages per export, render timeout.
- Existing output files are never overwritten unless `overwrite: true`; exports go to new timestamped folders by default.
- Studio (0.4): loopback only, random port, one-time key → HttpOnly SameSite=Strict cookie, Host/Origin/Sec-Fetch-Site checks, CSRF header, JSON-only bodies with a size limit, strict CSP and no external resources, project handles only for allowed folders, a whitelist of edits (it cannot switch protection off), `expectedRevision` on every edit. See [STUDIO.md](STUDIO.md).
- Fidelity reference renders keep other layers in the page at 1% opacity instead of hiding them, so compositing effects elsewhere on the page put the final and the reference render on the same compositing path; anything drawn over a screenshot still differs by 99% of its strength.

## Fonts

`fontFamily` is a CSS family list. Use installed fonts, or import font files with `purpose: "font"` and `fontFamily: "Brand Sans"`. Text is measured after `document.fonts.ready`. The renderer asks Chromium (via CDP) which **platform fonts actually drew each text layer** and reports:

- `FONT_MISSING`: none of the requested fonts available.
- `FONT_FALLBACK`: primary font not used.
- `FONT_PARTIAL_FALLBACK`: e.g. Latin font plus a CJK fallback for Chinese glyphs.

`shotluma-design-mcp doctor` lists which common families exist on the machine. For reproducible output across machines, import the font files into the project.

## CLI

```bash
shotluma-design-mcp [serve] [--allow DIR]... [--browser EXE] [--no-image-return]   # MCP server (default)
shotluma-design-mcp setup [--no-download] [--skip-render]   # idempotent first-run initialisation
shotluma-design-mcp doctor                 # read-only: Node, browser, render/export self-test, fonts
shotluma-design-mcp info                   # version, paths, allowed directories (JSON)
shotluma-design-mcp allow <dir>            # persistently allow a folder (user config file)
shotluma-design-mcp disallow <dir>         # revoke it
shotluma-design-mcp allowed                # list persistent grants
shotluma-design-mcp install-browser        # download the matching Chromium
shotluma-design-mcp validate <project>
shotluma-design-mcp render   <project> [--page ID]
shotluma-design-mcp export   <project> [--out DIR] [--zip] [--project-copy] [--overwrite]
shotluma-design-mcp version
```

Without a global install, prefix with `npx -y shotluma-design-mcp@<version>`. Every command except `serve` prints JSON on stdout; progress goes to stderr.

The engine is also a library (`import { DesignService } from 'shotluma-design-mcp'`), independent of MCP. The pure-JavaScript dependencies are bundled into `dist/`; TypeScript users of the library types also need `zod` and `@modelcontextprotocol/sdk` installed.

## Configuration

| Variable / flag | Default | Meaning |
|---|---|---|
| `--allow DIR` / `SHOTLUMA_ALLOWED_DIRS` (path-delimited) | see [allowed directories](#allowed-directories) | readable/writable roots |
| `SHOTLUMA_WORKSPACE` | `Documents/ShotLuma` | default design workspace (always allowed) |
| `SHOTLUMA_NO_DEFAULT_WORKSPACE=1` | off | do not allow the default workspace |
| `SHOTLUMA_CONFIG_DIR` / `SHOTLUMA_CACHE_DIR` | platform default | user config / cache folders |
| `--browser EXE` / `SHOTLUMA_BROWSER_PATH` / `browserPath` in config.json | auto-detect | Chromium/Chrome/Edge executable |
| `--no-image-return` / `SHOTLUMA_DISABLE_IMAGE_RETURN=1` | off | never return image content |
| `SHOTLUMA_LOG_LEVEL` | `info` | `debug`/`info`/`warn`/`error` (stderr) |
| `SHOTLUMA_MAX_CANVAS_SIDE` / `_CANVAS_PIXELS` | 8192 / 40 000 000 | canvas limits |
| `SHOTLUMA_MAX_ASSET_BYTES` / `_ASSET_PIXELS` | 50 MB / 100 MP | asset limits |
| `SHOTLUMA_MAX_LAYERS_PER_PAGE` / `_OPERATIONS` / `_ASSETS_PER_IMPORT` / `_PAGES_PER_EXPORT` | 500 / 500 / 100 / 50 | batch limits |
| `SHOTLUMA_PREVIEW_MAX_SIDE` | 1024 | size of images returned through MCP |
| `SHOTLUMA_CANDIDATE_PREVIEW_MAX_SIDE` | 960 | default candidate raster long edge (64–2048 px) |
| `SHOTLUMA_RENDER_TIMEOUT_MS` | 60000 | per render |

### Allowed directories

The server reads and writes only inside allowed directories. When started by the CLI (`serve`), they are:

1. `--allow` flags and `SHOTLUMA_ALLOWED_DIRS`; if neither is given, the working directory the client starts the server in — unless that is a filesystem root, the home folder itself, or a package/plugin installation folder;
2. folders granted with `shotluma-design-mcp allow <dir>` (stored in the user config file);
3. the default workspace (`Documents/ShotLuma`);
4. MCP roots announced by the client (added at runtime).

The whole disk or home folder is never allowed implicitly; `allow` refuses them without `--force`.

### File locations

| What | Windows | macOS | Linux |
|---|---|---|---|
| Plugin (Codex) | `~/.codex/plugins/cache/shotluma/shotluma-design/<version>` | same | same |
| Plugin (Claude Code) | `~/.claude/plugins/cache/shotluma/shotluma-design/<version>` | same | same |
| Engine package (npx) | npm cache `_npx/<hash>` | same | same |
| User config | `%APPDATA%ShotLumaconfig.json` | `~/Library/Application Support/ShotLuma/config.json` | `$XDG_CONFIG_HOME/shotluma/config.json` |
| Chromium | `%LOCALAPPDATA%ms-playwright` (shared) | `~/Library/Caches/ms-playwright` | `~/.cache/ms-playwright` |
| Cache | `%LOCALAPPDATA%ShotLumaCache` | `~/Library/Caches/ShotLuma` | `$XDG_CACHE_HOME/shotluma` |
| Default workspace | `DocumentsShotLuma` | `~/Documents/ShotLuma` | `$XDG_DOCUMENTS_DIR/ShotLuma` or `~/Documents/ShotLuma` |
| Temporary renders | OS temp folder, deleted after use | same | same |

Plugin and package folders are replaced on update and removed on uninstall; nothing the user creates is stored there. Projects (`design.json`, `assets/`, `previews/`, `exports/`) live wherever the user creates them.

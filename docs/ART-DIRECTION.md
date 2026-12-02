# Art direction and screenshot display (since 0.4)

ShotLuma 0.4 describes a design with four independent dimensions. Any combination is valid; each is design knowledge **and** a procedural implementation that outputs ordinary, editable layers.

| Dimension | Decides | Where |
|---|---|---|
| Visual style | Palette relationships, type character, contrast, decoration density | `list_visual_styles` (minimal, premium, tech, playful, editorial, soft, bold) |
| Composition | Where the product, the copy and supporting zones sit | `list_art_directions` → `compositions` |
| Art direction | Space, light, material and typographic attitude | `list_art_directions` → `artDirections` |
| Presentation | How the screenshots appear | `list_art_directions` → `presentations` |

Colors are derived from the product's own screenshots (or the saved visual system), never from a built-in brand. Fonts are installed system fonts chosen per platform, with a CJK family first when the copy is Chinese, Japanese or Korean.

## Art directions

| Id | Name | 中文 | Expression | Default composition / presentation |
|---|---|---|---|---|
| `cinematic-hero` | Cinematic Hero | 电影感主视觉 | Darkness, one light beam, rim glow, film grain, contact shadow | hero-center / device-hero |
| `floating-layers` | Floating Layers | 悬浮层次 | Depth planes: blurred orbs, frosted glass, layered shadows | layered-depth / card-stack |
| `typography-driven` | Typography Driven | 文字主导 | Display-size headline, outline echo, editorial side column, rules | type-grid / device-hero |
| `product-sculpture` | Product Sculpture | 产品雕塑 | Studio sweep, pedestal, key light, contact shadow | hero-center / device-hero |
| `feature-focus` | Feature Focus | 功能聚焦 | Spotlight, numbered callouts with leader lines that stop at the device | offset-hero / feature-callout |
| `creative-collage` | Creative Collage | 创意拼贴 | Paper grain, torn scraps, tape, stickers, cut-out headline | collage-board / frameless-card |
| `future-material` | Future Material | 未来材质 | Iridescent conic glow, perspective grid floor, glass, gradient text | diagonal / device-hero |
| `neo-brutalism` | Neo Brutalism | 新粗野主义 | Flat color blocks, thick outlines, hard offset shadows, stickers | split-band / device-hero |
| `continuous-story` | Continuous Story | 连续叙事 | One panorama across a series: travelling gradient, ribbon across page edges, chapter numbers | panorama / screen-sequence |
| `organic-art` | Organic Art | 有机艺术 | Seeded smooth blobs, contour lines, grain, soft serif | offset-hero / device-hero |

Compositions: `hero-center`, `offset-hero`, `split-band`, `diagonal`, `layered-depth`, `type-grid`, `collage-board`, `panorama`. Presentations: `device-hero`, `device-pair`, `frameless-card`, `card-stack`, `feature-callout`, `screen-sequence`. A `secondaryArtDirection` lends its light and material (not its structure or copy) to a primary one.

### Rendering primitives (schema v2)

Path layers (SVG path data, commands and numbers only), conic gradients, film grain, extra layered shadows, blend modes, blur, gradient alpha masks, frosted glass (`backdropBlur`), gradient-filled text and vertical CJK text. Blend modes, blur and masks are refused on protected screenshots and on groups that contain them (`PROTECTED_EFFECT`). The composer never puts frosted glass under a product (it measurably alters the screenshot's rasterization), and the export gate's pixel comparison checks every page.

### Candidates and series

1. Start a new open visual brief in `explore` and run `generate_candidates`. It defaults to three options on one canvas with the same protected assets and required copy. The response includes measured layout positions as percentages of the canvas and the dimensions where the options differ. A round keeps art directions distinct.
2. Run `render_preview` to get real previews and a comparison sheet. Offer Studio and plain chat for choosing. A multi-screen interactive brief keeps every screenshot upright and separate. Use `manage_candidates mix` to combine A's composition with C's art direction or keep the composition and change the styles. Render mixed options before confirmation.
3. Confirm the actual choice or explicit delegation, then promote that page and refine it. `compose_series` builds the remaining pages with that combination. Offset compositions alternate sides and `continuous-story` slices one panorama across the pages.

### Multi-device arrangement

The device arrangement is an additional control inside the composition. For example, pair an editorial art direction with a center hero, an asymmetric layout or a diagonal flow. The planner fits each screenshot proportionally, reserves copy space and places decorative depth behind the screens. `list_art_directions` lists the twelve device layouts, their rendered samples and safe alternatives.

The comparison checks relative centers, horizontal and vertical groupings, and size hierarchy. Two arrangements with the same relative centers and sizes compare the same after moving or uniformly scaling the group. Explore can try another fitting arrangement when two inferred options are too close. Explicit layouts are reported as rendered. A constrained plan can report an undersized screen or use a compact gallery while keeping the full screenshot set.

### Art direction is never permission

Expressions that would tilt, turn, crop, overlap or round a protected screenshot are used only when the user granted that effect for every screenshot involved. Otherwise the composer uses the upright, uncovered version and lists what it toned down in `degraded` (shown in Studio and returned by the tools).

## Screenshot display

| Mode | 中文 | What the user sees | Cut |
|---|---|---|---|
| `rectangle` | 原始矩形 | The screenshot exactly as captured | nothing |
| `preserve` | 完整保留（默认） | A realistic rounded screen with the whole screenshot inside it | nothing |
| `rounded` | 真实设备圆角 | Real device corners cut into the screenshot | corner pixels (≈ 0.7% of a phone screenshot) |

**Precedence:** device layer choice > page choice (`page.screenDisplay`) > project preference (`visualSystem.screenDisplayPreference`) > safe default `preserve`. Each choice records who made it (`user`, `ai`, `art-direction`) and why. Set it with `apply_operations → set_screen_display {scope, pageId?, layerId?, mode | null, source, reason}`.

**Preference ≠ permission.** Choosing `rounded` at any level grants nothing. On a protected screenshot without the user's `cornerRadius` grant the corners stay limited to 3% of the shorter side, `ROUNDED_DISPLAY_CAPPED` is reported, and `screenDisplayNotice` tells the assistant to tell the user.

**Recommending a mode:** with no answer or "just generate", use `preserve` without asking. Web/desktop products, docs and editorial looks suit `rectangle`. Hero, launch, premium and sculpture visuals suit `rounded` if the corners hold no content — `preview_screen_display` renders the zoomed comparison and analyses the screenshot's own corners (`plain` / `some-content` / `content`) — and only after the user grants the cut.

**Transparency:** `inspect_design`, `render_preview`, `validate_design`, `export_design` (and the export report file) and the Studio panel return, per screenshot: requested and drawn mode, level and who chose it, reason, actual corner radius and hidden area, rotation / perspective / crop / covered / opacity / scale and resampling, recorded permissions, file hash check and pixel check.

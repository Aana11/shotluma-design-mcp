# Design gallery

Every image here was rendered by the ShotLuma engine through its MCP tools, from **unmodified screenshots of the 番迹 app**. The design decisions (copy, palette, type, composition) were written by an AI assistant and are replayed by [`build.ts`](build.ts). No image model was used, and no screenshot was redrawn.

> The 番迹 screenshots are used only to make these README images. They are **not** in the repository, and neither are the editable projects that contain copies of them. The README images rendered from them are not MIT-licensed. See [ASSET_LICENSES.md](../../ASSET_LICENSES.md#fanji-readme-images). To reproduce a case, use your own screenshots or the MIT demo screens in [`sources/demo/`](sources/demo/).

## Cases

| | Case | Style | Canvas | Screen display | Protection checks | Permissions |
|---|---|---|---|---|---|---|
| <img src="../../docs/media/gallery/01-minimal.jpg" width="160"> | **[Minimal — App Store hero](01-minimal/prompt.md)**<br>极简 — 应用商店首图 | minimal | 1290×2796 | preserve ×0.62 | 1 protected layer(s), 0 of 1,429,384 pixels covered; sources byte-identical: yes | — |
| <img src="../../docs/media/gallery/02-dark-premium.jpg" width="160"> | **[Dark Premium — annual awards](02-dark-premium/prompt.md)**<br>暗色高级 — 年度年鉴 | premium | 1290×2796 | rounded ×0.65 | 1 protected layer(s), 0 of 1,598,304 pixels covered; sources byte-identical: yes | `cornerRadius` — User: "Real device rounded screen corners are fine." |
| <img src="../../docs/media/gallery/03-gradient.jpg" width="160"> | **[Gradient — social post](03-gradient/prompt.md)**<br>渐变 — 社交媒体帖子 | bold + playful | 1080×1350 | preserve ×0.27 | 2 protected layer(s), 0 of 565,444 pixels covered; sources byte-identical: yes | — |
| <img src="../../docs/media/gallery/04-editorial.jpg" width="160"> | **[Editorial — news feature](04-editorial/prompt.md)**<br>编辑排版 — 资讯功能图 | editorial | 1080×1350 | rectangle ×0.34 | 1 protected layer(s), 0 of 437,400 pixels covered; sources byte-identical: yes | — |
| <img src="../../docs/media/gallery/05-bento.jpg" width="160"> | **[Bento — feature overview banner](05-bento/prompt.md)**<br>Bento 便当格 — 功能概览横幅 | minimal + tech | 1920×1080 | preserve ×0.26 | 2 protected layer(s), 0 of 510,496 pixels covered; sources byte-identical: yes | — |
| <img src="../../docs/media/gallery/06-playful.jpg" width="160"> | **[Playful — story format](06-playful/prompt.md)**<br>活力创意 — 竖版快拍 | playful | 1080×1920 | rounded ×0.44 | 1 protected layer(s), 0 of 708,902 pixels covered; sources byte-identical: yes | `rotation` — User: "Tilt the phone a little for a playful look"<br>`cornerRadius` — User: "real rounded screen corners are fine" |
| <img src="../../docs/media/gallery/07-app-store-collection.jpg" width="160"> | **[App Store Collection — 5-page series](07-app-store-collection/prompt.md)**<br>应用商店套图 — 5 页系列 | minimal + soft | 1290×2796 × 5 | preserve ×0.6 | 5 protected layer(s), 0 of 6,833,660 pixels covered; sources byte-identical: yes | — |
| <img src="../../docs/media/gallery/08-feature-launch.jpg" width="160"> | **[Feature Launch — annotated banner with a 1:1 magnifier](08-feature-launch/prompt.md)**<br>新功能发布 — 带标注与 1:1 放大镜的横幅 | tech + bold | 1920×1080 | preserve ×0.29, image ×1 | 2 protected layer(s), 0 of 471,600 pixels covered; sources byte-identical: yes | `crop` — User: "cropping that one card for the magnifier is fine" |
| <img src="../../docs/media/gallery/proof-1to1.jpg" width="160"> | **[1:1 placement proof](proof-1to1/prompt.md)**<br>1:1 像素证明 | minimal | 1500×3060 | image ×1 | 1 protected layer(s), 0 of 3,759,360 pixels covered; 1:1 source match: 0 differing; sources byte-identical: yes | — |

Each case folder contains `prompt.md` (the request, EN + 中文) and `verification.json` (source hashes, placements, protection results, export hashes). The maintainer rebuilds the images locally with `npm run gallery` from screenshots kept in the git-ignored `sources/fanji/` folder. The editable projects and full-size exports are written next to each case and are git-ignored too.

## What the checks mean

- **Sources byte-identical**: the project copy of every screenshot has the same bytes (SHA-256) as the source file.
- **Pixels covered**: each screenshot is rendered alone with the same transforms and compared with the final image. Every fully opaque screenshot pixel must be identical, so nothing (text, shapes, other devices, shadows) is painted over it. "0 of N" means nothing was.
- **1:1 source match**: only when a screenshot is placed at native size on integer coordinates (the proof case). The exported pixels are then compared with the decoded source file, and must be identical.
- **Scaled screens** (×0.6 etc.) are resampled by the browser, the same as any image viewer, so they are *not* pixel-identical to the source, and ShotLuma does not claim they are. Text and UI are the screenshot's own, never redrawn. `rounded` screens additionally cut the corner pixels, and only with the user's `cornerRadius` permission.
- **Permissions** are effects the user asked for in the prompt (tilt, real rounded corners, crop for the magnifier). They are recorded in the project with the quoted words. Without them the export is refused.

## Original vs. export

<img src="../../docs/media/gallery/zoom-compare.jpg" width="100%">

The same 880×420 region of `discover.png`: ① the source file, ② the 1:1 proof export (**0 of 369,600 pixels differ**), ③ the App Store page, where the screen is shown at ×0.6029 (enlarged with nearest-neighbour to show the real export pixels; PSNR 28.4 dB against a Lanczos resample of the source — resampled, not redrawn).

## Reproduce

```bash
npm ci && npm run gallery              # all cases (builds the engine first)
npm run gallery -- 03-gradient        # one case
```

Fonts come from the operating system (the reference run used Windows 11: Noto Sans SC, Noto Serif SC, Segoe UI, Bahnschrift), so other systems may substitute fonts, and export hashes differ by platform. The protection results do not depend on fonts.


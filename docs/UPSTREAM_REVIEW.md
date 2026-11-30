# Upstream review: Shotluma

- Repository: https://github.com/realZachi/shotluma
- Reviewed commit: `d501dbffdbc09854ee0bf8567f1c2753a80e0ec8` (`v0.5.0-12-gd501dbf`, 2026-10-19, "fix: anchor corner resize to the opposite edge (#25)")
- License: MIT, © 2026 Shotluma contributors (`LICENSE`)
- Stack: React 19 + TypeScript + Vite browser app, Bun, IndexedDB persistence, `html-to-image` export, Vercel AI SDK providers, Codex App Server bridge, Cloudflare Worker for share links and proxies. 191 files under `src/`.

## What the source actually does (verified by reading the files)

| Area | Files | Findings |
|---|---|---|
| AI design prompt | `src/ai/prompt.ts`, `src/ai/html-prompt.ts` | Strong, general design guidance (copy rules, story arc, archetypes, fill-the-frame, verify loop, consistency), mixed with App Store / iPhone / fixed 1290×2796 / specific font-pack and gpt-image-2 rules. |
| Tools & controller | `src/ai/tools.ts`, `*-tools.ts`, `tool-schemas.ts`, `controller.ts` | Zod-validated tools mutating React editor state through a whitelist controller; coordinates in **percent** of a fixed 1290×2796 artboard, `fontSize` in px of a 330 px DOM artboard. |
| Data model | `src/types.ts` | `Slide { background, elements[] }`, element types text/device/image/shape/icon; device `deviceStyle` is one of 7 fixed iPhone/hand overlays. |
| Device rendering | `src/mockups/catalog.ts`, `perspective.ts`, `CanvasElementView.tsx`, `styles/base.css` | Bitmap overlays with a fixed screen aspect `1206/2622`; screenshot drawn with `object-fit: cover` → **screenshots of any other aspect are cropped**. Homography → `matrix3d` for tilted overlays. |
| Measurement | `src/ai/measure.ts` | DOM bounding boxes, text-edge overflow and text/device overlap heuristics (12% threshold). |
| Preview | `src/ai/preview.ts` | Downscaled **JPEG** captures sent to the model. |
| Export | `src/app/use-slide-export.ts`, `export-image-payload.ts`, `export-image-sizing.ts` | `html-to-image` rasterization; before export, every image is **re-encoded to WebP (q 0.95) or JPEG** to keep WebKit snapshots small → lossy intermediate encoding of screenshots. Output sizes fixed to 1290×2796 / 1242×2688. ZIP via JSZip. |
| Assets | `src/asset-store.ts`, `asset-sources.ts` | Content-addressed Blobs in IndexedDB (browser-only). |
| Providers | `src/ai/runner.ts`, `provider-*.ts`, `opencode-*.ts`, `openrouter-models.ts`, `codex-*.ts`, `prompt-caching.ts`, `describe-images.ts`, `chat-tool-images.ts` | Vendor-specific model routing, keys in localStorage, prompt caching per vendor. |
| Overlay generation | `overlay-asset-*.ts`, `chroma-key.ts`, `remove-chroma-key-background.ts` | Generative image creation with gpt-image-2 + chroma key. |
| HTML screen mode | `src/html-slide/*` | Model-authored HTML with a sanitizer. |

## Decisions

| Decision | Modules | Reason |
|---|---|---|
| **Reused (adapted)** | Design guidance from `prompt.ts` → `src/guidelines/guidelines.ts`; shape outlines from `ShapeGraphic.tsx`; structured word highlights from `richtext.ts`; overflow/overlap heuristics from `measure.ts`; background patterns from `base.css` | Mature, model-independent design knowledge and drawing code. |
| **Re-implemented** | Data model (pixel units, any canvas, groups, multi-page, assets with hashes), renderer (Playwright + Chromium, static HTML, no React), export (direct PNG screenshot, exact size, no re-encode), device frames (code-drawn, aspect-true), persistence (`design.json` on disk) | Upstream's model is bound to one canvas size and percent units, the device renderer crops, the export pipeline re-encodes lossily, and everything depends on a React editor and IndexedDB. |
| **Decoupled** | Measurement/validation now run in a headless page instead of the live editor DOM | No web workbench required. |
| **Removed** | All AI provider code, Codex bridge, prompt caching, image description relay, overlay generation + chroma key, HTML screen mode, React UI, IndexedDB, share links, Cloudflare Worker, Vite/Bun build, Hugeicons, fontsource packages, bitmap mockups | The MCP client is the AI; no remote model or service may be called; no generative pixels; unverified asset provenance; vendor/device-specific. |

## Asset licensing

Upstream's own `ASSET_LICENSES.md` records no external source for the mockup overlays and asks maintainers to confirm the redistribution rights. None of those files are used here. See [../ASSET_LICENSES.md](../ASSET_LICENSES.md).

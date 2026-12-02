# Real Studio recording

[Watch or download the 23-second MP4](../../docs/media/launch/studio-demo.mp4) · [Selected ShotLuma export](../../docs/media/launch/studio-selected.webp) · [Verification](verification.json)

Playwright drove the published ShotLuma Design 0.5.0 Studio over localhost and recorded its viewport. The clip has an added pointer marker and optional website captions. It shows comparing three real designs from identical source assets, confirming a choice and saving it for chat. After the recording, the test read the persisted choice over MCP, validated it and exported an actual 1080 × 1920 PNG. The website serves a WebP derivative of that PNG for viewing.

Reproduce with `node scripts/build-launch-media.mjs <path-to-cli.js> studio` after `npm ci`, `npx playwright-core install chromium ffmpeg` and FFmpeg available on PATH. The app UI is the actual local server. The input assets are the fictional Example Notes fixtures.

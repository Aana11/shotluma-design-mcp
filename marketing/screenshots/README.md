# ShotLuma launch images

The full-size PNGs below are ShotLuma Design 0.5.0 exports. The gallery uses MIT-licensed fictional app screenshots already in the repository. The public website serves smaller WebP copies. The proof section serves the byte-for-byte [original](../../docs/media/launch/original-focus-today.png).

| Export | Canvas | Composition |
|---|---:|---|
| [Minimal](minimal.png) | 1080 × 1350 | Centered portrait phone and simple campaign typography |
| [Gradient](gradient.png) | 1080 × 1350 | Left-aligned typography, gradient light and an offset device |
| [Desktop + mobile](multi-device.png) | 1440 × 900 | Wide laptop with a separate supporting phone |
| [Editorial](editorial.png) | 1080 × 1350 | Asymmetric column and unequal screen sizes |
| [Floating](floating.png) | 1080 × 1350 | Two separately tilted devices with generous spacing |
| [Layered](layered.png) | 1080 × 1350 | Two upright phones ahead of stepped, overlapping background panels |
| [Social preview](social-preview.png) | 1280 × 640 | ShotLuma title and two original product screens. Ready for GitHub Social preview and Open Graph. |

[Validation details](verification.json) track source hashes, aspect-preserving placement, effective device corners, granted rotation, coverage and warnings. A scaled phone uses its source image with resampling. The floating design records a rotation-only permission on the two fictional screenshots. Every export goes through the normal ShotLuma validation and rendering pipeline.

Reproduce from the repository after `npm ci` and browser setup with `npm run build`, followed by `node scripts/build-launch-media.mjs dist/cli.js portfolio`. Pass an absolute path to the published CLI in place of `dist/cli.js` to verify the release artifact.

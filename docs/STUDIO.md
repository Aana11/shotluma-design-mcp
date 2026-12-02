# ShotLuma Studio

An optional local web workbench in the same npm package. It is for looking, comparing, choosing, adjusting and commenting; the assistant keeps doing the design work over MCP. Nothing extra to install.

## Start and stop

- **From your assistant:** When options are ready, say “Open ShotLuma Studio.” The assistant shares the local URL and launcher status. Paste the URL into your browser if the page does not appear, or keep working in chat.
- **From a terminal:** `npx shotluma-design-mcp studio <project folder>` (add `--no-open` to only print the link). Ctrl+C stops it.
- Studio runs inside that process only while it runs. `close_studio` or ending the assistant session stops it. There is no background service.

## Language

Studio is available in English and Simplified Chinese (简体中文). It follows the browser language and has a 中文 / EN switch in the top bar; the choice is remembered in that browser. Screenshot status, mismatch notices, display comparisons and common validation messages are shown in the chosen language.

## Compare, confirm and continue

Studio opens on the comparison when the project has options awaiting confirmation. Compare the large previews and their art direction, presentation and protection details. Select options to mix their dimensions, regenerate, or browse the illustrated style catalog. Confirm an option to save its page, round and revision. Inspect it to adjust copy and colors. Keep it as a formal design yourself, or use **Continue with AI** and send **Continue** in chat so the assistant can promote and refine it.

![Studio comparing three real designs made from fictional notes-app screenshots](media/workflow/studio.jpg)

### Arrange multiple devices

Open **Device layouts** from the comparison. Pick a layout, choose the **Main screenshot**, and adjust the main screen's relative size or the gap in canvas pixels. **Preview selection** creates an editable option with the same art direction and screenshots. To restyle it, select a visual style without changing the device layout. You can compare the results by round.

Layouts with a protected effect show two real sample renders side by side. The safe example shows the result without the grant. To enable rotation, overlap, perspective or a feature crop, explicitly tell the assistant which effect and screenshots you authorize, then generate a fresh preview.

## What you can do

| Area | What |
|---|---|
| Pages | Browse pages, 100% / fit / full-size preview |
| Options | Compare, confirm, mix, regenerate or inspect. Each card explains how the selected direction was adapted to keep the screenshots visible. |
| Styles | Browse rendered samples by visual style, art direction, composition and presentation. Combine dimensions and preview them with your project assets. |
| Properties | Edit copy, background color/gradient stops, recolor a color across the page (never the screenshots) |
| Screenshots | Per screenshot: asked-for vs shown mode, who chose it and why, corner radius and hidden area, rotation/perspective/crop/cover/scale, permissions, file and pixel checks; mismatches are highlighted |
| Screenshot display… | Zoomed real renders of your original corner and every option (hidden pixels in red), whether your corners contain content, a plain choice of mode and scope (this screenshot / page / project), and a **separate permission button** for cutting real corners |
| Notes | Write notes for the assistant; see its replies |
| History | Every change by you or the assistant with time and author; preview any version, restore it, undo/redo (nothing is ever deleted) |
| Check & export | Validate (file hashes, pixel-exact screenshots, text fit, fonts, contrast) and export PNG + ZIP to the project's `exports/` |

## Working with the assistant

Everything you do in Studio is saved in the project (`design.json` history and `.shotluma/collab.json`), so any assistant — now or in a later session — can read it with `get_studio_feedback`. ShotLuma never assumes your assistant can be notified: press **Continue with AI**, then paste the sentence it shows into your chat (or just say "continue"). The assistant marks your notes as handled with a short reply that appears in Notes.

If the assistant saves a change while you are editing, your edit is refused instead of overwriting it, Studio loads the latest version and asks you to apply the change again. The page updates live when the assistant changes the design.

## Security and privacy

- Listens on `127.0.0.1` only, on a random free port.
- The link contains a one-time key, exchanged for an HttpOnly, SameSite=Strict cookie. Other websites cannot use your Studio: Host, Origin and Sec-Fetch-Site are checked, every change needs a per-session request key, bodies are JSON with a size limit.
- Strict Content-Security-Policy; the UI loads nothing from the internet (no CDN, fonts or analytics) and runs no user-supplied code.
- Only projects inside your allowed folders can be opened; screenshots are only shown as renders through the hash-checked renderer; exports go to the project's `exports/` folder only.
- Studio can change copy, background, colors, page names, screenshot display and permissions you give. It cannot switch screenshot protection off, add layers or import files; those go through your assistant.

## For integrators

`src/studio/controller.ts` (`StudioController`) exposes every Studio action independent of HTTP; the UI talks to it through the `StudioTransport` interface (`src/studio/ui/transport.ts`). An MCP Apps host can implement that interface without changing the UI.

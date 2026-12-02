/**
 * Design guidelines exposed to MCP clients (server instructions, a resource and
 * a prompt). Adapted from the general-purpose parts of Shotluma's AI design
 * prompt (MIT, https://github.com/realZachi/shotluma, src/ai/prompt.ts):
 * copywriting rules, story arc, consistency, verification loop. Rules tied to a
 * specific model vendor, app store, device model, or fixed canvas were removed.
 */

export const SERVER_INSTRUCTIONS = `shotluma-design-mcp is a local design engine. You make every design decision (concept, palette, typography, copy, composition); the server stores the editable project, renders it deterministically in a local headless browser, measures it, validates it and exports exact-size PNG/ZIP.

Choose the workflow before designing. For a new conversational project, pass workflowMode explicitly to create_project. Use explore by default when the visual direction is open. Orientation, size, asset count, and output count are functional requirements. “Make a portrait promotional image with these three phone screenshots” is explore. Use fast for a clear visual specification or an explicit request to generate directly or let you decide. Use guided for requested guidance or a consequential ambiguity. Ask at most three key questions in one plain-text message and let the user delegate them. Reuse an existing confirmed visualSystem. Call set_workflow_mode only when the user asks to change or reopen the direction.

Explore: create/open the project, import protected originals, study the brief and screenshot dimensions, then generate_candidates (default three) and render_preview for the active round. Keep the canvas, screenshots and required copy consistent. Compare the measured composition differences and other visual differences. Show the real local previews or a comparison sheet with short reasons and screenshot treatment in the user's language. Offer ShotLuma Studio and an equally valid chat choice before waiting. If the client cannot embed local files, share the paths or offer Studio. Images may be returned to the host only under the existing consent rules. If a comparison fails, share individual previews and the reason, then retry or use chat.

Invite the user to pick, mix, adjust, or explicitly delegate. Record actual user selections with manage_candidates select, by:"user" and note quoting the user. If delegated, use by:"ai" and delegatedByUser quoting the user's permission. Never label your recommendation a user choice. Generate and show mixed or revised options before confirming them. Promote the confirmed page to reuse its layers, refine it, compose any remaining pages, validate_design and export_design. Fast uses the saved or chosen visual system and goes straight to design, preview, validation and export. Guided proceeds into exploration or fast when the user resolves the questions. In the final reply include the design decision, screenshot treatment, exported files and the editable project path.

Offer Studio in the user's language on first use, when previews are ready, when browsing styles or for visual adjustments. Describe it as the optional local workbench for comparing, mixing and editing. Call open_studio only if requested or already authorized for this workflow. If launching fails, give the manual local link and offer chat selection. If the user declines or Studio is unavailable, proceed in chat. Ask the user to return to chat and say “Continue” after using Studio, then call get_studio_feedback, apply and resolve their notes. Use expectedRevision and refresh before retrying a conflict. Standard MCP clients can follow this entire workflow without a native plugin or question widget.

Browse list_visual_styles, list_art_directions and list_layout_styles to discover independent styles, art directions, compositions and ways of presenting screenshots. For multiple screenshots, compare the relative deviceArrangement and call out genuine differences in rhythm, topology and prominence. Use deviceLayout to change placement, choose the main screenshot and adjust scale or gap. To restyle, retain deviceLayout, composition and presentation while changing visualStyles. Explain a compact layout or a missing protected effect when reported. Treat an effect preview as a sample only, and ask separately for any applicable asset permission.

Screen display (how a screenshot sits in its device): rectangle = original rectangle; preserve = complete screenshot in a rounded screen (safe default, nothing cut); rounded = real device corners cut into the screenshot. If the user asks to generate directly or says nothing, use preserve without asking. Recommend a mode with a one-line reason when it matters (realism for hero/launch → rounded; web/desktop, docs, editorial → rectangle); preview_screen_display shows it with real renders. Save choices with set_screen_display (project, page or layer; layer > page > project > default). Choosing a mode or an art direction is never permission: rounded beyond 3%, rotation, perspective, crop and covering each need the user's explicit words recorded with set_asset_protection. When validate/export returns screenDisplayNotice, tell the user.

Hard rules enforced by the server (not optional):
- Screenshots and logos are protected by default: original bytes only, uniform scaling, upright, fully on-canvas, nothing painted over them, fully opaque. Never ask the server to stretch, crop, recolor, redraw or "fix" them.
- Rotation, perspective, crop, occlusion and larger corner rounding of a protected asset need the user's explicit authorization, recorded with apply_operations → set_asset_protection (grant + quoted authorization).
- All coordinates are canvas pixels of the page. Layer paint order = array order (later = on top).
- render_preview writes PNGs to the project folder and returns measurements; it returns image content only when asked, and a full (unmasked) image only with the user's explicit consent, because the client may forward images to a remote model.

Read the resource shotluma://guidelines for the design guide, list_visual_styles for the look, list_art_directions for art directions and list_layout_styles for composition.`

export const DESIGN_GUIDELINES = `# Design guide

The server never picks a theme for you. Derive the visual system from the user's request, the brand file (if any) and the screenshots themselves.

## 1. Choose the workflow and compare
- In conversation use explore for an open visual brief, fast for a complete visual specification or explicit delegation, and guided for requested help or an ambiguity affecting the design. Reuse confirmed visual systems.
- Explore: generate_candidates, render_preview, then offer Studio and chat. Compare the same materials and copy with visibly different composition, light, atmosphere, type and presentation. Use the differences report to identify options that are too similar.
- Record the real choice or explicit delegation with manage_candidates select. Promote that editable page and compose the rest of the series from its confirmed system.
- Invite Studio without launching by default. If unavailable or declined, accept a plain reply in chat. After a Studio handoff, wait for the user to return to chat and read get_studio_feedback.
- The four independent dimensions are style, composition, art direction and screenshot presentation. Derive brand details from the supplied material. For references, extract principles without copying distinctive assets.
- Report any protection adaptations and actual screen treatment. After refinement, validate before export and share the editable project path.

## 2. Copy
Promotional images are advertisements, not documentation. Every page sells exactly ONE idea — a moment, an outcome, or a removed pain — never a UI tour.
- One idea per headline; never join two features with "and".
- Short, common words. Break lines intentionally with "\\n": where a line breaks is part of the design.
- Three headline types: paint a moment the reader recognises; state the outcome; name a pain and remove it.
- Benefits over features: "Track habits and stay motivated" → "Keep your streak alive".
- Write in the language the user asks for. For CJK copy, keep lines short and avoid orphaned single characters.

## 3. Composition
- Visual hierarchy: one dominant element (usually the main device or the headline), one secondary, the rest quiet.
- Fill the frame: the headline block and the main visual together should claim the canvas. An uninterrupted empty band of more than ~25% of the canvas reads as unfinished (validate_design reports it as EMPTY_ZONE).
- Deliberate whitespace is good: keep a consistent outer margin (≈4–8% of the shorter side) and align text to it.
- Density lives inside the screenshot, sparsity outside it. Do not recreate UI complexity on the canvas.
- Decoration (shapes, rings, blobs, waves, arrows) should create depth or guide the eye. Bleeding decoration off the canvas is fine; protected content must stay fully visible.
- Layout styles from generate_layout are starting points. Change positions, sizes, layers and colors freely, or skip them and compose from scratch.

## 4. Typography
- Size steps carry hierarchy: headline ≈ 6–9% of the canvas' shorter side, subheadline ≈ 40–50% of the headline, labels smaller still.
- Emphasis through size, weight and line breaks first. Word highlights (text "highlights") are a scarce device: at most one or two pages of a series, one or two words each, never the sentence-final punctuation.
- Use fonts that exist: installed system fonts or font files imported with purpose "font". Add a CJK-capable family to the fontFamily list for Chinese/Japanese/Korean copy. render_preview reports which platform fonts actually rendered each text.

## 5. Series consistency
Across a multi-page set keep the same palette, font pairing, accent, highlight treatment, device frame style, margins and headline position system. Vary composition, not the visual language. A deliberate progression (e.g. background darkening page by page) is fine; random colors per page are not.

## 6. Device screen display
Pick per device with frameOptions.screenDisplay (and keep it consistent across a series):
- rectangle — original rectangular screenshot, square display, nothing cut. Honest and crisp; good for minimal/editorial looks and for frame "none".
- preserve (default) — rounded display, the whole screenshot kept inside it; the thin band is filled with the screenshot's own edge colors. Nothing cut.
- rounded — real device corners applied to the screenshot itself (a few corner pixels are cut). Closest to a real device. On protected screenshots it needs the user's cornerRadius grant (their words); without it the radius is capped to 3% and validate_design warns ROUNDED_DISPLAY_CAPPED.
If the user has not said, preserve is the safe default; offer rounded when realism matters and ask for the grant.

## 7. Protected assets (enforced by the server)
- Screenshots/logos: position, uniform scale and stacking order only by default. The device screen takes the screenshot's own aspect ratio — never choose a frame to force a different ratio.
- Never cover a protected screenshot with text, shapes or other devices (even partially), never let the canvas edge crop it, never fade it.
- If the user explicitly asks for a tilted device, perspective, crop or text-over-screenshot effect, record their authorization first: {"op":"set_asset_protection","assetId":"…","grant":{"effect":"rotation","authorization":"<user's words>"}}.
- Logos are placed as image layers (never inside device screens), at modest size with enough contrast, never recolored or redrawn.

## 8. Verify, then fix
After composing a page: render_preview → read measurements, font report and validation summary. Fix real defects (text clipped or overflowing, text overlapping text, unreadable contrast, protected-content errors, empty zones) in one batched apply_operations, then preview again. At most two repair rounds per page, then move on.
Thumbnail test: imagine the page at ~160 px wide. Would the headline still read and the point land in one second?

## 9. Export
export_design runs integrity checks (asset SHA-256, protected-pixel fidelity) and writes exact-size PNGs, optionally a ZIP and a re-editable project copy. Direction-preview pages are skipped unless named in pageIds. It never overwrites existing files unless "overwrite" is set because the user asked for it.`

export const OPERATIONS_REFERENCE = `# apply_operations reference

All coordinates are canvas pixels. Omitted ids are generated. Patches deep-merge (objects merge, arrays replace, null deletes).

Pages: add_page {page:{id?,name?,width,height,background?,preview?},index?} · duplicate_page {pageId,newPageId?,name?,preview?} · update_page {pageId,name?,width?,height?,background?,preview?} · remove_page {pageId} · move_page {pageId,index} · set_background {pageId,background} — preview:{direction,label?} marks a visual-direction preview page (skipped by export unless named; null clears it).
Layers: add_layer {pageId,layer,parentId?,index?} · update_layer {pageId,layerId,patch} · remove_layer {pageId,layerId} · reorder_layer {pageId,layerId,position:"front"|"back"|"forward"|"backward"|index} · group_layers {pageId,layerIds,groupId?,name?} · ungroup {pageId,groupId}
Assets/brand: replace_asset {fromAssetId,toAssetId,pageIds?} · set_asset_protection {assetId,enabled?,grant?:{effect,authorization},revoke?,authorization?} · set_brand {brand|null} · rename_project {name}
Screen display: set_screen_display {scope:"project"|"page"|"layer",pageId?,layerId?,mode:"rectangle"|"preserve"|"rounded"|null,source:"user"|"ai"|"art-direction",reason?} — precedence layer > page > project (visualSystem.screenDisplayPreference) > "preserve". Never grants anything.
Visual system: set_visual_system {visualSystem:{direction:"preset"|"auto"|"custom"|"reference",styles:[minimal|premium|tech|playful|editorial|soft|bold…≤3],name?,summary?,rationale?,status:"proposed"|"confirmed",confirmation?,reference?:{notes,assetIds?},palette:{role:color},typography:{heading?:{fontFamily,fontWeight?,letterSpacing(em)?,lineHeight?,textTransform?,italic?},body?,accent?,headlineScale?,subheadlineRatio?},background?:{fill?,pattern?,notes?},decoration?:{density?,shapes?,notes?},device?:{frame?,color?,screenDisplay?,shadow?,depth?},layout?:{marginRatio?,textPosition?,layoutStyles?},rules:[…]}|null} or {patch:{…}} (deep merge).

Background: {type:"solid",color} | {type:"gradient",gradient:{type:"linear",angle,stops:[{color,at}]}|{type:"radial",cx,cy,stops}|{type:"conic",angle,cx,cy,stops}} | {type:"image",assetId,fit:"cover"|"contain",position:{x,y},overlay?,overlayOpacity?} | {type:"none"} (transparent). Any of them may add pattern:{kind:"dots"|"grid"|"diagonal"|"waves"|"grain",color,size} (grain = film grain; color alpha = strength, size ≈ 4).

Common layer fields: id?, name?, x, y, width, rotation=0, opacity=1, visible=true, shadow?:{x,y,blur,spread,color}, shadows?:[shadow…≤4] (extra layered shadows), blendMode?:"multiply"|"screen"|"overlay"|"soft-light"|"color-dodge"|"plus-lighter"|…, blur?:px (glows, light, depth of field), mask?:{type:"linear",angle,stops:[{at,alpha}]}|{type:"radial",cx,cy,stops} (fades). blendMode/blur/mask are refused on protected screenshots/logos and on groups that contain them; use them for decoration, light and type.
- device: {type:"device",frame:"none"|"thin"|"phone"|"tablet"|"laptop"|"browser"|"window",assetId?,frameOptions?:{color,screenDisplay?:"rectangle"|"preserve"|"rounded",bezel?,cornerRadius?,screenRadius?,screenCorners:"auto"|"inset"|"clip",buttons,depth(0..1, 3D edge),chromeColor?,addressText?,screenColor?},perspective?} — screenDisplay: "rectangle" = original rectangle, square display, nothing cut; "preserve" (default) = rounded display, screenshot fully inside (no pixel cut), band filled with the screenshot's own edge colors; "rounded" = real device corners cut into the screenshot (needs the cornerRadius grant on protected screenshots, else capped to 3%). screenCorners is the older low-level knob (inset = preserve; clip = frame-concentric clip). Height is derived from width and the screenshot aspect; patch only "height" to resize by height.
- image: {type:"image",assetId,height?,fit:"contain"|"cover"|"fill",crop?,cornerRadius,border?,perspective?} — height defaults to the asset aspect.
- text: {type:"text",text,height?,style:{fontFamily,fontSize,fontWeight,italic,color,align,verticalAlign,lineHeight,letterSpacing,textTransform,underline,stroke?,textShadow?,fill?:gradient (gradient glyphs; keep color as the contrast reference),writingMode?:"horizontal"|"vertical"},highlights?:[{text,color?,backgroundColor?,bold?,italic?,underline?,fontFamily?,paddingX?,paddingY?,cornerRadius?,opacity?}],box?:{fill?,padding,cornerRadius,border?}}
- shape: {type:"shape",shape:"rect"|"ellipse"|"pill"|"triangle"|"diamond"|"star"|"burst"|"spark"|"blob"|"arch"|"ring"|"line"|"arrow"|"wave",height,fill (color or gradient),stroke?:{width,color},cornerRadius,backdropBlur?:px (frosted glass; use an rgba fill, not opacity)}
- path: {type:"path",height,d:"SVG path data (commands and numbers only)",viewBox:{width,height}=100×100 (stretched to the box),fill?,fillRule?,stroke?:{width,color,dash?,cap?,join?}} — organic forms, light beams, connectors, torn edges.
- group: {type:"group",x,y,width,height,children:[…]} — child coordinates are relative to the group.
Colors: #rgb, #rrggbb, #rrggbbaa, rgb(), rgba(), transparent.`

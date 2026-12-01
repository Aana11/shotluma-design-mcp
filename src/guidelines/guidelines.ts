/**
 * Design guidelines exposed to MCP clients (server instructions, a resource and
 * a prompt). Adapted from the general-purpose parts of Shotluma's AI design
 * prompt (MIT, https://github.com/realZachi/shotluma, src/ai/prompt.ts):
 * copywriting rules, story arc, consistency, verification loop. Rules tied to a
 * specific model vendor, app store, device model, or fixed canvas were removed.
 */

export const SERVER_INSTRUCTIONS = `shotluma-design-mcp is a local design engine. You make every design decision (concept, palette, typography, copy, composition); the server stores the editable project, renders it deterministically in a local headless browser, measures it, validates it and exports exact-size PNG/ZIP.

Workflow: create_project (new) or open_project (existing; find earlier work with list_projects) → import_assets → agree a visual direction (list_visual_styles; skip the questions if the user already chose a style or asked to generate directly) → save it with apply_operations → set_visual_system → (optional) list_layout_styles / generate_layout → apply_operations → render_preview → inspect_design / validate_design → fix with apply_operations → export_design.

Visual direction: when the user has not specified a style, recommend 2–3 fitting directions in plain text (name, look, why), and let them pick, mix, describe their own, share a reference, or leave it to you. Offer low-cost previews (one preview page per direction, rendered by this engine, compared with render_preview comparisonSheet) when they want to compare. Never redraw screenshots with an image generator. Reuse the saved visualSystem for every later page, edit and series.

Screen display (how a screenshot sits in its device): rectangle = original rectangle; preserve = complete screenshot in a rounded screen (safe default, nothing cut); rounded = real device corners cut into the screenshot. If the user asks to generate directly or says nothing, use preserve without asking. Recommend a mode with a one-line reason when it matters (realism for hero/launch → rounded; web/desktop, docs, editorial → rectangle); preview_screen_display shows it with real renders. Save choices with set_screen_display (project, page or layer; layer > page > project > default). Choosing a mode or an art direction is never permission: rounded beyond 3%, rotation, perspective, crop and covering each need the user's explicit words recorded with set_asset_protection. When validate/export returns screenDisplayNotice, tell the user.

Hard rules enforced by the server (not optional):
- Screenshots and logos are protected by default: original bytes only, uniform scaling, upright, fully on-canvas, nothing painted over them, fully opaque. Never ask the server to stretch, crop, recolor, redraw or "fix" them.
- Rotation, perspective, crop, occlusion and larger corner rounding of a protected asset need the user's explicit authorization, recorded with apply_operations → set_asset_protection (grant + quoted authorization).
- All coordinates are canvas pixels of the page. Layer paint order = array order (later = on top).
- render_preview writes PNGs to the project folder and returns measurements; it returns image content only when asked, and a full (unmasked) image only with the user's explicit consent, because the client may forward images to a remote model.

Art directions: list_art_directions describes combinable dimensions (visual style, composition, art direction, presentation). For striking or uncertain briefs, generate_candidates builds 2–4 genuinely different options for a page (never just a color or font change); the user picks or mixes (manage_candidates), then compose_series builds the series. Report "degraded" notes in plain words.

Studio: open_studio starts an optional local workbench (127.0.0.1 only) when the user wants to compare, choose or adjust visually. Their choices and notes persist in the project; read them with get_studio_feedback when they say they are done (no notification is assumed), then resolve_studio_feedback. Use expectedRevision; every change is versioned (manage_history).

Read the resource shotluma://guidelines for the design guide, list_visual_styles for the look, list_art_directions for art directions and list_layout_styles for composition.`

export const DESIGN_GUIDELINES = `# Design guide

The server never picks a theme for you. Derive the visual system from the user's request, the brand file (if any) and the screenshots themselves.

## 1. Agree a visual direction, then commit to it
- Study the screenshots (inspect sizes/aspect ratios; look at them only if the user allows image transfer) and the brief: product and category, purpose (store listing, ad, social post, launch), audience, market/language, brand rules. Unless told otherwise, the look should feel native to the product.
- The style library (list_visual_styles: minimal, premium, tech, playful, editorial, soft, bold) is flexible guidance, never a template: it fixes no brand palette, font or product look. Derive concrete colors and fonts from the product and brand.
- If the user already named a style, gave a complete visual spec, or asked to generate directly: do not ask; save the system and build.
- Otherwise recommend 2–3 directions as a short numbered list (name, one line on the look, one line on why it fits) and let the user pick one, mix them ("1 + 3"), describe their own (custom), share a reference, or say "you decide" (auto). Plain text, so any MCP client works.
- Previews when comparing: one preview page per direction (add_page / duplicate_page with preview:{direction,label}), same canvas, screenshot and copy; truly different in at least three of background, palette temperature/contrast, type weight/case/scale, decoration, device frame + screen display, composition. Render them with render_preview {pageIds, comparisonSheet:true} and give the user the sheet path. Keep them cheap: one page each, no series yet.
- Reference directions: extract principles (contrast, palette relationships, type character, density, composition). Never copy another product's logo, trademark, characters or distinctive artwork.
- Save the decision with set_visual_system (status "confirmed", confirmation = the user's words): palette roles, heading/body type, background, decoration density, device frame + screenDisplay, margins, rules. Later pages, re-edits and series read it back (open_project / inspect_design) and follow it; change it only when the user asks.
- Palette: one background treatment, one text color, one accent. Typography: one display face for headlines, one quieter face for supporting copy, one highlight treatment.
- Assign every page a role before a layout. In a series, page 1 is the hero with the single strongest benefit; page 2 the differentiator; then one feature per page, most important first. Longer series can end on breadth (a feature wall or a multi-device overview).

## 1b. Art direction
- Four independent dimensions: visual style (look), composition (structure), art direction (space, light, material, typographic attitude) and presentation (how the product appears). Combine them freely; list_art_directions explains each with fit and risks.
- Options must differ in composition and expression. Changing only the background color or the font is not a new option (generate_candidates refuses two options with the same art direction).
- Give each option a one-line reason tied to the product and purpose. After the user chooses, save it (manage_candidates select) and keep the whole series in that combination (compose_series).
- Expression never overrides protection: when an option lists "degraded" items, say what was toned down and that it can be enabled only with the user's permission for that screenshot.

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

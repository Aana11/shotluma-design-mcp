/**
 * Design guidelines exposed to MCP clients (server instructions, a resource and
 * a prompt). Adapted from the general-purpose parts of Shotluma's AI design
 * prompt (MIT, https://github.com/realZachi/shotluma, src/ai/prompt.ts):
 * copywriting rules, story arc, consistency, verification loop. Rules tied to a
 * specific model vendor, app store, device model, or fixed canvas were removed.
 */

export const SERVER_INSTRUCTIONS = `shotluma-design-mcp is a local design engine. You make every design decision (concept, palette, typography, copy, composition); the server stores the editable project, renders it deterministically in a local headless browser, measures it, validates it and exports exact-size PNG/ZIP.

Workflow: create_project or open_project → import_assets → (optional) list_layout_styles / generate_layout → apply_operations → render_preview → inspect_design / validate_design → fix with apply_operations → export_design.

Hard rules enforced by the server (not optional):
- Screenshots and logos are protected by default: original bytes only, uniform scaling, upright, fully on-canvas, nothing painted over them, fully opaque. Never ask the server to stretch, crop, recolor, redraw or "fix" them.
- Rotation, perspective, crop, occlusion and larger corner rounding of a protected asset need the user's explicit authorization, recorded with apply_operations → set_asset_protection (grant + quoted authorization).
- All coordinates are canvas pixels of the page. Layer paint order = array order (later = on top).
- render_preview writes PNGs to the project folder and returns measurements; it returns image content only when asked, and a full (unmasked) image only with the user's explicit consent, because the client may forward images to a remote model.

Read the resource shotluma://guidelines (or call list_layout_styles) for the design guide.`

export const DESIGN_GUIDELINES = `# Design guide

The server never picks a theme for you. Derive the visual system from the user's request, the brand file (if any) and the screenshots themselves.

## 1. Commit to a concept first
- Study the screenshots (inspect sizes/aspect ratios; look at them only if the user allows image transfer). Unless told otherwise, adapt the product's own visual language: palette, mood and shape language should feel native to the product.
- Palette: one background treatment, one text color, one accent. Typography: one display face for headlines, one quieter face for supporting copy, one highlight treatment.
- Assign every page a role before a layout. In a series, page 1 is the hero with the single strongest benefit; page 2 the differentiator; then one feature per page, most important first. Longer series can end on breadth (a feature wall or a multi-device overview).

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

## 6. Protected assets (enforced by the server)
- Screenshots/logos: position, uniform scale and stacking order only by default. The device screen takes the screenshot's own aspect ratio — never choose a frame to force a different ratio.
- Never cover a protected screenshot with text, shapes or other devices (even partially), never let the canvas edge crop it, never fade it.
- If the user explicitly asks for a tilted device, perspective, crop or text-over-screenshot effect, record their authorization first: {"op":"set_asset_protection","assetId":"…","grant":{"effect":"rotation","authorization":"<user's words>"}}.
- Logos are placed as image layers (never inside device screens), at modest size with enough contrast, never recolored or redrawn.

## 7. Verify, then fix
After composing a page: render_preview → read measurements, font report and validation summary. Fix real defects (text clipped or overflowing, text overlapping text, unreadable contrast, protected-content errors, empty zones) in one batched apply_operations, then preview again. At most two repair rounds per page, then move on.
Thumbnail test: imagine the page at ~160 px wide. Would the headline still read and the point land in one second?

## 8. Export
export_design runs integrity checks (asset SHA-256, protected-pixel fidelity) and writes exact-size PNGs, optionally a ZIP and a re-editable project copy. It never overwrites existing files unless "overwrite" is set because the user asked for it.`

export const OPERATIONS_REFERENCE = `# apply_operations reference

All coordinates are canvas pixels. Omitted ids are generated. Patches deep-merge (objects merge, arrays replace, null deletes).

Pages: add_page {page:{id?,name?,width,height,background?},index?} · duplicate_page {pageId,newPageId?,name?} · update_page {pageId,name?,width?,height?,background?} · remove_page {pageId} · move_page {pageId,index} · set_background {pageId,background}
Layers: add_layer {pageId,layer,parentId?,index?} · update_layer {pageId,layerId,patch} · remove_layer {pageId,layerId} · reorder_layer {pageId,layerId,position:"front"|"back"|"forward"|"backward"|index} · group_layers {pageId,layerIds,groupId?,name?} · ungroup {pageId,groupId}
Assets/brand: replace_asset {fromAssetId,toAssetId,pageIds?} · set_asset_protection {assetId,enabled?,grant?:{effect,authorization},revoke?,authorization?} · set_brand {brand|null} · rename_project {name}

Background: {type:"solid",color} | {type:"gradient",gradient:{type:"linear",angle,stops:[{color,at}]}|{type:"radial",cx,cy,stops}} | {type:"image",assetId,fit:"cover"|"contain",position:{x,y},overlay?,overlayOpacity?} | {type:"none"} (transparent). Any of them may add pattern:{kind:"dots"|"grid"|"diagonal"|"waves",color,size}.

Common layer fields: id?, name?, x, y, width, rotation=0, opacity=1, visible=true, shadow?:{x,y,blur,spread,color}.
- device: {type:"device",frame:"none"|"thin"|"phone"|"tablet"|"laptop"|"browser"|"window",assetId?,frameOptions?:{color,bezel?,cornerRadius?,screenRadius?,screenCorners:"auto"|"inset"|"clip",buttons,depth(0..1, 3D edge),chromeColor?,addressText?,screenColor?},perspective?} — default "inset" corners: rounded display, screenshot fully inside (no pixel cut), band filled with the screenshot's own edge colors; "clip" rounds the screenshot itself and needs the cornerRadius grant for more than 3% — height is derived from width and the screenshot aspect; patch only "height" to resize by height.
- image: {type:"image",assetId,height?,fit:"contain"|"cover"|"fill",crop?,cornerRadius,border?,perspective?} — height defaults to the asset aspect.
- text: {type:"text",text,height?,style:{fontFamily,fontSize,fontWeight,italic,color,align,verticalAlign,lineHeight,letterSpacing,textTransform,underline,stroke?,textShadow?},highlights?:[{text,color?,backgroundColor?,bold?,italic?,underline?,fontFamily?,paddingX?,paddingY?,cornerRadius?,opacity?}],box?:{fill?,padding,cornerRadius,border?}}
- shape: {type:"shape",shape:"rect"|"ellipse"|"pill"|"triangle"|"diamond"|"star"|"burst"|"spark"|"blob"|"arch"|"ring"|"line"|"arrow"|"wave",height,fill (color or gradient),stroke?:{width,color},cornerRadius}
- group: {type:"group",x,y,width,height,children:[…]} — child coordinates are relative to the group.
Colors: #rgb, #rrggbb, #rrggbbaa, rgb(), rgba(), transparent.`

/**
 * Standard MCP server (stdio) exposing the design engine as generic tools,
 * plus the design guide as a resource and a prompt. No client-specific logic.
 */
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { ART_DIRECTION_IDS, ASSET_PURPOSES, COMPOSITION_IDS, DeviceLayout, DEVICE_FRAMES, PRESENTATION_IDS, SCREEN_DISPLAYS, VISUAL_STYLE_IDS, WORKFLOW_MODES } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { DESIGN_GUIDELINES, OPERATIONS_REFERENCE, SERVER_INSTRUCTIONS } from '../guidelines/guidelines.js'
import { listVisualStyles } from '../style/visual-styles.js'
import { LAYOUT_STYLES } from '../layout/layouts.js'
import { log } from '../log.js'
import type { DesignService } from '../service/design-service.js'
import { serverInfo, renderSelfTest } from '../diagnostics.js'
import { VERSION } from '../version.js'
import { StudioServer } from '../studio/server.js'
import { readCatalogThumbnail } from '../style/catalog-thumbnails.js'

type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }
type ToolResult = { content: Content[]; isError?: boolean }

const json = (value: unknown): ToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] })

async function run(name: string, task: () => Promise<unknown> | unknown): Promise<ToolResult> {
  const started = Date.now()
  try {
    const result = await task()
    log('debug', `${name} ok`, { ms: Date.now() - started })
    return json(result)
  } catch (error) {
    if (error instanceof DesignError) {
      log('info', `${name} rejected: ${error.code}`)
      return { ...json({ ok: false, code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) }), isError: true }
    }
    log('error', `${name} failed`, { error: (error as Error).message })
    return { ...json({ ok: false, code: 'INTERNAL_ERROR', message: (error as Error).message }), isError: true }
  }
}

const projectRef = z.string().min(1).describe('Project id returned by create_project/open_project in this session, or the project directory path.')
const comboSchema = z.object({
  artDirection: z.enum(ART_DIRECTION_IDS),
  composition: z.enum(COMPOSITION_IDS).optional().describe('Default: the art direction\'s default composition.'),
  presentation: z.enum(PRESENTATION_IDS).optional().describe('Default: the art direction\'s default presentation.'),
  secondaryArtDirection: z.enum(ART_DIRECTION_IDS).optional().describe('Mix in the light/material of a second direction (not its structure).'),
  visualStyles: z.array(z.enum(VISUAL_STYLE_IDS)).max(3).optional().describe('Default: the saved visual system styles.'),
  deviceLayout: DeviceLayout.optional().describe('Independent screen arrangement, primary asset, size and gap. Freeform accepts normalized anchors. Protected effects use existing grants only.'),
})
const copySchema = z.object({
  headline: z.string().max(200).optional().describe('One idea; "\\n" for intentional line breaks.'),
  subheadline: z.string().max(300).optional(),
  eyebrow: z.string().max(40).optional().describe('Short category/label word.'),
  features: z.array(z.string().max(60)).max(3).optional().describe('Callout labels (feature-callout).'),
})

const pageSpec = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  width: z.number().int().describe('Canvas width in px.'),
  height: z.number().int().describe('Canvas height in px.'),
  background: z.record(z.string(), z.unknown()).optional().describe('Background object, e.g. {"type":"solid","color":"#ffffff"}.'),
})

export function createMcpServer(service: DesignService, studio: StudioServer = new StudioServer(service)): McpServer {
  const server = new McpServer(
    { name: 'shotluma-design-mcp', version: VERSION },
    { instructions: SERVER_INSTRUCTIONS, capabilities: { logging: {} } },
  )

  server.registerTool('create_project', {
    title: 'Create design project',
    description: 'Start a new editable design. In a user conversation pass workflowMode: explore by default for a new brief without a visual direction (size, orientation and screenshot count are functional constraints), fast for clear visual direction or explicit delegation, guided for requested guidance or a key ambiguity. Existing automation may omit workflowMode and retains the legacy behavior. Next: import_assets.',
    inputSchema: {
      name: z.string().min(1).max(120),
      directory: z.string().min(1).describe('Project folder to create (inside an allowed directory). Must not already contain design.json.'),
      width: z.number().int().optional().describe('Canvas width in px for a single initial page.'),
      height: z.number().int().optional().describe('Canvas height in px for a single initial page.'),
      pages: z.array(pageSpec).optional().describe('Initial pages (overrides width/height).'),
      brand: z.union([z.record(z.string(), z.unknown()), z.string()]).optional().describe('Brand object {name, colors, fonts, style, notes} or a path to a brand.json file.'),
      visualSystem: z.record(z.string(), z.unknown()).optional().describe('Optional visual system to save right away (same shape as apply_operations → set_visual_system). Usually chosen with the user after import.'),
      workflowMode: z.enum(WORKFLOW_MODES).optional().describe('Explicitly select the conversational workflow. Use explore for a new design without a visual direction.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => run('create_project', () => service.createProject(args)))

  server.registerTool('set_workflow_mode', {
    title: 'Change the project design workflow',
    description: 'Start a fresh workflow on an existing project only when the user requests it. Reuse a confirmed visual system on routine edits. Use explore to reopen the design direction or fast when the user explicitly asks to design directly. Record their words.',
    inputSchema: {
      project: projectRef,
      mode: z.enum(WORKFLOW_MODES),
      userRequest: z.string().min(1).max(600),
      expectedRevision: z.number().int().optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => run('set_workflow_mode', () => service.setWorkflowMode(args)))

  server.registerTool('list_projects', {
    title: 'List design projects',
    description: 'Find existing design projects (folders containing design.json) in the allowed directories, newest first, with name, path, page/asset counts, revision and saved visual system. Read-only and cheap: does not validate assets. Use it when the user refers to an earlier design without giving a path; then open_project the chosen projectPath.',
    inputSchema: {
      root: z.string().optional().describe('Only search this folder (inside an allowed directory). Default: every allowed directory.'),
      maxDepth: z.number().int().min(0).max(6).optional().describe('Folder depth to search below each root (default 3).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (args) => run('list_projects', () => service.listProjects(args)))

  server.registerTool('open_project', {
    title: 'Open design project',
    description: 'Open an EXISTING project by path (or session id) before editing it: validates design.json, checks every asset file exists and matches its recorded SHA-256, and returns pages, assets, brand and the saved visual system. Read-only. Use list_projects to find a path.',
    inputSchema: { project: projectRef },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (args) => run('open_project', () => service.openProject(args)))

  server.registerTool('delete_project', {
    title: 'Move project to trash',
    description: 'Move a whole project folder into a ".shotluma-trash" folder next to it. Recoverable (move it back); nothing is permanently deleted. Only when the user explicitly asks to delete a project: confirm must repeat the project name exactly, and allowed root folders are never moved.',
    inputSchema: {
      project: projectRef,
      confirm: z.string().min(1).describe('The exact project name, after the user confirmed the deletion.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, (args) => run('delete_project', () => service.deleteProject(args)))

  server.registerTool('import_assets', {
    title: 'Import local assets',
    description: 'Copy local files byte-for-byte into the project (no re-encoding) and record id, size, aspect ratio, MIME type and SHA-256. Screenshots and logos are content-protected by default. Image bytes are never returned. Supports PNG, JPEG, WebP, GIF, SVG (scripts/external references rejected) and TTF/OTF/WOFF/WOFF2 fonts (purpose "font").',
    inputSchema: {
      project: projectRef,
      assets: z.array(z.object({
        path: z.string().min(1).describe('Local file path (inside an allowed directory).'),
        purpose: z.enum(ASSET_PURPOSES),
        protect: z.boolean().optional().describe('Override default protection (screenshot/logo: true, others: false).'),
        name: z.string().max(255).optional(),
        fontFamily: z.string().max(120).optional().describe('CSS family name to register a font under.'),
      })).min(1),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, (args) => run('import_assets', () => service.importAssets(args)))

  server.registerTool('list_layout_styles', {
    title: 'List layout styles',
    description: 'List the optional composition starting points, device frames and composition notes. They are suggestions, not templates: apply_operations can build any layout.',
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, () => run('list_layout_styles', () => service.listLayoutStyles()))

  server.registerTool('list_visual_styles', {
    title: 'List visual styles',
    description: 'Visual style library (the look, not the composition): minimal, premium, tech, playful, editorial, soft, bold — each with suitable scenarios, visual traits, color, typography, composition, background, decoration and device guidance, things to avoid, and parameter ranges. Also returns the auto / custom / reference direction entry points and the direction workflow (recommend 2–3, optional low-cost previews, confirm, save with set_visual_system). Guidance only: no fixed brand colors, fonts or product look.',
    inputSchema: {
      ids: z.array(z.enum(VISUAL_STYLE_IDS)).optional().describe('Only these styles (default all).'),
      detail: z.enum(['summary', 'full']).optional().describe('summary = names, scenarios and cues only (cheap, for recommending); full = complete specs (default).'),
    },
    annotations: { readOnlyHint: true },
  }, (args) => run('list_visual_styles', () => service.listVisualStyles(args)))

  server.registerTool('list_art_directions', {
    title: 'List art directions',
    description: 'The art-direction system: four combinable dimensions — visual style (list_visual_styles), composition (structure), art direction (space, light, material, typographic attitude: cinematic-hero, floating-layers, typography-driven, product-sculpture, feature-focus, creative-collage, future-material, neo-brutalism, continuous-story, organic-art) and presentation (device-hero, device-pair, frameless-card, card-stack, feature-callout, screen-sequence) — with principles, fit, primitives, risks and which expressions need a protection permission. Read-only.',
    inputSchema: { detail: z.enum(['summary', 'full']).optional() },
    annotations: { readOnlyHint: true },
  }, (args) => run('list_art_directions', () => service.listArtDirections(args)))

  server.registerTool('generate_candidates', {
    title: 'Generate art-direction candidates',
    description: 'In explore, generate three editable options on the same canvas with the same screenshots and copy. The result compares actual device arrangements. Use list_art_directions deviceLayouts to browse or keep the art direction and change only deviceLayout. Render the options and wait for the user’s decision or delegation.',
    inputSchema: {
      project: projectRef,
      pageId: z.string().optional().describe('Source page: its canvas, screenshots and copy are reused.'),
      basisPageId: z.string().optional().describe('Reuse the assets and copy of this option while preserving the source page to replace on promotion.'),
      width: z.number().int().optional(),
      height: z.number().int().optional(),
      assetIds: z.array(z.string()).optional().describe('Screenshots to use (default: those on pageId, else all screenshots).'),
      text: copySchema.optional(),
      combos: z.array(comboSchema).max(6).optional().describe('Combinations to build. Default: contrasting ones chosen from the visual system.'),
      count: z.number().int().min(2).max(4).optional().describe('Number of automatic candidates (default 3).'),
      rationales: z.array(z.string().max(600)).optional().describe('One short "why this fits" per combo, shown to the user.'),
      expectedRevision: z.number().int().optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => run('generate_candidates', () => service.generateCandidates(args)))

  server.registerTool('compose_series', {
    title: 'Compose a series with one art direction',
    description: 'Build or rebuild several pages with one art-direction combination (default: the one saved in visualSystem.art by selecting a candidate), so the series shares light, material, type and palette; offset compositions alternate sides, continuous-story slices one panorama across the pages. Existing pages listed by pageId are replaced (their layers are rebuilt); new pages are added. Never grants anything.',
    inputSchema: {
      project: projectRef,
      combo: comboSchema.optional(),
      pages: z.array(z.object({ pageId: z.string().optional(), name: z.string().max(120).optional(), assetIds: z.array(z.string()).optional(), text: copySchema.optional() })).min(1).max(20),
      width: z.number().int().optional(),
      height: z.number().int().optional(),
      expectedRevision: z.number().int().optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, (args) => run('compose_series', () => service.composeSeries(args)))

  server.registerTool('manage_candidates', {
    title: 'Manage art-direction candidates',
    description: 'List candidate rounds, reject, mix editable options, or record the user’s actual choice (select with by:user and note quoting the user). When the user explicitly delegates, select with by:ai and delegatedByUser quoting the delegation. An assistant recommendation alone leaves the gate closed. Promote the confirmed candidate in place, then refine and validate. Mix accepts independent composition, art direction, visual styles and presentation selectors.',
    inputSchema: {
      project: projectRef,
      action: z.enum(['list', 'select', 'reject', 'promote', 'remove', 'mix']),
      pageId: z.string().optional(),
      round: z.string().optional(),
      status: z.enum(['proposed', 'rejected', 'selected']).optional().describe('remove: only candidates with this status.'),
      note: z.string().max(600).optional().describe('The user\'s words or your reason.'),
      by: z.enum(['user', 'ai']).optional().describe('"user" when this records the user\'s own choice (default ai).'),
      delegatedByUser: z.string().min(1).max(600).optional().describe('With by:ai, quotes the user’s explicit request for the assistant to select.'),
      replaceSource: z.boolean().optional(),
      mix: z.object({
        from: z.array(z.string()).min(1).max(4).describe('Candidate page ids to combine.'),
        composition: z.string().optional().describe('Candidate page id (take its composition) or a composition id.'),
        artDirection: z.string().optional(),
        presentation: z.string().optional(),
        secondaryArtDirection: z.string().optional(),
        visualStyles: z.union([z.string(), z.array(z.enum(VISUAL_STYLE_IDS)).max(3)]).optional().describe('Take styles from this candidate id, or set explicit style ids while keeping the composition.'),
        deviceLayout: z.union([z.string(), DeviceLayout]).optional().describe('Take an arrangement from a candidate id, name a layout id, or provide a full arrangement.'),
      }).optional(),
      expectedRevision: z.number().int().optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, (args) => run('manage_candidates', () => service.manageCandidates(args)))

  server.registerTool('manage_history', {
    title: 'Version history, undo and restore',
    description: 'Every saved change (by the assistant or by the user in Studio) is a revision with a snapshot. list: newest first with who changed what. undo / redo: step back or forward. restore {revision}: bring back an earlier version. These never delete history: they save the earlier state as a new revision. Asset permissions are not rolled back. Use expectedRevision to avoid undoing someone else\'s newer change.',
    inputSchema: {
      project: projectRef,
      action: z.enum(['list', 'undo', 'redo', 'restore']),
      revision: z.number().int().optional(),
      expectedRevision: z.number().int().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => run('manage_history', () => service.manageHistory(args)))

  server.registerTool('get_studio_feedback', {
    title: 'Read the user\'s Studio feedback',
    description: 'Read what the user did in ShotLuma Studio and has not been handled yet: comments, chosen or rejected candidates, mixes ("composition of A + light of B"), adjustments, permissions, screen-display choices and "continue" hand-offs, each with the page/candidate and design revision it refers to. Persisted in the project, so it works in any client and any later session; nothing depends on the client being notified. Call it when the user says they are done in Studio (or asks you to continue). Optional waitSeconds (≤ 55) with since=collabRevision waits for the next change. Read-only.',
    inputSchema: {
      project: projectRef,
      status: z.enum(['open', 'all']).optional().describe('Default open (the user\'s unhandled items).'),
      since: z.number().int().optional().describe('collabRevision from a previous call; with waitSeconds, returns when something newer arrives.'),
      waitSeconds: z.number().int().min(0).max(55).optional(),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (args) => run('get_studio_feedback', () => service.getStudioFeedback(args)))

  server.registerTool('resolve_studio_feedback', {
    title: 'Mark Studio feedback handled',
    description: 'After acting on the user\'s Studio feedback, mark each item acknowledged or resolved with a short note of what you changed; Studio shows the note to the user.',
    inputSchema: {
      project: projectRef,
      items: z.array(z.object({ id: z.string(), status: z.enum(['acknowledged', 'resolved']), note: z.string().max(1000).optional() })).min(1),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, (args) => run('resolve_studio_feedback', () => service.resolveStudioFeedback(args)))

  server.registerTool('open_studio', {
    title: 'Open ShotLuma Studio',
    description: 'Offer Studio proactively at first use, after previews, when browsing styles, and for visual edits. Call to open only if the user requests or authorizes it. The authenticated local link supports comparing and mixing options and editing visually. If launching fails, share the link for manual opening or continue in chat. Ask the user to return to chat and say Continue, then read get_studio_feedback.',
    inputSchema: {
      project: projectRef.optional().describe('Project to show (recommended).'),
      openBrowser: z.boolean().optional().describe('Default true. false = only return the link.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, (args) => run('open_studio', async () => {
    const result = await studio.start({ ...(args.project ? { project: args.project } : {}), ...(args.openBrowser !== undefined ? { openBrowser: args.openBrowser } : {}) })
    return {
      ...result,
      serviceStatus: 'listening',
      browserPageStatus: 'unverified',
      tellTheUser: `ShotLuma Studio is listening locally at ${result.url}. ${result.browser.launched ? 'The browser launcher was invoked. If the page did not appear, paste the link into your browser.' : 'Open the link manually, or choose and adjust in chat.'} Compare or edit the design, then use “Continue with AI” and return to chat to say “Continue”.`,
      fallback: { manualUrl: result.url, chat: 'Choose, mix or describe changes in chat.' },
    }
  }))

  server.registerTool('get_studio_state', {
    title: 'Studio state',
    description: 'Whether Studio is running (link, port, open projects) and, for a project, its design revision, history and number of unhandled user notes. Read-only.',
    inputSchema: { project: projectRef.optional() },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (args) => run('get_studio_state', async () => {
    const info = studio.info()
    const project = args.project ? await service.getStudioFeedback({ project: args.project }) : undefined
    const history = args.project ? await service.manageHistory({ project: args.project, action: 'list', limit: 5 }) : undefined
    return {
      running: Boolean(info),
      ...(info ? { url: info.url, port: info.port, startedAt: info.startedAt, projects: info.projects } : {}),
      ...(project ? { designRevision: project.designRevision, collabRevision: project.collabRevision, openNotes: project.open, handedOff: project.handedOff, selectedCandidates: project.selectedCandidates } : {}),
      ...(history ? { history } : {}),
    }
  }))

  server.registerTool('close_studio', {
    title: 'Close ShotLuma Studio',
    description: 'Stop the Studio web server started by open_studio. Saved work and notes stay in the project.',
    inputSchema: {},
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, () => run('close_studio', async () => ({ stopped: await studio.stop() })))

  server.registerTool('generate_layout', {
    title: 'Generate layout variants',
    description: 'Compute one or more editable layout variants (operations for apply_operations) for a canvas and a set of screenshots. Pure geometry: no remote model, no pixel generation. Colors, fonts and device treatment come from the saved visualSystem (else brand, else neutral placeholders); composition is decided here. Placements keep protected screenshots fully visible, upright and unobstructed unless the user granted otherwise. Optionally apply a variant directly to a page.',
    inputSchema: {
      project: projectRef.optional().describe('Project whose assets/brand to use (required to resolve asset ids).'),
      pageId: z.string().optional().describe('Target page; its canvas size is used when width/height are omitted.'),
      width: z.number().int().optional(),
      height: z.number().int().optional(),
      assetIds: z.array(z.string()).min(1).describe('Screenshot asset ids, in reading order.'),
      logoAssetId: z.string().optional(),
      style: z.enum(['auto', ...Object.keys(LAYOUT_STYLES)] as [string, ...string[]]).optional().describe('Layout style, or "auto".'),
      variants: z.number().int().min(1).max(6).optional().describe('Number of variants (default 2).'),
      margin: z.number().min(0).optional().describe('Safe margin in px (default 6% of the shorter side).'),
      textArea: z.enum(['auto', 'top', 'bottom', 'left', 'right', 'none']).optional(),
      text: z.object({ headline: z.string().optional(), subheadline: z.string().optional() }).optional().describe('Copy to place; placeholders otherwise.'),
      frame: z.enum(['auto', ...DEVICE_FRAMES]).optional().describe('Device frame (default: chosen per screenshot aspect).'),
      frameColor: z.string().optional(),
      screenDisplay: z.enum(SCREEN_DISPLAYS).optional().describe('Screen presentation: rectangle (original rectangle), preserve (rounded display, whole screenshot kept; default), rounded (real device corners on the screenshot; needs the cornerRadius grant on protected screenshots). Default: the saved visualSystem.device.screenDisplay.'),
      brand: z.union([z.record(z.string(), z.unknown()), z.string()]).optional().describe('Override the project brand for this call.'),
      apply: z.object({ variant: z.number().int().min(1), mode: z.enum(['replace', 'append']) }).optional().describe('Apply this variant to pageId (replace clears the page first).'),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, (args) => run('generate_layout', () => service.generateLayout(args as Parameters<DesignService['generateLayout']>[0])))

  server.registerTool('apply_operations', {
    title: 'Apply design operations',
    description: `Apply a batch of structured operations atomically: everything is validated (schema, references, content protection) before anything is saved; on any error nothing changes. No scripts or code are executed.\n\n${OPERATIONS_REFERENCE}`,
    inputSchema: {
      project: projectRef,
      operations: z.array(z.object({ op: z.string() }).passthrough()).min(1).describe('Ordered operations; see the tool description for every op and layer field.'),
      expectedRevision: z.number().int().optional().describe('Fail if the project revision differs (optimistic locking).'),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, (args) => run('apply_operations', () => service.applyOperations(args)))

  server.registerTool('inspect_design', {
    title: 'Inspect design',
    description: 'READ the design as structured data (no image file is written): layer tree in paint order with browser-measured bounds, text lines and overflow, fonts, overlaps, screenshot scale and screen display, issues. Use it to decide the next edit; pass layerIds to fetch just those layers (including their full stored spec for update_layer). screenPresentation explains, for each screenshot, the requested vs drawn screen display and any alteration. To SEE the design use render_preview; to decide whether it may be exported use validate_design.',
    inputSchema: {
      project: projectRef,
      pageId: z.string().optional().describe('One page; default all pages.'),
      layerIds: z.array(z.string()).optional().describe('Only these layers (searched on pageId or every page): measured info, stored spec, their overlaps and issues.'),
      measure: z.boolean().optional().describe('Measure in the renderer (default true). false = geometric estimates only.'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (args) => run('inspect_design', () => service.inspectDesign(args)))

  server.registerTool('render_preview', {
    title: 'Render preview',
    description: 'Make a PICTURE of the pages: renders with the exact export renderer, saves PNGs to previews/ and returns their paths (plus measurements and issues). Use it to look at a draft, to show the user, or to compare direction previews (comparisonSheet). Not an export and not the quality gate. By default NO image content is returned. returnImage "layout" returns a preview with protected screenshots/logos replaced by placeholders. returnImage "full" returns the complete image and requires userConsent quoting the user, because a local MCP server does not mean the client or its model is local: returned images may be uploaded to a remote model.',
    inputSchema: {
      project: projectRef,
      pageIds: z.array(z.string()).optional(),
      mode: z.enum(['full', 'layout']).optional().describe('What the saved preview file shows (default full).'),
      returnImage: z.enum(['none', 'layout', 'full']).optional().describe('Image content returned to the client (default none).'),
      userConsent: z.string().optional().describe('Required for returnImage "full": the user\'s explicit permission in their words.'),
      comparisonSheet: z.boolean().optional().describe('With 2+ pages: also write one side-by-side comparison PNG (labelled A, B, C… from each page\'s preview label) to previews/, for choosing between visual directions. With returnImage it returns that single sheet instead of one image per page.'),
      maxSide: z.number().int().min(64).max(2048).optional().describe('Preview raster long edge. Candidate default 960 px. Does not change the editable canvas or export size.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => {
    let images: Awaited<ReturnType<DesignService['renderPreview']>>['images'] = []
    const result = await run('render_preview', async () => {
      const output = await service.renderPreview(args)
      images = output.images
      return output.result
    })
    if (result.isError) return result
    for (const image of images) {
      result.content.push({ type: 'text', text: `Preview image (${image.kind}) for page ${image.pageId}:` })
      result.content.push({ type: 'image', data: image.data, mimeType: image.mimeType })
    }
    return result
  })

  server.registerTool('preview_screen_display', {
    title: 'Compare screen display modes',
    description: 'Show the user, with real renders, what each screen display mode does to one device\'s screenshot: original vs rectangle / preserve (complete) / rounded (real corners), enlarged at the top-left corner with the hidden corner area outlined in red. Also reports the current requested and drawn mode and who chose it, whether rounded needs the cornerRadius permission, and whether the screenshot\'s corners contain content that rounded would hide. Writes one PNG sheet to previews/ and returns its path (no image content). Read-only for the design. Use it before recommending "rounded", or when the user asks what the options mean.',
    inputSchema: {
      project: projectRef,
      pageId: z.string().optional(),
      layerId: z.string().optional().describe('Device layer; default the first device with a screenshot.'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (args) => run('preview_screen_display', () => service.previewScreenDisplay(args)))

  server.registerTool('validate_design', {
    title: 'Validate design',
    description: 'Check the formal design after direction confirmation and promotion. Use render_preview for unconfirmed options. Checks file hashes, pixel fidelity, screenshot treatment and visual quality; a full successful check records the validated revision for managed projects.',
    inputSchema: {
      project: projectRef,
      pageIds: z.array(z.string()).optional(),
      pixelCheck: z.boolean().optional().describe('Run the protected-pixel comparison (default true).'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  }, (args) => run('validate_design', () => service.validateDesign(args)))

  server.registerTool('export_design', {
    title: 'Export design',
    description: 'Deliver exact-size PNGs, ZIP and/or an editable project after validation. An interactive workflow requires the actual user choice or explicit delegation and promotion; candidate preview pages cannot be exported in that workflow. Legacy explicit preview exports remain supported. The result includes the screenshot report, decision summary and editable project path. Only overwrite if the user asked.',
    inputSchema: {
      project: projectRef,
      pageIds: z.array(z.string()).optional().describe('Pages to export (default all).'),
      formats: z.array(z.enum(['png', 'zip', 'project'])).optional().describe('Default ["png"].'),
      outputDir: z.string().optional().describe('Output folder (inside an allowed directory).'),
      overwrite: z.boolean().optional(),
      verifyFidelity: z.boolean().optional().describe('Pixel-verify protected layers (default true).'),
      zipName: z.string().max(80).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => run('export_design', () => service.exportDesign(args)))

  server.registerTool('get_server_info', {
    title: 'Server version and environment',
    description: 'Report the running engine version, supported project schema version, Node.js and platform, allowed directories, default workspace, user config file and browser status. Read-only. With selfTest true it also runs a minimal create → import → render → PNG export check in a temporary folder (takes a few seconds, deletes its files). Use it to answer "which version is running" and during setup/troubleshooting.',
    inputSchema: {
      selfTest: z.boolean().optional().describe('Also run the minimal render/export self-test (default false).'),
    },
    annotations: { readOnlyHint: true },
  }, (args) => run('get_server_info', async () => ({
    ...serverInfo(service.config, service.guard.allowedRoots),
    ...(args.selfTest ? { selfTest: await renderSelfTest(service.config) } : {}),
  })))

  server.registerResource('guidelines', 'shotluma://guidelines', { title: 'Design guide', description: 'Composition, copy, typography, series consistency and protection rules.', mimeType: 'text/markdown' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: DESIGN_GUIDELINES }] }))
  server.registerResource('visual-styles', 'shotluma://visual-styles', { title: 'Visual style library', description: 'Generic visual styles, direction entry points (auto/custom/reference) and the direction workflow, as JSON.', mimeType: 'application/json' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(listVisualStyles(), null, 1) }] }))
  server.registerResource('catalog-thumbnail', new ResourceTemplate('shotluma://catalog/{dimension}/{id}', { list: undefined }), {
    title: 'Rendered style library thumbnail', description: 'A small render of a fictional product. No project assets are included.', mimeType: 'image/jpeg',
  }, async (uri, { dimension, id }) => {
    const jpeg = typeof dimension === 'string' && typeof id === 'string' ? await readCatalogThumbnail(dimension, id) : null
    if (!jpeg) throw new DesignError('NOT_FOUND', 'No catalog thumbnail at this URI.')
    return { contents: [{ uri: uri.href, mimeType: 'image/jpeg', blob: jpeg.toString('base64') }] }
  })
  server.registerResource('operations', 'shotluma://operations', { title: 'Operation reference', description: 'Every apply_operations op and layer field.', mimeType: 'text/markdown' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: OPERATIONS_REFERENCE }] }))

  server.registerPrompt('design_workflow', {
    title: 'Design workflow',
    description: 'Route a brief to explore, fast or guided, compare real design options, collect the user’s decision and export.',
    argsSchema: { request: z.string().describe('What to design (sizes, assets folder, tone, language).') },
  }, ({ request }) => ({
    messages: [{
      role: 'user',
      content: { type: 'text', text: `${SERVER_INSTRUCTIONS}\n\n${DESIGN_GUIDELINES}\n\n---\nTask: ${request}` },
    }],
  }))

  return server
}

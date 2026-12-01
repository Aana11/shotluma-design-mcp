/**
 * ShotLuma Studio UI. Vanilla TypeScript, no external resources. All engine access goes through
 * StudioTransport (see transport.ts). Every edit sends expectedRevision; if the assistant changed
 * the design meanwhile, the edit is refused and the latest version is loaded instead.
 */
import { HttpTransport, TransportError, type StudioTransport } from './transport.js'

type Any = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
type View = 'pages' | 'candidates' | 'directions' | 'history' | 'feedback'

const state: {
  t: StudioTransport
  handle: string | null
  project: Any | null
  pageId: string | null
  view: View
  catalog: Any | null
  history: Any | null
  feedback: Any | null
  previewRevision: number | null
  validation: Any | null
  actual: boolean
  busy: number
  live: boolean
  picked: Set<string>
  compare: Set<string>
  unsubscribe: (() => void) | null
} = { t: new HttpTransport(), handle: null, project: null, pageId: null, view: 'pages', catalog: null, history: null, feedback: null, previewRevision: null, validation: null, actual: false, busy: 0, live: false, picked: new Set(), compare: new Set(), unsubscribe: null }

// ---------------------------------------------------------------------------
// tiny DOM helper (text is always set via textContent, never innerHTML)
// ---------------------------------------------------------------------------
type Child = Node | string | null | undefined | false
function h(tag: string, attrs: Any = {}, ...children: (Child | Child[])[]): HTMLElement {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value as EventListener)
    else if (key === 'class') el.className = String(value)
    else if (key === 'value') (el as HTMLInputElement).value = String(value)
    else if (key === 'checked') (el as HTMLInputElement).checked = Boolean(value)
    else el.setAttribute(key, value === true ? '' : String(value))
  }
  for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) el.append(child instanceof Node ? child : document.createTextNode(String(child)))
  return el
}
const svg = (d: string) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  el.setAttribute('viewBox', '0 0 24 24'); el.setAttribute('fill', 'none'); el.setAttribute('stroke', 'currentColor'); el.setAttribute('stroke-width', '1.8'); el.setAttribute('stroke-linecap', 'round'); el.setAttribute('stroke-linejoin', 'round')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d); el.append(path)
  return el
}
const ICONS: Record<View, string> = {
  pages: 'M4 5h7v14H4zM13 5h7v6h-7zM13 13h7v6h-7z',
  candidates: 'M3 4h8v8H3zM13 4h8v8h-8zM3 14h8v6H3zM13 14h8v6h-8z',
  directions: 'M12 3l2.6 5.6L20 9.3l-4 4 1 5.7-5-2.8-5 2.8 1-5.7-4-4 5.4-.7z',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
  feedback: 'M4 5h16v11H8l-4 4z',
}

function toast(message: string, error = false) {
  document.querySelector('.toast')?.remove()
  const el = h('div', { class: `toast${error ? ' err' : ''}`, role: 'status' }, message)
  document.body.append(el)
  setTimeout(() => el.remove(), error ? 7000 : 3500)
}

async function run<T>(task: () => Promise<T>, done?: string): Promise<T | undefined> {
  state.busy += 1
  render()
  try {
    const result = await task()
    if (done) toast(done)
    return result
  } catch (error) {
    const e = error as TransportError
    if (e.code === 'REVISION_CONFLICT') {
      toast('The design changed in the meantime (the assistant or another window saved first). The latest version is loaded — please apply your change again.', true)
      await refresh()
    } else toast(`${e.message}`, true)
    return undefined
  } finally {
    state.busy -= 1
    render()
  }
}

const page = () => state.project?.pages.find((p: Any) => p.id === state.pageId) ?? null
const isCandidate = (p: Any) => Boolean(p.preview?.candidate)
const rev = () => state.project?.revision as number

async function edit(operations: Any[], summary: string, done = 'Saved') {
  if (!state.handle) return
  await run(async () => {
    await state.t.call('edit.apply', { handle: state.handle, operations, expectedRevision: rev(), summary })
    await refresh()
  }, done)
}

async function refresh() {
  if (!state.handle) return
  state.project = await state.t.call<Any>('project.get', { handle: state.handle })
  if (!state.pageId || !page()) state.pageId = (state.project.pages.find((p: Any) => !isCandidate(p)) ?? state.project.pages[0])?.id ?? null
  if (state.view === 'history') state.history = await state.t.call('history.list', { handle: state.handle })
  if (state.view === 'feedback') state.feedback = await state.t.call('feedback.list', { handle: state.handle })
  render()
}

async function openProject(handle: string) {
  state.handle = handle
  state.unsubscribe?.()
  let timer: ReturnType<typeof setTimeout> | undefined
  state.unsubscribe = state.t.subscribe(handle, () => { clearTimeout(timer); timer = setTimeout(() => void refresh().catch(() => undefined), 250) })
  state.live = true
  state.catalog ??= await state.t.call('catalog.get')
  await refresh()
}

// ---------------------------------------------------------------------------
// layout
// ---------------------------------------------------------------------------
function render() {
  const root = document.getElementById('app')!
  const focused = document.activeElement as HTMLElement | null
  const focusKey = focused?.dataset['key']
  const caret = focused && 'selectionStart' in focused ? (focused as HTMLInputElement).selectionStart : null
  root.replaceChildren(topBar(), state.project ? h('div', { class: 'main' }, nav(), side(), stage(), inspector()) : welcome())
  if (state.busy > 0) root.append(h('div', { class: 'busy', 'aria-hidden': 'true' }))
  if (focusKey) {
    const again = root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`)
    again?.focus()
    if (again && caret !== null && 'setSelectionRange' in again) try { (again as HTMLInputElement).setSelectionRange(caret, caret) } catch { /* not a text field */ }
  }
}

function topBar() {
  const p = state.project
  return h('header', { class: 'top' },
    h('div', { class: 'brand' }, 'ShotLuma', h('small', {}, 'Studio')),
    p ? h('div', { class: 'project-name', title: p.projectPath }, p.name) : null,
    p ? h('span', { class: 'chip', title: 'Design revision' }, `rev ${p.revision}`) : null,
    h('span', { class: `chip ${state.live ? 'live' : 'off'}` }, state.live ? 'Synced' : 'Offline'),
    h('div', { class: 'spacer' }),
    p ? h('button', { class: 'btn', onclick: () => history('undo'), title: 'Undo the last change' }, 'Undo') : null,
    p ? h('button', { class: 'btn', disabled: !p.history?.canRedo, onclick: () => history('redo') }, 'Redo') : null,
    p ? h('button', { class: 'btn', onclick: validate }, 'Validate') : null,
    p ? h('button', { class: 'btn', onclick: exportDesign }, 'Export') : null,
    p ? h('button', { class: 'btn primary', onclick: continueModal, title: 'Hand your feedback to the assistant' }, 'Continue with AI') : null,
  )
}

function welcome() {
  return h('div', { class: 'empty' }, h('h2', {}, 'No project open'), h('p', {}, 'Ask your assistant to open ShotLuma Studio for a project (open_studio), or start it with: shotluma-design-mcp studio <project folder>'))
}

function nav() {
  const open = state.project?.collab?.open ?? 0
  const candidates = state.project?.pages.filter(isCandidate).length ?? 0
  const item = (view: View, label: string, badge?: number) => h('button', { 'aria-current': state.view === view ? 'true' : 'false', onclick: () => setView(view) }, svg(ICONS[view]), label, badge ? h('span', { class: 'badge' }, String(badge)) : null)
  return h('nav', { class: 'nav', 'aria-label': 'Views' }, item('pages', 'Pages'), item('candidates', 'Options', candidates || undefined), item('directions', 'Styles'), item('history', 'History'), item('feedback', 'Notes', open || undefined))
}

async function setView(view: View) {
  state.view = view
  state.previewRevision = null
  if (view === 'history') state.history = await state.t.call('history.list', { handle: state.handle })
  if (view === 'feedback') state.feedback = await state.t.call('feedback.list', { handle: state.handle })
  render()
}

function thumb(p: Any, width = 160) {
  return h('img', { src: state.t.pageImage(state.handle!, p.id, width, rev()), alt: p.name, loading: 'lazy' })
}

// ---------------------------------------------------------------------------
// side panels
// ---------------------------------------------------------------------------
function side() {
  const views: Record<View, () => HTMLElement> = { pages: pagesPanel, candidates: candidatesPanel, directions: directionsPanel, history: historyPanel, feedback: feedbackPanel }
  return h('aside', { class: 'side', 'aria-label': 'Panel' }, views[state.view]())
}

function pagesPanel() {
  const pages = state.project!.pages.filter((p: Any) => !isCandidate(p))
  return h('div', {}, h('div', { class: 'section' }, h('h2', {}, 'Pages'),
    pages.length === 0 ? h('p', { class: 'hint' }, 'No pages yet.') : h('div', { class: 'list' }, pages.map((p: Any) => h('button', { class: 'card', 'aria-selected': p.id === state.pageId ? 'true' : 'false', onclick: () => { state.pageId = p.id; state.validation = null; render() } }, thumb(p, 128), h('div', {}, h('div', { class: 'name' }, p.name), h('div', { class: 'meta' }, `${p.width} × ${p.height}`)))))))
}

function candidatesPanel() {
  const pages = state.project!.pages.filter(isCandidate)
  const rounds = new Map<string, Any[]>()
  for (const p of pages) rounds.set(p.preview.candidate.round, [...(rounds.get(p.preview.candidate.round) ?? []), p])
  const sections = [...rounds.entries()].reverse().map(([round, list], index) => h('div', { class: 'section' },
    h('h2', {}, index === 0 ? 'Latest options' : 'Earlier options', h('span', { class: 'spacer' }), h('span', { class: 'note' }, `${list.length}`)),
    h('div', { class: 'grid' }, list.map((p) => candidateCard(p))),
    h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn small', disabled: state.compare.size < 2, onclick: () => mixModal([...state.compare]) }, `Mix ${state.compare.size >= 2 ? state.compare.size : ''} options`.trim()),
      h('span', { class: 'note' }, 'Tick two options to combine, e.g. layout of A + mood of B.')),
    h('p', { class: 'hint' }, `Round ${round.slice(-6)} · options are previews: they are not exported until you choose and keep one.`)))
  return h('div', {}, pages.length === 0
    ? h('div', { class: 'section' }, h('h2', {}, 'Options'), h('p', { class: 'hint' }, 'No design options yet. Pick styles in “Styles” to generate options for the current page, or ask your assistant.'))
    : sections)
}

function candidateCard(p: Any) {
  const meta = p.preview.candidate
  const checked = state.compare.has(p.id)
  return h('div', { class: 'cand', 'aria-selected': p.id === state.pageId ? 'true' : 'false' },
    h('img', { src: state.t.pageImage(state.handle!, p.id, 320, rev()), alt: p.preview.label, onclick: () => { state.pageId = p.id; render() } }),
    h('div', { class: 'body' },
      h('div', { class: 'label' }, p.preview.label ?? p.name),
      h('div', {}, h('span', { class: `pill ${meta.status}` }, { proposed: 'Option', selected: 'Chosen', rejected: 'Not this' }[meta.status as string] ?? meta.status)),
      meta.rationale ? h('div', { class: 'note' }, meta.rationale) : null,
      ...(meta.degraded ?? []).map((d: string) => h('div', { class: 'note warn', title: 'Toned down to keep your screenshot unaltered' }, d)),
      h('label', { class: 'note row' }, h('input', { type: 'checkbox', checked, onchange: () => { if (checked) state.compare.delete(p.id); else state.compare.add(p.id); render() } }), 'Compare / mix'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn small primary', onclick: () => chooseCandidate(p) }, 'Choose'),
        h('button', { class: 'btn small', onclick: () => run(async () => { await state.t.call('candidates.action', { handle: state.handle, action: 'reject', pageId: p.id, expectedRevision: rev() }); await refresh() }) }, 'Not this'))))
}

async function chooseCandidate(p: Any) {
  const note = window.prompt(`Choose “${p.preview.label}”. Anything to tell the assistant about it? (optional)`, '')
  if (note === null) return
  await run(async () => {
    await state.t.call('candidates.action', { handle: state.handle, action: 'select', pageId: p.id, note: note || `Chose ${p.preview.label}`, expectedRevision: rev() })
    await refresh()
  }, 'Saved your choice. The assistant will build the rest in this direction.')
}

function directionsPanel() {
  const art = state.catalog?.art
  if (!art) return h('div', { class: 'empty' }, 'Loading…')
  const current = page()
  return h('div', {},
    h('div', { class: 'section' }, h('h2', {}, 'Art directions'),
      h('p', { class: 'hint' }, 'Each direction changes space, light, material and typography — not just colors. Tick up to four and generate options for the current page. Your screenshots stay unaltered.'),
      h('div', { class: 'row', style: 'margin:10px 0' },
        h('button', { class: 'btn primary small', disabled: !current, onclick: generate }, state.picked.size > 0 ? `Generate ${state.picked.size} option${state.picked.size > 1 ? 's' : ''}` : 'Generate 3 suggested options'),
        state.picked.size > 0 ? h('button', { class: 'btn small ghost', onclick: () => { state.picked.clear(); render() } }, 'Clear') : null),
      h('div', { class: 'list' }, art.artDirections.map((d: Any) => h('label', { class: 'dir' },
        h('input', { type: 'checkbox', checked: state.picked.has(d.id), onchange: () => { if (state.picked.has(d.id)) state.picked.delete(d.id); else if (state.picked.size < 4) state.picked.add(d.id); render() } }),
        h('div', {}, h('div', {}, h('span', { class: 'name' }, d.name), h('span', { class: 'zh' }, d.nameZh)), h('p', {}, d.idea), h('p', {}, `Good for: ${d.goodFor.slice(0, 3).join(', ')}`)))))),
    h('div', { class: 'section' }, h('h2', {}, 'Compositions'), h('div', { class: 'list' }, art.compositions.map((c: Any) => h('div', {}, h('strong', {}, `${c.name} `), h('span', { class: 'note' }, c.nameZh), h('p', { class: 'hint' }, c.structure))))),
    h('div', { class: 'section' }, h('h2', {}, 'Presentations'), h('div', { class: 'list' }, art.presentations.map((c: Any) => h('div', {}, h('strong', {}, `${c.name} `), h('span', { class: 'note' }, c.nameZh), h('p', { class: 'hint' }, c.how))))))
}

async function generate() {
  const current = page()
  if (!current) return
  const source = isCandidate(current) ? current.preview.candidate.sourcePageId ?? current.id : current.id
  await run(async () => {
    await state.t.call('candidates.generate', { handle: state.handle, pageId: source, ...(state.picked.size > 0 ? { combos: [...state.picked].map((artDirection) => ({ artDirection })) } : {}), expectedRevision: rev() })
    state.picked.clear()
    state.view = 'candidates'
    await refresh()
  }, 'Options ready — compare them in “Options”.')
}

function historyPanel() {
  const hist = state.history
  if (!hist) return h('div', { class: 'empty' }, 'Loading…')
  return h('div', {}, h('div', { class: 'section' },
    h('h2', {}, 'Versions', h('span', { class: 'spacer' }),
      h('button', { class: 'btn small', disabled: !hist.canUndo, onclick: () => history('undo') }, 'Undo'),
      h('button', { class: 'btn small', disabled: !hist.canRedo, onclick: () => history('redo') }, 'Redo')),
    h('p', { class: 'hint' }, 'Click a version to preview it. Restoring saves it as a new version; nothing is deleted.'),
    h('div', { class: 'list' }, hist.entries.map((entry: Any) => h('div', {
      class: 'history-item', role: 'button', tabindex: '0', 'aria-selected': state.previewRevision === entry.revision ? 'true' : 'false',
      onclick: () => { state.previewRevision = entry.revision === rev() ? null : entry.revision; render() },
    }, h('span', { class: 'rev' }, `r${entry.revision}`), h('div', {}, h('div', { class: 'what' }, entry.summary), h('div', { class: 'note' }, new Date(entry.at).toLocaleString())), h('span', { class: `pill ${entry.actor === 'user' ? 'user' : ''} who` }, entry.actor === 'user' ? 'You' : entry.actor === 'ai' ? 'AI' : 'System'))))))
}

async function history(action: 'undo' | 'redo' | 'restore', revision?: number) {
  await run(async () => {
    await state.t.call('history.action', { handle: state.handle, action, ...(revision !== undefined ? { revision } : {}), expectedRevision: rev() })
    state.previewRevision = null
    if (state.view === 'history') state.history = await state.t.call('history.list', { handle: state.handle })
    await refresh()
  }, action === 'restore' ? `Restored version r${revision}` : action === 'undo' ? 'Undone' : 'Redone')
}

function feedbackPanel() {
  const fb = state.feedback
  const current = page()
  return h('div', {},
    h('div', { class: 'section' }, h('h2', {}, 'Tell the assistant'),
      h('div', { class: 'field' }, h('label', { for: 'note' }, current ? `About “${current.name}”` : 'About the project'), h('textarea', { id: 'note', 'data-key': 'note', rows: 4, placeholder: 'e.g. Make the headline bigger and the background warmer.' })),
      h('div', { class: 'row' }, h('button', { class: 'btn primary small', onclick: addNote }, 'Add note'), h('span', { class: 'note' }, 'Notes are saved in the project; the assistant reads them when you continue.'))),
    h('div', { class: 'section' }, h('h2', {}, 'History of notes'),
      !fb ? h('div', { class: 'empty' }, 'Loading…') : fb.items.length === 0 ? h('p', { class: 'hint' }, 'No notes yet.') : h('div', { class: 'list' }, [...fb.items].reverse().map((item: Any) => h('div', { class: 'feedback-item' },
        h('div', { class: 'head' }, h('span', { class: `pill ${item.author === 'user' ? 'user' : ''}` }, item.author === 'user' ? 'You' : 'AI'), h('span', {}, item.kind), h('span', { class: `pill ${item.status === 'resolved' ? 'ok' : item.status === 'open' ? 'warn' : ''}` }, item.status === 'open' ? (item.handedOff ? 'Sent to AI' : 'Open') : item.status), h('span', { class: 'spacer' }), new Date(item.at).toLocaleTimeString()),
        h('div', {}, item.text),
        item.resolution?.note ? h('div', { class: 'reply' }, item.resolution.note) : null)))))
}

async function addNote() {
  const area = document.getElementById('note') as HTMLTextAreaElement | null
  const text = area?.value.trim()
  if (!text) return toast('Write a note first.', true)
  await run(async () => {
    await state.t.call('feedback.add', { handle: state.handle, text, ...(state.pageId ? { pageId: state.pageId } : {}) })
    state.feedback = await state.t.call('feedback.list', { handle: state.handle })
    await refresh()
  }, 'Note saved')
}

// ---------------------------------------------------------------------------
// stage
// ---------------------------------------------------------------------------
/** Options view: every option of one round side by side, at a size that allows comparing. */
function board() {
  const all = state.project!.pages.filter(isCandidate)
  const current = page()
  const round = current && isCandidate(current) ? current.preview.candidate.round : all.at(-1)?.preview.candidate.round
  const list = all.filter((p: Any) => p.preview.candidate.round === round)
  return h('section', { class: 'stage', 'aria-label': 'Compare options' },
    h('div', { class: 'stage-bar' }, h('span', { class: 'title' }, 'Compare options'), h('span', { class: 'note' }, 'Same screenshots and copy — only the design differs. Click one to inspect it.'), h('div', { class: 'spacer' }),
      current && isCandidate(current) ? h('button', { class: 'btn small', onclick: () => { state.view = 'pages'; render() } }, 'Back to pages') : null),
    h('div', { class: 'board' }, list.map((p: Any) => h('figure', { class: 'board-item', 'aria-selected': p.id === state.pageId ? 'true' : 'false' },
      h('img', { src: state.t.pageImage(state.handle!, p.id, 720, rev()), alt: p.preview.label, onclick: () => { state.pageId = p.id; render() } }),
      h('figcaption', {}, h('strong', {}, p.preview.label), ' ', h('span', { class: `pill ${p.preview.candidate.status}` }, { proposed: 'Option', selected: 'Chosen', rejected: 'Not this' }[p.preview.candidate.status as string] ?? ''),
        h('div', { class: 'actions' }, h('button', { class: 'btn small primary', onclick: () => chooseCandidate(p) }, 'Choose'), h('button', { class: 'btn small', onclick: () => fullModal(state.t.pageImage(state.handle!, p.id, p.width, rev()), p) }, 'Full size')))))))
}

function stage() {
  if (state.view === 'candidates' && state.project!.pages.some(isCandidate)) return board()
  const p = page()
  if (!p) return h('section', { class: 'stage' }, h('div', { class: 'stage-bar' }), h('div', { class: 'empty' }, 'No page'))
  const snapshot = state.previewRevision !== null
  const width = state.actual ? p.width : Math.min(p.width, 1600)
  const src = state.t.pageImage(state.handle!, p.id, width, snapshot ? state.previewRevision! : rev(), snapshot)
  return h('section', { class: 'stage', 'aria-label': 'Preview' },
    h('div', { class: 'stage-bar' },
      h('span', { class: 'title' }, snapshot ? `Version r${state.previewRevision} — ${p.name}` : p.name),
      h('span', { class: 'note' }, `${p.width} × ${p.height}`),
      isCandidate(p) ? h('span', { class: 'pill' }, p.preview.label) : null,
      h('div', { class: 'spacer' }),
      snapshot ? h('button', { class: 'btn small primary', onclick: () => history('restore', state.previewRevision!) }, 'Restore this version') : null,
      h('button', { class: 'btn small', 'aria-pressed': state.actual ? 'true' : 'false', onclick: () => { state.actual = !state.actual; render() } }, state.actual ? 'Fit' : '100%'),
      h('button', { class: 'btn small', onclick: () => fullModal(src.replace(/w=\d+/, `w=${p.width}`), p) }, 'Full size')),
    h('div', { class: `stage-view${state.actual ? ' actual' : ''}` },
      snapshot ? h('p', { class: 'banner' }, 'You are looking at an earlier version. Restore it to continue from here.') : null,
      h('img', { src, alt: `Preview of ${p.name}` })))
}

// ---------------------------------------------------------------------------
// inspector
// ---------------------------------------------------------------------------
function inspector() {
  const p = page()
  if (!p) return h('aside', { class: 'inspector' })
  return h('aside', { class: 'inspector', 'aria-label': 'Properties' },
    screenshotsSection(p), copySection(p), backgroundSection(p), colorsSection(p), validationSection())
}

function copySection(p: Any) {
  if (p.texts.length === 0) return null
  return h('div', { class: 'section' }, h('h2', {}, 'Copy'),
    p.texts.map((t: Any) => h('div', { class: 'field' }, h('label', { for: `t-${t.id}` }, t.name ?? 'Text'), h('textarea', { id: `t-${t.id}`, 'data-key': `t-${t.id}`, 'data-layer': t.id, rows: Math.min(4, t.text.split('\n').length + 1), value: t.text }))),
    h('button', { class: 'btn small primary', onclick: () => {
      const operations = p.texts.map((t: Any) => ({ t, value: (document.getElementById(`t-${t.id}`) as HTMLTextAreaElement).value }))
        .filter(({ t, value }: Any) => value !== t.text).map(({ t, value }: Any) => ({ op: 'update_layer', pageId: p.id, layerId: t.id, patch: { text: value } }))
      if (operations.length === 0) return toast('No changes to save.')
      void edit(operations, 'Edited copy in Studio', 'Copy saved')
    } }, 'Save copy'))
}

function backgroundSection(p: Any) {
  const bg = p.background
  if (bg.type !== 'solid' && bg.type !== 'gradient') return null
  const stops: Any[] = bg.type === 'solid' ? [{ color: bg.color }] : bg.gradient.stops
  const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : /^#[0-9a-f]{3}$/i.test(c) ? `#${c.slice(1).split('').map((x) => x + x).join('')}` : /^#[0-9a-f]{8}$/i.test(c) ? c.slice(0, 7) : '#888888')
  return h('div', { class: 'section' }, h('h2', {}, 'Background'),
    h('div', { class: 'swatches' }, stops.map((stop, i) => h('label', { class: 'swatch' }, h('input', { type: 'color', value: hex(stop.color), 'data-stop': String(i), onchange: (e: Event) => {
      const value = (e.target as HTMLInputElement).value
      const background = bg.type === 'solid' ? { ...bg, color: value } : { ...bg, gradient: { ...bg.gradient, stops: bg.gradient.stops.map((s: Any, j: number) => (j === i ? { ...s, color: value } : s)) } }
      void edit([{ op: 'set_background', pageId: p.id, background }], 'Changed background in Studio', 'Background updated')
    } }), bg.type === 'solid' ? 'Color' : `Stop ${i + 1}`))),
    h('p', { class: 'hint' }, bg.type === 'gradient' ? 'Gradient stops.' : 'Solid color.'))
}

function colorsSection(p: Any) {
  if (p.colors.length === 0) return null
  return h('div', { class: 'section' }, h('h2', {}, 'Colors on this page'),
    h('div', { class: 'swatches' }, p.colors.filter((c: string) => /^#[0-9a-f]{6}$/i.test(c)).map((c: string) => h('label', { class: 'swatch', title: c }, h('input', { type: 'color', value: c, onchange: (e: Event) => recolor(p, c, (e.target as HTMLInputElement).value) })))),
    h('p', { class: 'hint' }, 'Change a color everywhere it is used on this page (text, shapes, device frames). Screenshots are never recolored.'))
}

async function recolor(p: Any, from: string, to: string) {
  const operations: Any[] = []
  if (p.background.type === 'solid' && p.background.color.toLowerCase() === from.toLowerCase()) operations.push({ op: 'set_background', pageId: p.id, background: { ...p.background, color: to } })
  for (const t of p.texts) if (t.color.toLowerCase() === from.toLowerCase()) operations.push({ op: 'update_layer', pageId: p.id, layerId: t.id, patch: { style: { color: to } } })
  const layers: Any[] = p.layerColors ?? []
  for (const layer of layers) {
    if (layer.fill && String(layer.fill).toLowerCase() === from.toLowerCase()) operations.push({ op: 'update_layer', pageId: p.id, layerId: layer.id, patch: { fill: to } })
    if (layer.frame && String(layer.frame).toLowerCase() === from.toLowerCase()) operations.push({ op: 'update_layer', pageId: p.id, layerId: layer.id, patch: { frameOptions: { color: to } } })
  }
  if (operations.length === 0) return toast('That color is not editable here.', true)
  await edit(operations, `Recolored ${from} → ${to} in Studio`, 'Color updated')
}

function screenshotsSection(p: Any) {
  const entries: Any[] = p.presentation ?? []
  if (entries.length === 0) return null
  const validated = state.validation?.screenPresentation?.[p.id] as Any[] | undefined
  return h('div', { class: 'section' }, h('h2', {}, 'Screenshots'),
    entries.map((entry) => {
      const checked = validated?.find((v) => v.layerId === entry.layerId)
      const req = entry.requested
      const alt = entry.alterations
      const changes = [alt.rotationDeg ? `rotated ${alt.rotationDeg}°` : '', alt.perspective ? 'perspective' : '', alt.crop ? 'cropped' : '', alt.covered === 'yes' ? 'covered' : '', alt.opacity < 1 ? `opacity ${alt.opacity}` : ''].filter(Boolean)
      const integrity = checked?.integrity
      return h('div', { class: 'shot' },
        h('div', { class: 'summary' }, entry.summary),
        entry.mismatch ? h('div', { class: 'alert warn' }, entry.mismatch) : null,
        h('dl', { class: 'kv' },
          req ? [h('dt', {}, 'Asked for'), h('dd', {}, `${modeName(req.mode)} · ${req.level === 'default' ? 'safe default' : `${req.level} choice by ${req.chosenBy === 'user' ? 'you' : req.chosenBy}`}`)] : null,
          req?.reason ? [h('dt', {}, 'Why'), h('dd', {}, req.reason)] : null,
          [h('dt', {}, 'Shown as'), h('dd', {}, entry.effective.mode === 'image' ? 'image card' : modeName(entry.effective.mode))],
          [h('dt', {}, 'Corners'), h('dd', {}, entry.effective.cornerRadiusPx > 0 ? `${entry.effective.cornerRadiusPx}px radius, ${entry.effective.percentHidden}% hidden` : 'nothing cut')],
          [h('dt', {}, 'Changes'), h('dd', {}, changes.length > 0 ? changes.join(', ') : 'none — upright, uncovered')],
          [h('dt', {}, 'Scale'), h('dd', {}, `${Math.round(alt.scale * 100)}% (${alt.resampling})`)],
          [h('dt', {}, 'Permissions'), h('dd', {}, entry.authorizations.length > 0 ? entry.authorizations.map((a: Any) => a.effect).join(', ') : 'none')],
          [h('dt', {}, 'Original file'), h('dd', {}, integrity ? (integrity.sha256Match ? 'verified unchanged' : 'MODIFIED') : 'run Validate to verify')]),
        checked?.pixelCheck ? h('div', { class: `alert ${checked.pixelCheck.pass ? 'ok' : 'err'}` }, checked.pixelCheck.pass ? 'Pixel check passed: the screenshot is drawn unaltered.' : `${checked.pixelCheck.coveredPixels} screenshot pixels are altered.`) : null,
        entry.layerType === 'device' ? h('button', { class: 'btn small', style: 'margin-top:8px', onclick: () => displayModal(p, entry) }, 'Screenshot display…') : null)
    }))
}

const modeName = (mode: string) => ({ rectangle: 'Original rectangle', preserve: 'Complete (rounded screen)', rounded: 'Real device corners' }[mode] ?? mode)

function validationSection() {
  const v = state.validation
  if (!v) return h('div', { class: 'section' }, h('h2', {}, 'Check & export'), h('p', { class: 'hint' }, 'Validate checks the original files, that every screenshot is drawn unaltered, text fit, fonts and contrast. Export runs the same checks first.'), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: validate }, 'Validate'), h('button', { class: 'btn small', onclick: exportDesign }, 'Export')))
  const issues = (v.issues as Any[]).filter((i) => i.severity !== 'info')
  return h('div', { class: 'section' }, h('h2', {}, 'Check & export'),
    h('div', { class: `alert ${v.exportReady ? 'ok' : 'err'}` }, v.exportReady ? `Ready to export · ${v.summary.warnings} warning(s), ${v.summary.suggestions} suggestion(s)` : `${v.summary.errors} problem(s) block export`),
    v.screenDisplayNotice ? h('div', { class: 'alert warn' }, v.screenDisplayNotice.replace(/^Tell the user: /, '')) : null,
    issues.length > 0 ? h('ul', { class: 'issues' }, issues.slice(0, 30).map((i) => h('li', { class: i.severity }, i.message))) : null,
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn small', onclick: validate }, 'Validate again'), h('button', { class: 'btn small primary', disabled: !v.exportReady, onclick: exportDesign }, 'Export')))
}

async function validate() {
  const p = page()
  await run(async () => {
    state.validation = await state.t.call('design.validate', { handle: state.handle, ...(p ? { pageIds: [p.id] } : {}) })
  })
}

async function exportDesign() {
  const result = await run(() => state.t.call<Any>('design.export', { handle: state.handle }))
  if (result) modal('Exported', [h('p', {}, `${result.files.length} file(s) written to:`), h('div', { class: 'copy' }, h('input', { type: 'text', readonly: true, value: result.outputDir }), copyButton(result.outputDir)), h('p', { class: 'hint' }, 'A report (shotluma-export-report.json) next to the images records the file checks and how each screenshot is shown.')], 'narrow')
}

// ---------------------------------------------------------------------------
// modals
// ---------------------------------------------------------------------------
function modal(title: string, body: Child[], size = '', footer: Child[] = []) {
  document.querySelector('.scrim')?.remove()
  const close = () => scrim.remove()
  const scrim = h('div', { class: 'scrim', onclick: (e: Event) => { if (e.target === scrim) close() } },
    h('div', { class: `modal ${size}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('header', {}, h('h3', {}, title), h('div', { class: 'spacer' }), h('button', { class: 'btn ghost', onclick: close, 'aria-label': 'Close' }, '✕')),
      h('div', { class: 'content' }, ...body),
      footer.length > 0 ? h('footer', {}, ...footer) : null))
  scrim.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') close() })
  document.body.append(scrim)
  scrim.querySelector<HTMLElement>('button, input, textarea')?.focus()
  return close
}

function copyButton(text: string) {
  return h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copied') } catch { toast('Select the text and copy it.', true) } } }, 'Copy')
}

function fullModal(src: string, p: Any) {
  modal(`${p.name} — full size ${p.width} × ${p.height}`, [h('div', { class: 'full' }, h('img', { src, alt: p.name }))])
}

async function continueModal() {
  const note = h('textarea', { rows: 3, placeholder: 'Optional: anything else for the assistant?' }) as HTMLTextAreaElement
  modal('Continue with AI', [
    h('p', {}, 'Your choices and notes are saved in the project. Send them to the assistant, then tell it to continue in your chat.'),
    note,
  ], 'narrow', [h('button', { class: 'btn primary', onclick: async () => {
    const result = await run(() => state.t.call<Any>('feedback.handoff', { handle: state.handle, note: note.value }))
    if (!result) return
    modal('Sent — now tell your assistant', [
      h('p', {}, 'Paste this into your AI chat (any assistant that has ShotLuma connected):'),
      h('div', { class: 'copy' }, h('input', { type: 'text', readonly: true, value: result.phrase }), copyButton(result.phrase)),
      h('p', { class: 'hint' }, 'Some assistants check Studio on their own; if yours does not, the sentence above is all it needs.'),
    ], 'narrow')
    await refresh()
  } }, 'Send my feedback')])
}

function mixModal(ids: string[]) {
  const pages = ids.map((id) => state.project!.pages.find((p: Any) => p.id === id)).filter(Boolean) as Any[]
  const first = pages[0]!
  const pick: Record<string, string> = { composition: first.id, artDirection: pages[1]?.id ?? first.id, presentation: first.id, secondary: '' }
  const choice = (key: string, label: string, allowNone = false) => h('div', { class: 'field' }, h('label', {}, label),
    h('select', { onchange: (e: Event) => { pick[key] = (e.target as HTMLSelectElement).value } },
      allowNone ? h('option', { value: '' }, '— none —') : null,
      pages.map((p) => h('option', { value: p.id, selected: pick[key] === p.id }, p.preview.label))))
  const note = h('textarea', { rows: 2, placeholder: 'Optional note, e.g. “layout of A, but warmer like B”' }) as HTMLTextAreaElement
  modal('Mix options', [
    h('p', { class: 'hint' }, 'Combine the dimensions you like. A new option is generated from the same screenshots and copy.'),
    choice('composition', 'Layout (composition) from'), choice('artDirection', 'Mood: space, light, material from'), choice('presentation', 'How the product is shown from'), choice('secondary', 'Add the light/material of (optional)', true), note,
  ], 'narrow', [h('button', { class: 'btn primary', onclick: async () => {
    document.querySelector('.scrim')?.remove()
    await run(async () => {
      await state.t.call('candidates.action', { handle: state.handle, action: 'mix', mix: { from: ids, composition: pick['composition'], artDirection: pick['artDirection'], presentation: pick['presentation'], ...(pick['secondary'] ? { secondaryArtDirection: pick['secondary'] } : {}) }, note: note.value || undefined, expectedRevision: rev() })
      state.compare.clear()
      await refresh()
    }, 'Mixed option added')
  } }, 'Generate mix')])
}

async function displayModal(p: Any, entry: Any) {
  const preview = await run(() => state.t.call<Any>('display.preview', { handle: state.handle, pageId: p.id, layerId: entry.layerId }))
  if (!preview) return
  const guide = state.catalog!.screenDisplay.modes
  let mode: string = preview.current.mode
  let scope = preview.current.level === 'page' ? 'page' : preview.current.level === 'project' ? 'project' : 'layer'
  let allow = false
  const verdict: Record<string, [string, string]> = {
    plain: ['ok', 'The corners of this screenshot are plain background — real corners would hide nothing important.'],
    'some-content': ['warn', 'A little content sits in the corners — real corners would hide small details.'],
    content: ['err', 'Content sits in the corners — real corners would hide it. “Complete” is safer.'],
  }
  const [cls, text] = verdict[preview.cornerContent.verdict] ?? ['', '']
  const body = (): Child[] => [
    h('p', {}, 'How should this screenshot sit in its device? Below: your original corner and each option, enlarged from real renders. Red marks pixels that would be hidden.'),
    h('div', { class: 'panels' }, preview.panels.map((panel: Any) => h('div', { class: 'panel' }, h('img', { src: panel.image, alt: panel.title }), h('div', { class: 't' }, panel.title), h('div', { class: 'note' }, panel.note)))),
    h('div', { class: `alert ${cls}` }, text),
    h('div', { class: 'options', role: 'group', 'aria-label': 'Display options' }, ['rectangle', 'preserve', 'rounded'].map((m) => h('button', { class: 'option', 'aria-pressed': mode === m ? 'true' : 'false', onclick: () => { mode = m; refreshBody() } },
      h('span', { class: 't' }, guide[m].name), h('span', { class: 'd' }, guide[m].plain), h('span', { class: 'cut' }, m === 'rounded' ? 'Hides the corner pixels' : 'Nothing is cut')))),
    h('div', { class: 'scope', role: 'radiogroup', 'aria-label': 'Apply to' }, [['layer', 'This screenshot only'], ['page', 'All screenshots on this page'], ['project', 'The whole project']].map(([value, label]) =>
      h('label', {}, h('input', { type: 'radio', name: 'scope', checked: scope === value, onchange: () => { scope = value! } }), ` ${label}`))),
    // Always present (no layout shift), only active for real corners, and an explicit button rather
    // than a checkbox, so permission can never be given by a stray click.
    preview.permission.needed ? h('div', { class: `consent${mode === 'rounded' ? '' : ' inactive'}` },
      h('div', { class: 't' }, 'Permission for real corners'),
      h('p', { class: 'hint' }, 'Choosing the look and allowing the cut are separate. Without your permission the corners are limited to a small 3% rounding, and you will see a notice that the result differs from your choice.'),
      allow
        ? h('div', { class: 'row' }, h('span', { class: 'pill ok' }, 'You allow cutting the corners of this screenshot'), h('button', { class: 'btn small', onclick: () => { allow = false; refreshBody() } }, 'Withdraw'))
        : h('button', { class: 'btn small', disabled: mode !== 'rounded', onclick: () => { allow = true; refreshBody() } }, 'Allow cutting the corners (red area above)')) : null,
    mode === 'rounded' && preview.permission.granted ? h('div', { class: 'alert ok' }, `Permission recorded: ${preview.permission.authorization}`) : null,
  ]
  const content = h('div', {}, ...body())
  const refreshBody = () => content.replaceChildren(...body().filter((c): c is Node | string => Boolean(c)))
  modal('Screenshot display', [content], '', [
    h('button', { class: 'btn', onclick: () => document.querySelector('.scrim')?.remove() }, 'Cancel'),
    h('button', { class: 'btn primary', onclick: async () => {
      const operations: Any[] = [scope === 'layer'
        ? { op: 'set_screen_display', scope: 'layer', pageId: p.id, layerId: entry.layerId, mode, reason: 'Chosen in Studio' }
        : scope === 'page' ? { op: 'set_screen_display', scope: 'page', pageId: p.id, mode, reason: 'Chosen in Studio' } : { op: 'set_screen_display', scope: 'project', mode, reason: 'Chosen in Studio' }]
      if (mode === 'rounded' && allow && preview.permission.needed) operations.push({ op: 'set_asset_protection', assetId: preview.assetId, grant: { effect: 'cornerRadius', authorization: 'cut the real device corners of this screenshot (comparison shown in Studio)' } })
      document.querySelector('.scrim')?.remove()
      await edit(operations, `Screen display: ${mode} (${scope})`, 'Display saved')
    } }, 'Save'),
  ])
}

// ---------------------------------------------------------------------------
async function main() {
  render()
  const transport = state.t as HttpTransport
  try {
    await transport.init()
  } catch (error) {
    document.getElementById('app')!.replaceChildren(h('div', { class: 'empty' }, (error as Error).message))
    return
  }
  const fromHash = /project=(h_[a-z0-9]{12})/.exec(location.hash)?.[1]
  const known = await transport.initialProjects()
  const handle = fromHash ?? known[0]?.handle
  if (handle) await run(() => openProject(handle))
  else render()
}

void main()

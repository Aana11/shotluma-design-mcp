/**
 * ShotLuma Studio UI. Vanilla TypeScript, no external resources. All engine access goes through
 * StudioTransport (see transport.ts). Every edit sends expectedRevision; if the assistant changed
 * the design meanwhile, the edit is refused and the latest version is loaded instead.
 * Every visible string goes through t() (English / Simplified Chinese, see i18n.ts).
 */
import { degradedText, ISSUE_ZH, KIND_NAMES, lang, MODE_NAMES, setLang, t } from './i18n.js'
import { HttpTransport, TransportError, type StudioTransport } from './transport.js'

type Any = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
type View = 'pages' | 'candidates' | 'directions' | 'history' | 'feedback'
type CatalogDimension = 'artDirections' | 'styles' | 'compositions' | 'presentations' | 'deviceLayouts'
type DeviceSettings = { primaryAssetId?: string; heroWeight?: number; gap?: number }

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
  round: string | null
  dimension: CatalogDimension
  catalogSelections: Partial<Record<CatalogDimension, string>>
  deviceSettings: DeviceSettings
  unsubscribe: (() => void) | null
} = { t: new HttpTransport(), handle: null, project: null, pageId: null, view: 'pages', catalog: null, history: null, feedback: null, previewRevision: null, validation: null, actual: false, busy: 0, live: false, picked: new Set(), compare: new Set(), round: null, dimension: 'artDirections', catalogSelections: {}, deviceSettings: {}, unsubscribe: null }

const zh = () => lang() === 'zh'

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

/** Chinese for common error codes from the engine (the English message is the fallback). */
const ERROR_ZH: Record<string, string> = {
  NOT_ALLOWED: 'Studio 不能执行这个操作，请让 AI 助手处理。',
  AUTHORIZATION_REQUIRED: '请写明你允许的内容。',
  PROTECTION_VIOLATION: '这个修改会改变受保护的截图，已被拒绝。',
  PROJECT_BUSY: '项目正在被另一个进程保存，请稍后再试。',
  NOTHING_TO_UNDO: '没有可以撤销的修改。',
  NOTHING_TO_REDO: '没有可以重做的修改。',
  EXPORT_BLOCKED: '有问题阻止了导出，请先点“验证”查看。',
  DESIGN_DECISION_REQUIRED: '请先确认方案，再将它保留为正式设计。',
  UNKNOWN_PROJECT: '项目连接已失效，请重新打开 Studio 链接。',
  UNAUTHENTICATED: '请使用 AI 助手提供的链接打开 Studio。',
}
const errorText = (e: TransportError) => (zh() ? ERROR_ZH[e.code] ?? e.message : e.message)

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
      toast(t('The design changed in the meantime (the assistant or another window saved first). The latest version is loaded — please apply your change again.'), true)
      await refresh()
    } else toast(errorText(e), true)
    return undefined
  } finally {
    state.busy -= 1
    render()
  }
}

const page = () => state.project?.pages.find((p: Any) => p.id === state.pageId) ?? null
const isCandidate = (p: Any) => Boolean(p.preview?.candidate)
const rev = () => state.project?.revision as number

async function edit(operations: Any[], summary: string, done = t('Saved')) {
  if (!state.handle) return
  await run(async () => {
    await state.t.call('edit.apply', { handle: state.handle, operations, expectedRevision: rev(), summary })
    await refresh()
  }, done)
}

async function refresh() {
  if (!state.handle) return
  const handle = state.handle
  const next = await state.t.call<Any>('project.get', { handle })
  if (handle !== state.handle || (state.project?.revision ?? -1) > next.revision) return
  state.project = next
  if (!state.pageId || !page()) state.pageId = (state.project.pages.find((p: Any) => !isCandidate(p)) ?? state.project.pages[0])?.id ?? null
  if (state.view === 'history') state.history = await state.t.call('history.list', { handle: state.handle })
  if (state.view === 'feedback') state.feedback = await state.t.call('feedback.list', { handle: state.handle })
  render()
}

async function openProject(handle: string) {
  state.handle = handle
  state.project = null
  state.pageId = null
  state.round = null
  state.compare.clear()
  state.deviceSettings = {}
  state.catalogSelections = {}
  state.unsubscribe?.()
  let timer: ReturnType<typeof setTimeout> | undefined
  state.unsubscribe = state.t.subscribe(handle, () => { clearTimeout(timer); timer = setTimeout(() => void refresh().catch(() => undefined), 250) })
  state.live = true
  state.catalog ??= await state.t.call('catalog.get')
  await refresh()
  const active = state.project as Any | null
  const decided = active?.designDecisionSummary?.pageId
  const options = active?.pages.filter((p: Any) => isCandidate(p) && p.preview.candidate.status === 'proposed')
  if (options?.length && (!active?.workflowManaged || active.requiresUserDecision)) {
    state.view = 'candidates'
    state.pageId = active?.activeCandidateIds?.[0] ?? options.at(-1).id
    render()
  } else if (decided && active?.pages.some((p: Any) => p.id === decided)) {
    state.pageId = decided
    render()
  }
}

// ---------------------------------------------------------------------------
// layout
// ---------------------------------------------------------------------------
function render() {
  const root = document.getElementById('app')!
  const focused = document.activeElement as HTMLElement | null
  const focusKey = focused?.dataset['key']
  const caret = focused && 'selectionStart' in focused ? (focused as HTMLInputElement).selectionStart : null
  root.replaceChildren(topBar(), ...(state.project ? [workflowBar(),
    h('div', { class: `main${state.view === 'candidates' ? ' comparing' : ''}` }, nav(), side(), stage(), state.view === 'candidates' ? null : inspector())] : [welcome()]))
  if (state.busy > 0) root.append(h('div', { class: 'busy', 'aria-hidden': 'true' }))
  if (focusKey) {
    const again = root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`)
    again?.focus()
    if (again && caret !== null && 'setSelectionRange' in again) try { (again as HTMLInputElement).setSelectionRange(caret, caret) } catch { /* not a text field */ }
  }
}

function topBar() {
  const p = state.project
  const locked = p?.requiresUserDecision || p?.workflowStage === 'direction_confirmed'
  return h('header', { class: 'top' },
    h('div', { class: 'brand' }, 'ShotLuma', h('small', {}, 'Studio')),
    p ? h('div', { class: 'project-name', title: p.projectPath }, p.name) : null,
    p ? h('span', { class: 'chip', title: t('Design revision') }, t('rev {n}', { n: p.revision })) : null,
    h('span', { class: `chip ${state.live ? 'live' : 'off'}` }, state.live ? t('Synced') : t('Offline')),
    h('div', { class: 'spacer' }),
    h('button', { class: 'btn ghost', 'aria-label': t('Language'), title: t('Language'), onclick: () => { setLang(zh() ? 'en' : 'zh'); render() } }, zh() ? 'EN' : '中文'),
    p ? h('button', { class: 'btn', onclick: () => history('undo'), title: t('Undo the last change') }, t('Undo')) : null,
    p ? h('button', { class: 'btn', disabled: !p.history?.canRedo, onclick: () => history('redo') }, t('Redo')) : null,
    p ? h('button', { class: 'btn', disabled: locked, onclick: validate }, t('Validate')) : null,
    p ? h('button', { class: 'btn', disabled: locked, onclick: exportDesign }, t('Export')) : null,
    p ? h('button', { class: 'btn primary', onclick: continueModal, title: t('Hand your feedback to the assistant') }, t('Continue with AI')) : null,
  )
}

function workflowBar() {
  const stage = state.project?.workflowStage
  const current = state.view === 'candidates' ? 1
    : stage === 'validated' || stage === 'exported' ? 4
      : stage === 'direction_confirmed' ? 3
        : stage === 'refining' ? 2 : stage === 'brief_ready' ? 0 : 1
  const steps = ['Choose a direction', 'Compare options', 'Adjust the design', 'Confirm and continue with AI', 'Check & export']
  return h('ol', { class: 'workflow', 'aria-label': t('Design workflow') }, steps.map((step, index) =>
    h('li', { 'aria-current': index === current ? 'step' : null }, t(step))))
}

function welcome() {
  return h('div', { class: 'empty' }, h('h2', {}, t('No project open')), h('p', {}, t('Ask your assistant to open ShotLuma Studio for a project (open_studio), or start it with: shotluma-design-mcp studio <project folder>')))
}

function nav() {
  const open = state.project?.collab?.open ?? 0
  const candidates = state.project?.pages.filter(isCandidate).length ?? 0
  const item = (view: View, label: string, badge?: number) => h('button', { 'aria-current': state.view === view ? 'true' : 'false', onclick: () => setView(view) }, svg(ICONS[view]), label, badge ? h('span', { class: 'badge' }, String(badge)) : null)
  return h('nav', { class: 'nav', 'aria-label': t('Views') }, item('pages', t('Pages')), item('candidates', t('Options'), candidates || undefined), item('directions', t('Styles')), item('history', t('History')), item('feedback', t('Notes'), open || undefined))
}

async function setView(view: View) {
  state.view = view
  state.previewRevision = null
  if (view === 'candidates') state.round = null
  if (view === 'history') state.history = await state.t.call('history.list', { handle: state.handle })
  if (view === 'feedback') state.feedback = await state.t.call('feedback.list', { handle: state.handle })
  render()
}

function thumb(p: Any, width = 160) {
  return h('img', { src: state.t.pageImage(state.handle!, p.id, width, rev()), alt: p.name, loading: 'lazy' })
}

const statusName = (status: string) => ({ proposed: t('Option'), selected: t('Chosen'), rejected: t('Not this') }[status] ?? status)

// ---------------------------------------------------------------------------
// side panels
// ---------------------------------------------------------------------------
function side() {
  const views: Record<View, () => HTMLElement> = { pages: pagesPanel, candidates: candidatesPanel, directions: directionsPanel, history: historyPanel, feedback: feedbackPanel }
  return h('aside', { class: 'side', 'aria-label': t('Panel') }, views[state.view]())
}

function pagesPanel() {
  const pages = state.project!.pages.filter((p: Any) => !isCandidate(p))
  return h('div', {}, h('div', { class: 'section' }, h('h2', {}, t('Pages')),
    pages.length === 0 ? h('p', { class: 'hint' }, t('No pages yet.')) : h('div', { class: 'list' }, pages.map((p: Any) => h('button', { class: 'card', 'aria-selected': p.id === state.pageId ? 'true' : 'false', onclick: () => { state.pageId = p.id; state.validation = null; render() } }, thumb(p, 128), h('div', {}, h('div', { class: 'name' }, p.name), h('div', { class: 'meta' }, `${p.width} × ${p.height}`)))))))
}

function candidatesPanel() {
  const pages = state.project!.pages.filter(isCandidate)
  const rounds = new Map<string, Any[]>()
  for (const p of pages) rounds.set(p.preview.candidate.round, [...(rounds.get(p.preview.candidate.round) ?? []), p])
  const selected = selectedRound(pages)
  const sections = [...rounds.entries()].reverse().map(([round, list], index) =>
    h('button', { class: 'btn round', 'aria-pressed': selected === round, onclick: () => { state.round = round; state.compare.clear(); render() } },
      index === 0 ? t('Latest options') : t('Earlier options'), h('span', { class: 'note' }, `· ${list.length}`)))
  return h('div', {}, pages.length === 0
    ? h('div', { class: 'section' }, h('h2', {}, t('Options')), h('p', { class: 'hint' }, t('No design options yet. Pick styles in “Styles” to generate options for the current page, or ask your assistant.')))
    : h('div', { class: 'section list' }, h('h2', {}, t('Options')), ...sections,
      h('p', { class: 'hint' }, t('Tick two options to combine, e.g. layout of A + mood of B.'))))
}

function selectedRound(pages: Any[]) {
  const active = pages.find((p) => p.id === state.project?.activeCandidateIds?.[0])
  return state.round ?? active?.preview.candidate.round ?? pages.at(-1)?.preview.candidate.round
}

/** Candidate label "A · Cinematic Hero" → "A · 电影感主视觉" in Chinese. */
function candidateLabel(p: Any): string {
  const label = p.preview?.label ?? p.name
  if (!zh()) return label
  const meta = p.preview?.candidate
  const spec = state.catalog?.art?.artDirections?.find((d: Any) => d.id === meta?.combo?.artDirection)
  const letter = /^([A-Z]) · /.exec(label)?.[1]
  return spec && letter ? `${letter} · ${spec.nameZh}` : label
}

function chooseCandidate(p: Any) {
  const label = candidateLabel(p)
  const revision = rev()
  const note = h('textarea', { rows: 3, placeholder: t('Optional: anything else for the assistant?') }) as HTMLTextAreaElement
  const close = modal(t('Confirm “{label}”', { label }), [note], 'narrow', [h('button', { class: 'btn primary', onclick: async () => {
    close()
    await run(async () => {
      await state.t.call('candidates.action', { handle: state.handle, action: 'select', pageId: p.id, note: note.value.trim() || t('Chose {label}', { label }), expectedRevision: revision })
      state.pageId = p.id
      state.view = 'pages'
      await refresh()
    }, t('Choice saved. Return to chat when ready.'))
  } }, t('Confirm option'))])
}

function directionsPanel() {
  const art = state.catalog?.art
  if (!art) return h('div', { class: 'empty' }, t('Loading…'))
  const nav: [CatalogDimension, string][] = [
    ['styles', 'Visual styles'], ['artDirections', 'Art directions'], ['compositions', 'Compositions'], ['presentations', 'Presentations'], ['deviceLayouts', 'Device layouts'],
  ]
  const entries: Any[] = state.dimension === 'styles' ? state.catalog?.styles?.styles : art[state.dimension]
  const count = state.picked.size
  const chosen = Object.keys(state.catalogSelections).length > 0 || Object.keys(state.deviceSettings).length > 0 || count > 0
  return h('div', { class: 'section' }, h('h2', {}, t('Styles')),
    h('div', { class: 'catalog-tabs', 'aria-label': t('Style dimensions') }, nav.map(([key, label]) =>
      h('button', { class: 'btn small', 'aria-pressed': state.dimension === key, onclick: () => { state.dimension = key; render() } }, t(label)))),
    h('div', { class: 'row catalog-actions' },
      h('button', { class: 'btn primary small', disabled: !page(), onclick: () => generate() },
        count > 1 ? t('Generate {n} options', { n: count }) : chosen || state.dimension === 'deviceLayouts' ? t('Preview selection') : t('Generate 3 suggested options')),
      chosen ? h('button', { class: 'btn small ghost', onclick: () => { state.picked.clear(); state.catalogSelections = {}; state.deviceSettings = {}; render() } }, t('Clear')) : null),
    state.dimension === 'deviceLayouts' && page() ? deviceLayoutControls(page()) : null,
    h('div', { class: 'list' }, entries.map((item) => {
      const dimension = state.dimension
      const selected = dimension === 'artDirections' ? state.picked.has(item.id) : state.catalogSelections[dimension] === item.id
      const summary = zh() ? item.summaryZh ?? item.ideaZh ?? item.structureZh ?? item.howZh : item.summary ?? item.idea ?? item.structure ?? item.how
      const name = zh() ? item.nameZh : item.name
      const fits = zh() ? item.goodForZh ?? item.goodFor : item.goodFor
      return h('article', { class: 'catalog-entry' },
        h('button', { class: 'catalog-image', title: t('View sample'), 'aria-label': t('View sample: {name}', { name }), onclick: () => showCatalogSample(item, name) },
          h('img', { src: item.thumbnailPath, alt: '', loading: 'lazy' })),
        h('div', {}, h('label', { class: 'catalog-name' },
          h('input', { type: 'checkbox', checked: selected, onchange: () => {
            if (dimension === 'artDirections') {
              if (selected) state.picked.delete(item.id)
              else if (state.picked.size < 4) state.picked.add(item.id)
            } else if (selected) delete state.catalogSelections[dimension]
            else state.catalogSelections[dimension] = item.id
            render()
          } }), name),
          h('p', { class: 'hint' }, summary),
          item.permission ? h('p', { class: 'note warn' }, t('Protected effect: {effect}', { effect: effectName(item.permission) }), ' ', zh() ? item.safeZh : item.safe) : null,
          fits?.length ? h('p', { class: 'note' }, t('Good for: {list}', { list: fits.slice(0, 3).join(zh() ? '、' : ', ') })) : null))
    })))
}

function showCatalogSample(item: Any, name: string) {
  const image = (src: string, alt: string) => h('img', { class: 'catalog-large', src, alt })
  if (!item.authorizedSample) {
    modal(name, [image(item.thumbnailPath, name)], 'narrow')
    return
  }
  modal(name, [h('div', { class: 'device-samples' },
    h('figure', {}, image(item.thumbnailPath, t('Safe alternative')), h('figcaption', {}, t('Safe alternative'))),
    h('figure', {}, image(item.authorizedSample.thumbnailPath, t('With separate permission')), h('figcaption', {}, t('With separate permission'))),
  )], 'wide')
}

function currentCombo(current: Any) {
  return current.preview?.candidate?.combo ?? state.project?.designDecisionSummary?.combo
    ?? { ...state.project?.visualSystem?.art, visualStyles: state.project?.visualSystem?.styles }
}

function deviceLayoutControls(current: Any) {
  const active = currentCombo(current)?.deviceLayout
  const ids: string[] = current.preview?.candidate?.assetIds
    ?? [...new Set<string>((current.presentation ?? []).map((entry: Any) => entry.assetId))]
  const shots = state.project!.assets.filter((asset: Any) => ids.length ? ids.includes(asset.id) : asset.purpose === 'screenshot')
  const primary = state.deviceSettings.primaryAssetId ?? active?.primaryAssetId
    ?? current.preview?.candidate?.deviceLayout?.primaryAssetId ?? shots[0]?.id
  const number = (key: 'heroWeight' | 'gap', label: string, min: number, max: number, step: number) =>
    h('label', { class: 'field' }, t(label),
      h('input', { type: 'number', min, max, step, value: state.deviceSettings[key] ?? active?.[key] ?? '',
        placeholder: t('Automatic'), oninput: (event: Event) => {
          const input = event.target as HTMLInputElement
          if (input.value && input.validity.valid) state.deviceSettings[key] = input.valueAsNumber
          else delete state.deviceSettings[key]
        } }))
  return h('div', { class: 'device-settings' },
    h('label', { class: 'field' }, t('Main screenshot'), h('select', { onchange: (event: Event) => {
      state.deviceSettings.primaryAssetId = (event.target as HTMLSelectElement).value
      render()
    } }, shots.map((asset: Any) => h('option', { value: asset.id, selected: asset.id === primary }, asset.name)))),
    number('heroWeight', 'Relative main size', 0.75, 2.5, 0.05),
    number('gap', 'Screen gap (px)', 0, 2000, 1))
}

async function generate(useDefault = false) {
  const current = page()
  if (!current) return
  const base = currentCombo(current)
  const visualStyles = state.catalogSelections.styles ? [state.catalogSelections.styles] : base?.visualStyles
  const chosenLayout = state.catalogSelections.deviceLayouts
    ?? (state.dimension === 'deviceLayouts' && !useDefault ? base?.deviceLayout?.id ?? 'center-hero' : undefined)
  const hasDeviceSettings = Object.keys(state.deviceSettings).length > 0
  const deviceLayout = chosenLayout || hasDeviceSettings || base?.deviceLayout
    ? { ...base?.deviceLayout, id: chosenLayout ?? base?.deviceLayout?.id ?? 'center-hero', ...state.deviceSettings }
    : undefined
  const selected = state.picked.size > 0 ? [...state.picked]
    : Object.keys(state.catalogSelections).length > 0 || hasDeviceSettings || chosenLayout ? [base?.artDirection ?? 'cinematic-hero'] : []
  const combos = selected.map((artDirection) => ({
    artDirection,
    ...(state.catalogSelections.compositions ? { composition: state.catalogSelections.compositions } : state.picked.size === 0 && base?.composition ? { composition: base.composition } : {}),
    ...(state.catalogSelections.presentations ? { presentation: state.catalogSelections.presentations } : state.picked.size === 0 && base?.presentation ? { presentation: base.presentation } : {}),
    ...(visualStyles?.length ? { visualStyles } : {}),
    ...(deviceLayout && (state.picked.size === 0 || chosenLayout || hasDeviceSettings) ? { deviceLayout } : {}),
  }))
  await run(async () => {
    const generated = await state.t.call<Any>('candidates.generate', {
      handle: state.handle, pageId: isCandidate(current) ? current.preview.candidate.sourcePageId ?? current.id : current.id,
      ...(isCandidate(current) ? { basisPageId: current.id } : {}), ...(!useDefault && combos.length ? { combos } : {}), expectedRevision: rev(),
    })
    state.picked.clear()
    state.catalogSelections = {}
    state.deviceSettings = {}
    state.compare.clear()
    state.round = generated.round
    state.pageId = generated.candidates[0]?.pageId ?? state.pageId
    state.view = 'candidates'
    await refresh()
  }, t('Options ready — compare them in “Options”.'))
}

function historyPanel() {
  const hist = state.history
  if (!hist) return h('div', { class: 'empty' }, t('Loading…'))
  return h('div', {}, h('div', { class: 'section' },
    h('h2', {}, t('Versions'), h('span', { class: 'spacer' }),
      h('button', { class: 'btn small', disabled: !hist.canUndo, onclick: () => history('undo') }, t('Undo')),
      h('button', { class: 'btn small', disabled: !hist.canRedo, onclick: () => history('redo') }, t('Redo'))),
    h('p', { class: 'hint' }, t('Click a version to preview it. Restoring saves it as a new version; nothing is deleted.')),
    h('div', { class: 'list' }, hist.entries.map((entry: Any) => h('div', {
      class: 'history-item', role: 'button', tabindex: '0', 'aria-selected': state.previewRevision === entry.revision ? 'true' : 'false',
      onclick: () => { state.previewRevision = entry.revision === rev() ? null : entry.revision; render() },
    }, h('span', { class: 'rev' }, `r${entry.revision}`), h('div', {}, h('div', { class: 'what' }, entry.summary), h('div', { class: 'note' }, new Date(entry.at).toLocaleString(zh() ? 'zh-CN' : undefined))), h('span', { class: `pill ${entry.actor === 'user' ? 'user' : ''} who` }, entry.actor === 'user' ? t('You') : entry.actor === 'ai' ? t('AI') : t('System')))))))
}

async function history(action: 'undo' | 'redo' | 'restore', revision?: number) {
  await run(async () => {
    await state.t.call('history.action', { handle: state.handle, action, ...(revision !== undefined ? { revision } : {}), expectedRevision: rev() })
    state.previewRevision = null
    if (state.view === 'history') state.history = await state.t.call('history.list', { handle: state.handle })
    await refresh()
  }, action === 'restore' ? t('Restored version r{n}', { n: revision ?? '' }) : action === 'undo' ? t('Undone') : t('Redone'))
}

function feedbackPanel() {
  const fb = state.feedback
  const current = page()
  const status = (item: Any) => (item.status === 'open' ? (item.handedOff ? t('Sent to AI') : t('Open')) : t(item.status))
  return h('div', {},
    h('div', { class: 'section' }, h('h2', {}, t('Tell the assistant')),
      h('div', { class: 'field' }, h('label', { for: 'note' }, current ? t('About “{name}”', { name: current.name }) : t('About the project')), h('textarea', { id: 'note', 'data-key': 'note', rows: 4, placeholder: t('e.g. Make the headline bigger and the background warmer.') })),
      h('div', { class: 'row' }, h('button', { class: 'btn primary small', onclick: addNote }, t('Add note')), h('span', { class: 'note' }, t('Notes are saved in the project; the assistant reads them when you continue.')))),
    h('div', { class: 'section' }, h('h2', {}, t('History of notes')),
      !fb ? h('div', { class: 'empty' }, t('Loading…')) : fb.items.length === 0 ? h('p', { class: 'hint' }, t('No notes yet.')) : h('div', { class: 'list' }, [...fb.items].reverse().map((item: Any) => h('div', { class: 'feedback-item' },
        h('div', { class: 'head' }, h('span', { class: `pill ${item.author === 'user' ? 'user' : ''}` }, item.author === 'user' ? t('You') : t('AI')), h('span', {}, zh() ? KIND_NAMES[item.kind] ?? item.kind : item.kind), h('span', { class: `pill ${item.status === 'resolved' ? 'ok' : item.status === 'open' ? 'warn' : ''}` }, status(item)), h('span', { class: 'spacer' }), new Date(item.at).toLocaleTimeString(zh() ? 'zh-CN' : undefined)),
        h('div', {}, item.text),
        item.resolution?.note ? h('div', { class: 'reply' }, item.resolution.note) : null)))))
}

async function addNote() {
  const area = document.getElementById('note') as HTMLTextAreaElement | null
  const text = area?.value.trim()
  if (!text) return toast(t('Write a note first.'), true)
  await run(async () => {
    await state.t.call('feedback.add', { handle: state.handle, text, ...(state.pageId ? { pageId: state.pageId } : {}) })
    state.feedback = await state.t.call('feedback.list', { handle: state.handle })
    await refresh()
  }, t('Note saved'))
}

// ---------------------------------------------------------------------------
// stage
// ---------------------------------------------------------------------------
/** Options view: every option of one round side by side, at a size that allows comparing. */
function board() {
  const all = state.project!.pages.filter(isCandidate) as Any[]
  const round = selectedRound(all)
  const list = all.filter((p) => p.preview.candidate.round === round)
  const picked = list.filter((p) => state.compare.has(p.id)).map((p) => p.id)
  const names = (items: Any[] | undefined, id: string) => {
    const entry = items?.find((item) => item.id === id)
    return (zh() ? entry?.nameZh : entry?.name) ?? id
  }
  return h('section', { class: 'stage', 'aria-label': t('Compare options') },
    h('div', { class: 'stage-bar board-toolbar' }, h('span', { class: 'title' }, t('Compare options')), h('div', { class: 'spacer' }),
      h('button', { class: 'btn small', disabled: picked.length < 2, onclick: () => mixModal(picked) }, t('Mix options')),
      h('button', { class: 'btn small', onclick: () => generate(true) }, t('Regenerate')),
      h('button', { class: 'btn small', onclick: () => { state.dimension = 'deviceLayouts'; void setView('directions') } }, t('Device layouts')),
      h('button', { class: 'btn small', onclick: () => { state.dimension = 'styles'; void setView('directions') } }, t('Browse styles'))),
    h('div', { class: 'board' }, list.map((p) => {
      const meta = p.preview.candidate
      const art = state.catalog?.art
      const direction = art?.artDirections?.find((item: Any) => item.id === meta.combo.artDirection)
      const rationale = zh() && meta.rationale === direction?.idea ? direction?.ideaZh : meta.rationale
      const styles = meta.combo.visualStyles.map((style: string) => names(state.catalog?.styles?.styles, style)).join(' + ')
      const showDetails = () => { state.pageId = p.id; state.view = 'pages'; render() }
      return h('figure', { class: 'board-item', 'aria-selected': p.id === state.pageId ? 'true' : 'false' },
        h('button', { class: 'board-image', title: t('Inspect option'), onclick: showDetails },
          h('img', { src: state.t.pageImage(state.handle!, p.id, p.width, rev()), alt: candidateLabel(p) })),
        h('figcaption', {}, h('div', { class: 'row' }, h('strong', {}, candidateLabel(p)), h('span', { class: `pill ${meta.status}` }, statusName(meta.status))),
          h('div', { class: 'actions' },
            h('button', { class: 'btn small primary', disabled: meta.status === 'rejected', onclick: () => chooseCandidate(p) }, t('Confirm option')),
            h('button', { class: 'btn small', onclick: showDetails }, t('Inspect option')),
            meta.status === 'proposed' ? h('button', { class: 'btn small ghost', onclick: () => run(async () => {
              await state.t.call('candidates.action', { handle: state.handle, action: 'reject', pageId: p.id, expectedRevision: rev() })
              state.compare.delete(p.id)
              await refresh()
            }) }, t('Not this')) : null,
            h('label', { class: 'row note' }, h('input', { type: 'checkbox', checked: state.compare.has(p.id), onchange: () => {
              if (state.compare.has(p.id)) state.compare.delete(p.id)
              else state.compare.add(p.id)
              render()
            } }), t('Mix'))),
          rationale ? h('p', { class: 'candidate-reason' }, rationale) : null,
          h('dl', { class: 'candidate-facts' }, [
            [t('Visual styles'), styles || t('From the screenshots')],
            [t('Art direction'), names(art?.artDirections, meta.combo.artDirection)],
            [t('Composition'), names(art?.compositions, meta.combo.composition)],
            [t('Presentation'), names(art?.presentations, meta.combo.presentation)],
            [t('Device layout'), meta.deviceLayout?.effective === 'compact-gallery' ? t('Compact gallery')
              : meta.deviceLayout?.effective === 'single' ? t('Single screen')
                : meta.combo.deviceLayout ? names(art?.deviceLayouts, meta.combo.deviceLayout.id) : ''],
            [t('Main screenshot'), state.project!.assets.find((asset: Any) => asset.id === meta.deviceLayout?.primaryAssetId)?.name ?? ''],
            [t('Screenshot display'), [...new Set((p.presentation ?? []).map((entry: Any) => modeName(entry.effective.screenMode ?? entry.effective.mode)))].join(' · ')],
            [t('Original file'), (p.presentation ?? []).every((entry: Any) => entry.protected) ? t('Protection on') : t('Some assets are unprotected')],
          ].flatMap(([key, value]) => value ? [h('dt', {}, key), h('dd', {}, value)] : [])),
          meta.deviceLayout && meta.deviceLayout.minScreenSide < meta.deviceLayout.targetMinSide
            ? h('p', { class: 'note warn' }, t('Smallest screen: {actual}px. Readability target: {target}px.', { actual: meta.deviceLayout.minScreenSide, target: meta.deviceLayout.targetMinSide })) : null,
          ...(meta.degraded ?? []).map((note: string) => h('p', { class: 'note warn' }, degradedText(note)))))
    })))
}

function stage() {
  if (state.view === 'candidates' && state.project!.pages.some(isCandidate)) return board()
  const p = page()
  if (!p) return h('section', { class: 'stage' }, h('div', { class: 'stage-bar' }), h('div', { class: 'empty' }, t('No page')))
  const snapshot = state.previewRevision !== null
  const width = state.actual ? p.width : Math.min(p.width, 1600)
  const src = state.t.pageImage(state.handle!, p.id, width, snapshot ? state.previewRevision! : rev(), snapshot)
  return h('section', { class: 'stage', 'aria-label': t('Preview') },
    h('div', { class: 'stage-bar' },
      h('span', { class: 'title' }, snapshot ? t('Version r{n} — {name}', { n: state.previewRevision!, name: p.name }) : p.name),
      h('span', { class: 'note' }, `${p.width} × ${p.height}`),
      isCandidate(p) ? h('span', { class: 'pill' }, candidateLabel(p)) : null,
      isCandidate(p) && state.project?.designDecisionSummary?.pageId === p.id
        ? h('button', { class: 'btn small', onclick: () => run(async () => {
          await state.t.call('candidates.action', { handle: state.handle, action: 'promote', pageId: p.id, replaceSource: true, expectedRevision: rev() })
          await refresh()
        }) }, t('Keep as formal design')) : null,
      h('div', { class: 'spacer' }),
      snapshot ? h('button', { class: 'btn small primary', onclick: () => history('restore', state.previewRevision!) }, t('Restore this version')) : null,
      h('button', { class: 'btn small', 'aria-pressed': state.actual ? 'true' : 'false', onclick: () => { state.actual = !state.actual; render() } }, state.actual ? t('Fit') : '100%'),
      h('button', { class: 'btn small', onclick: () => fullModal(src.replace(/w=\d+/, `w=${p.width}`), p) }, t('Full size'))),
    h('div', { class: `stage-view${state.actual ? ' actual' : ''}` },
      snapshot ? h('p', { class: 'banner' }, t('You are looking at an earlier version. Restore it to continue from here.')) : null,
      h('img', { src, alt: t('Preview of {name}', { name: p.name }) })))
}

// ---------------------------------------------------------------------------
// inspector
// ---------------------------------------------------------------------------
function inspector() {
  const p = page()
  if (!p) return h('aside', { class: 'inspector' })
  return h('aside', { class: 'inspector', 'aria-label': t('Properties') },
    screenshotsSection(p), copySection(p), backgroundSection(p), colorsSection(p), validationSection(p))
}

function copySection(p: Any) {
  if (p.texts.length === 0) return null
  return h('div', { class: 'section' }, h('h2', {}, t('Copy')),
    p.texts.map((tx: Any) => h('div', { class: 'field' }, h('label', { for: `t-${tx.id}` }, tx.name ?? t('Text')), h('textarea', { id: `t-${tx.id}`, 'data-key': `t-${tx.id}`, 'data-layer': tx.id, rows: Math.min(4, tx.text.split('\n').length + 1), value: tx.text }))),
    h('button', { class: 'btn small primary', onclick: () => {
      const operations = p.texts.map((tx: Any) => ({ tx, value: (document.getElementById(`t-${tx.id}`) as HTMLTextAreaElement).value }))
        .filter(({ tx, value }: Any) => value !== tx.text).map(({ tx, value }: Any) => ({ op: 'update_layer', pageId: p.id, layerId: tx.id, patch: { text: value } }))
      if (operations.length === 0) return toast(t('No changes to save.'))
      void edit(operations, 'Edited copy in Studio', t('Copy saved'))
    } }, t('Save copy')))
}

function backgroundSection(p: Any) {
  const bg = p.background
  if (bg.type !== 'solid' && bg.type !== 'gradient') return null
  const stops: Any[] = bg.type === 'solid' ? [{ color: bg.color }] : bg.gradient.stops
  const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : /^#[0-9a-f]{3}$/i.test(c) ? `#${c.slice(1).split('').map((x) => x + x).join('')}` : /^#[0-9a-f]{8}$/i.test(c) ? c.slice(0, 7) : '#888888')
  return h('div', { class: 'section' }, h('h2', {}, t('Background')),
    h('div', { class: 'swatches' }, stops.map((stop, i) => h('label', { class: 'swatch' }, h('input', { type: 'color', value: hex(stop.color), 'data-stop': String(i), onchange: (e: Event) => {
      const value = (e.target as HTMLInputElement).value
      const background = bg.type === 'solid' ? { ...bg, color: value } : { ...bg, gradient: { ...bg.gradient, stops: bg.gradient.stops.map((s: Any, j: number) => (j === i ? { ...s, color: value } : s)) } }
      void edit([{ op: 'set_background', pageId: p.id, background }], 'Changed background in Studio', t('Background updated'))
    } }), bg.type === 'solid' ? t('Color') : t('Stop {n}', { n: i + 1 })))),
    h('p', { class: 'hint' }, bg.type === 'gradient' ? t('Gradient stops.') : t('Solid color.')))
}

function colorsSection(p: Any) {
  if (p.colors.length === 0) return null
  return h('div', { class: 'section' }, h('h2', {}, t('Colors on this page')),
    h('div', { class: 'swatches' }, p.colors.filter((c: string) => /^#[0-9a-f]{6}$/i.test(c)).map((c: string) => h('label', { class: 'swatch', title: c }, h('input', { type: 'color', value: c, onchange: (e: Event) => recolor(p, c, (e.target as HTMLInputElement).value) })))),
    h('p', { class: 'hint' }, t('Change a color everywhere it is used on this page (text, shapes, device frames). Screenshots are never recolored.')))
}

async function recolor(p: Any, from: string, to: string) {
  const operations: Any[] = []
  if (p.background.type === 'solid' && p.background.color.toLowerCase() === from.toLowerCase()) operations.push({ op: 'set_background', pageId: p.id, background: { ...p.background, color: to } })
  for (const tx of p.texts) if (tx.color.toLowerCase() === from.toLowerCase()) operations.push({ op: 'update_layer', pageId: p.id, layerId: tx.id, patch: { style: { color: to } } })
  const layers: Any[] = p.layerColors ?? []
  for (const layer of layers) {
    if (layer.fill && String(layer.fill).toLowerCase() === from.toLowerCase()) operations.push({ op: 'update_layer', pageId: p.id, layerId: layer.id, patch: { fill: to } })
    if (layer.frame && String(layer.frame).toLowerCase() === from.toLowerCase()) operations.push({ op: 'update_layer', pageId: p.id, layerId: layer.id, patch: { frameOptions: { color: to } } })
  }
  if (operations.length === 0) return toast(t('That color is not editable here.'), true)
  await edit(operations, `Recolored ${from} → ${to} in Studio`, t('Color updated'))
}

const modeName = (mode: string) => MODE_NAMES[lang()][mode] ?? mode
const EFFECT_ZH: Record<string, string> = { rotation: '旋转', perspective: '透视', crop: '裁切', occlusion: '遮挡', cornerRadius: '圆角' }
const effectName = (effect: string) => (zh() ? EFFECT_ZH[effect] ?? effect : effect)

function levelText(req: Any): string {
  if (req.level === 'default') return t('safe default')
  if (req.level === 'legacy') return t('legacy setting')
  const where = { layer: t('this screenshot'), page: t('this page'), project: t('the project') }[req.level as string] ?? req.level
  const who = { user: t('chosen by you'), ai: t('chosen by the assistant'), 'art-direction': t('implied by the art direction') }[req.chosenBy as string] ?? req.chosenBy
  return t('{level} · {who}', { level: where, who })
}

/** The status line and mismatch of a screenshot, composed from the structured report. */
function shotSummary(entry: Any): { summary: string; mismatch?: string } {
  const e = entry.effective
  const mode = e.mode === 'image' ? t('image card') : modeName(e.mode)
  const corners = e.cornerRadiusPx > 0 ? t('{px}px radius, {pct}% hidden', { px: e.cornerRadiusPx, pct: e.percentHidden }) : t('nothing cut')
  const summary = zh() ? `${mode}：${corners}` : `${mode}: ${corners}`
  if (entry.matchesRequest) return { summary }
  if (!zh()) return { summary, mismatch: entry.mismatch }
  const mismatch = e.capped
    ? `请求了${e.mode === 'image' ? '卡片圆角' : '真实设备圆角'}（${e.requestedCornerRadiusPx}px），但这张截图没有裁切圆角的授权，实际只裁 ${e.cornerRadiusPx}px（3% 上限），看起来会比你选择的更方。可以在“截图展示方式…”中授权，或改用“完整保留”。`
    : `请求“${modeName(entry.requested?.mode ?? '')}”，实际为“${mode}”。`
  return { summary, mismatch }
}

function screenshotsSection(p: Any) {
  const entries: Any[] = p.presentation ?? []
  if (entries.length === 0) return null
  const validated = state.validation?.screenPresentation?.[p.id] as Any[] | undefined
  const resampling = (value: string) => (zh() ? { '1:1': '原尺寸', downscaled: '缩小', upscaled: '放大' }[value] ?? value : value)
  return h('div', { class: 'section' }, h('h2', {}, t('Screenshots')),
    entries.map((entry) => {
      const checked = validated?.find((v) => v.layerId === entry.layerId)
      const req = entry.requested
      const alt = entry.alterations
      const changes = [alt.rotationDeg ? t('rotated {deg}°', { deg: alt.rotationDeg }) : '', alt.perspective ? t('perspective') : '', alt.crop ? t('cropped') : '', alt.covered === 'yes' ? t('covered') : '', alt.opacity < 1 ? t('opacity {v}', { v: alt.opacity }) : ''].filter(Boolean)
      const integrity = checked?.integrity
      const { summary, mismatch } = shotSummary(entry)
      const reason = req?.reason === 'Chosen in Studio' ? t('Chosen in Studio') : req?.reason
      return h('div', { class: 'shot' },
        h('div', { class: 'summary' }, summary),
        mismatch ? h('div', { class: 'alert warn' }, mismatch) : null,
        h('dl', { class: 'kv' },
          req ? [h('dt', {}, t('Asked for')), h('dd', {}, `${modeName(req.mode)} · ${levelText(req)}`)] : null,
          reason && req?.level !== 'default' ? [h('dt', {}, t('Why')), h('dd', {}, reason)] : null,
          [h('dt', {}, t('Shown as')), h('dd', {}, entry.effective.mode === 'image' ? t('image card') : modeName(entry.effective.mode))],
          [h('dt', {}, t('Corners')), h('dd', {}, entry.effective.cornerRadiusPx > 0 ? t('{px}px radius, {pct}% hidden', { px: entry.effective.cornerRadiusPx, pct: entry.effective.percentHidden }) : t('nothing cut'))],
          [h('dt', {}, t('Changes')), h('dd', {}, changes.length > 0 ? changes.join(zh() ? '、' : ', ') : t('none — upright, uncovered'))],
          [h('dt', {}, t('Scale')), h('dd', {}, `${Math.round(alt.scale * 100)}% (${resampling(alt.resampling)})`)],
          [h('dt', {}, t('Permissions')), h('dd', {}, entry.authorizations.length > 0 ? entry.authorizations.map((a: Any) => effectName(a.effect)).join(zh() ? '、' : ', ') : t('none'))],
          [h('dt', {}, t('Original file')), h('dd', {}, integrity ? (integrity.sha256Match ? t('verified unchanged') : t('MODIFIED')) : t('run Validate to verify'))]),
        checked?.pixelCheck ? h('div', { class: `alert ${checked.pixelCheck.pass ? 'ok' : 'err'}` }, checked.pixelCheck.pass ? t('Pixel check passed: the screenshot is drawn unaltered.') : t('{n} screenshot pixels are altered.', { n: checked.pixelCheck.coveredPixels })) : null,
        entry.layerType === 'device' ? h('button', { class: 'btn small', style: 'margin-top:8px', onclick: () => displayModal(p, entry) }, t('Screenshot display…')) : null)
    }))
}

function validationSection(p: Any) {
  const v = state.validation
  if (!v) return h('div', { class: 'section' }, h('h2', {}, t('Check & export')), h('p', { class: 'hint' }, t('Validate checks the original files, that every screenshot is drawn unaltered, text fit, fonts and contrast. Export runs the same checks first.')), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: validate }, t('Validate')), h('button', { class: 'btn small', onclick: exportDesign }, t('Export'))))
  const issues = (v.issues as Any[]).filter((i) => i.severity !== 'info')
  const mismatches = ((v.screenPresentation?.[p.id] ?? []) as Any[]).filter((entry) => !entry.matchesRequest).map((entry) => shotSummary(entry).mismatch).filter(Boolean) as string[]
  return h('div', { class: 'section' }, h('h2', {}, t('Check & export')),
    h('div', { class: `alert ${v.exportReady ? 'ok' : 'err'}` }, v.exportReady ? t('Ready to export · {w} warning(s), {s} suggestion(s)', { w: v.summary.warnings, s: v.summary.suggestions }) : t('{n} problem(s) block export', { n: v.summary.errors })),
    ...(zh() ? mismatches : v.screenDisplayNotice ? [v.screenDisplayNotice.replace(/^Tell the user: /, '')] : []).map((text) => h('div', { class: 'alert warn' }, text)),
    issues.length > 0 ? h('ul', { class: 'issues' }, issues.slice(0, 30).map((i) => h('li', { class: i.severity, title: i.message }, zh() && ISSUE_ZH[i.code] ? `${ISSUE_ZH[i.code]}${i.layerId ? `（${i.layerId}）` : ''}` : i.message))) : null,
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn small', onclick: validate }, t('Validate again')), h('button', { class: 'btn small primary', disabled: !v.exportReady, onclick: exportDesign }, t('Export'))))
}

async function validate() {
  const p = page()
  await run(async () => {
    state.validation = await state.t.call('design.validate', { handle: state.handle, ...(p ? { pageIds: [p.id] } : {}) })
  })
}

async function exportDesign() {
  const result = await run(() => state.t.call<Any>('design.export', { handle: state.handle }))
  if (result) modal(t('Exported'), [h('p', {}, t('{n} file(s) written to:', { n: result.files.length })), h('div', { class: 'copy' }, h('input', { type: 'text', readonly: true, value: result.outputDir }), copyButton(result.outputDir)), h('p', { class: 'hint' }, t('A report (shotluma-export-report.json) next to the images records the file checks and how each screenshot is shown.'))], 'narrow')
}

// ---------------------------------------------------------------------------
// modals
// ---------------------------------------------------------------------------
function modal(title: string, body: Child[], size = '', footer: Child[] = []) {
  document.querySelector('.scrim')?.remove()
  const close = () => scrim.remove()
  const scrim = h('div', { class: 'scrim', onclick: (e: Event) => { if (e.target === scrim) close() } },
    h('div', { class: `modal ${size}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('header', {}, h('h3', {}, title), h('div', { class: 'spacer' }), h('button', { class: 'btn ghost', onclick: close, 'aria-label': t('Close') }, '✕')),
      h('div', { class: 'content' }, ...body),
      footer.length > 0 ? h('footer', {}, ...footer) : null))
  scrim.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') close() })
  document.body.append(scrim)
  scrim.querySelector<HTMLElement>('button, input, textarea')?.focus()
  return close
}

function copyButton(text: string) {
  return h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(text); toast(t('Copied')) } catch { toast(t('Select the text and copy it.'), true) } } }, t('Copy'))
}

function fullModal(src: string, p: Any) {
  modal(t('{name} — full size {w} × {h}', { name: p.name, w: p.width, h: p.height }), [h('div', { class: 'full' }, h('img', { src, alt: p.name }))])
}

async function continueModal() {
  const note = h('textarea', { rows: 3, placeholder: t('Optional: anything else for the assistant?') }) as HTMLTextAreaElement
  modal(t('Continue with AI'), [
    h('p', {}, t('Save your choices and notes, then return to your AI chat and send “Continue”.')),
    note,
  ], 'narrow', [h('button', { class: 'btn primary', onclick: async () => {
    const result = await run(() => state.t.call<Any>('feedback.handoff', { handle: state.handle, note: note.value }))
    if (!result) return
    const phrase = zh() && state.project
      ? `继续 ShotLuma 设计「${state.project.name}」（${state.project.projectPath}）：用 get_studio_feedback 读取我在 Studio 中的反馈并执行。`
      : result.phrase
    modal(t('Saved for AI · return to chat'), [
      h('p', {}, t('Paste this into your AI chat (any assistant that has ShotLuma connected):')),
      h('div', { class: 'copy' }, h('input', { type: 'text', readonly: true, value: phrase }), copyButton(phrase)),
      h('p', { class: 'hint' }, t('Studio saves feedback locally. Send “Continue” in chat so the assistant reads it.')),
    ], 'narrow')
    await refresh()
  } }, t('Save and copy instructions'))])
}

function mixModal(ids: string[]) {
  const pages = ids.map((id) => state.project!.pages.find((p: Any) => p.id === id)).filter(Boolean) as Any[]
  const first = pages[0]!
  const revision = rev()
  const pick: Record<string, string> = { composition: first.id, artDirection: pages[1]?.id ?? first.id, presentation: first.id, visualStyles: first.id, secondary: '' }
  const choice = (key: string, label: string, allowNone = false) => h('div', { class: 'field' }, h('label', {}, label),
    h('select', { onchange: (e: Event) => { pick[key] = (e.target as HTMLSelectElement).value } },
      allowNone ? h('option', { value: '' }, t('— none —')) : null,
      pages.map((p) => h('option', { value: p.id, selected: pick[key] === p.id }, candidateLabel(p)))))
  const note = h('textarea', { rows: 2, placeholder: t('Optional note, e.g. “layout of A, but warmer like B”') }) as HTMLTextAreaElement
  modal(t('Mix options'), [
    h('p', { class: 'hint' }, t('Combine the dimensions you like. A new option is generated from the same screenshots and copy.')),
    choice('composition', t('Layout (composition) from')), choice('artDirection', t('Mood: space, light, material from')), choice('presentation', t('How the product is shown from')), choice('visualStyles', t('Visual style from')), choice('secondary', t('Add the light/material of (optional)'), true), note,
  ], 'narrow', [h('button', { class: 'btn primary', onclick: async () => {
    document.querySelector('.scrim')?.remove()
    await run(async () => {
      const mixed = await state.t.call<Any>('candidates.action', { handle: state.handle, action: 'mix', mix: { from: ids, composition: pick['composition'], artDirection: pick['artDirection'], presentation: pick['presentation'], visualStyles: pick['visualStyles'], ...(pick['secondary'] ? { secondaryArtDirection: pick['secondary'] } : {}) }, note: note.value || undefined, expectedRevision: revision })
      state.pageId = mixed.candidates[0]?.pageId ?? state.pageId
      state.round = mixed.round
      state.compare.clear()
      await refresh()
    }, t('Mixed option added'))
  } }, t('Generate mix'))])
}

/** Panel title and note in the UI language, from the structured preview data. */
function panelText(panel: Any, needed: boolean): { title: string; note: string } {
  if (!zh()) return { title: panel.title, note: panel.note }
  const cut = { px: Math.round(panel.cornerRadiusPx), pct: panel.percentHidden }
  switch (panel.variant) {
    case 'original': return { title: t('Original screenshot'), note: t('Your file, unchanged.') }
    case 'rectangle': return { title: modeName('rectangle'), note: t('Sharp corners, as captured. Nothing is cut.') }
    case 'preserve': return { title: '完整保留（默认）', note: t('Rounded screen, whole screenshot kept. Nothing is cut.') }
    case 'rounded': return { title: needed ? t('Real corners, now') : modeName('rounded'), note: panel.capped ? t('{px}px corners, limited to 3% (no permission). About {pct}% of the screenshot is hidden (red).', cut) : t('{px}px corners. About {pct}% of the screenshot is hidden (red).', cut) }
    default: return { title: t('Real corners, if allowed'), note: t('{px}px corners. About {pct}% of the screenshot is hidden (red).', cut) }
  }
}

async function displayModal(p: Any, entry: Any) {
  const preview = await run(() => state.t.call<Any>('display.preview', { handle: state.handle, pageId: p.id, layerId: entry.layerId }))
  if (!preview) return
  const guide = state.catalog!.screenDisplay.modes
  let mode: string = preview.current.mode
  let scope = preview.current.level === 'page' ? 'page' : preview.current.level === 'project' ? 'project' : 'layer'
  let allow = false
  const verdict: Record<string, [string, string]> = {
    plain: ['ok', t('The corners of this screenshot are plain background — real corners would hide nothing important.')],
    'some-content': ['warn', t('A little content sits in the corners — real corners would hide small details.')],
    content: ['err', t('Content sits in the corners — real corners would hide it. “Complete” is safer.')],
  }
  const [cls, text] = verdict[preview.cornerContent.verdict] ?? ['', '']
  const body = (): Child[] => [
    h('p', {}, t('How should this screenshot sit in its device? Below: your original corner and each option, enlarged from real renders. Red marks pixels that would be hidden.')),
    h('div', { class: 'panels' }, preview.panels.map((panel: Any) => {
      const label = panelText(panel, preview.permission.needed)
      return h('div', { class: 'panel' }, h('img', { src: panel.image, alt: label.title }), h('div', { class: 't' }, label.title), h('div', { class: 'note' }, label.note))
    })),
    h('div', { class: `alert ${cls}` }, text),
    h('div', { class: 'options', role: 'group', 'aria-label': t('Display options') }, ['rectangle', 'preserve', 'rounded'].map((m) => h('button', { class: 'option', 'aria-pressed': mode === m ? 'true' : 'false', onclick: () => { mode = m; refreshBody() } },
      h('span', { class: 't' }, zh() ? guide[m].nameZh : guide[m].name), h('span', { class: 'd' }, zh() ? guide[m].plainZh : guide[m].plain), h('span', { class: 'cut' }, m === 'rounded' ? t('Hides the corner pixels') : t('Nothing is cut'))))),
    h('div', { class: 'scope', role: 'radiogroup', 'aria-label': t('Apply to') }, [['layer', t('This screenshot only')], ['page', t('All screenshots on this page')], ['project', t('The whole project')]].map(([value, label]) =>
      h('label', {}, h('input', { type: 'radio', name: 'scope', checked: scope === value, onchange: () => { scope = value! } }), ` ${label}`))),
    // Always present (no layout shift), only active for real corners, and an explicit button rather
    // than a checkbox, so permission can never be given by a stray click.
    preview.permission.needed ? h('div', { class: `consent${mode === 'rounded' ? '' : ' inactive'}` },
      h('div', { class: 't' }, t('Permission for real corners')),
      h('p', { class: 'hint' }, t('Choosing the look and allowing the cut are separate. Without your permission the corners are limited to a small 3% rounding, and you will see a notice that the result differs from your choice.')),
      allow
        ? h('div', { class: 'row' }, h('span', { class: 'pill ok' }, t('You allow cutting the corners of this screenshot')), h('button', { class: 'btn small', onclick: () => { allow = false; refreshBody() } }, t('Withdraw')))
        : h('button', { class: 'btn small', disabled: mode !== 'rounded', onclick: () => { allow = true; refreshBody() } }, t('Allow cutting the corners (red area above)'))) : null,
    mode === 'rounded' && preview.permission.granted ? h('div', { class: 'alert ok' }, t('Permission recorded: {text}', { text: preview.permission.authorization })) : null,
  ]
  const content = h('div', {}, ...body())
  const refreshBody = () => content.replaceChildren(...body().filter((c): c is Node | string => Boolean(c)))
  modal(t('Screenshot display'), [content], '', [
    h('button', { class: 'btn', onclick: () => document.querySelector('.scrim')?.remove() }, t('Cancel')),
    h('button', { class: 'btn primary', onclick: async () => {
      // The stored reason stays in English so the assistant reads it the same way in any language.
      const operations: Any[] = [scope === 'layer'
        ? { op: 'set_screen_display', scope: 'layer', pageId: p.id, layerId: entry.layerId, mode, reason: 'Chosen in Studio' }
        : scope === 'page' ? { op: 'set_screen_display', scope: 'page', pageId: p.id, mode, reason: 'Chosen in Studio' } : { op: 'set_screen_display', scope: 'project', mode, reason: 'Chosen in Studio' }]
      if (mode === 'rounded' && allow && preview.permission.needed) operations.push({ op: 'set_asset_protection', assetId: preview.assetId, grant: { effect: 'cornerRadius', authorization: 'cut the real device corners of this screenshot (comparison shown in Studio)' } })
      document.querySelector('.scrim')?.remove()
      await edit(operations, `Screen display: ${mode} (${scope})`, t('Display saved'))
    } }, t('Save')),
  ])
}

// ---------------------------------------------------------------------------
async function main() {
  setLang(lang())
  render()
  const transport = state.t as HttpTransport
  try {
    await transport.init()
  } catch (error) {
    document.getElementById('app')!.replaceChildren(h('div', { class: 'empty' }, errorText(error as TransportError)))
    return
  }
  const fromHash = /project=(h_[a-z0-9]{12})/.exec(location.hash)?.[1]
  const known = await transport.initialProjects()
  const handle = fromHash ?? known[0]?.handle
  if (handle) await run(() => openProject(handle))
  else render()
}

void main()

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { execFileSync } from 'node:child_process'

const repo = fileURLToPath(new URL('../', import.meta.url))
const cli = path.resolve(process.argv[2] ?? 'dist/cli.js')
const shots = path.join(repo, 'examples/gallery/sources/demo')
const fixtures = path.join(repo, 'tests/fixtures')
const web = path.join(repo, 'docs/media/launch')
const marketing = path.join(repo, 'marketing')
await fs.mkdir(path.join(repo, '.tmp'), { recursive: true })
const scratch = await fs.mkdtemp(path.join(repo, '.tmp/launch-'))
const png = path.join(marketing, 'screenshots')
const demo = path.join(marketing, 'demo')
await Promise.all([web, png, demo].map((dir) => fs.mkdir(dir, { recursive: true })))

const client = new Client({ name: 'shotluma-launch-media', version: '1.0.0' })
await client.connect(new StdioClientTransport({
  command: process.execPath,
  args: [cli, 'serve', '--no-image-return', '--allow', scratch, '--allow', shots, '--allow', fixtures],
  stderr: 'inherit',
}))

async function call(tool, args) {
  const response = await client.callTool({ name: tool, arguments: args }, undefined, { timeout: 120_000 })
  const body = JSON.parse(response.content.find(({ type }) => type === 'text').text)
  if (response.isError) throw new Error(tool + ': ' + JSON.stringify(body))
  return body
}

const add = (layer) => ({ op: 'add_layer', layer })
const solid = (color) => ({ op: 'set_background', background: { type: 'solid', color } })
const gradient = (angle, ...colors) => ({
  op: 'set_background',
  background: { type: 'gradient', gradient: { type: 'linear', angle, stops: colors.map((color, i) => ({ color, at: i / (colors.length - 1) })) } },
})
const copy = (id, text, x, y, width, fontSize, color, { serif = false, centered = false, weight = 700 } = {}) =>
  add({ type: 'text', id, text, x, y, width, style: { fontFamily: serif ? 'Georgia, serif' : 'Arial, sans-serif', fontSize, fontWeight: weight, lineHeight: 1.08, color, align: centered ? 'center' : 'left' } })
const shape = (id, x, y, width, height, color, ellipse = false) =>
  add({ type: 'shape', id, shape: ellipse ? 'ellipse' : 'rect', x, y, width, height, fill: color })
const device = (id, assetId, frame, x, y, width, color, rotation = 0) =>
  add({ type: 'device', id, assetId, frame, x, y, width, rotation, frameOptions: { color, screenDisplay: 'preserve' }, shadow: { x: 0, y: 16, blur: 35, spread: 0, color: 'rgba(16,18,24,.22)' } })

const portfolio = [
  ['minimal', 1080, 1350, ['focus-today'], ([a]) => [
    solid('#f3eadc'), shape('halo', 254, 540, 572, 572, '#efb984', true),
    copy('headline', 'Make time\nfor what matters.', 90, 82, 900, 87, '#28241e', { serif: true, centered: true }),
    copy('subline', 'FOCUS FLOW  /  DAILY PLANNING', 120, 360, 840, 26, '#763d25', { centered: true }),
    device('phone', a, 'phone', 354, 435, 372, '#28241e'),
  ]],
  ['gradient', 1080, 1350, ['focus-timer'], ([a]) => [
    gradient(138, '#202337', '#3a2858', '#743752'),
    shape('orb', 401, 385, 645, 645, '#865378', true), shape('plane', 0, 1090, 1080, 260, '#212334'),
    copy('headline', 'Find your\nfocus.', 105, 100, 710, 96, '#fff5ed', { serif: true }),
    copy('subline', 'ONE SESSION\nAT A TIME', 105, 396, 415, 30, '#f7c4bd'),
    device('phone', a, 'phone', 516, 432, 355, '#272232'),
  ]],
  ['multi-device', 1440, 900, ['analytics-desktop', 'analytics-mobile'], ([a, b]) => [
    solid('#dbe8da'), shape('ground', 0, 722, 1440, 178, '#bbd3bf'), shape('arc', 630, 77, 675, 675, '#e7f1e6', true),
    copy('headline', 'See the whole picture.', 92, 69, 1210, 103, '#192e29', { serif: true }),
    copy('subline', 'YOUR NUMBERS, AT YOUR DESK OR ON THE MOVE', 96, 197, 1200, 27, '#345b4e'),
    device('desktop', a, 'laptop', 105, 351, 880, '#263a34'),
    device('phone', b, 'phone', 1071, 296, 234, '#263a34'),
  ]],
  ['editorial', 1080, 1350, ['reader-library', 'reader-article'], ([a, b]) => [
    solid('#f5ebd8'), shape('strip', 0, 0, 54, 1350, '#a43736'),
    shape('rule', 104, 462, 412, 3, '#a43736'),
    shape('field', 532, 0, 548, 1350, '#e9d6b6'),
    copy('headline', 'A quieter\nway to\nread.', 102, 106, 425, 90, '#3a2925', { serif: true }),
    copy('subline', 'THE READING ROOM', 105, 503, 410, 26, '#862c2b'),
    device('library', a, 'phone', 560, 201, 410, '#392b2a'),
    device('article', b, 'phone', 227, 666, 236, '#392b2a'),
  ]],
  ['floating', 1080, 1350, ['focus-plan', 'focus-today'], ([a, b]) => [
    gradient(150, '#f4d0b5', '#dc826b', '#b64b50'),
    shape('halo', 227, 371, 674, 674, '#f5ba8d', true), shape('sun', 887, 368, 108, 108, '#fff0bd', true),
    copy('headline', 'A plan in motion.', 94, 100, 915, 94, '#47262b', { serif: true }),
    copy('subline', 'FOCUS FLOW  /  MAKE TODAY COUNT', 104, 258, 850, 28, '#552a30'),
    device('plan', a, 'phone', 165, 548, 275, '#4c2930', -8),
    device('today', b, 'phone', 635, 426, 284, '#4c2930', 8),
  ], true],
  ['layered', 1080, 1350, ['finance-overview', 'finance-cards'], ([a, b]) => [
    solid('#1e273a'), shape('blue-plane', 72, 375, 694, 908, '#334368'), shape('violet-plane', 462, 522, 552, 703, '#575187'),
    shape('accent', 825, 355, 122, 122, '#f4c879', true),
    copy('headline', 'Money, in view.', 95, 115, 900, 101, '#fff2cd', { serif: true }),
    copy('subline', 'A CLEARER LOOK AT YOUR EVERYDAY SPENDING', 102, 278, 880, 27, '#ffdf9c'),
    device('overview', a, 'phone', 185, 418, 342, '#151b2a'),
    device('cards', b, 'phone', 614, 600, 253, '#151b2a'),
  ]],
  ['social-preview', 1280, 640, ['focus-today', 'focus-timer'], ([a, b]) => [
    gradient(142, '#201d24', '#392430', '#573039'),
    shape('halo', 836, 58, 441, 505, '#a24c43', true),
    copy('brand', 'ShotLuma Design', 79, 88, 690, 32, '#ffb68c'),
    copy('headline', 'Your app,\nready for launch.', 72, 164, 720, 83, '#fff2de', { serif: true }),
    copy('subline', 'From real screenshots to marketing graphics.', 79, 440, 703, 28, '#ffd1b0', { weight: 400 }),
    device('today', a, 'phone', 797, 91, 213, '#271d26'),
    device('timer', b, 'phone', 1045, 198, 151, '#271d26'),
  ]],
]

function fidelity(report, pageId, expectedRotations) {
  const screens = report.screenPresentation[pageId]
  if (screens.length !== expectedRotations.length || screens.some((screen, i) => (
    !screen.integrity?.sha256Match ||
    !screen.pixelCheck?.pass ||
    screen.effective.mode !== 'preserve' ||
    screen.alterations.crop ||
    screen.alterations.perspective ||
    screen.alterations.covered === 'yes' ||
    screen.alterations.rotationDeg !== expectedRotations[i]
  ))) throw new Error('Screenshot check failed: ' + JSON.stringify(screens))
  return screens.map(({ effective, alterations, integrity, pixelCheck }) => ({ effective, alterations, integrity, pixelCheck }))
}

async function renderPortfolio() {
  const report = []
  for (const [name, width, height, files, compose, tilt] of portfolio) {
    const project = path.join(scratch, name)
    const created = await call('create_project', { name, directory: project, width, height })
    const pageId = created.pages[0].id
    const { assets } = await call('import_assets', { project, assets: files.map((file) => ({ path: path.join(shots, file + '.png'), purpose: 'screenshot' })) })
    const ids = assets.map(({ id }) => id)
    const grants = tilt ? ids.map((assetId) => ({
      op: 'set_asset_protection', assetId,
      grant: { effect: 'rotation', authorization: 'Launch brief, section 7: 倾斜及悬浮设备. Applies only to this fictional demo.' },
    })) : []
    await call('apply_operations', { project, operations: [...grants, ...compose(ids).map((op) => ({ ...op, pageId }))] })
    const check = await call('validate_design', { project })
    const conflicts = check.issues.filter(({ code }) => /^TEXT_(OVERLAP|OVERFLOW|OFF_CANVAS)/.test(code))
    if (!check.exportReady || conflicts.length) throw new Error(name + ': ' + JSON.stringify(check.issues))
    const screens = fidelity(check, pageId, tilt ? [-8, 8] : ids.map(() => 0))
    const exported = await call('export_design', { project, formats: ['png'] })
    const output = exported.files.find(({ format }) => format === 'png').path
    await fs.copyFile(output, path.join(png, name + '.png'))
    if (name === 'social-preview') {
      await fs.copyFile(output, path.join(web, name + '.png'))
    } else {
      await sharp(output).resize({ width: 1100, withoutEnlargement: true }).webp({ quality: 89 }).toFile(path.join(web, name + '.webp'))
    }
    report.push({ name, width, height, source: files.map((file, index) => ({ file: file + '.png', sha256: assets[index].sha256 })), screens, warnings: check.issues.map(({ code }) => code) })
    console.log('Rendered ' + name)
  }
  await fs.copyFile(path.join(shots, 'focus-today.png'), path.join(web, 'original-focus-today.png'))
  await fs.writeFile(path.join(png, 'verification.json'), JSON.stringify({ engine: client.getServerVersion(), assets: report }, null, 2) + '\n')
}

async function recordStudio() {
  const project = path.join(scratch, 'studio')
  const created = await call('create_project', { name: 'Example Notes', directory: project, width: 1080, height: 1920, workflowMode: 'explore' })
  await call('import_assets', { project, assets: ['phone-notes.png', 'phone-stats.png', 'phone-settings.png'].map((file) => ({ path: path.join(fixtures, file), purpose: 'screenshot' })) })
  const round = await call('generate_candidates', {
    project, pageId: created.pages[0].id,
    text: { headline: 'Make room for ideas', subheadline: 'Keep your day in focus.' },
  })
  const { url } = await call('open_studio', { project, openBrowser: false })
  const browser = await chromium.launch()
  try {
    const viewport = { width: 1440, height: 900 }
    const context = await browser.newContext({ viewport, locale: 'en-US', colorScheme: 'light', recordVideo: { dir: scratch, size: viewport } })
    const tab = await context.newPage()
    // The overlay marks real Playwright pointer positions. All controls and renders are Studio's.
    await tab.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const cursor = document.createElement('div')
        cursor.setAttribute('aria-hidden', 'true')
        cursor.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:18px;height:18px;border:3px solid white;border-radius:50%;background:#d7471c;box-shadow:0 0 0 1px #343334;transform:translate(-50%,-50%);left:-50px;top:-50px'
        document.body.append(cursor)
        addEventListener('pointermove', (event) => {
          cursor.style.left = event.clientX + 'px'
          cursor.style.top = event.clientY + 'px'
        })
      })
    })
    await tab.goto(url)
    await tab.locator('.board-item img').last().waitFor()
    await tab.waitForFunction(() => [...document.querySelectorAll('.board-item img')].every((img) => img.naturalHeight > 0))
    await tab.screenshot({ path: path.join(scratch, 'studio-poster.png') })
    await sharp(path.join(scratch, 'studio-poster.png')).webp({ quality: 89 }).toFile(path.join(web, 'studio-poster.webp'))

    const start = Date.now()
    const at = (second) => tab.waitForTimeout(Math.max(0, start + second * 1000 - Date.now()))
    const buttons = tab.locator('.board-item').getByRole('button', { name: 'Confirm option' })
    await buttons.first().hover()
    await at(3)
    await buttons.nth(1).hover()
    await at(7)
    await buttons.nth(1).click()
    await at(10)
    await tab.getByRole('dialog').getByRole('button', { name: 'Confirm option' }).click()
    await tab.getByRole('button', { name: 'Keep as formal design' }).waitFor()
    await at(14)
    await tab.getByRole('button', { name: 'Continue with AI' }).click()
    await at(17)
    await tab.getByRole('button', { name: 'Save and copy instructions' }).click()
    await tab.getByRole('dialog', { name: 'Saved for AI · return to chat' }).waitFor()
    const selected = round.candidates[1].pageId
    const feedback = await call('get_studio_feedback', { project })
    if (!feedback.selectedCandidates.some(({ pageId }) => pageId === selected)) throw new Error('Studio choice did not persist')
    await at(23)
    await context.close()
    const raw = await tab.video().path()
    const mp4 = path.join(web, 'studio-demo.mp4')
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-sseof', '-23', '-i', raw, '-an', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: 'inherit' })
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', mp4, '-c:v', 'libvpx-vp9', '-crf', '27', '-b:v', '0', path.join(web, 'studio-demo.webm')], { stdio: 'inherit' })
    await call('manage_candidates', { project, action: 'promote', pageId: selected, expectedRevision: feedback.designRevision })
    const verified = await call('validate_design', { project, pageIds: [selected] })
    if (!verified.exportReady) throw new Error(JSON.stringify(verified.issues))
    const exported = await call('export_design', { project, pageIds: [selected], formats: ['png'] })
    const final = exported.files.find(({ format }) => format === 'png').path
    await sharp(final).webp({ quality: 90 }).toFile(path.join(web, 'studio-selected.webp'))
    await fs.writeFile(path.join(demo, 'verification.json'), JSON.stringify({
      engine: client.getServerVersion(), recording: 'Real Playwright viewport recording of the localhost Studio. Pointer marker added; no UI substituted.',
      durationSeconds: 23, options: round.candidates.map(({ label, design }) => ({ label, topology: design.deviceStructure.topology })),
      selected: round.candidates[1].label, handoffSaved: true, exportReady: verified.exportReady, screens: fidelity(verified, selected, [0, 0, 0]),
    }, null, 2) + '\n')
    console.log('Recorded Studio and checked handoff and export')
  } finally {
    await browser.close()
  }
}

try {
  if (process.argv[3] !== 'studio') await renderPortfolio()
  if (process.argv[3] !== 'portfolio') await recordStudio()
} finally {
  await client.close()
}

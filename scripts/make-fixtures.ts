/**
 * Generates neutral, self-made test screenshots (fictional "Example Notes" app)
 * for tests and examples. They contain Chinese, English and Japanese text,
 * numbers, small type, 1px lines, many colors and simple icons — everything the
 * fidelity tests need. Output is MIT-licensed project material.
 *
 *   npx tsx scripts/make-fixtures.ts
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { LAUNCH_ARGS, locateBrowser } from '../src/renderer/browser.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'tests', 'fixtures')

const FONT = `font-family: "Segoe UI", "Helvetica Neue", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", "Yu Gothic", "Noto Sans CJK SC", "Noto Sans", sans-serif;`

const statusBar = (dark = false) => `
<div style="height:120px;display:flex;align-items:center;justify-content:space-between;padding:0 64px;font-size:40px;font-weight:600;color:${dark ? '#fff' : '#111'}">
  <span>9:41</span><span style="display:flex;gap:14px;align-items:center">
  <i style="display:inline-block;width:44px;height:26px;border:3px solid currentColor;border-radius:7px;position:relative"><b style="position:absolute;inset:3px 10px 3px 3px;background:currentColor;border-radius:3px"></b></i></span></div>`

const tabBar = (active: number, accent: string) => `
<div style="position:absolute;left:0;right:0;bottom:0;height:200px;border-top:1px solid #d9dbe0;background:#fbfbfc;display:flex;justify-content:space-around;align-items:flex-start;padding-top:30px">
  ${['首页 Home', 'メモ Notes', '统计 Stats', '设置 Settings'].map((label, i) => `
  <div style="display:flex;flex-direction:column;align-items:center;gap:10px;color:${i === active ? accent : '#8a8f98'};font-size:26px">
    <div style="width:56px;height:56px;border-radius:${i % 2 ? '50%' : '14px'};border:5px solid currentColor;${i === active ? 'background:currentColor' : ''}"></div>${label}</div>`).join('')}
</div>`

function phoneNotes(): string {
  const accent = '#2f6fed'
  const rows = [
    ['会议纪要 · Weekly sync', '下午 3:00 – 4:30 ・ 12 条待办', '#f97316'],
    ['旅行计划 Kyoto 京都', '3月14日 → 3月21日 ・ 予算 ¥180,000', '#10b981'],
    ['Reading list 2026', '24 books · 9 finished · 37.5%', '#8b5cf6'],
    ['買い物リスト', '牛乳、卵、パン、コーヒー豆 250g', '#ef4444'],
    ['Product ideas 产品想法', 'v2.4.1 roadmap draft — 6 items', '#0ea5e9'],
    ['健身记录 Workout', '5 km · 28:46 · avg 5\'45"/km', '#eab308'],
  ]
  return `<div style="width:1080px;height:2340px;background:#f4f5f7;position:relative;overflow:hidden;${FONT}">
  ${statusBar()}
  <div style="padding:20px 64px 0"><div style="font-size:30px;color:#6b7280;letter-spacing:2px">2026年11月30日 月曜日</div>
  <div style="font-size:92px;font-weight:800;color:#111;margin-top:8px">笔记 Notes</div>
  <div style="margin-top:36px;height:96px;border-radius:28px;background:#e7e9ee;display:flex;align-items:center;padding:0 36px;font-size:36px;color:#7b818c">⌕ 搜索 Search · 検索</div></div>
  <div style="display:flex;gap:24px;padding:44px 64px 10px">${['全部 All 128', '置顶 Pinned 6', '共享 Shared 14'].map((t, i) => `<div style="padding:18px 30px;border-radius:999px;font-size:30px;font-weight:600;${i === 0 ? `background:${accent};color:#fff` : 'background:#fff;color:#374151;border:1px solid #d6d9df'}">${t}</div>`).join('')}</div>
  <div style="padding:20px 64px">${rows.map(([title, sub, color]) => `
    <div style="background:#fff;border-radius:32px;padding:36px 40px;margin-bottom:24px;display:flex;gap:32px;align-items:center;border:1px solid #e3e5ea">
      <div style="width:96px;height:96px;border-radius:24px;background:${color};flex:none;display:flex;align-items:center;justify-content:center;color:#fff;font-size:44px;font-weight:800">${(title ?? "").slice(0, 1)}</div>
      <div style="min-width:0"><div style="font-size:40px;font-weight:700;color:#111">${title}</div><div style="font-size:28px;color:#6b7280;margin-top:10px">${sub}</div></div>
    </div>`).join('')}
    <div style="font-size:20px;color:#9ca3af;text-align:center;margin-top:10px">小字测试 small text 12px · 細かい文字 · 0123456789</div>
  </div>
  <div style="position:absolute;right:64px;bottom:250px;width:150px;height:150px;border-radius:50%;background:${accent};color:#fff;font-size:90px;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 30px rgba(47,111,237,.35)">+</div>
  ${tabBar(1, accent)}
</div>`
}

function phoneStats(): string {
  const bars = [42, 66, 38, 90, 72, 55, 80]
  return `<div style="width:1080px;height:2340px;background:#0f172a;position:relative;overflow:hidden;color:#e2e8f0;${FONT}">
  ${statusBar(true)}
  <div style="padding:20px 64px"><div style="font-size:30px;color:#94a3b8">本周 · This week · 今週</div>
  <div style="font-size:88px;font-weight:800;margin-top:6px">专注 4h 32m</div>
  <div style="font-size:34px;color:#34d399;margin-top:10px">▲ 18.4% vs last week</div></div>
  <div style="margin:40px 64px;height:620px;border-radius:36px;background:#1e293b;padding:40px;display:flex;align-items:flex-end;gap:34px;position:relative">
    ${[0.25, 0.5, 0.75].map((p) => `<div style="position:absolute;left:40px;right:40px;bottom:${80 + p * 460}px;border-top:1px dashed #334155"></div>`).join('')}
    ${bars.map((b, i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:14px"><div style="width:100%;height:${b * 5}px;border-radius:16px 16px 6px 6px;background:linear-gradient(#38bdf8,#6366f1)"></div><span style="font-size:26px;color:#94a3b8">${'月火水木金土日'[i]}</span></div>`).join('')}
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px;padding:0 64px">
  ${[['完成任务', '42', '#f472b6'], ['Streak 連続', '12 days', '#facc15'], ['阅读 Reading', '2h 05m', '#34d399'], ['睡眠 Sleep', '7.6 h', '#a78bfa']].map(([a, b, c]) => `
    <div style="border-radius:32px;background:#1e293b;padding:40px;border:1px solid #334155"><div style="width:28px;height:28px;border-radius:50%;background:${c}"></div><div style="font-size:30px;color:#94a3b8;margin-top:24px">${a}</div><div style="font-size:64px;font-weight:800;margin-top:8px">${b}</div></div>`).join('')}
  </div>
  <div style="margin:40px 64px;font-size:22px;color:#64748b">数据仅供演示 · Demo data only · デモ用データ · v1.0.0 (build 2026.11)</div>
  ${tabBar(2, '#38bdf8').replace('#fbfbfc', '#0b1222').replace('#d9dbe0', '#1e293b')}
</div>`
}

function phoneSettings(): string {
  const items = ['通知 Notifications', '外観 Appearance · 深色模式', '同步 Sync & Backup', '语言 Language · 日本語', '隐私 Privacy', '关于 About']
  return `<div style="width:1080px;height:2340px;background:#fff7ed;position:relative;overflow:hidden;${FONT}">
  ${statusBar()}
  <div style="padding:20px 64px"><div style="font-size:92px;font-weight:800;color:#1f2937">设置 Settings</div></div>
  <div style="margin:30px 64px;border-radius:36px;background:#fff;border:1px solid #fed7aa;padding:40px;display:flex;gap:36px;align-items:center">
    <div style="width:150px;height:150px;border-radius:50%;background:linear-gradient(135deg,#fb923c,#f43f5e);display:flex;align-items:center;justify-content:center;color:white;font-size:64px;font-weight:800">林</div>
    <div><div style="font-size:48px;font-weight:700;color:#111">林 さくら · Sakura Lin</div><div style="font-size:30px;color:#9a3412;margin-top:10px">Pro plan · 已同步 1,284 条</div></div></div>
  <div style="margin:30px 64px;border-radius:36px;background:#fff;border:1px solid #fed7aa;overflow:hidden">
  ${items.map((t, i) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:44px 40px;${i ? 'border-top:1px solid #fde3c8;' : ''}font-size:38px;color:#1f2937"><span>${t}</span>
    ${i < 3 ? `<span style="width:110px;height:64px;border-radius:999px;background:${i === 1 ? '#d1d5db' : '#f97316'};position:relative"><b style="position:absolute;top:6px;${i === 1 ? 'left:6px' : 'right:6px'};width:52px;height:52px;border-radius:50%;background:#fff"></b></span>` : '<span style="color:#9ca3af">›</span>'}</div>`).join('')}
  </div>
  <div style="margin:0 64px;font-size:24px;color:#9a3412;line-height:1.6">提示：所有数据仅保存在本机。<br>Tip: data stays on this device. データは端末内に保存されます。</div>
  ${tabBar(3, '#f97316')}
</div>`
}

function tabletUi(): string {
  return `<div style="width:2048px;height:1536px;background:#f8fafc;display:flex;overflow:hidden;${FONT}">
  <div style="width:560px;background:#eef2f7;border-right:1px solid #d6dde7;padding:60px 40px">
    <div style="font-size:56px;font-weight:800;color:#0f172a">Library 资料库</div>
    ${['Inbox 收件箱 · 12', 'Drafts 下書き · 4', 'Projects 项目 · 9', 'Archive · 2026', 'Trash ゴミ箱'].map((t, i) => `<div style="margin-top:${i ? 14 : 48}px;padding:26px 28px;border-radius:20px;font-size:32px;${i === 2 ? 'background:#0f766e;color:#fff' : 'color:#334155'}">${t}</div>`).join('')}
  </div>
  <div style="flex:1;padding:60px 80px">
    <div style="font-size:30px;color:#64748b">Projects / 2026 Q4</div>
    <div style="font-size:84px;font-weight:800;color:#0f172a;margin-top:10px">设计评审 Design review</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:30px;margin-top:50px">
      ${['#14b8a6', '#f59e0b', '#6366f1', '#ec4899', '#22c55e', '#0ea5e9'].map((c, i) => `<div style="height:300px;border-radius:28px;background:#fff;border:1px solid #e2e8f0;padding:30px;display:flex;flex-direction:column;justify-content:space-between"><div style="height:120px;border-radius:18px;background:${c};opacity:.85"></div><div style="font-size:30px;font-weight:700;color:#0f172a">Board ${i + 1} · ボード</div><div style="font-size:22px;color:#64748b">更新于 ${i + 2} 小时前</div></div>`).join('')}
    </div>
    <div style="margin-top:40px;font-size:22px;color:#94a3b8">1px line test →</div><div style="height:1px;background:#0f172a;margin-top:8px"></div>
  </div></div>`
}

function desktopUi(): string {
  return `<div style="width:1920px;height:1200px;background:#ffffff;display:flex;flex-direction:column;overflow:hidden;${FONT}">
  <div style="height:72px;border-bottom:1px solid #e5e7eb;display:flex;align-items:center;padding:0 32px;gap:28px;font-size:22px;color:#374151"><b style="font-size:26px;color:#111">Example Notes</b><span>文件 File</span><span>編集 Edit</span><span>视图 View</span><span style="margin-left:auto;color:#6b7280">已保存 · Saved 14:02</span></div>
  <div style="flex:1;display:flex">
    <div style="width:300px;border-right:1px solid #e5e7eb;padding:28px;background:#fafafa">${['📁 Workspace', '今日 Today', 'Tags タグ', 'Shared 共享'].map((t) => `<div style="padding:14px 16px;font-size:22px;color:#374151">${t.replace('📁 ', '')}</div>`).join('')}</div>
    <div style="flex:1;padding:48px 64px">
      <div style="font-size:52px;font-weight:800;color:#111">季度目标 Q4 Goals</div>
      <div style="font-size:22px;color:#6b7280;margin-top:10px">Last edited by 林 · 3 collaborators · 共同編集中</div>
      <table style="margin-top:36px;border-collapse:collapse;width:100%;font-size:22px;color:#1f2937">
        <tr style="background:#f3f4f6"><th style="text-align:left;padding:16px;border:1px solid #e5e7eb">目标 Goal</th><th style="padding:16px;border:1px solid #e5e7eb">进度 Progress</th><th style="padding:16px;border:1px solid #e5e7eb">期限 Due</th></tr>
        ${[['Launch v2.0 正式版', '82%', '12/15'], ['オンボーディング改善', '45%', '12/20'], ['Reduce crash rate 崩溃率', '97%', '12/31'], ['Docs & tutorials 文档', '30%', '01/10']].map(([a, b, c]) => `<tr><td style="padding:16px;border:1px solid #e5e7eb">${a}</td><td style="padding:16px;border:1px solid #e5e7eb"><div style="height:14px;border-radius:7px;background:#e5e7eb"><div style="height:14px;border-radius:7px;width:${b};background:#2563eb"></div></div></td><td style="padding:16px;border:1px solid #e5e7eb;text-align:center">${c}</td></tr>`).join('')}
      </table>
    </div>
  </div></div>`
}

function tinyPattern(): string {
  const cells = Array.from({ length: 20 * 6 }, (_, i) => `<div style="background:${(i + Math.floor(i / 20)) % 2 ? '#000' : '#fff'}"></div>`).join('')
  return `<div style="width:400px;height:300px;background:#fff;position:relative;overflow:hidden;${FONT}">
  <div style="position:absolute;left:0;top:0;width:200px;height:60px;display:grid;grid-template-columns:repeat(20,10px);grid-auto-rows:10px">${cells}</div>
  <div style="position:absolute;left:210px;top:6px;font-size:11px;line-height:14px;color:#111">中文小字 English 日本語<br>0123456789 ¥$€ %</div>
  <div style="position:absolute;left:0;top:70px;width:400px;height:1px;background:#e11d48"></div>
  <div style="position:absolute;left:0;top:72px;width:400px;height:1px;background:#2563eb"></div>
  ${['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'].map((c, i) => `<div style="position:absolute;left:${i * 50}px;top:80px;width:50px;height:60px;background:${c}"></div>`).join('')}
  <div style="position:absolute;left:10px;top:150px;width:380px;height:140px;border:1px solid #111;border-radius:8px;padding:10px;box-sizing:border-box;font-size:14px;line-height:18px;color:#1f2937">按钮 Button ボタン<br><span style="font-size:9px">9px 极小文字 tiny text 小さい</span><br><span style="display:inline-block;margin-top:8px;width:60px;height:24px;border-radius:12px;background:#2563eb"></span> <span style="display:inline-block;width:24px;height:24px;border-radius:50%;background:#22c55e"></span></div>
</div>`
}

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect x="16" y="16" width="480" height="480" rx="112" fill="#2f6fed"/>
  <path d="M150 140h170l42 42v190H150z" fill="#ffffff"/>
  <path d="M320 140v42h42z" fill="#c7d7fb"/>
  <rect x="190" y="230" width="132" height="18" rx="9" fill="#2f6fed"/>
  <rect x="190" y="276" width="132" height="18" rx="9" fill="#2f6fed"/>
  <rect x="190" y="322" width="84" height="18" rx="9" fill="#2f6fed"/>
</svg>
`

async function main() {
  const location = locateBrowser(process.env['SHOTLUMA_BROWSER_PATH'])
  if (!location) throw new Error('No Chromium found. Run "npx playwright-core install chromium".')
  const browser = await chromium.launch({ executablePath: location.executablePath, headless: true, args: LAUNCH_ARGS })
  await fs.mkdir(out, { recursive: true })
  const shots: [string, string, number, number][] = [
    ['phone-notes.png', phoneNotes(), 1080, 2340],
    ['phone-stats.png', phoneStats(), 1080, 2340],
    ['phone-settings.png', phoneSettings(), 1080, 2340],
    ['tablet-library.png', tabletUi(), 2048, 1536],
    ['desktop-goals.png', desktopUi(), 1920, 1200],
    ['tiny-pattern.png', tinyPattern(), 400, 300],
  ]
  for (const [name, html, width, height] of shots) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
    await context.route('**/*', (route) => (route.request().url().startsWith('data:') ? route.continue() : route.abort()))
    const page = await context.newPage()
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}</style></head><body>${html}</body></html>`)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: path.join(out, name), clip: { x: 0, y: 0, width, height } })
    await context.close()
    console.log('wrote', name)
  }
  // A JPEG variant of one screenshot to exercise non-PNG imports.
  const sharp = (await import('sharp')).default
  await sharp(path.join(out, 'phone-stats.png')).jpeg({ quality: 92 }).toFile(path.join(out, 'phone-stats.jpg'))
  await sharp(path.join(out, 'phone-settings.png')).webp({ lossless: true }).toFile(path.join(out, 'phone-settings.webp'))
  await fs.writeFile(path.join(out, 'logo.svg'), LOGO_SVG)
  await sharp(Buffer.from(LOGO_SVG)).png().toFile(path.join(out, 'logo.png'))
  await fs.writeFile(path.join(out, 'unsafe.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><image href="https://example.com/x.png" width="10" height="10"/></svg>\n')
  await browser.close()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

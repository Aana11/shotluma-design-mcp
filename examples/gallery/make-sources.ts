/**
 * Generates the original source screenshots used by the design gallery: mock UIs of
 * fictional apps written as HTML and captured by headless Chromium. No real product,
 * photo, icon set or font file is involved; text is rasterized from system fonts.
 * Output is MIT-licensed project material (see ASSET_LICENSES.md).
 *
 *   npx tsx examples/gallery/make-sources.ts
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { LAUNCH_ARGS, locateBrowser } from '../../src/renderer/browser.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, 'sources', 'demo')

const SANS = `"Segoe UI", "Helvetica Neue", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`
const SERIF = `Georgia, "Times New Roman", "Songti SC", "SimSun", serif`
const W = 1179
const H = 2556

const status = (color: string) => `<div style="height:150px;display:flex;align-items:flex-end;justify-content:space-between;padding:0 84px 18px;font:600 46px/1 ${SANS};color:${color}">
  <span>9:41</span><span style="display:flex;gap:16px;align-items:center">
  <i style="display:block;width:34px;height:24px;background:linear-gradient(90deg,currentColor 0 22%,transparent 22% 26%,currentColor 26% 48%,transparent 48% 52%,currentColor 52% 74%,transparent 74% 78%,currentColor 78%);clip-path:polygon(0 100%,100% 0,100% 100%)"></i>
  <i style="display:block;width:52px;height:26px;border:3px solid currentColor;border-radius:8px;position:relative;opacity:.9"><b style="position:absolute;inset:3px 12px 3px 3px;background:currentColor;border-radius:4px"></b></i></span></div>`

const tabs = (labels: string[], active: number, accent: string, bg: string, muted: string, border: string) => `
<div style="position:absolute;left:0;right:0;bottom:0;height:230px;background:${bg};border-top:1px solid ${border};display:flex;justify-content:space-around;padding-top:28px">
${labels.map((label, i) => `<div style="display:flex;flex-direction:column;align-items:center;gap:12px;font:600 26px ${SANS};color:${i === active ? accent : muted}">
<div style="width:58px;height:58px;border-radius:${['18px', '50%', '12px 30px', '30px 12px'][i % 4]};${i === active ? `background:${accent}` : `border:5px solid ${muted}`}"></div>${label}</div>`).join('')}
<div style="position:absolute;bottom:22px;left:50%;width:300px;height:10px;margin-left:-150px;border-radius:5px;background:${muted};opacity:.5"></div></div>`

const page = (bg: string, body: string, extra = '') =>
  `<div style="width:${W}px;height:${H}px;background:${bg};position:relative;overflow:hidden;font-family:${SANS}">${body}${extra}</div>`

// ---------------------------------------------------------------- Focus (zh-CN)
const focusTabs = (active: number) => tabs(['今日', '专注', '统计', '计划'], active, '#2D6A4F', '#FBFAF7', '#A3A39B', '#E7E4DC')

function focusToday(): string {
  const tasks = [['整理季度汇报提纲', '深度工作 · 50 分钟', true, '#2D6A4F'], ['回复设计评审意见', '沟通 · 20 分钟', true, '#E07A5F'], ['阅读《设计系统手册》第 3 章', '学习 · 30 分钟', false, '#3D5A80'], ['跑步 5 公里', '健康 · 35 分钟', false, '#F2CC8F'], ['准备周五分享', '深度工作 · 45 分钟', false, '#2D6A4F']]
  return page('#F7F5F0', `${status('#1B1B18')}
  <div style="padding:30px 84px 0"><div style="font-size:38px;color:#8C8A82;letter-spacing:2px">11月30日 星期一</div>
  <div style="font-size:112px;font-weight:800;color:#1B1B18;margin-top:6px">今日</div></div>
  <div style="margin:48px 84px 0;border-radius:56px;background:#fff;padding:56px;display:flex;align-items:center;gap:56px;box-shadow:0 2px 0 #ECE9E1">
    <div style="width:300px;height:300px;border-radius:50%;background:conic-gradient(#2D6A4F 0 68%,#E7E4DC 68% 100%);display:flex;align-items:center;justify-content:center;flex:none">
      <div style="width:236px;height:236px;border-radius:50%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center"><b style="font-size:76px;color:#1B1B18">68%</b><span style="font-size:30px;color:#8C8A82">今日目标</span></div></div>
    <div><div style="font-size:44px;font-weight:700;color:#1B1B18">已专注 3 小时 24 分</div><div style="font-size:32px;color:#8C8A82;margin-top:16px;line-height:1.5">比上周同期多 42 分钟<br>连续专注 12 天</div>
    <div style="margin-top:30px;display:inline-block;padding:18px 34px;border-radius:999px;background:#2D6A4F;color:#fff;font-size:32px;font-weight:700">开始专注</div></div></div>
  <div style="padding:64px 84px 0;display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:52px;color:#1B1B18">待办</b><span style="font-size:32px;color:#8C8A82">2 / 5 已完成</span></div>
  <div style="padding:24px 84px">${tasks.map(([t, s, done, c]) => `<div style="display:flex;align-items:center;gap:36px;padding:40px 0;border-bottom:1px solid #E7E4DC">
    <div style="width:64px;height:64px;border-radius:20px;flex:none;${done ? `background:${c};` : `border:5px solid ${c};`}display:flex;align-items:center;justify-content:center;color:#fff;font-size:40px;font-weight:800">${done ? '✓' : ''}</div>
    <div><div style="font-size:44px;font-weight:600;color:${done ? '#A3A39B' : '#1B1B18'};${done ? 'text-decoration:line-through' : ''}">${t}</div><div style="font-size:30px;color:#8C8A82;margin-top:10px">${s}</div></div></div>`).join('')}</div>`,
  focusTabs(0))
}

function focusTimer(): string {
  return page('#1F3A2F', `${status('#F7F5F0')}
  <div style="padding:40px 84px 0;color:#F7F5F0"><div style="font-size:36px;opacity:.7;letter-spacing:3px">第 3 轮 · 深度工作</div><div style="font-size:64px;font-weight:700;margin-top:12px">整理季度汇报提纲</div></div>
  <div style="margin:140px auto 0;width:820px;height:820px;border-radius:50%;background:conic-gradient(#95D5B2 0 72%,rgba(255,255,255,.12) 72%);display:flex;align-items:center;justify-content:center">
    <div style="width:740px;height:740px;border-radius:50%;background:#1F3A2F;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#F7F5F0">
      <div style="font-size:210px;font-weight:300;letter-spacing:-6px;font-variant-numeric:tabular-nums">18:04</div><div style="font-size:40px;opacity:.7">剩余时间</div></div></div>
  <div style="display:flex;justify-content:center;gap:26px;margin-top:90px">${[1, 1, 1, 0].map((on) => `<div style="width:30px;height:30px;border-radius:50%;background:${on ? '#95D5B2' : 'rgba(255,255,255,.2)'}"></div>`).join('')}</div>
  <div style="display:flex;justify-content:center;gap:48px;margin-top:110px">
    <div style="width:190px;height:190px;border-radius:50%;border:4px solid rgba(255,255,255,.3);display:flex;align-items:center;justify-content:center;color:#F7F5F0;font-size:36px">跳过</div>
    <div style="width:250px;height:250px;border-radius:50%;background:#95D5B2;display:flex;align-items:center;justify-content:center;color:#1F3A2F;font-size:48px;font-weight:800">暂停</div>
    <div style="width:190px;height:190px;border-radius:50%;border:4px solid rgba(255,255,255,.3);display:flex;align-items:center;justify-content:center;color:#F7F5F0;font-size:36px">白噪音</div></div>
  <div style="margin:120px 84px 0;padding:40px 48px;border-radius:40px;background:rgba(255,255,255,.08);color:#F7F5F0;font-size:34px;line-height:1.5">已开启勿扰：通知会在本轮结束后汇总给你。</div>`,
  tabs(['今日', '专注', '统计', '计划'], 1, '#95D5B2', '#1A322A', 'rgba(247,245,240,.45)', 'rgba(255,255,255,.08)'))
}

function focusStats(): string {
  const bars = [3.2, 4.1, 2.4, 5.0, 3.8, 1.6, 3.4]
  return page('#F7F5F0', `${status('#1B1B18')}
  <div style="padding:30px 84px 0"><div style="font-size:112px;font-weight:800;color:#1B1B18">统计</div>
  <div style="display:flex;gap:16px;margin-top:36px">${['周', '月', '年'].map((t, i) => `<div style="padding:16px 44px;border-radius:999px;font-size:34px;font-weight:600;${i === 0 ? 'background:#1B1B18;color:#fff' : 'background:#ECE9E1;color:#5E5C55'}">${t}</div>`).join('')}</div></div>
  <div style="margin:48px 84px 0;padding:56px;border-radius:56px;background:#fff">
    <div style="font-size:34px;color:#8C8A82">本周专注</div><div style="font-size:96px;font-weight:800;color:#1B1B18;margin-top:8px">23.5<span style="font-size:44px;color:#8C8A82"> 小时</span></div>
    <div style="display:flex;align-items:flex-end;gap:34px;height:520px;margin-top:40px;border-bottom:2px solid #ECE9E1">${bars.map((v, i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:14px"><span style="font-size:26px;color:#8C8A82">${v}</span><div style="width:100%;height:${v * 88}px;border-radius:22px 22px 8px 8px;background:${i === 3 ? '#2D6A4F' : '#B7D3C2'}"></div></div>`).join('')}</div>
    <div style="display:flex;gap:34px;margin-top:18px">${['一', '二', '三', '四', '五', '六', '日'].map((d) => `<span style="flex:1;text-align:center;font-size:30px;color:#8C8A82">${d}</span>`).join('')}</div></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:32px;margin:40px 84px 0">${[['连续天数', '12 天', '#E07A5F'], ['平均每轮', '42 分钟', '#3D5A80'], ['完成待办', '31 项', '#2D6A4F'], ['最佳时段', '9–11 点', '#C9A227']].map(([k, v, c]) => `<div style="padding:44px;border-radius:44px;background:#fff"><div style="width:20px;height:20px;border-radius:50%;background:${c}"></div><div style="font-size:30px;color:#8C8A82;margin-top:24px">${k}</div><div style="font-size:58px;font-weight:800;color:#1B1B18;margin-top:8px">${v}</div></div>`).join('')}</div>`,
  focusTabs(2))
}

function focusPlan(): string {
  const days = ['一 1', '二 2', '三 3', '四 4', '五 5']
  const blocks = [[0, 1, 2.2, '季度汇报', '#2D6A4F'], [1, 0.4, 1.4, '设计评审', '#E07A5F'], [2, 1.6, 2.6, '写作', '#3D5A80'], [3, 0.2, 1.2, '阅读', '#C9A227'], [3, 2, 3.4, '深度工作', '#2D6A4F'], [4, 1, 1.8, '分享准备', '#E07A5F'], [0, 3, 3.8, '跑步', '#C9A227'], [2, 0.2, 1.1, '邮件', '#8C8A82']] as const
  return page('#F7F5F0', `${status('#1B1B18')}
  <div style="padding:30px 84px 0"><div style="font-size:38px;color:#8C8A82;letter-spacing:2px">12月 第 1 周</div><div style="font-size:112px;font-weight:800;color:#1B1B18">计划</div></div>
  <div style="display:flex;margin:40px 84px 0;gap:14px">${days.map((d, i) => `<div style="flex:1;text-align:center;padding:22px 0;border-radius:28px;font-size:32px;font-weight:600;${i === 0 ? 'background:#1B1B18;color:#fff' : 'color:#5E5C55'}">${d}</div>`).join('')}</div>
  <div style="position:relative;margin:30px 84px 0;height:1500px;border-radius:48px;background:#fff">
  ${[0, 1, 2, 3, 4].map((h) => `<div style="position:absolute;left:0;right:0;top:${60 + h * 340}px;border-top:1px dashed #E7E4DC"><span style="position:absolute;left:24px;top:-18px;background:#fff;padding:0 10px;font-size:26px;color:#A3A39B">${8 + h * 2}:00</span></div>`).join('')}
  ${blocks.map(([d, s, e, t, c]) => `<div style="position:absolute;left:${110 + d * 178}px;width:160px;top:${60 + s * 340}px;height:${(e - s) * 340 - 14}px;border-radius:26px;background:${c};color:#fff;padding:20px 16px;box-sizing:border-box;font-size:28px;font-weight:700;line-height:1.3">${t}</div>`).join('')}</div>`,
  focusTabs(3))
}

// ---------------------------------------------------------------- Finance (dark)
const finTabs = (active: number) => tabs(['Home', 'Cards', 'Invest', 'Profile'], active, '#D4B483', '#0E0F12', '#5B5F69', '#1E2026')

function financeOverview(): string {
  const tx = [['Studio rent', 'Today · Transfer', '−$1,850.00', '#D4B483'], ['Payroll — Northwind', 'Yesterday · Income', '+$6,420.00', '#7FB59A'], ['Coffee & Co.', 'Nov 28 · Card ••42', '−$6.40', '#8C9BD9'], ['Flight to Lisbon', 'Nov 27 · Card ••42', '−$412.18', '#C98B8B'], ['Index fund', 'Nov 26 · Auto-invest', '−$500.00', '#D4B483']]
  const pts = [40, 52, 48, 66, 61, 78, 74, 90, 86, 104, 98, 120]
  const path = pts.map((v, i) => `${i === 0 ? 'M' : 'L'}${i * 92} ${260 - v * 1.8}`).join(' ')
  return page('#0B0C0F', `${status('#F2EFE8')}
  <div style="padding:40px 84px 0;color:#F2EFE8"><div style="font-size:36px;color:#7D828D">Total balance</div>
  <div style="font-family:${SERIF};font-size:150px;letter-spacing:-3px;margin-top:6px">$24,810<span style="color:#7D828D">.42</span></div>
  <div style="display:inline-block;margin-top:14px;padding:12px 26px;border-radius:999px;background:rgba(127,181,154,.14);color:#7FB59A;font-size:32px;font-weight:600">▲ 4.8% this month</div></div>
  <svg width="1011" height="300" viewBox="0 0 1012 280" style="display:block;margin:50px 84px 0"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D4B483" stop-opacity=".35"/><stop offset="1" stop-color="#D4B483" stop-opacity="0"/></linearGradient></defs>
  <path d="${path} L1012 280 L0 280 Z" fill="url(#g)"/><path d="${path}" fill="none" stroke="#D4B483" stroke-width="6" stroke-linejoin="round"/><circle cx="1012" cy="${260 - 120 * 1.8}" r="14" fill="#D4B483"/></svg>
  <div style="display:flex;justify-content:space-between;margin:18px 84px 0;font-size:28px;color:#5B5F69">${['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'].map((m) => `<span>${m}</span>`).join('')}</div>
  <div style="display:flex;gap:24px;margin:56px 84px 0">${['Send', 'Request', 'Top up', 'More'].map((t) => `<div style="flex:1;padding:34px 0;border-radius:36px;background:#16181D;color:#F2EFE8;text-align:center;font-size:32px;font-weight:600">${t}</div>`).join('')}</div>
  <div style="margin:64px 84px 0;display:flex;justify-content:space-between;color:#F2EFE8"><b style="font-size:48px">Recent activity</b><span style="font-size:32px;color:#D4B483">See all</span></div>
  <div style="margin:20px 84px 0">${tx.map(([t, s, a, c]) => `<div style="display:flex;align-items:center;gap:32px;padding:34px 0;border-bottom:1px solid #1E2026">
    <div style="width:92px;height:92px;border-radius:30px;background:${c}22;border:2px solid ${c}55;flex:none"></div>
    <div style="flex:1"><div style="font-size:40px;color:#F2EFE8;font-weight:600">${t}</div><div style="font-size:30px;color:#7D828D;margin-top:8px">${s}</div></div>
    <div style="font-size:40px;font-weight:600;color:${(a ?? '').startsWith('+') ? '#7FB59A' : '#F2EFE8'};font-variant-numeric:tabular-nums">${a}</div></div>`).join('')}</div>`,
  finTabs(0))
}

function financeCards(): string {
  const budgets = [['Housing', 1850, 2000, '#D4B483'], ['Food & dining', 640, 800, '#7FB59A'], ['Travel', 412, 600, '#8C9BD9'], ['Shopping', 388, 350, '#C98B8B']] as const
  return page('#0B0C0F', `${status('#F2EFE8')}
  <div style="padding:30px 84px 0;color:#F2EFE8;font-size:96px;font-weight:700">Cards</div>
  <div style="margin:40px 84px 0;height:620px;border-radius:56px;background:linear-gradient(135deg,#2A2622 0%,#4A3F33 45%,#1A1815 100%);position:relative;overflow:hidden;box-shadow:inset 0 0 0 2px rgba(212,180,131,.35)">
    <div style="position:absolute;right:-160px;top:-200px;width:620px;height:620px;border-radius:50%;background:radial-gradient(circle,rgba(212,180,131,.35),transparent 70%)"></div>
    <div style="position:absolute;left:64px;top:64px;width:120px;height:90px;border-radius:18px;background:linear-gradient(135deg,#E8D3A9,#A88B5C)"></div>
    <div style="position:absolute;left:64px;bottom:150px;font-size:58px;letter-spacing:10px;color:#F2EFE8;font-variant-numeric:tabular-nums">•••• •••• •••• 4242</div>
    <div style="position:absolute;left:64px;bottom:64px;font-size:32px;color:#BFB6A6;letter-spacing:4px">A. RIVERA</div><div style="position:absolute;right:64px;bottom:64px;font-size:32px;color:#BFB6A6">09 / 29</div></div>
  <div style="display:flex;gap:24px;margin:40px 84px 0">${['Freeze', 'Limits', 'PIN', 'Details'].map((t) => `<div style="flex:1;padding:30px 0;border-radius:32px;background:#16181D;color:#F2EFE8;text-align:center;font-size:30px;font-weight:600">${t}</div>`).join('')}</div>
  <div style="margin:60px 84px 0;display:flex;align-items:center;gap:60px">
    <div style="width:360px;height:360px;border-radius:50%;background:conic-gradient(#D4B483 0 56%,#7FB59A 56% 75%,#8C9BD9 75% 87%,#C98B8B 87% 100%);display:flex;align-items:center;justify-content:center;flex:none"><div style="width:250px;height:250px;border-radius:50%;background:#0B0C0F;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#F2EFE8"><b style="font-size:58px">$3,290</b><span style="font-size:28px;color:#7D828D">spent</span></div></div>
    <div style="color:#F2EFE8;font-size:34px;line-height:1.9">${budgets.map(([n, , , c]) => `<div><span style="display:inline-block;width:22px;height:22px;border-radius:50%;background:${c};margin-right:18px"></span>${n}</div>`).join('')}</div></div>
  <div style="margin:60px 84px 0">${budgets.map(([n, v, max, c]) => `<div style="margin-bottom:40px"><div style="display:flex;justify-content:space-between;font-size:34px;color:#F2EFE8"><span>${n}</span><span style="color:${v > max ? '#C98B8B' : '#7D828D'}">$${v} / $${max}</span></div>
    <div style="height:18px;border-radius:9px;background:#1E2026;margin-top:18px"><div style="height:100%;width:${Math.min(100, (v / max) * 100)}%;border-radius:9px;background:${c}"></div></div></div>`).join('')}</div>`,
  finTabs(1))
}

// ---------------------------------------------------------------- Fitness (vivid)
const fitTabs = (active: number) => tabs(['Today', 'Train', 'Plans', 'You'], active, '#FF5A36', '#FFFFFF', '#B5B3C2', '#EEEDF3')

function fitnessActivity(): string {
  const ring = (size: number, pct: number, color: string, track: string) => `<div style="position:absolute;left:50%;top:50%;width:${size}px;height:${size}px;margin:-${size / 2}px;border-radius:50%;background:conic-gradient(${color} 0 ${pct}%,${track} ${pct}% 100%);-webkit-mask:radial-gradient(circle,transparent ${size / 2 - 52}px,#000 ${size / 2 - 51}px)"></div>`
  return page('#F6F5FB', `${status('#16141F')}
  <div style="padding:30px 84px 0;display:flex;justify-content:space-between;align-items:flex-end"><div><div style="font-size:36px;color:#8E8BA0">Monday, Nov 30</div><div style="font-size:104px;font-weight:800;color:#16141F">Today</div></div>
  <div style="width:130px;height:130px;border-radius:50%;background:linear-gradient(135deg,#FF8A5B,#FF3D77);margin-bottom:18px"></div></div>
  <div style="margin:40px 84px 0;height:760px;border-radius:64px;background:#16141F;position:relative">
    ${ring(620, 82, '#FF5A36', '#3A2A2A')}${ring(500, 64, '#C6F432', '#2F3A1C')}${ring(380, 91, '#3DD6F5', '#1C3440')}
    <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;color:#fff"><div style="font-size:84px;font-weight:800">82%</div><div style="font-size:30px;color:#A9A6B8">of goal</div></div></div>
  <div style="display:flex;gap:28px;margin:40px 84px 0">${[['Move', '612', 'kcal', '#FF5A36'], ['Exercise', '38', 'min', '#9BC21E'], ['Stand', '10', 'hrs', '#16A9CC']].map(([k, v, u, c]) => `<div style="flex:1;padding:40px 36px;border-radius:44px;background:#fff"><div style="font-size:30px;color:${c};font-weight:700">${k}</div><div style="font-size:72px;font-weight:800;color:#16141F;margin-top:10px">${v}<span style="font-size:32px;color:#8E8BA0"> ${u}</span></div></div>`).join('')}</div>
  <div style="margin:40px 84px 0;padding:48px;border-radius:48px;background:#fff">
    <div style="display:flex;justify-content:space-between"><b style="font-size:42px;color:#16141F">Heart rate</b><span style="font-size:34px;color:#FF3D77;font-weight:700">♥ 68 bpm</span></div>
    <svg width="963" height="230" viewBox="0 0 963 230" style="display:block;margin-top:30px"><path d="M0 150 L120 150 L160 150 L190 60 L225 205 L260 120 L300 150 L470 150 L505 40 L540 210 L575 130 L610 150 L780 150 L815 75 L850 190 L885 140 L963 150" fill="none" stroke="#FF3D77" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/></svg></div>
  <div style="margin:40px 84px 0;padding:44px 48px;border-radius:48px;background:linear-gradient(120deg,#FF5A36,#FF3D77);color:#fff;display:flex;justify-content:space-between;align-items:center"><div><div style="font-size:30px;opacity:.85">Up next · 18:30</div><div style="font-size:48px;font-weight:800;margin-top:8px">Tempo run · 6 km</div></div><div style="width:110px;height:110px;border-radius:50%;background:#fff;color:#FF3D77;font-size:46px;display:flex;align-items:center;justify-content:center">▶</div></div>`,
  fitTabs(0))
}

function fitnessWorkout(): string {
  const splits = [['1', "5'12\"", 148], ['2', "5'04\"", 156], ['3', "4'58\"", 161], ['4', "4'51\"", 166], ['5', "4'43\"", 171], ['6', "4'36\"", 176]] as const
  return page('#16141F', `${status('#FFFFFF')}
  <div style="padding:30px 84px 0;color:#fff"><div style="font-size:36px;color:#A9A6B8">Tempo run · Completed</div><div style="font-size:96px;font-weight:800;margin-top:6px">6.02 km</div></div>
  <div style="margin:40px 84px 0;height:620px;border-radius:56px;background:#221F2E;position:relative;overflow:hidden;background-image:linear-gradient(rgba(255,255,255,.05) 2px,transparent 2px),linear-gradient(90deg,rgba(255,255,255,.05) 2px,transparent 2px);background-size:90px 90px">
    <svg width="1011" height="620" viewBox="0 0 1011 620" style="position:absolute;inset:0"><path d="M120 520 C180 380 140 300 260 260 S420 330 470 210 S640 80 720 170 S860 380 900 250" fill="none" stroke="#C6F432" stroke-width="16" stroke-linecap="round"/><circle cx="120" cy="520" r="24" fill="#fff"/><circle cx="900" cy="250" r="24" fill="#FF5A36"/></svg>
    <div style="position:absolute;left:44px;top:40px;padding:16px 30px;border-radius:999px;background:rgba(0,0,0,.45);color:#fff;font-size:30px">Riverside loop</div></div>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin:36px 84px 0">${[['Time', '29:24'], ['Avg pace', "4'53\""], ['Avg HR', '163'], ['Calories', '486'], ['Elevation', '42 m'], ['Cadence', '178']].map(([k, v]) => `<div style="padding:34px;border-radius:36px;background:#221F2E"><div style="font-size:28px;color:#A9A6B8">${k}</div><div style="font-size:54px;font-weight:800;color:#fff;margin-top:8px">${v}</div></div>`).join('')}</div>
  <div style="margin:48px 84px 0;color:#fff"><b style="font-size:44px">Splits</b>${splits.map(([k, pace, hr]) => `<div style="display:flex;align-items:center;gap:30px;padding:24px 0;font-size:34px;border-bottom:1px solid #2C2939"><span style="width:50px;color:#A9A6B8">${k}</span><span style="width:150px;font-variant-numeric:tabular-nums">${pace}</span>
    <div style="flex:1;height:22px;border-radius:11px;background:#2C2939"><div style="height:100%;width:${(hr - 120) * 1.4}%;border-radius:11px;background:linear-gradient(90deg,#C6F432,#FF5A36)"></div></div><span style="width:90px;text-align:right;color:#A9A6B8">${hr}</span></div>`).join('')}</div>`,
  tabs(['Today', 'Train', 'Plans', 'You'], 1, '#C6F432', '#16141F', '#5E5A72', '#2C2939'))
}

// ---------------------------------------------------------------- Reader (editorial)
function readerArticle(): string {
  return page('#FBF8F1', `${status('#1E1B16')}
  <div style="display:flex;justify-content:space-between;padding:20px 84px 0;font-size:32px;color:#8A8274"><span>‹ Library</span><span>Aa &nbsp; ☰</span></div>
  <div style="padding:70px 96px 0;font-family:${SERIF};color:#1E1B16">
    <div style="font-family:${SANS};font-size:28px;letter-spacing:6px;color:#A0522D;font-weight:700">ESSAY · 12 MIN READ</div>
    <div style="font-size:104px;line-height:1.04;margin-top:30px;letter-spacing:-1px">The quiet craft of paying attention</div>
    <div style="font-family:${SANS};font-size:32px;color:#8A8274;margin-top:36px">By Mira Okafor · Chapter 2 of 9</div>
    <div style="height:2px;background:#1E1B16;margin:56px 0 50px"></div>
    <p style="font-size:44px;line-height:1.62;margin:0"><span style="float:left;font-size:178px;line-height:.86;margin:10px 22px 0 0;color:#A0522D">A</span>ttention is not a resource we spend so much as a place we return to. Each morning the same desk, the same window, the same small decision to <span style="background:#F3D9A4;padding:0 6px">stay with one thing a little longer</span> than is comfortable.</p>
    <p style="font-size:44px;line-height:1.62;margin:40px 0 0">The craft is in the returning. Nobody holds their focus perfectly; the skill is noticing, without judgement, that you have wandered — and walking back.</p>
    <div style="margin:56px 0 0;padding:10px 0 10px 44px;border-left:6px solid #A0522D;font-size:54px;line-height:1.35;font-style:italic">“Focus is a practice of return, not a state of arrival.”</div>
    <p style="font-size:44px;line-height:1.62;margin:50px 0 0;color:#4A443A">In the chapters that follow we look at rooms, rituals and tools that make returning easier…</p></div>
  <div style="position:absolute;left:84px;right:84px;bottom:120px;display:flex;align-items:center;gap:30px;font-family:${SANS};font-size:28px;color:#8A8274"><span>34%</span><div style="flex:1;height:8px;border-radius:4px;background:#E8E1D2"><div style="width:34%;height:100%;border-radius:4px;background:#1E1B16"></div></div><span>8 min left</span></div>`)
}

function readerLibrary(): string {
  const books = [['The Quiet Craft', 'M. Okafor', '#A0522D', '#F3D9A4'], ['Field Notes on Time', 'J. Lindqvist', '#2F4858', '#F6AE2D'], ['Small Rooms', 'A. Haddad', '#5C415D', '#E8C5B8'], ['Salt & Ink', 'R. Moreau', '#1E1B16', '#FBF8F1'], ['North Light', 'K. Sato', '#33658A', '#F7F3E3'], ['A Year of Walks', 'L. Brennan', '#55A630', '#FDF0D5']]
  return page('#FBF8F1', `${status('#1E1B16')}
  <div style="padding:30px 84px 0;color:#1E1B16"><div style="font-family:${SERIF};font-size:112px">Library</div><div style="font-size:34px;color:#8A8274;margin-top:10px">6 books · 2 in progress</div></div>
  <div style="margin:50px 84px 0;padding:44px;border-radius:44px;background:#1E1B16;color:#FBF8F1;display:flex;gap:44px;align-items:center">
    <div style="width:190px;height:280px;border-radius:12px 22px 22px 12px;background:#A0522D;flex:none;padding:24px;box-sizing:border-box;font-family:${SERIF};font-size:30px;color:#F3D9A4">The Quiet Craft</div>
    <div><div style="font-size:28px;letter-spacing:4px;color:#C9BFA9">CONTINUE READING</div><div style="font-family:${SERIF};font-size:56px;margin-top:12px">The Quiet Craft</div><div style="font-size:30px;color:#C9BFA9;margin-top:14px">Chapter 2 · 34%</div></div></div>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:40px 36px;margin:60px 84px 0">${books.map(([t, a, bg, fg]) => `<div><div style="height:440px;border-radius:12px 26px 26px 12px;background:${bg};padding:30px 26px;box-sizing:border-box;font-family:${SERIF};font-size:40px;line-height:1.1;color:${fg};box-shadow:inset 12px 0 0 rgba(0,0,0,.12)">${t}</div><div style="font-size:30px;color:#1E1B16;font-weight:600;margin-top:20px">${t}</div><div style="font-size:26px;color:#8A8274;margin-top:6px">${a}</div></div>`).join('')}</div>`,
  tabs(['Read', 'Library', 'Notes', 'Search'], 1, '#1E1B16', '#FBF8F1', '#B5AC9B', '#E8E1D2'))
}

// ---------------------------------------------------------------- Recipes (playful)
function recipeDetail(): string {
  const ing = [['200 g', 'soba noodles'], ['1', 'ripe avocado'], ['2 tbsp', 'white miso'], ['1 tbsp', 'toasted sesame oil'], ['Handful', 'edamame'], ['1', 'lime, juiced']]
  return page('#FFF6EC', `${status('#2B1D14')}
  <div style="margin:10px 60px 0;height:900px;border-radius:70px;background:radial-gradient(circle at 30% 30%,#FFD166,#FF9F1C 60%,#F77F00);position:relative;overflow:hidden">
    <div style="position:absolute;left:50%;top:54%;width:640px;height:640px;margin:-320px;border-radius:50%;background:#FFFDF8;box-shadow:0 40px 0 rgba(0,0,0,.08)"></div>
    <div style="position:absolute;left:50%;top:54%;width:520px;height:520px;margin:-260px;border-radius:50%;background:#E9C46A"></div>
    ${[[-120, -90, 150, '#2A9D8F'], [90, -110, 120, '#83C5BE'], [130, 70, 140, '#2A9D8F'], [-140, 90, 110, '#F4A261'], [10, 20, 160, '#264653']].map(([dx, dy, s, c]) => `<div style="position:absolute;left:calc(50% + ${dx}px);top:calc(54% + ${dy}px);width:${s}px;height:${s}px;margin:-${(s as number) / 2}px;border-radius:50% 42% 55% 45%;background:${c}"></div>`).join('')}
    <div style="position:absolute;left:44px;top:44px;padding:18px 32px;border-radius:999px;background:#fff;font-size:30px;font-weight:700;color:#2B1D14">★ 4.9 · 2.3k cooks</div></div>
  <div style="padding:56px 84px 0;color:#2B1D14"><div style="font-size:30px;font-weight:800;letter-spacing:4px;color:#F77F00">15-MINUTE DINNER</div><div style="font-size:92px;font-weight:900;line-height:1.02;margin-top:14px">Miso avocado soba bowl</div></div>
  <div style="display:flex;gap:20px;padding:40px 84px 0">${[['15 min', '#FFE1C2'], ['Vegan', '#D8F3DC'], ['420 kcal', '#FFD6E0']].map(([t, c]) => `<div style="padding:18px 30px;border-radius:999px;background:${c};font-size:32px;font-weight:700;color:#2B1D14">${t}</div>`).join('')}</div>
  <div style="margin:50px 84px 0;padding:46px;border-radius:52px;background:#fff">
    <div style="display:flex;justify-content:space-between"><b style="font-size:46px;color:#2B1D14">Ingredients</b><span style="font-size:32px;color:#8C7B6B">2 servings ⌄</span></div>
    ${ing.map(([q, n]) => `<div style="display:flex;gap:30px;padding:24px 0;font-size:38px;border-bottom:2px dotted #F0E3D3"><b style="width:190px;color:#F77F00">${q}</b><span style="color:#2B1D14">${n}</span></div>`).join('')}</div>
  <div style="position:absolute;left:84px;right:84px;bottom:70px;height:150px;border-radius:999px;background:#2B1D14;color:#FFF6EC;display:flex;align-items:center;justify-content:center;font-size:46px;font-weight:800">Start cooking →</div>`)
}

// ---------------------------------------------------------------- Analytics (desktop + phone)
function analyticsDesktop(): string {
  const w = 1920
  const h = 1200
  const line = (pts: number[], color: string) => `<path d="${pts.map((v, i) => `${i ? 'L' : 'M'}${i * 76} ${330 - v}`).join(' ')}" fill="none" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>`
  const a = [80, 96, 90, 120, 134, 128, 160, 172, 168, 196, 214, 230, 252, 270]
  const b = [60, 66, 72, 70, 84, 92, 88, 100, 112, 108, 120, 126, 138, 150]
  return `<div style="width:${w}px;height:${h}px;background:#F4F6FB;display:flex;font-family:${SANS};color:#0F172A">
  <div style="width:280px;background:#0F172A;color:#CBD5E1;padding:40px 28px;box-sizing:border-box">
    <div style="display:flex;align-items:center;gap:14px;color:#fff;font-size:28px;font-weight:800"><div style="width:42px;height:42px;border-radius:12px;background:linear-gradient(135deg,#6366F1,#22D3EE)"></div>Northstar</div>
    ${['Overview', 'Funnels', 'Retention', 'Revenue', 'Experiments', 'Settings'].map((t, i) => `<div style="margin-top:${i ? 10 : 50}px;padding:16px 20px;border-radius:14px;font-size:22px;${i === 0 ? 'background:#1E293B;color:#fff' : ''}">${t}</div>`).join('')}</div>
  <div style="flex:1;padding:40px 48px;box-sizing:border-box">
    <div style="display:flex;justify-content:space-between;align-items:center"><div><div style="font-size:20px;color:#64748B">Workspace · Last 14 days</div><div style="font-size:44px;font-weight:800;margin-top:4px">Overview</div></div>
      <div style="display:flex;gap:12px">${['14d', '30d', '90d'].map((t, i) => `<div style="padding:12px 22px;border-radius:12px;font-size:20px;font-weight:600;${i === 0 ? 'background:#0F172A;color:#fff' : 'background:#fff;border:1px solid #E2E8F0;color:#475569'}">${t}</div>`).join('')}</div></div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:22px;margin-top:30px">${[['Active users', '48,210', '+12.4%'], ['Conversion', '6.82%', '+0.9 pt'], ['MRR', '$182.4k', '+8.1%'], ['Churn', '1.9%', '−0.3 pt']].map(([k, v, d]) => `<div style="background:#fff;border-radius:20px;padding:26px;border:1px solid #E2E8F0"><div style="font-size:20px;color:#64748B">${k}</div><div style="font-size:44px;font-weight:800;margin-top:8px">${v}</div><div style="font-size:20px;color:#16A34A;font-weight:700;margin-top:6px">${d}</div></div>`).join('')}</div>
    <div style="display:grid;grid-template-columns:2fr 1fr;gap:22px;margin-top:22px">
      <div style="background:#fff;border-radius:20px;padding:28px;border:1px solid #E2E8F0"><div style="display:flex;justify-content:space-between"><b style="font-size:24px">Weekly active users</b><span style="font-size:18px;color:#64748B">● New &nbsp; ● Returning</span></div>
        <svg width="1000" height="350" viewBox="0 0 1000 350" style="margin-top:16px">${[0, 1, 2, 3].map((i) => `<line x1="0" x2="1000" y1="${40 + i * 90}" y2="${40 + i * 90}" stroke="#EEF2F7" stroke-width="2"/>`).join('')}${line(a, '#6366F1')}${line(b, '#22D3EE')}</svg></div>
      <div style="background:#fff;border-radius:20px;padding:28px;border:1px solid #E2E8F0"><b style="font-size:24px">Top channels</b>${[['Organic search', 42, '#6366F1'], ['Referral', 27, '#22D3EE'], ['Social', 18, '#F59E0B'], ['Email', 13, '#10B981']].map(([n, p, c]) => `<div style="margin-top:30px"><div style="display:flex;justify-content:space-between;font-size:20px"><span>${n}</span><b>${p}%</b></div><div style="height:12px;border-radius:6px;background:#EEF2F7;margin-top:10px"><div style="height:100%;width:${(p as number) * 2}%;border-radius:6px;background:${c}"></div></div></div>`).join('')}</div></div>
    <div style="background:#fff;border-radius:20px;padding:24px 28px;border:1px solid #E2E8F0;margin-top:22px"><b style="font-size:24px">Experiments</b>${[['Onboarding checklist v3', 'Running', '+4.2%', '#16A34A'], ['Pricing page — annual toggle', 'Running', '+1.1%', '#16A34A'], ['Trial length 21 days', 'Stopped', '−0.6%', '#DC2626']].map(([n, s, d, c]) => `<div style="display:flex;justify-content:space-between;padding:14px 0;border-top:1px solid #EEF2F7;margin-top:10px;font-size:20px"><span>${n}</span><span style="color:#64748B">${s}</span><b style="color:${c}">${d}</b></div>`).join('')}</div>
  </div></div>`
}

function analyticsMobile(): string {
  return page('#0F172A', `${status('#F8FAFC')}
  <div style="padding:30px 84px 0;color:#F8FAFC"><div style="font-size:34px;color:#94A3B8">Northstar · Today</div><div style="font-size:96px;font-weight:800;margin-top:6px">Live</div></div>
  <div style="margin:40px 84px 0;padding:48px;border-radius:52px;background:linear-gradient(135deg,#6366F1,#22D3EE);color:#fff"><div style="font-size:32px;opacity:.85">Active right now</div><div style="font-size:150px;font-weight:800;letter-spacing:-4px">1,284</div>
    <svg width="963" height="180" viewBox="0 0 963 180"><path d="M0 150 C120 140 180 90 300 100 S480 40 600 70 S800 20 963 30" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/></svg></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px;margin:36px 84px 0">${[['Signups', '312', '+18%'], ['Revenue', '$9.4k', '+6%'], ['Sessions', '22.1k', '+11%'], ['Errors', '0.02%', '−40%']].map(([k, v, d]) => `<div style="padding:40px;border-radius:44px;background:#1E293B;color:#F8FAFC"><div style="font-size:30px;color:#94A3B8">${k}</div><div style="font-size:66px;font-weight:800;margin-top:8px">${v}</div><div style="font-size:30px;color:#4ADE80;font-weight:700;margin-top:6px">${d}</div></div>`).join('')}</div>
  <div style="margin:36px 84px 0;padding:44px;border-radius:44px;background:#1E293B;color:#F8FAFC"><b style="font-size:40px">Alerts</b>${[['Checkout latency back to normal', '2 min ago', '#4ADE80'], ['Spike in EU signups (+42%)', '18 min ago', '#22D3EE'], ['Weekly report is ready', '1 h ago', '#A5B4FC']].map(([t, s, c]) => `<div style="display:flex;gap:26px;align-items:center;padding:28px 0;border-top:1px solid #334155;margin-top:18px"><div style="width:22px;height:22px;border-radius:50%;background:${c};flex:none"></div><div><div style="font-size:34px">${t}</div><div style="font-size:28px;color:#94A3B8;margin-top:6px">${s}</div></div></div>`).join('')}</div>`,
  tabs(['Live', 'Reports', 'Alerts', 'Me'], 0, '#22D3EE', '#0B1222', '#475569', '#1E293B'))
}

async function main() {
  const location = locateBrowser(process.env['SHOTLUMA_BROWSER_PATH'])
  if (!location) throw new Error('No Chromium found. Run "npx playwright-core install chromium".')
  const browser = await chromium.launch({ executablePath: location.executablePath, headless: true, args: LAUNCH_ARGS })
  await fs.mkdir(out, { recursive: true })
  const shots: [string, string, number, number][] = [
    ['focus-today.png', focusToday(), W, H],
    ['focus-timer.png', focusTimer(), W, H],
    ['focus-stats.png', focusStats(), W, H],
    ['focus-plan.png', focusPlan(), W, H],
    ['finance-overview.png', financeOverview(), W, H],
    ['finance-cards.png', financeCards(), W, H],
    ['fitness-activity.png', fitnessActivity(), W, H],
    ['fitness-workout.png', fitnessWorkout(), W, H],
    ['reader-article.png', readerArticle(), W, H],
    ['reader-library.png', readerLibrary(), W, H],
    ['recipe-detail.png', recipeDetail(), W, H],
    ['analytics-desktop.png', analyticsDesktop(), 1920, 1200],
    ['analytics-mobile.png', analyticsMobile(), W, H],
  ]
  for (const [name, html, width, height] of shots) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
    await context.route('**/*', (route) => (route.request().url().startsWith('data:') ? route.continue() : route.abort()))
    const tab = await context.newPage()
    await tab.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}*{box-sizing:border-box}</style></head><body>${html}</body></html>`)
    await tab.evaluate(() => document.fonts.ready)
    await tab.screenshot({ path: path.join(out, name), clip: { x: 0, y: 0, width, height } })
    await context.close()
    console.log('wrote', name)
  }
  await browser.close()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

/**
 * Studio UI language: English or Simplified Chinese. Keys are the English strings; `{name}`
 * placeholders are filled from params. The choice is remembered per browser (best effort) and
 * defaults to the browser language.
 */
export type Lang = 'en' | 'zh'

export const ZH: Record<string, string> = {
  // top bar / nav
  'Design revision': '设计版本号',
  'rev {n}': '版本 {n}',
  Synced: '已同步',
  Offline: '离线',
  Undo: '撤销',
  Redo: '重做',
  'Undo the last change': '撤销上一次修改',
  Validate: '验证',
  Export: '导出',
  'Continue with AI': '交给 AI 继续',
  'Hand your feedback to the assistant': '把你的反馈交给 AI 助手',
  'No project open': '尚未打开项目',
  'Ask your assistant to open ShotLuma Studio for a project (open_studio), or start it with: shotluma-design-mcp studio <project folder>': '请让 AI 助手为项目打开 ShotLuma Studio（open_studio），或在终端运行：shotluma-design-mcp studio <项目文件夹>',
  Views: '视图',
  Pages: '页面',
  Options: '方案',
  Styles: '风格',
  History: '历史',
  Notes: '留言',
  Language: '语言',
  // pages
  'No pages yet.': '还没有页面。',
  Panel: '面板',
  // candidates
  'Latest options': '最新方案',
  'Earlier options': '较早的方案',
  'Mix {n} options': '混合 {n} 个方案',
  'Mix options': '混合方案',
  'Tick two options to combine, e.g. layout of A + mood of B.': '勾选两个方案进行组合，例如 A 的构图 + B 的氛围。',
  'Round {id} · options are previews: they are not exported until you choose and keep one.': '第 {id} 轮 · 方案只是预览：选定并保留之前不会被导出。',
  'No design options yet. Pick styles in “Styles” to generate options for the current page, or ask your assistant.': '还没有设计方案。可以在“风格”中挑选方向，为当前页面生成方案，或者让 AI 助手生成。',
  Option: '方案',
  Chosen: '已选定',
  'Not this': '不要这个',
  'Toned down to keep your screenshot unaltered': '为保持截图原样而做了收敛',
  'Compare / mix': '比较 / 混合',
  Choose: '选定',
  'Choose “{label}”. Anything to tell the assistant about it? (optional)': '选定“{label}”。还有什么要告诉 AI 助手的吗？（可选）',
  'Chose {label}': '选定了 {label}',
  'Saved your choice. The assistant will build the rest in this direction.': '已保存你的选择，AI 助手会按这个方向完成其余页面。',
  'Compare options': '比较方案',
  'Design workflow': '设计流程',
  'Choose a direction': '选择设计方向',
  'Adjust the design': '调整设计',
  'Confirm and continue with AI': '确认并让 AI 继续',
  'Confirm “{label}”': '确认“{label}”',
  'Confirm option': '确认方案',
  'Choice saved. Return to chat when ready.': '已保存选择，准备好后请返回聊天。',
  'Keep as formal design': '保留为正式设计',
  'Inspect option': '查看方案详情',
  Regenerate: '重新生成',
  'Browse styles': '查看更多风格',
  'Device layouts': '设备布局',
  'Device layout': '设备摆放',
  'Main screenshot': '主图',
  'Relative main size': '主图相对大小',
  'Screen gap (px)': '设备间距（像素）',
  'Compact gallery': '紧凑图库',
  'Single screen': '单屏',
  'Protected effect: {effect}': '需授权的效果：{effect}。',
  'Safe alternative': '安全替代效果',
  'With separate permission': '单独授权后的效果',
  'Smallest screen: {actual}px. Readability target: {target}px.': '最小截图为 {actual} 像素。可读尺寸目标为 {target} 像素。',
  Automatic: '自动',
  'Visual styles': '视觉风格',
  'Style dimensions': '风格维度',
  'Art direction': '艺术方向',
  Composition: '构图',
  Presentation: '呈现方式',
  'From the screenshots': '从截图提取',
  'Protection on': '原始截图保护已启用',
  'Some assets are unprotected': '部分素材未启用保护',
  'Preview selection': '预览所选搭配',
  'View sample': '查看示例',
  'View sample: {name}': '查看示例：{name}',
  Mix: '混合',
  'Visual style from': '视觉风格来自',
  'Same screenshots and copy — only the design differs. Click one to inspect it.': '截图和文案相同，只有设计不同。点击任意方案查看详情。',
  'Back to pages': '返回页面',
  'Full size': '原尺寸',
  // directions
  'Loading…': '加载中…',
  'Art directions': '艺术方向',
  'Each direction changes space, light, material and typography — not just colors. Tick up to four and generate options for the current page. Your screenshots stay unaltered.': '每个方向改变的是空间、光影、材质和排版，而不只是颜色。最多勾选四个，为当前页面生成方案。你的截图始终保持原样。',
  'Generate {n} options': '生成 {n} 个方案',
  'Generate 1 option': '生成 1 个方案',
  'Generate 3 suggested options': '生成 3 个推荐方案',
  Clear: '清除',
  'Good for: {list}': '适合：{list}',
  Compositions: '构图',
  Presentations: '展示方式',
  'Options ready — compare them in “Options”.': '方案已生成，可在“方案”中比较。',
  // history
  Versions: '版本',
  'Click a version to preview it. Restoring saves it as a new version; nothing is deleted.': '点击版本可预览。恢复会另存为新版本，不会删除任何记录。',
  You: '你',
  AI: 'AI',
  System: '系统',
  'Restored version r{n}': '已恢复版本 r{n}',
  Undone: '已撤销',
  Redone: '已重做',
  // notes
  'Tell the assistant': '告诉 AI 助手',
  'About “{name}”': '关于“{name}”',
  'About the project': '关于整个项目',
  'e.g. Make the headline bigger and the background warmer.': '例如：标题再大一些，背景更暖一点。',
  'Add note': '添加留言',
  'Notes are saved in the project; the assistant reads them when you continue.': '留言保存在项目中，你点“交给 AI 继续”后助手会读取。',
  'History of notes': '留言记录',
  'No notes yet.': '还没有留言。',
  'Sent to AI': '已交给 AI',
  Open: '待处理',
  acknowledged: '已查看',
  resolved: '已处理',
  'Write a note first.': '请先写下留言。',
  'Note saved': '留言已保存',
  // stage
  'No page': '没有页面',
  Preview: '预览',
  'Version r{n} — {name}': '版本 r{n} — {name}',
  'Restore this version': '恢复此版本',
  Fit: '适应窗口',
  'You are looking at an earlier version. Restore it to continue from here.': '你正在查看较早的版本。恢复后即可从这里继续。',
  'Preview of {name}': '{name} 的预览',
  // inspector
  Properties: '属性',
  Copy: '文案',
  Text: '文字',
  'No changes to save.': '没有需要保存的修改。',
  'Copy saved': '文案已保存',
  'Save copy': '保存文案',
  Background: '背景',
  Color: '颜色',
  'Stop {n}': '色标 {n}',
  'Gradient stops.': '渐变色标。',
  'Solid color.': '纯色。',
  'Background updated': '背景已更新',
  'Colors on this page': '本页颜色',
  'Change a color everywhere it is used on this page (text, shapes, device frames). Screenshots are never recolored.': '在本页所有使用处替换该颜色（文字、形状、设备边框）。截图本身永远不会被改色。',
  'That color is not editable here.': '这个颜色无法在这里修改。',
  'Color updated': '颜色已更新',
  Screenshots: '截图',
  'Asked for': '请求的方式',
  Why: '理由',
  'Shown as': '实际展示',
  Corners: '圆角',
  Changes: '处理',
  Scale: '缩放',
  Permissions: '授权',
  'Original file': '原始文件',
  'image card': '图片卡片',
  '{px}px radius, {pct}% hidden': '半径 {px}px，遮去 {pct}%',
  'nothing cut': '没有裁切',
  'none — upright, uncovered': '无 — 端正、无遮挡',
  'rotated {deg}°': '旋转 {deg}°',
  perspective: '透视',
  cropped: '裁切',
  covered: '遮挡',
  'opacity {v}': '透明度 {v}',
  none: '无',
  'verified unchanged': '已验证未改动',
  MODIFIED: '已被修改',
  'run Validate to verify': '点“验证”进行核对',
  'Pixel check passed: the screenshot is drawn unaltered.': '像素核对通过：截图按原样绘制。',
  '{n} screenshot pixels are altered.': '有 {n} 个截图像素被改变。',
  'Screenshot display…': '截图展示方式…',
  'safe default': '安全默认',
  'chosen by you': '由你选择',
  'chosen by the assistant': '由 AI 推荐',
  'implied by the art direction': '由艺术方向带来',
  'legacy setting': '旧版设置',
  'this screenshot': '此截图',
  'this page': '本页',
  'the project': '整个项目',
  '{level} · {who}': '{level} · {who}',
  'Check & export': '验证与导出',
  'Validate checks the original files, that every screenshot is drawn unaltered, text fit, fonts and contrast. Export runs the same checks first.': '验证会检查原始文件、每张截图是否按原样绘制，以及文字排布、字体和对比度。导出前会先执行同样的检查。',
  'Ready to export · {w} warning(s), {s} suggestion(s)': '可以导出 · {w} 个警告，{s} 条建议',
  '{n} problem(s) block export': '{n} 个问题阻止导出',
  'Validate again': '重新验证',
  Exported: '已导出',
  '{n} file(s) written to:': '已写入 {n} 个文件：',
  'A report (shotluma-export-report.json) next to the images records the file checks and how each screenshot is shown.': '图片旁的报告（shotluma-export-report.json）记录了文件核对结果和每张截图的展示方式。',
  // modals
  Close: '关闭',
  Copied: '已复制',
  'Select the text and copy it.': '请选中文字后复制。',
  '{name} — full size {w} × {h}': '{name} — 原尺寸 {w} × {h}',
  'Optional: anything else for the assistant?': '可选：还有什么要告诉 AI 助手的？',
  'Save your choices and notes, then return to your AI chat and send “Continue”.': '保存选择和留言，然后返回 AI 对话并发送“继续”。',
  'Saved for AI · return to chat': '已保存 · 请回到 AI 对话',
  'Studio saves feedback locally. Send “Continue” in chat so the assistant reads it.': 'Studio 在本地保存反馈。请在对话中发送“继续”，让助手读取反馈。',
  'Save and copy instructions': '保存并获取继续指令',
  'Your choices and notes are saved in the project. Send them to the assistant, then tell it to continue in your chat.': '你的选择和留言已保存在项目中。发送给 AI 助手后，在聊天中让它继续即可。',
  'Sent — now tell your assistant': '已发送 — 现在告诉你的 AI 助手',
  'Paste this into your AI chat (any assistant that has ShotLuma connected):': '把这句话粘贴到 AI 聊天中（任何已连接 ShotLuma 的助手都可以）：',
  'Some assistants check Studio on their own; if yours does not, the sentence above is all it needs.': '有些助手会自动查看 Studio；如果你的助手不会，只需发送上面这句话。',
  'Send my feedback': '发送我的反馈',
  '— none —': '— 不使用 —',
  'Optional note, e.g. “layout of A, but warmer like B”': '可选说明，例如“A 的构图，但色调像 B 一样暖”',
  'Combine the dimensions you like. A new option is generated from the same screenshots and copy.': '组合你喜欢的维度，会用相同的截图和文案生成一个新方案。',
  'Layout (composition) from': '构图来自',
  'Mood: space, light, material from': '氛围（空间、光影、材质）来自',
  'How the product is shown from': '产品展示方式来自',
  'Add the light/material of (optional)': '叠加以下方案的光影/材质（可选）',
  'Mixed option added': '已添加混合方案',
  'Generate mix': '生成混合方案',
  // screenshot display
  'Screenshot display': '截图展示方式',
  'How should this screenshot sit in its device? Below: your original corner and each option, enlarged from real renders. Red marks pixels that would be hidden.': '这张截图应该如何放进设备里？下面是原图角落和每种方式的真实渲染局部放大，红色标出会被遮去的像素。',
  'The corners of this screenshot are plain background — real corners would hide nothing important.': '这张截图的四角是纯背景，真实圆角不会遮去重要内容。',
  'A little content sits in the corners — real corners would hide small details.': '四角有少量内容，真实圆角会遮去一些细节。',
  'Content sits in the corners — real corners would hide it. “Complete” is safer.': '四角有内容，真实圆角会把它们遮去，选“完整保留”更稳妥。',
  'Display options': '展示选项',
  'Hides the corner pixels': '会遮去四角像素',
  'Nothing is cut': '不裁切任何像素',
  'Apply to': '应用范围',
  'This screenshot only': '仅此截图',
  'All screenshots on this page': '本页所有截图',
  'The whole project': '整个项目',
  'Permission for real corners': '真实圆角授权',
  'Choosing the look and allowing the cut are separate. Without your permission the corners are limited to a small 3% rounding, and you will see a notice that the result differs from your choice.': '选择外观和允许裁切是两件事。没有你的授权，圆角最多只裁 3%，并且会提示你实际效果与选择不一致。',
  'You allow cutting the corners of this screenshot': '你已允许裁切这张截图的四角',
  Withdraw: '撤回',
  'Allow cutting the corners (red area above)': '允许裁切四角（上图红色区域）',
  'Permission recorded: {text}': '已记录授权：{text}',
  Cancel: '取消',
  Save: '保存',
  'Display saved': '展示方式已保存',
  Saved: '已保存',
  'Chosen in Studio': '在 Studio 中选择',
  'Original screenshot': '原始截图',
  'Your file, unchanged.': '你的文件，未做改动。',
  'Sharp corners, as captured. Nothing is cut.': '保持截图的直角，不裁切。',
  'Rounded screen, whole screenshot kept. Nothing is cut.': '圆角屏幕，完整保留截图，不裁切。',
  'Real corners, now': '真实圆角（当前）',
  'Real corners, if allowed': '真实圆角（授权后）',
  '{px}px corners. About {pct}% of the screenshot is hidden (red).': '圆角 {px}px，约遮去截图的 {pct}%（红色）。',
  '{px}px corners, limited to 3% (no permission). About {pct}% of the screenshot is hidden (red).': '圆角 {px}px，因未授权限制在 3%。约遮去截图的 {pct}%（红色）。',
  'The design changed in the meantime (the assistant or another window saved first). The latest version is loaded — please apply your change again.': '设计在此期间被修改了（AI 助手或其他窗口先保存了）。已载入最新版本，请重新进行你的修改。',
}

/** Screen display mode names. */
export const MODE_NAMES: Record<Lang, Record<string, string>> = {
  en: { rectangle: 'Original rectangle', preserve: 'Complete (rounded screen)', rounded: 'Real device corners' },
  zh: { rectangle: '原始矩形', preserve: '完整保留（圆角屏幕）', rounded: '真实设备圆角' },
}

/** Feedback kinds. */
export const KIND_NAMES: Record<string, string> = {
  comment: '留言', select: '选定', mix: '混合', reject: '不要', adjust: '调整', authorize: '授权', 'screen-display': '截图展示', restore: '恢复', continue: '交给 AI',
}

/** Short Chinese explanations of common validation codes (the English message stays as the tooltip). */
export const ISSUE_ZH: Record<string, string> = {
  ROUNDED_DISPLAY_CAPPED: '请求了真实设备圆角，但这张截图未获授权，圆角被限制在 3%。',
  SCREEN_CORNER_RADIUS: '截图四角按圆角裁切。',
  TEXT_OVERFLOW: '文字超出了文本框。',
  TEXT_OVERFLOW_X: '有单词比文本框还宽。',
  TEXT_OVERLAP: '两段文字互相重叠。',
  TEXT_OFF_CANVAS: '文字超出画布边缘。',
  FONT_MISSING: '所需字体都不可用，已用其他字体代替。',
  FONT_FALLBACK: '首选字体不可用，已用其他字体代替。',
  LOW_CONTRAST: '文字与背景对比度偏低。',
  EMPTY_ZONE: '画面有较大空白区域。',
  UPSCALED: '截图被放大显示，可能发虚。',
  SCREENSHOT_SMALL: '截图显示得较小，界面文字可能看不清。',
  PROTECTED_OCCLUDED: '有图层盖在受保护的截图上。',
  PROTECTED_PIXELS_ALTERED: '受保护截图的部分像素被改变。',
  PROTECTED_CROPPED_BY_CANVAS: '受保护的截图被画布边缘裁切。',
  ASSET_MODIFIED: '素材文件在导入后被修改过。',
  ASSET_MISSING: '素材文件缺失。',
  OFF_CANVAS: '有图层完全在画布之外。',
  EMPTY_DEVICE: '设备里没有放截图。',
}

let current: Lang = detect()

function detect(): Lang {
  try {
    const saved = localStorage.getItem('shotluma.lang')
    if (saved === 'en' || saved === 'zh') return saved
  } catch {
    // storage unavailable: fall back to the browser language
  }
  // Guarded so the module also loads outside a browser (tests on Node 20 have no navigator).
  const language = typeof navigator === 'undefined' ? '' : navigator.language || ''
  return /^zh/i.test(language) ? 'zh' : 'en'
}

export const lang = () => current

export function setLang(next: Lang) {
  current = next
  try { localStorage.setItem('shotluma.lang', next) } catch { /* not persisted */ }
  document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en'
}

export function t(key: string, params: Record<string, string | number> = {}): string {
  const template = current === 'zh' ? ZH[key] ?? key : key
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`))
}

/** Chinese for the composer's "degraded" notes (they name the permission that was missing). */
export function degradedText(note: string): string {
  if (current !== 'zh') return note
  if (/^Screens follow the fan arc/i.test(note)) return '截图保持端正，沿扇形弧线摆放。倾斜需要旋转授权。'
  if (/^Screens form a stepped stack/i.test(note)) return '保留层叠方向并在设备间留空。实际叠放需要遮挡授权。'
  if (/^Screens are staggered on depth planes/i.test(note)) return '截图正面朝向读者，利用错落位置和底板表现深度。转角需要透视授权。'
  if (/^The main screen is enlarged/i.test(note)) return '主图完整放大。添加裁切特写需要这张截图的裁切授权。'
  if (/All supplied screenshots/i.test(note)) return '所有截图保持端正并分开摆放，单屏、叠放或倾斜处理已调整为适合整组截图的布局。'
  if (/framed device is used/i.test(note)) return '使用设备外框以呈现所请求的截图展示方式。'
  if (/rotation/i.test(note)) return '为保持截图原样，未旋转或倾斜（需要你授权“旋转”）。'
  if (/perspective/i.test(note)) return '未使用透视转角（需要你授权“透视”）。'
  if (/occlusion/i.test(note)) return '卡片并排而不重叠（需要你授权“遮挡”）。'
  return note
}

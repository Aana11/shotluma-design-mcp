import type { ArtCombo, ArtDirectionId, DeviceLayoutId } from '../engine/schema.js'
import { thumbnailInfo } from '../style/catalog-thumbnails.js'

type LayoutEntry = {
  name: string
  nameZh: string
  summary: string
  summaryZh: string
  permission?: 'rotation' | 'occlusion' | 'perspective' | 'crop'
  safe?: string
  safeZh?: string
}

const catalog: Record<DeviceLayoutId, LayoutEntry> = {
  'linear-array': { name: 'Even array', nameZh: '等距阵列', summary: 'Aligned, equally spaced screen centers for a product overview.', summaryZh: '设备中心等距对齐，适合并列展示多个界面。' },
  'center-hero': { name: 'Center hero', nameZh: '中心主角', summary: 'A larger main screen framed by smaller supporting screens.', summaryZh: '主界面在中央放大，辅助界面分列两侧。' },
  staggered: { name: 'Stair steps', nameZh: '阶梯错落', summary: 'Step changes in height give the group rhythm.', summaryZh: '分段高低错落，为设备组建立节奏。' },
  asymmetric: { name: 'Asymmetric hero', nameZh: '非对称主图', summary: 'A large main screen on one side, with a separate supporting lane.', summaryZh: '一侧放大主图，另一侧用独立区域容纳辅助图。' },
  'floating-depth': { name: 'Floating depth', nameZh: '悬浮空间', summary: 'Screens of different sizes float at alternating positions with separate shadows and planes.', summaryZh: '不同大小的设备交错悬浮，用各自的阴影和底板形成远近。' },
  triangular: { name: 'Triangle', nameZh: '三角构图', summary: 'A centered apex and supporting rows. The triangle can be inverted.', summaryZh: '居中的顶点与下方辅助设备形成三角，也可以倒置。' },
  freeform: { name: 'Freeform', nameZh: '自由布局', summary: 'Editable centers and weights in the safe product area.', summaryZh: '在设备安全区内指定各张截图的中心位置和相对大小。' },
  'diagonal-flow': { name: 'Diagonal flow', nameZh: '对角动势', summary: 'Upright screens follow a diagonal reading path.', summaryZh: '截图保持端正，沿对角线形成阅读顺序。' },
  'fan-spread': { name: 'Fan spread', nameZh: '扇形展开', summary: 'Screens follow an arc, with tilt when allowed.', summaryZh: '设备沿弧线展开，获得授权时可以倾斜。', permission: 'rotation', safe: 'Upright screens follow the same fan arc.', safeZh: '让设备沿同一扇形弧线摆放，截图保持端正。' },
  'layered-stack': { name: 'Layered stack', nameZh: '层叠卡片', summary: 'A stepped stack of partially overlapping screens.', summaryZh: '设备逐级错开，允许时可以部分叠放。', permission: 'occlusion', safe: 'Keep the steps and use open gaps between frames.', safeZh: '保留阶梯顺序，在设备间留出间隙。' },
  isometric: { name: 'Perspective planes', nameZh: '立体透视', summary: 'Tilted device surfaces on diagonally arranged depth planes.', summaryZh: '设备沿有深度的底板摆放，并进行透视转角。', permission: 'perspective', safe: 'Use angled planes behind front-facing screens.', safeZh: '让屏幕保持正视，用倾斜底板表达深度。' },
  'feature-closeup': { name: 'Feature close-up', nameZh: '局部特写', summary: 'Keep the full screens and add a separate cropped detail of the main screen.', summaryZh: '保留所有完整截图，为主图附加独立裁切特写。', permission: 'crop', safe: 'Enlarge the complete main screen and retain the supporting screens.', safeZh: '放大完整主图，并保留所有辅助图。' },
}

export const listDeviceLayouts = () => Object.entries(catalog).map(([id, entry]) => ({
  id, ...entry, ...thumbnailInfo('device', id),
  ...(entry.permission ? { authorizedSample: thumbnailInfo('device', id + '-authorized') } : {}),
}))

export function defaultDeviceLayout(combo: ArtCombo): DeviceLayoutId {
  const byDirection: Record<ArtDirectionId, DeviceLayoutId> = {
    'cinematic-hero': 'linear-array', 'floating-layers': 'layered-stack', 'typography-driven': 'asymmetric',
    'product-sculpture': 'isometric', 'feature-focus': 'feature-closeup', 'creative-collage': 'freeform',
    'future-material': 'diagonal-flow', 'neo-brutalism': 'staggered', 'continuous-story': 'linear-array',
    'organic-art': 'floating-depth',
  }
  if (combo.composition === 'diagonal') return 'diagonal-flow'
  return byDirection[combo.artDirection]
}

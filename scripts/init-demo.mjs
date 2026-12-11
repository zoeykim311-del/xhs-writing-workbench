import { existsSync } from 'node:fs'
import { openDatabase } from '../server/db.mjs'
import { paths } from '../server/paths.mjs'

if (existsSync(paths.database)) {
  console.error('演示数据库已存在；为保护已有演示编辑，初始化已取消。')
  process.exit(1)
}

const now = new Date().toISOString()
const items = [
  ['material', 'demo-material-1', { title: '雨天城市散步路线', content: '设想一家虚构社区的雨天散步指南：从旧书店出发，经过有屋檐的街道，最后在面包店停下。可扩展为地图式图文。', source: '虚构灵感', tags: ['城市观察', '散步', '选题'] }],
  ['material', 'demo-material-2', { title: '一周早餐颜色记录', content: '用七种颜色记录一周早餐，并说明不同颜色怎样影响餐桌的视觉感受。图片可采用统一俯拍构图。', source: '虚构灵感', tags: ['生活方式', '摄影'] }],
  ['material', 'demo-material-3', { title: '旧物交换日的海报想法', content: '设计一个虚构社区的旧物交换日：写清物品分类、活动时间和交换规则，讨论怎样减少闲置。', source: '虚构灵感', tags: ['社区', '环保'] }],
  ['material', 'demo-material-4', { title: '图书馆里的安静角落', content: '比较窗边、书架旁和走廊尽头三种阅读位置的光线、噪声与座位舒适度。', source: '虚构灵感', tags: ['阅读', '空间'] }],
  ['material', 'demo-material-5', { title: '小阳台植物观察卡', content: '为虚构公寓的小阳台设计植物观察卡，记录浇水、日照与新叶变化。适合做系列笔记。', source: '虚构灵感', tags: ['植物', '记录'] }],
  ['draft', 'demo-draft-1', { title: '把城市散步写成一张地图', content: '从虚构的青禾街旧书店出发，沿着有屋檐的人行道走到小广场。地图标出三处可停留的地点，并附上雨天拍照时的构图建议。', status: '草稿', tags: ['城市观察', '散步'] }],
  ['draft', 'demo-draft-2', { title: '七天早餐的颜色实验', content: '这是一份虚构的早餐视觉记录。每天选择一种主色，用同一角度拍摄，并写下一句话描述餐桌气氛。', status: '待发布', tags: ['生活方式', '摄影'], finalPublish: { title: '七天早餐，七种颜色', titles: ['七天早餐，七种颜色', '让早餐成为一张颜色日记'], content: '用七种颜色记录早餐，让普通的早晨多一点观察的乐趣。每天只改变一种主色，保持拍摄角度一致，七张照片就能连成一组小小的视觉日记。', intro: '', hashtags: ['早餐', '生活记录'], publishMode: 'direct', modeLocked: true } }],
  ['draft', 'demo-draft-3', { title: '给旧物安排下一站', content: '虚构社区在周末举办旧物交换日。带来仍可使用的物品，贴上用途说明，和邻居交换真正需要的东西。', status: '已发布', tags: ['社区', '环保'], finalPublish: { title: '旧物交换日：让闲置继续有用', titles: ['旧物交换日：让闲置继续有用'], content: '虚构社区的旧物交换日，邀请邻居带来闲置好物，为它们找到下一位使用者。', intro: '', hashtags: ['旧物交换', '社区活动'], publishMode: 'direct', modeLocked: true } }],
]

const db = openDatabase()
const insert = db.prepare('INSERT INTO records (id, entityType, payload, createdAt, updatedAt, version, deviceId) VALUES (?, ?, ?, ?, ?, 1, ?)')
for (const [entityType, id, item] of items) {
  insert.run(id, entityType, JSON.stringify({ ...item, id, createdAt: now, updatedAt: now }), now, now, 'showcase-seed')
}
db.close()
console.log(`已创建 ${items.length} 条完全虚构的演示记录。`)

import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { openDatabase, withTransaction } from './db.mjs'
import { assertSafeDraftDelete, assertSafeRecordWrite, assertTrustedRequest } from './recordSafety.mjs'

const host = '127.0.0.1'
const port = 5184
const database = openDatabase()
const send = (response, status, body) => { response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); response.end(JSON.stringify(body)) }
async function readJson(request) {
  const chunks = []; let size = 0
  for await (const chunk of request) { size += chunk.length; if (size > 50 * 1024 * 1024) throw new Error('请求内容超过 50 MB。'); chunks.push(chunk) }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}
function listRecords(entityType) {
  const rows = entityType
    ? database.prepare('SELECT * FROM records WHERE entityType = ? AND deletedAt IS NULL ORDER BY updatedAt DESC, createdAt DESC').all(entityType)
    : database.prepare('SELECT * FROM records WHERE deletedAt IS NULL ORDER BY updatedAt DESC, createdAt DESC').all()
  return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload) }))
}
function saveRecord(input, existingId) {
  if (!input.entityType || !input.payload || typeof input.payload !== 'object') throw new Error('记录必须包含 entityType 和对象形式的 payload。')
  const id = existingId || input.id || randomUUID(), current = database.prepare('SELECT entityType, version FROM records WHERE id = ?').get(id)
  assertSafeRecordWrite(current, input)
  const now = new Date().toISOString(), version = (current?.version || 0) + 1, deviceId = input.deviceId || 'local-api'
  withTransaction(database, () => {
    database.prepare('INSERT INTO records (id,entityType,payload,createdAt,updatedAt,version,deviceId,deletedAt,migratedAt) VALUES (?,?,?,?,?,?,?,NULL,NULL) ON CONFLICT(id) DO UPDATE SET entityType=excluded.entityType,payload=excluded.payload,updatedAt=excluded.updatedAt,version=excluded.version,deviceId=excluded.deviceId,deletedAt=NULL').run(id, input.entityType, JSON.stringify(input.payload), input.createdAt ?? now, input.updatedAt ?? now, version, deviceId)
    database.prepare('INSERT INTO changes (recordId,entityType,operation,version,deviceId,changedAt,payload) VALUES (?,?,?,?,?,?,?)').run(id, input.entityType, current ? 'update' : 'create', version, deviceId, now, JSON.stringify(input.payload))
  })
  const saved = database.prepare('SELECT id, entityType, payload, createdAt, updatedAt, version, deviceId FROM records WHERE id = ?').get(id)
  return { ...saved, payload: JSON.parse(saved.payload) }
}
const server = createServer(async (request, response) => {
  try {
    assertTrustedRequest(request)
    const origin = request.headers.origin
    if (origin === 'http://127.0.0.1:5183') { response.setHeader('Access-Control-Allow-Origin', origin); response.setHeader('Vary', 'Origin'); response.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Showcase-Client'); response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS') }
    if (request.method === 'OPTIONS') { response.writeHead(204); return response.end() }
    const url = new URL(request.url, `http://${host}:${port}`), path = url.pathname
    if (request.method === 'GET' && path === '/api/health') return send(response, 200, { ok: true, mode: 'shadow', database: 'showcase.sqlite', schemaVersion: 1 })
    if (request.method === 'GET' && path === '/api/settings/workspace-name') {
      const value = database.prepare('SELECT value FROM metadata WHERE key = ?').get('workspaceName')?.value || '写作工作台 · 演示版'
      return send(response, 200, { ok: true, value })
    }
    if (request.method === 'PUT' && path === '/api/settings/workspace-name') {
      const value = String((await readJson(request)).value || '').trim()
      if (!value || Array.from(value).length > 50) return send(response, 400, { ok: false, error: '名称不能为空，且最多 50 个字符。' })
      database.prepare('INSERT INTO metadata (key,value,updatedAt) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updatedAt=excluded.updatedAt').run('workspaceName', value, new Date().toISOString())
      return send(response, 200, { ok: true, value })
    }
    if (request.method === 'GET' && path === '/api/records') return send(response, 200, { ok: true, records: listRecords(url.searchParams.get('entityType')) })
    if (request.method === 'POST' && path === '/api/records') return send(response, 201, { ok: true, record: saveRecord(await readJson(request)) })
    const match = path.match(/^\/api\/records\/([^/]+)$/)
    if (request.method === 'PUT' && match) return send(response, 200, { ok: true, record: saveRecord(await readJson(request), decodeURIComponent(match[1])) })
    if (request.method === 'DELETE' && match) {
      const id = decodeURIComponent(match[1]), current = database.prepare('SELECT entityType, version FROM records WHERE id = ? AND deletedAt IS NULL').get(id)
      if (!current) return send(response, 404, { ok: false, error: '记录不存在或已删除。' })
      assertSafeDraftDelete(current, url.searchParams.get('baseVersion'))
      const now = new Date().toISOString(), version = current.version + 1
      withTransaction(database, () => {
        database.prepare('UPDATE records SET deletedAt = ?, updatedAt = ?, version = ? WHERE id = ?').run(now, now, version, id)
        database.prepare('INSERT INTO changes (recordId,entityType,operation,version,deviceId,changedAt,payload) VALUES (?,?,?,?,?,?,NULL)').run(id, current.entityType, 'delete', version, 'local-api', now)
      })
      return send(response, 200, { ok: true, id, version })
    }
    return send(response, 404, { ok: false, error: '未找到 API 路由。' })
  } catch (error) { return send(response, error.statusCode || 400, { ok: false, code: error.code, error: error.message || '请求处理失败。' }) }
})
server.listen(port, host, () => console.log(`Content Studio API: http://${host}:${port} showcase mode`))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { database.close(); server.close(() => process.exit(0)) })

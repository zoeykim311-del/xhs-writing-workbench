import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createTemporaryDraftId, toTemporaryDraftPayload } from './draftSafety.js'

const now = () => new Date().toISOString()
const createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const defaultPlan = { savings: '', monthlyIncome: '', monthlyExpense: '', highInterestDebt: '', horizon: '1-3年', risk: '稳健' }

// Desktop keeps the original same-origin Vite proxy. Only the future mobile port uses its own LAN API.
const apiBase = '/api'
async function request(path, options) {
  const response = await fetch(apiBase === '/api' ? path : `${apiBase}${path.replace('/api', '')}`, { headers: { 'Content-Type': 'application/json', 'X-Showcase-Client': '1' }, ...options })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(body.error || '本地数据服务请求失败')
    error.status = response.status
    error.code = body.code
    throw error
  }
  return body
}

export function useDatabaseContentStore() {
  const [state, setState] = useState({ materials: [], drafts: [], checkins: [], temporaryDrafts: [], temporaryDraft: null, assetPlan: defaultPlan, loading: true, error: '' })
  const channelRef = useRef(null)
  const load = useCallback(async () => {
    try {
      const health = await request('/api/health')
      if (health.mode !== 'shadow') throw new Error('本地数据服务状态异常')
      const { records } = await request('/api/records')
      const hydrate = (record) => ({ ...record.payload, _recordId: record.id, _recordVersion: record.version })
      const byType = (type) => records.filter((record) => record.entityType === type).map(hydrate)
      const plan = records.find((record) => record.entityType === 'asset-plan')?.payload || defaultPlan
      const temporaryDrafts = records
        .filter((record) => record.entityType === 'temp-draft')
        .map((record) => ({ ...hydrate(record), _tempRecordId: record.id }))
      setState({ materials: byType('material'), drafts: byType('draft'), ideas: byType('idea'), checkins: byType('checkin'), assetPlan: plan, temporaryDrafts, temporaryDraft: temporaryDrafts[0] || null, loading: false, error: '' })
    } catch (error) { setState((current) => ({ ...current, loading: false, error: `本地数据服务未连接：${error.message}` })) }
  }, [])
  useEffect(() => {
    load()
    if (typeof BroadcastChannel === 'undefined') return undefined
    const channel = new BroadcastChannel('xhs-showcase-records')
    channelRef.current = channel
    channel.onmessage = () => load()
    return () => { channel.close(); channelRef.current = null }
  }, [load])
  const notifyOtherTabs = () => channelRef.current?.postMessage({ type: 'records-changed' })
  const save = async (entityType, payload, fixedId) => {
    const { _recordId, _recordVersion, _tempRecordId, ...cleanPayload } = payload
    const id = fixedId || cleanPayload.id || createId(), timestamp = now()
    const saved = entityType === 'temp-draft'
      ? { ...cleanPayload, autoSavedAt: timestamp }
      : { ...cleanPayload, id, createdAt: cleanPayload.createdAt || timestamp, updatedAt: timestamp }
    const result = await request(fixedId ? `/api/records/${encodeURIComponent(id)}` : '/api/records', {
      method: fixedId ? 'PUT' : 'POST',
      body: JSON.stringify({ id, entityType, payload: saved, baseVersion: _recordVersion, deviceId: 'desktop-browser' }),
    })
    const persisted = result.record?.payload
    const contentMatches = typeof saved.content !== 'string' || persisted?.content === saved.content
    if (!persisted || !contentMatches || (entityType !== 'temp-draft' && persisted.updatedAt !== saved.updatedAt)) {
      throw new Error('保存后的内容校验失败，编辑内容仍保留在当前页面，请不要关闭。')
    }
    await load()
    notifyOtherTabs()
    return { ...persisted, _recordId: result.record.id, _recordVersion: result.record.version }
  }
  const saveMaterial = async (item) => {
    const isNew = !item.id
    const saved = await save('material', item, item.id)
    if (isNew) { try { await recordCheckin('记录素材') } catch (error) { console.warn('素材已保存，但写作打卡未记录。', error) } }
    return saved
  }
  const saveDraft = async (item) => {
    const isNew = !item.id
    const current = item.id ? state.drafts.find((draft) => draft.id === item.id) : null
    const saved = await save('draft', { ...current, ...item }, item.id)
    if (isNew) { try { await recordCheckin(saved.status === '已发布' ? '发布内容' : '保存草稿') } catch (error) { console.warn('草稿已保存，但写作打卡未记录。', error) } }
    return saved
  }
  const deleteRecord = async (id, baseVersion) => {
    const query = baseVersion == null ? '' : `?baseVersion=${encodeURIComponent(baseVersion)}`
    await request(`/api/records/${encodeURIComponent(id)}${query}`, { method: 'DELETE' })
    await load(); notifyOtherTabs()
  }
  const deleteDraft = (item) => deleteRecord(item.id, item._recordVersion)
  const saveAssetPlan = (item) => save('asset-plan', item, 'asset-plan-default')
  const saveIdea = (item) => save('idea', item, item.id)
  const saveTemporaryDraft = (item, tempRecordId) => {
    const id = tempRecordId || createTemporaryDraftId()
    const current = state.temporaryDrafts.find((draft) => draft._tempRecordId === id)
    return save('temp-draft', { ...toTemporaryDraftPayload(item), _recordVersion: current?._recordVersion }, id)
  }
  const clearTemporaryDraft = async (tempRecordId) => {
    const id = tempRecordId || state.temporaryDraft?._tempRecordId
    if (!id) return
    try { await deleteRecord(id) } catch (error) { if (error.status !== 404) throw error }
  }
  const recordCheckin = (action) => save('checkin', { id: createId(), action, createdAt: now() })
  const stats = useMemo(() => {
    const updates = [...state.materials, ...state.drafts].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    const published = state.drafts.filter((item) => item.status === '已发布').sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    const today = new Date().toDateString()
    return { lastSaved: updates[0]?.updatedAt, lastPublished: published[0]?.updatedAt, wroteToday: updates.some((item) => new Date(item.updatedAt).toDateString() === today), publishGap: published[0] ? Math.floor((Date.now() - new Date(published[0].updatedAt)) / 86400000) : null }
  }, [state])
  return { ...state, stats, saveIdea, deleteIdea: deleteRecord, saveMaterial, deleteMaterial: deleteRecord, saveDraft, deleteDraft, saveAssetPlan, saveTemporaryDraft, clearTemporaryDraft, recordCheckin, reload: load, importMaterials: async (items) => { for (const item of items) await save('material', item, item.id); return items.length }, createBackup: () => ({ app: '写作工作台 · 演示版', version: 1, exportedAt: now(), materials: state.materials, drafts: state.drafts, checkins: state.checkins, assetPlan: state.assetPlan, temporaryDraft: state.temporaryDraft }), restoreBackup: async () => { throw new Error('数据库模式暂不支持从旧备份直接恢复，请切回 legacy 模式操作。') } }
}


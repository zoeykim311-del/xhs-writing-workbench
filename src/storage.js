import { useMemo, useState } from 'react'
import { useDatabaseContentStore } from './databaseStore.js'

const MATERIALS_KEY = 'xhs-showcase-materials'
const DRAFTS_KEY = 'xhs-showcase-drafts'
const CHECKINS_KEY = 'xhs-showcase-checkins'
const ASSET_PLAN_KEY = 'xhs-showcase-asset-plan'
export const TEMP_DRAFT_KEY = 'xhs-showcase-temp-draft'
const BACKUP_VERSION = 1
const DATA_MODE_KEY = 'xhs-showcase-data-mode'

const now = () => new Date().toISOString()
export const createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const starterMaterials = []

function read(key, fallback = []) {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) : fallback
  } catch {
    return fallback
  }
}

function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value))
}

function mergeById(current = [], incoming = []) {
  const items = new Map(current.map((item) => [item.id, item]))
  incoming.forEach((item) => items.set(item.id || createId(), item))
  return [...items.values()].sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
}

export function readTempDraft() {
  return read(TEMP_DRAFT_KEY, null)
}

export function saveTempDraft(draft) {
  write(TEMP_DRAFT_KEY, { ...draft, autoSavedAt: now() })
  return readTempDraft()
}

export function clearTempDraft() {
  localStorage.removeItem(TEMP_DRAFT_KEY)
}

export function formatDate(value, withTime = false) {
  if (!value) return '暂无记录'
  const date = new Date(value)
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date)
}

export function daysFrom(value) {
  if (!value) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(value)
  target.setHours(0, 0, 0, 0)
  return Math.floor((today - target) / 86400000)
}

export function isToday(value) {
  return daysFrom(value) === 0
}

export function getDataMode() {
  return localStorage.getItem(DATA_MODE_KEY) || 'database'
}

export function setDataMode(mode) {
  if (!['legacy', 'database'].includes(mode)) throw new Error('未知的数据模式')
  localStorage.setItem(DATA_MODE_KEY, mode)
}

export function useLegacyContentStore() {
  const [materials, setMaterials] = useState(() => read(MATERIALS_KEY, starterMaterials))
  const [drafts, setDrafts] = useState(() => read(DRAFTS_KEY))
  const [checkins, setCheckins] = useState(() => read(CHECKINS_KEY))
  const [assetPlan, setAssetPlan] = useState(() => read(ASSET_PLAN_KEY, {
    savings: '',
    monthlyIncome: '',
    monthlyExpense: '',
    highInterestDebt: '',
    horizon: '1-3年',
    risk: '稳健',
  }))

  const commitMaterials = (next) => {
    setMaterials(next)
    write(MATERIALS_KEY, next)
  }

  const commitDrafts = (next) => {
    setDrafts(next)
    write(DRAFTS_KEY, next)
  }

  const commitCheckins = (next) => {
    setCheckins(next)
    write(CHECKINS_KEY, next)
  }

  const saveAssetPlan = (next) => {
    setAssetPlan(next)
    write(ASSET_PLAN_KEY, next)
  }

  const saveMaterial = (material) => {
    const timestamp = now()
    if (material.id) {
      commitMaterials(materials.map((item) => item.id === material.id
        ? { ...item, ...material, updatedAt: timestamp }
        : item))
      return
    }
    commitMaterials([{ ...material, id: createId(), createdAt: timestamp, updatedAt: timestamp }, ...materials])
    recordCheckin('记录素材')
  }

  const deleteMaterial = (id) => commitMaterials(materials.filter((item) => item.id !== id))

  const importMaterials = (items) => {
    const timestamp = now()
    const next = items.map((item) => ({
      ...item,
      id: item.id || createId(),
      createdAt: item.createdAt || timestamp,
      updatedAt: item.updatedAt || timestamp,
    }))
    const existingIds = new Set(materials.map((item) => item.id))
    const uniqueItems = next.filter((item) => !existingIds.has(item.id))
    commitMaterials([...uniqueItems, ...materials])
    recordCheckin(`导入 ${uniqueItems.length} 条素材`)
    return uniqueItems.length
  }

  const saveDraft = (draft) => {
    const timestamp = now()
    let saved
    if (draft.id) {
      const current = drafts.find((item) => item.id === draft.id)
      saved = { ...current, ...draft, updatedAt: timestamp }
      commitDrafts(drafts.map((item) => item.id === draft.id ? saved : item))
    } else {
      saved = { ...draft, id: createId(), createdAt: timestamp, updatedAt: timestamp }
      commitDrafts([saved, ...drafts])
    }
    recordCheckin(saved.status === '已发布' ? '发布内容' : '保存草稿')
    return saved
  }

  const deleteDraft = (draft) => {
    const id = typeof draft === 'string' ? draft : draft.id
    commitDrafts(drafts.filter((item) => item.id !== id))
  }

  const createBackup = () => ({
    app: '写作工作台 · 演示版',
    version: BACKUP_VERSION,
    exportedAt: now(),
    materials,
    drafts,
    checkins,
    tags: [...new Set([...materials.flatMap((item) => item.tags || []), ...drafts.flatMap((item) => item.tags || [])])].sort(),
    temporaryDraft: readTempDraft(),
    assetPlan,
    temporaryDraft: readTempDraft(),
    saveTemporaryDraft: saveTempDraft,
    clearTemporaryDraft: clearTempDraft,
  })

  const restoreBackup = (backup, mode = 'merge') => {
    if (!backup || !Array.isArray(backup.materials) || !Array.isArray(backup.drafts) || !Array.isArray(backup.checkins)) {
      throw new Error('备份文件格式不正确')
    }
    const nextMaterials = mode === 'replace' ? backup.materials : mergeById(materials, backup.materials)
    const nextDrafts = mode === 'replace' ? backup.drafts : mergeById(drafts, backup.drafts)
    const nextCheckins = mode === 'replace' ? backup.checkins : mergeById(checkins, backup.checkins).slice(0, 60)
    commitMaterials(nextMaterials)
    commitDrafts(nextDrafts)
    commitCheckins(nextCheckins)
    if (backup.temporaryDraft) saveTempDraft(backup.temporaryDraft)
    return { materials: nextMaterials.length, drafts: nextDrafts.length, checkins: nextCheckins.length }
  }

  const recordCheckin = (action) => {
    const entry = { id: createId(), action, createdAt: now() }
    commitCheckins([entry, ...checkins].slice(0, 60))
  }

  const stats = useMemo(() => {
    const updates = [...materials, ...drafts].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    const published = drafts
      .filter((draft) => draft.status === '已发布')
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    return {
      lastSaved: updates[0]?.updatedAt,
      lastPublished: published[0]?.updatedAt,
      wroteToday: updates.some((item) => isToday(item.updatedAt)),
      publishGap: published[0] ? daysFrom(published[0].updatedAt) : null,
    }
  }, [materials, drafts])

  return {
    materials,
    drafts,
    checkins,
    stats,
    saveMaterial,
    deleteMaterial,
    importMaterials,
    saveDraft,
    deleteDraft,
    assetPlan,
    saveAssetPlan,
    temporaryDraft: readTempDraft(),
    saveTemporaryDraft: saveTempDraft,
    clearTemporaryDraft: clearTempDraft,
    createBackup,
    restoreBackup,
  }
}

export function useContentStore() {
  return useDatabaseContentStore()
}

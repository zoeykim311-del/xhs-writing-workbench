export const LEGACY_TEMP_DRAFT_ID = 'temporary-draft-default'
export const TEMP_DRAFT_PREFIX = 'temporary-draft-'

export function isTemporaryDraftId(id) {
  return typeof id === 'string' && (id === LEGACY_TEMP_DRAFT_ID || id.startsWith(TEMP_DRAFT_PREFIX))
}

export function createTemporaryDraftId() {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  return `${TEMP_DRAFT_PREFIX}${suffix}`
}

export function toTemporaryDraftPayload(item = {}) {
  const {
    id,
    _recordId,
    _recordVersion,
    _tempRecordId,
    createdAt,
    updatedAt,
    sourceDraftId,
    sourceRecordVersion,
    sourceCreatedAt,
    sourceUpdatedAt,
    ...content
  } = item
  const officialId = !isTemporaryDraftId(id) && id ? id : (!isTemporaryDraftId(sourceDraftId) ? sourceDraftId : null)

  return {
    ...content,
    sourceDraftId: officialId || null,
    sourceRecordVersion: _recordVersion ?? sourceRecordVersion ?? null,
    sourceCreatedAt: createdAt ?? sourceCreatedAt ?? null,
    sourceUpdatedAt: updatedAt ?? sourceUpdatedAt ?? null,
  }
}

export function restoreTemporaryDraft(item = {}, fallback = {}) {
  const {
    id: storedId,
    _recordId,
    _recordVersion,
    _tempRecordId,
    sourceDraftId,
    sourceRecordVersion,
    sourceCreatedAt,
    sourceUpdatedAt,
    autoSavedAt,
    ...content
  } = item
  const restoredId = !isTemporaryDraftId(sourceDraftId) && sourceDraftId
    ? sourceDraftId
    : (!isTemporaryDraftId(storedId) && storedId ? storedId : fallback.id)
  const sameDraft = Boolean(restoredId && fallback.id === restoredId)

  return {
    ...(sameDraft ? fallback : {}),
    ...content,
    ...(restoredId ? { id: restoredId } : {}),
    ...(sourceCreatedAt || (sameDraft && fallback.createdAt) ? { createdAt: sourceCreatedAt || fallback.createdAt } : {}),
    ...(sourceUpdatedAt || (sameDraft && fallback.updatedAt) ? { updatedAt: sourceUpdatedAt || fallback.updatedAt } : {}),
    ...(sourceRecordVersion != null || (sameDraft && fallback._recordVersion != null)
      ? { _recordVersion: sourceRecordVersion ?? fallback._recordVersion }
      : {}),
    autoSavedAt,
  }
}

export function toPersistedDraft(form = {}, tags = []) {
  const {
    tagText,
    autoSavedAt,
    sourceDraftId,
    sourceRecordVersion,
    sourceCreatedAt,
    sourceUpdatedAt,
    _recordId,
    _tempRecordId,
    ...draft
  } = form

  if (isTemporaryDraftId(draft.id)) delete draft.id
  return { ...draft, tags }
}

export function draftFingerprint(value = {}) {
  return JSON.stringify({
    id: value.id || null,
    title: value.title || '',
    content: value.content || '',
    status: value.status || '',
    tags: value.tags || [],
  })
}

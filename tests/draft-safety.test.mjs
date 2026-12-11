import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LEGACY_TEMP_DRAFT_ID,
  createTemporaryDraftId,
  restoreTemporaryDraft,
  toPersistedDraft,
  toTemporaryDraftPayload,
} from '../src/draftSafety.js'
import { assertSafeDraftDelete, assertSafeRecordWrite } from '../server/recordSafety.mjs'

test('recovered legacy temporary draft cannot keep the temporary record id', () => {
  const recovered = restoreTemporaryDraft({
    id: LEGACY_TEMP_DRAFT_ID,
    title: '长文',
    content: '正文'.repeat(800),
    tags: [],
  })
  const persisted = toPersistedDraft(recovered, [])

  assert.equal(persisted.id, undefined)
  assert.equal(persisted.content.length, 1600)
})

test('temporary draft remembers its source draft without replacing its identity', () => {
  const temporary = toTemporaryDraftPayload({
    id: 'draft-123',
    _recordVersion: 7,
    createdAt: '2026-01-01T00:00:00.000Z',
    title: '原稿',
    content: '新内容',
    tags: [],
  })
  const restored = restoreTemporaryDraft({ ...temporary, _tempRecordId: createTemporaryDraftId() })

  assert.equal(temporary.id, undefined)
  assert.equal(temporary.sourceDraftId, 'draft-123')
  assert.equal(restored.id, 'draft-123')
  assert.equal(restored._recordVersion, 7)
})

test('server rejects changing a temporary record into a formal draft', () => {
  assert.throws(
    () => assertSafeRecordWrite({ entityType: 'temp-draft', version: 12 }, { entityType: 'draft', baseVersion: 12 }),
    (error) => error.code === 'RECORD_TYPE_CONFLICT' && error.statusCode === 409,
  )
})

test('server rejects an older browser tab but accepts the latest draft version', () => {
  assert.throws(
    () => assertSafeRecordWrite({ entityType: 'draft', version: 5 }, { entityType: 'draft', baseVersion: 4 }),
    (error) => error.code === 'STALE_DRAFT_VERSION' && error.statusCode === 409,
  )
  assert.doesNotThrow(() => assertSafeRecordWrite({ entityType: 'draft', version: 5 }, { entityType: 'draft', baseVersion: 5 }))
})

test('server prevents a stale browser tab from deleting a newer draft', () => {
  assert.throws(
    () => assertSafeDraftDelete({ entityType: 'draft', version: 9 }, 8),
    (error) => error.code === 'STALE_DRAFT_VERSION' && error.statusCode === 409,
  )
  assert.doesNotThrow(() => assertSafeDraftDelete({ entityType: 'draft', version: 9 }, 9))
})

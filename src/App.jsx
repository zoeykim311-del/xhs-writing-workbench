import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckinCalendar, DraftCard, EmptyState, MaterialCard, Metric, Modal, ReminderCard, SectionTitle, Tag } from './components.jsx'
import { Icon } from './icons.jsx'
import { clearTempDraft, formatDate, readTempDraft, saveTempDraft, useContentStore } from './storage.js'
import { PublishPage } from './publishPage.jsx'
import { createTemporaryDraftId, draftFingerprint, restoreTemporaryDraft, toPersistedDraft } from './draftSafety.js'

const contentPages = [
  ['home', '首页', 'home'],
  ['materials', '素材库', 'library'],
  ['writing', '灵感写作', 'write'],
  ['reminders', '更新督促', 'remind'],
  ['publish', '发布', 'publish'],
]
const pages = contentPages

const initialMaterial = { title: '', content: '', source: '灵感', tags: [] }
const initialDraft = { title: '', content: '', status: '草稿', tags: [] }
const statuses = ['草稿', '待发布', '已发布']
const materialSections = [
  ['xiaohongshu', '小红书笔记', '已经发布过的内容，适合复盘和二次改写。'],
  ['weread', '微信读书笔记', '划线和个人想法，适合继续发展成新选题。'],
  ['personal', '我的灵感', '手动记录和粘贴导入的零散素材。'],
  ['handwritten', '我的手记', '按日期收录的日记随想，保留每一天当时的记录。'],
]
const topicRules = [
  ['城市观察', ['城市', '散步', '街道', '地图']],
  ['生活方式', ['早餐', '生活', '阳台', '植物']],
  ['社区活动', ['社区', '交换', '旧物']],
  ['阅读空间', ['图书馆', '阅读', '书店']],
  ['内容创作', ['内容', '创作', '写作', '选题']],
]

function parseTags(value) {
  return value.split(/[,，\s#]+/).map((tag) => tag.trim()).filter(Boolean)
}

function countText(items) {
  return items.reduce((total, item) => total + (item.content || '').trim().length, 0)
}

function getMaterialSection(item) {
  if (item.source === '我的小红书笔记') return 'xiaohongshu'
  if (item.source?.startsWith('微信读书')) return 'weread'
  if (item.source === '我的手记') return 'handwritten'
  return 'personal'
}

function getTopic(item) {
  const text = `${item.title} ${item.content} ${item.tags.join(' ')}`.toLowerCase()
  return topicRules.find(([, keywords]) => keywords.some((keyword) => text.includes(keyword)))?.[0] || '其他'
}

function getPageFromHash() {
  const page = window.location.hash.slice(1).split('/')[0] || 'home'
  return pages.some(([id]) => id === page) ? page : 'home'
}

function App() {
  const store = useContentStore()
  const [page, setPage] = useState(getPageFromHash)
  const [materialEditor, setMaterialEditor] = useState(null)
  const [draftEditor, setDraftEditor] = useState(null)
  const [workspaceName, setWorkspaceName] = useState('写作工作台 · 演示版')
  const [publishDirty, setPublishDirty] = useState(false)
  const [publishDraftId, setPublishDraftId] = useState(getPublishDraftIdFromHash)
  const pageRef = useRef(page)
  const publishDirtyRef = useRef(publishDirty)
  const lastHashRef = useRef(window.location.hash || '#home')

  useEffect(() => { pageRef.current = page }, [page])
  useEffect(() => { publishDirtyRef.current = publishDirty }, [publishDirty])

  useEffect(() => {
    fetch('/api/settings/workspace-name').then((response) => response.ok ? response.json() : null).then((data) => { if (data?.value) setWorkspaceName(data.value) }).catch(() => {})
  }, [])
  useEffect(() => { document.title = workspaceName }, [workspaceName])
  const editWorkspaceName = async () => {
    const value = window.prompt('修改工作台名称（最多 50 个字符）', workspaceName)
    if (value === null) return
    const next = value.trim()
    if (!next || Array.from(next).length > 50) return window.alert('名称不能为空，且最多 50 个字符。')
    try {
      const response = await fetch('/api/settings/workspace-name', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: next }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setWorkspaceName(data.value)
    } catch (error) { window.alert(`名称保存失败：${error.message}`) }
  }


  const navigate = (next) => {
    const nextPage = next.split('/')[0]
    if (pageRef.current === 'publish' && nextPage !== 'publish' && publishDirtyRef.current && !window.confirm('当前发布工作区有未保存内容，离开后将丢失。是否继续离开？')) return false
    lastHashRef.current = `#${next}`
    window.location.hash = next
    if (nextPage === 'publish') setPublishDraftId(getPublishDraftIdFromHash())
    setPage(nextPage)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return true
  }

  useEffect(() => {
    const syncPage = () => {
      const nextPage = getPageFromHash()
      if (pageRef.current === 'publish' && nextPage !== 'publish' && publishDirtyRef.current && !window.confirm('当前发布工作区有未保存内容，离开后将丢失。是否继续离开？')) {
        window.history.replaceState(null, '', lastHashRef.current)
        return
      }
      lastHashRef.current = window.location.hash || '#home'
      if (nextPage === 'publish') setPublishDraftId(getPublishDraftIdFromHash())
      setPage(nextPage)
    }
    window.addEventListener('hashchange', syncPage)
    return () => window.removeEventListener('hashchange', syncPage)
  }, [])

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">写</div>
          <div><strong>{workspaceName}</strong><button className="text-button muted" onClick={editWorkspaceName} aria-label="修改工作台名称">编辑</button><span>个人内容创作库</span></div>
        </div>
        <nav>
          <div className="nav-group">
            <span className="nav-group-title">内容创作</span>
            {contentPages.map(([id, label, icon]) => (
              <button key={id} className={page === id ? 'selected' : ''} onMouseDown={() => navigate(id)}>
                <Icon name={icon} />{label}
              </button>
            ))}
          </div>
        </nav>
        <div className="sidebar-note">
          <span>今日小目标</span>
          <strong>{store.stats.wroteToday ? '已经留下记录' : '写下一个念头'}</strong>
          <p>先写下来，再慢慢变好。</p>
        </div>
      </aside>

      <main className="main-content">
        <header className="mobile-header">
          <div className="brand"><div className="brand-mark">写</div><strong>{workspaceName}</strong></div>
          <div className="mobile-header-actions">
            <button aria-label="新增素材" onClick={() => setMaterialEditor(initialMaterial)}><Icon name="plus" /></button>
          </div>
        </header>
        {store.loading && <div className="card">正在连接本地 SQLite 数据服务…</div>}
        {store.error && <div className="card"><strong>{store.error}</strong><p>当前没有切回 localStorage，也没有显示为空数据。请确认展示版 API 已在本机 5184 端口启动。</p><button className="button ghost" onClick={store.reload}>重新连接</button></div>}
        {page === 'home' && <HomePage store={store} navigate={navigate} setMaterialEditor={setMaterialEditor} setDraftEditor={setDraftEditor} />}
        {page === 'materials' && <MaterialsPage store={store} setMaterialEditor={setMaterialEditor} />}
        {page === 'writing' && <WritingPage store={store} setDraftEditor={setDraftEditor} />}
        {page === 'publish' && <PublishPage drafts={store.drafts} draftId={publishDraftId} onNavigate={navigate} saveDraft={store.saveDraft} onDirtyChange={setPublishDirty} />}
        {page === 'reminders' && <RemindersPage store={store} navigate={navigate} />}
      </main>

      <nav className="mobile-nav">
        {contentPages.map(([id, label, icon]) => (
          <button key={id} className={page === id ? 'selected' : ''} onMouseDown={() => navigate(id)}>
            <Icon name={icon} /><span>{label}</span>
          </button>
        ))}
      </nav>

      {materialEditor && (
        <MaterialEditor
          value={materialEditor}
          onClose={() => setMaterialEditor(null)}
          onSave={store.saveMaterial}
        />
      )}
      {draftEditor && (
        <DraftEditor
          value={draftEditor}
          temporaryDraft={store.temporaryDraft}
          temporaryDrafts={store.temporaryDrafts}
          onSaveTemporary={store.saveTemporaryDraft}
          onClearTemporary={store.clearTemporaryDraft}
          onClose={() => setDraftEditor(null)}
          onSave={store.saveDraft}
          onSaveAndPublish={store.saveDraft}
          onGoPublish={(id) => {
            setDraftEditor(null)
            navigate(`publish/${encodeURIComponent(id)}`)
          }}
        />
      )}
    </div>
  )
}

function getPublishDraftIdFromHash() {
  const [, draftId] = window.location.hash.slice(1).split('/')
  return getPageFromHash() === 'publish' && draftId ? decodeURIComponent(draftId) : ''
}

function getDraftStatus(draft) {
  return draft?.status === '灵感' || !draft?.status ? '草稿' : draft.status
}

function HomePage({ store, navigate, setMaterialEditor, setDraftEditor }) {
  const recentMaterials = [...store.materials].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 3)
  const recentDrafts = [...store.drafts].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 3)
  return (
    <>
      <div className="page-heading home-heading">
        <div>
          <p className="eyebrow">{new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}</p>
          <h1>今天，想写点什么？</h1>
          <p>把零散的念头留下来，它会在合适的时候长成一篇内容。</p>
        </div>
        <button className="button primary" onClick={() => setMaterialEditor(initialMaterial)}><Icon name="plus" /> 快速新增素材</button>
      </div>

      <section className="hero-grid">
        <div className="writing-hero card">
          <p className="eyebrow">今日写作</p>
          <h2>先写下一个不成熟的念头</h2>
          <p>不要求完整，也不用立刻发布。标题、情绪、一个生活片段都可以。</p>
          <button className="button dark" onClick={() => { navigate('writing'); setDraftEditor(initialDraft) }}>开始写作 <Icon name="arrow" /></button>
        </div>
        <ReminderCard stats={store.stats} compact />
      </section>

      <section className="overview-row">
        <Metric value={store.materials.length} label="条素材" />
        <Metric value={store.drafts.length} label="篇草稿" />
        <Metric value={store.drafts.filter((draft) => draft.status === '已发布').length} label="篇已发布" accent />
      </section>

      <section className="content-section">
        <SectionTitle eyebrow="灵感储备" title="最近保存的素材" action="查看全部" onAction={() => navigate('materials')} />
        <div className="card-grid">{recentMaterials.map((item) => <MaterialCard key={item.id} item={item} />)}</div>
      </section>

      <section className="content-section">
        <SectionTitle eyebrow="正在生长" title="最近的草稿" action="去写作台" onAction={() => navigate('writing')} />
        {recentDrafts.length
          ? <div className="card-grid">{recentDrafts.map((item) => <DraftCard key={item.id} item={item} onOpen={setDraftEditor} />)}</div>
          : <EmptyState title="还没有草稿" text="从一个标题开始就很好。" action="写下第一个念头" onAction={() => setDraftEditor(initialDraft)} />}
      </section>
    </>
  )
}

function MaterialsPage({ store, setMaterialEditor }) {
  const [query, setQuery] = useState('')
  const [section, setSection] = useState(() => window.location.hash.split('/')[1] || 'personal')
  const [activeTopic, setActiveTopic] = useState('')
  const [visibleCount, setVisibleCount] = useState(24)
  const [selectedMaterial, setSelectedMaterial] = useState(null)
  const xhsMaterials = store.materials.filter((item) => getMaterialSection(item) === 'xiaohongshu')
  const xhsWords = countText(xhsMaterials)
  const draftWords = countText(store.drafts)
  useEffect(() => {
    const syncSection = () => {
      const next = window.location.hash.split('/')[1]
      if (next) setSection(next)
    }
    window.addEventListener('hashchange', syncSection)
    syncSection()
    return () => window.removeEventListener('hashchange', syncSection)
  }, [])
  const counts = useMemo(() => Object.fromEntries(materialSections.map(([id]) => [id, store.materials.filter((item) => getMaterialSection(item) === id).length])), [store.materials])
  const sectionMaterials = store.materials.filter((item) => getMaterialSection(item) === section)
  const topics = useMemo(() => {
    const topicCounts = sectionMaterials.reduce((result, item) => {
      const topic = getTopic(item)
      result[topic] = (result[topic] || 0) + 1
      return result
    }, {})
    return Object.entries(topicCounts).sort((a, b) => b[1] - a[1])
  }, [section, store.materials])
  const results = sectionMaterials.filter((item) => {
    const searchHit = `${item.title} ${item.content} ${item.source} ${item.tags.join(' ')}`.toLowerCase().includes(query.toLowerCase())
    return searchHit && (!activeTopic || getTopic(item) === activeTopic)
  })
  const visibleResults = results.slice(0, visibleCount)
  const changeSection = (next) => {
    window.location.hash = `materials/${next}`
    setSection(next)
    setActiveTopic('')
    setVisibleCount(24)
  }
  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">Material Library</p><h1>素材库</h1><p>收下每一个值得继续发展的念头。</p></div>
        <button className="button primary" onClick={() => setMaterialEditor(initialMaterial)}><Icon name="plus" /> 新增素材</button>
      </div>
      <section className="word-overview" aria-label="内容字数统计">
        <div className="word-stat featured"><span>创作总字数</span><strong>{(xhsWords + draftWords).toLocaleString('zh-CN')}</strong><small>仅小红书笔记 + 灵感写作</small></div>
        <div className="word-stat"><span>小红书笔记</span><strong>{xhsWords.toLocaleString('zh-CN')}</strong><small>{xhsMaterials.length} 篇内容</small></div>
        <div className="word-stat"><span>草稿字数</span><strong>{draftWords.toLocaleString('zh-CN')}</strong><small>{store.drafts.length} 篇草稿</small></div>
      </section>
      <div className="material-sections">
        {materialSections.map(([id, label, description]) => (
          <a key={id} href={`#materials/${id}`} className={`material-section-card ${section === id ? 'active' : ''}`} onMouseDown={() => changeSection(id)}>
            <strong>{label}</strong>
            <span>{counts[id]} 条</span>
            <p>{description}</p>
          </a>
        ))}
      </div>
      <div className="filter-panel card">
        <label className="search-box"><Icon name="search" /><input placeholder="搜索标题、正文、来源或标签" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="tag-list filter-tags">
          <Tag active={!activeTopic} onClick={() => setActiveTopic('')}>全部话题</Tag>
          {topics.map(([topic, count]) => <Tag key={topic} active={activeTopic === topic} onClick={() => { setActiveTopic(topic); setVisibleCount(24) }}>{topic} · {count}</Tag>)}
        </div>
      </div>
      <div className="result-line">共 {results.length} 条 · 当前显示 {Math.min(visibleCount, results.length)} 条</div>
      {results.length
        ? <>
          <div className="card-grid materials-grid">{visibleResults.map((item) => <MaterialCard key={item.id} item={{ ...item, compact: true, displayTags: [getTopic(item)] }} onOpen={setSelectedMaterial} onEdit={setMaterialEditor} onDelete={store.deleteMaterial} />)}</div>
          {visibleCount < results.length && <div className="load-more"><button className="button ghost" onMouseDown={() => setVisibleCount((count) => count + 24)}>继续加载</button></div>}
        </>
        : <EmptyState title="没有找到相关素材" text="换一个关键词，或者先记录一个新的念头。" action="新增素材" onAction={() => setMaterialEditor(initialMaterial)} />}
      {selectedMaterial && <MaterialReader item={selectedMaterial} onClose={() => setSelectedMaterial(null)} />}
    </>
  )
}

function MaterialReader({ item, onClose }) {
  return (
    <Modal title="阅读全文" onClose={onClose} wide>
      <article className="material-reader">
        <div className="reader-meta">
          <span>{item.source || '未分类'}</span>
          <span>{formatDate(item.updatedAt, true)}</span>
        </div>
        <h2>{item.title}</h2>
        {!!item.tags?.length && <div className="tag-list">{item.tags.map((tag) => <span className="mini-tag" key={tag}>#{tag}</span>)}</div>}
        <div className="reader-content">{item.content}</div>
      </article>
    </Modal>
  )
}

function WritingPage({ store, setDraftEditor }) {
  const [status, setStatus] = useState('')
  const drafts = store.drafts.filter((draft) => !status || getDraftStatus(draft) === status)
  const xhsWords = countText(store.materials.filter((item) => getMaterialSection(item) === 'xiaohongshu'))
  const draftWords = countText(store.drafts)
  const deleteDraft = async (draft) => {
    if (!window.confirm(`确定删除“${draft.title || '未命名草稿'}”吗？删除后不会立即从数据库历史中抹除。`)) return
    try { await store.deleteDraft(draft) } catch (error) { window.alert(`删除失败：${error.message}`) }
  }
  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">Writing Desk</p><h1>灵感写作台</h1><p>不必一次写完，先让内容有一个落脚的地方。</p></div>
          <button className="button primary" onMouseDown={() => setDraftEditor(initialDraft)}><Icon name="plus" /> 新建草稿</button>
      </div>
      <section className="word-overview" aria-label="写作字数统计">
        <div className="word-stat featured"><span>创作总字数</span><strong>{(xhsWords + draftWords).toLocaleString('zh-CN')}</strong><small>不含微信读书笔记</small></div>
        <div className="word-stat"><span>草稿字数</span><strong>{draftWords.toLocaleString('zh-CN')}</strong><small>{store.drafts.length} 篇草稿</small></div>
        <div className="word-stat"><span>当前列表</span><strong>{countText(drafts).toLocaleString('zh-CN')}</strong><small>{drafts.length} 篇内容</small></div>
      </section>
      <div className="writing-toolbar">
        {['', ...statuses].map((item) => <Tag key={item || 'all'} active={status === item} onClick={() => setStatus(item)}>{item || '全部草稿'}</Tag>)}
      </div>
      {drafts.length
        ? <div className="card-grid">{drafts.map((item) => <DraftCard key={item.id} item={item} onOpen={setDraftEditor} onDelete={deleteDraft} />)}</div>
        : <EmptyState title="这一栏还是空的" text="从一个标题、一句牢骚，或者一个突然想到的切口开始。" action="开始写作" onAction={() => setDraftEditor(initialDraft)} />}
    </>
  )
}

function RemindersPage({ store, navigate }) {
  const recent = store.checkins.slice(0, 8)
  return (
    <div className="reminders-page">
      <div className="page-heading">
        <div><p className="eyebrow">Gentle Reminder</p><h1>更新督促</h1><p>不是催促自己日更，只是不让想写的事悄悄搁浅。</p></div>
      </div>
      <ReminderCard stats={store.stats} />
      <section className="overview-row reminder-overview">
        <Metric value={formatDate(store.stats.lastSaved)} label="最近保存内容" />
        <Metric value={formatDate(store.stats.lastPublished)} label="最近标记发布" />
        <Metric value={store.stats.publishGap === null ? '—' : store.stats.publishGap} label="距上次发布天数" accent />
      </section>
      <section className="content-section card checkin-card">
        <SectionTitle eyebrow="Monthly Rhythm" title="更新日历" />
        <CheckinCalendar checkins={store.checkins} />
        <div className="calendar-legend"><span>少</span><i className="level-0" /><i className="level-1" /><i className="level-2" /><i className="level-3" /><span>多</span></div>
      </section>
      <section className="content-section">
        <SectionTitle eyebrow="最近动态" title="留下过的痕迹" />
        {recent.length ? <div className="activity-list card">{recent.map((entry) => <div key={entry.id}><span className="activity-dot" /><strong>{entry.action}</strong><time>{formatDate(entry.createdAt, true)}</time></div>)}</div> : <EmptyState title="还没有打卡记录" text="新增素材或保存草稿后，这里会自动留下记录。" />}
      </section>
      <button className="button dark" onClick={() => navigate('materials')}>从素材库挑一条改写 <Icon name="arrow" /></button>
    </div>
  )
}

function MaterialEditor({ value, onClose, onSave }) {
  const [form, setForm] = useState({ ...value, tagText: value.tags.join(', ') })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const savingRef = useRef(false)
  const requestClose = () => { if (!savingRef.current) onClose() }
  const submit = async (event) => {
    event.preventDefault()
    if (savingRef.current || !form.title.trim() || !form.content.trim()) return
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    try {
      await onSave({ ...form, title: form.title.trim(), content: form.content.trim(), tags: parseTags(form.tagText) })
      onClose()
    } catch (error) {
      setSaveError(`保存失败：${error.message || '请检查本地数据服务后重试。'}`)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  return (
    <Modal title={form.id ? '编辑素材' : '新增素材'} onClose={requestClose} wide>
      <form className="editor-form" onSubmit={submit}>
        <label className="field"><span>标题</span><input autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="一句话概括这条素材" /></label>
        <label className="field"><span>正文</span><textarea rows="10" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} placeholder="摘录、观点、生活片段，或者一个还没想清楚的问题。" /></label>
        <div className="inline-fields">
          <label className="field"><span>来源</span><input value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} placeholder="微信读书、自己的笔记、灵感…" /></label>
          <label className="field"><span>标签</span><input value={form.tagText} onChange={(event) => setForm({ ...form, tagText: event.target.value })} placeholder="用逗号分隔" /></label>
        </div>
        {saveError && <p className="draft-save-error" role="alert">{saveError} 当前编辑内容仍保留在页面中。</p>}
        <div className="form-actions"><button type="button" className="button ghost" onClick={requestClose} disabled={saving}>取消</button><button className="button primary" disabled={saving}>{saving ? '正在保存…' : '保存素材'}</button></div>
      </form>
    </Modal>
  )
}

function DraftEditor({ value, temporaryDraft, temporaryDrafts = [], onSaveTemporary, onClearTemporary, onClose, onSave, onSaveAndPublish, onGoPublish }) {
  const [form, setForm] = useState({ ...value, tagText: (value.tags || []).join(', ') })
  const [autoSavedAt, setAutoSavedAt] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [recoverables, setRecoverables] = useState(() => {
    if (temporaryDrafts.length) {
      return temporaryDrafts.filter((item) => draftFingerprint(restoreTemporaryDraft(item, value)) !== draftFingerprint(value))
    }
    const fallback = temporaryDraft || readTempDraft()
    return fallback && draftFingerprint(restoreTemporaryDraft(fallback, value)) !== draftFingerprint(value) ? [fallback] : []
  })
  const [selectedRecoveryId, setSelectedRecoveryId] = useState(() => temporaryDrafts[0]?._tempRecordId || '')
  const formRef = useRef(form)
  const tempRecordIdRef = useRef(createTemporaryDraftId())
  const tempExistsRef = useRef(false)
  const autoSaveInFlightRef = useRef(false)
  const lastAutoSavedFingerprintRef = useRef('')
  const allowCloseRef = useRef(false)
  const initialFingerprintRef = useRef(draftFingerprint(value))
  const recoverable = recoverables.find((item) => item._tempRecordId === selectedRecoveryId) || recoverables[0] || null
  const currentFingerprint = draftFingerprint({ ...form, tags: parseTags(form.tagText) })
  const isDirty = currentFingerprint !== initialFingerprintRef.current

  useEffect(() => { formRef.current = form }, [form])
  useEffect(() => {
    const warnBeforeUnload = (event) => {
      const current = formRef.current
      if (draftFingerprint({ ...current, tags: parseTags(current.tagText) }) === initialFingerprintRef.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [])
  useEffect(() => {
    const timer = setInterval(async () => {
      const current = formRef.current
      if (!current.title.trim() && !current.content.trim()) return
      const fingerprint = draftFingerprint({ ...current, tags: parseTags(current.tagText) })
      if (fingerprint === initialFingerprintRef.current || fingerprint === lastAutoSavedFingerprintRef.current || autoSaveInFlightRef.current) return
      autoSaveInFlightRef.current = true
      try {
        const saved = { ...current, tags: parseTags(current.tagText), autoSavedAt: new Date().toISOString() }
        const result = onSaveTemporary
          ? await onSaveTemporary(saved, tempRecordIdRef.current)
          : saveTempDraft(saved)
        tempExistsRef.current = true
        lastAutoSavedFingerprintRef.current = fingerprint
        setAutoSavedAt(result?.autoSavedAt || saved.autoSavedAt)
        setSaveError('')
      } catch (error) {
        setSaveError(`自动保存失败：${error.message}`)
      } finally {
        autoSaveInFlightRef.current = false
      }
    }, 10000)
    return () => clearInterval(timer)
  }, [onSaveTemporary])

  const recoverTemporaryDraft = () => {
    if (!recoverable) return
    const restored = restoreTemporaryDraft(recoverable, value)
    setForm({ ...restored, tagText: (restored.tags || []).join(', ') })
    setAutoSavedAt(recoverable.autoSavedAt)
    if (recoverable._tempRecordId) {
      tempRecordIdRef.current = recoverable._tempRecordId
      tempExistsRef.current = true
    }
    setRecoverables([])
    setSaveError('')
  }

  const discardTemporaryDraft = async () => {
    if (!recoverable) return
    try {
      if (recoverable._tempRecordId && onClearTemporary) await onClearTemporary(recoverable._tempRecordId)
      else clearTempDraft()
      const remaining = recoverables.filter((item) => item !== recoverable)
      setRecoverables(remaining)
      setSelectedRecoveryId(remaining[0]?._tempRecordId || '')
    } catch (error) {
      setSaveError(`临时草稿处理失败：${error.message}`)
    }
  }

  const clearOwnTemporaryDraft = async () => {
    if (!tempExistsRef.current) return ''
    try {
      if (onClearTemporary) await onClearTemporary(tempRecordIdRef.current)
      else clearTempDraft()
      tempExistsRef.current = false
      return ''
    } catch (error) {
      return error.message
    }
  }
  const savedValue = () => toPersistedDraft(form, parseTags(form.tagText))
  const submit = async (event) => {
    event.preventDefault()
    if (!form.title.trim() && !form.content.trim()) return
    setSaving(true); setSaveError('')
    try {
      await onSave(savedValue())
      const cleanupError = await clearOwnTemporaryDraft()
      allowCloseRef.current = true
      if (cleanupError) window.alert(`草稿已经正式保存，但临时副本未能清理：${cleanupError}`)
      onClose()
    } catch (error) {
      setSaveError(`保存失败：${error.message}`)
    } finally {
      setSaving(false)
    }
  }
  const saveAndPublish = async () => {
    if (!form.title.trim() && !form.content.trim()) return
    setSaving(true); setSaveError('')
    try {
      const saved = await onSaveAndPublish(savedValue())
      const cleanupError = await clearOwnTemporaryDraft()
      allowCloseRef.current = true
      if (cleanupError) window.alert(`草稿已经正式保存，但临时副本未能清理：${cleanupError}`)
      onGoPublish(saved.id)
    } catch (error) {
      setSaveError(`保存失败：${error.message}`)
    } finally {
      setSaving(false)
    }
  }
  const requestClose = () => {
    if (!allowCloseRef.current && isDirty && !window.confirm('当前草稿有未正式保存的修改。临时稿会保留，但仍建议先保存。是否继续离开？')) return
    onClose()
  }
  const contentLength = form.content.trim().length
  return (
    <Modal title={form.id ? '继续写作' : '写下一个念头'} onClose={requestClose} wide>
        <form className="editor-form draft-editor" onSubmit={submit}>
          {recoverable && (
            <div className="draft-recovery">
              <div>
                <strong>检测到未正式保存的临时草稿，是否恢复？</strong>
                {recoverables.length > 1
                  ? <select value={recoverable._tempRecordId || ''} onChange={(event) => setSelectedRecoveryId(event.target.value)}>{recoverables.map((item, index) => <option key={item._tempRecordId || index} value={item._tempRecordId || ''}>{item.title || '未命名内容'} · {item.content?.trim().length || 0} 字 · {formatDate(item.autoSavedAt, true)}</option>)}</select>
                  : <span>{recoverable.title || '未命名内容'} · {recoverable.content?.trim().length || 0} 字 · {formatDate(recoverable.autoSavedAt, true)}</span>}
              </div>
              <div><button type="button" className="text-button" onClick={recoverTemporaryDraft}>恢复</button><button type="button" className="text-button muted" onClick={discardTemporaryDraft}>忽略这份</button></div>
            </div>
          )}
        {value.finalPublish && <div className="draft-final-summary"><div><strong>已有最终发布版</strong><span>{value.status === '已发布' ? `已发布于 ${formatDate(value.finalPublish.publishedAt, true)}` : '可在发布页查看或继续修改'}</span></div><button type="button" className="text-button" onClick={() => { if (!isDirty || window.confirm('当前草稿有未正式保存的修改，仍要离开并查看发布版吗？')) onGoPublish(value.id) }}>查看发布版</button></div>}
        <input className="draft-title-input" autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="先写一个标题，哪怕还不成熟" />
        <textarea rows="15" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} placeholder="从一句真实的话开始写。不要急着正确，也不要急着完整。" />
        <div className="word-count">当前 {contentLength} 字</div>
        <div className="inline-fields">
          <div className="field"><span>状态</span><strong className="draft-status-readonly">{getDraftStatus(value)}</strong></div>
          <label className="field"><span>标签</span><input value={form.tagText} onChange={(event) => setForm({ ...form, tagText: event.target.value })} placeholder="用逗号分隔" /></label>
        </div>
          {saveError && <p className="draft-save-error" role="alert">{saveError} 当前编辑内容仍保留在页面中，请不要关闭。</p>}
          <div className="form-actions draft-actions"><span className="autosave-status">{autoSavedAt ? `已自动保存于 ${new Date(autoSavedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}` : '修改后每隔 10 秒保存一份独立临时稿'}</span><button type="button" className="button ghost" onClick={requestClose} disabled={saving}>稍后再写</button><button type="button" className="button dark" onClick={saveAndPublish} disabled={saving}>{saving ? '正在保存…' : '保存并去发布'}</button><button className="button primary" disabled={saving}>{saving ? '正在保存…' : '保存草稿'}</button></div>
      </form>
    </Modal>
  )
}

export default App


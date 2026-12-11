import { useEffect, useMemo, useState } from 'react'
import { formatDate } from './storage.js'

const PROMPT_STORAGE_KEY = 'xhs-showcase-publish-prompt'
const CHATGPT_URL = 'https://chatgpt.com/'
const DEFAULT_PUBLISH_PROMPT = `请协助整理一篇原创小红书笔记。只基于提供的原稿工作，不编造经历、人物、数据或结论，也不要改写或覆盖本地原稿。

保留作者的核心观点和语气，梳理不清楚的逻辑，调整为适合手机阅读的段落。标题准确、有吸引力，避免夸张和标题党。

请返回 3～5 个标题候选，并按本次任务要求返回发布正文。直接发布模式使用 bodyWithHashtags；长文图文模式使用 body 和 200～500 字的 introWithHashtags。Hashtag 放在末尾，用两个空格分隔。

只返回合法的 JSON 对象，不要 Markdown 代码块或解释。示例：
{"titles":["标题一","标题二","标题三"],"bodyWithHashtags":"正文\n\n\n#标签一  #标签二"}`

const DIRECT_MODE = 'direct'
const LONG_IMAGE_MODE = 'long-image'
const blankPublish = () => ({ title: '', titles: [], content: '', intro: '', hashtags: [], publishMode: DIRECT_MODE, modeLocked: false })

function countContent(value) {
  return String(value || '').replace(/\s/g, '').length
}

function suggestedPublishMode(content) {
  return countContent(content) > 1000 ? LONG_IMAGE_MODE : DIRECT_MODE
}

function savedPublishMode(value) {
  if (value?.publishMode === DIRECT_MODE || value?.publishMode === LONG_IMAGE_MODE) return value.publishMode
  return value?.intro ? LONG_IMAGE_MODE : suggestedPublishMode(value?.content)
}

function publishModeLabel(mode) {
  return mode === LONG_IMAGE_MODE ? '长文图文' : '直接发布'
}

function clonePublish(value) {
  if (!value) return blankPublish()
  const publishMode = savedPublishMode(value)
  const directContent = splitIntroWithHashtags(value.content)
  return {
    title: value.title || '',
    titles: Array.isArray(value.titles) ? [...value.titles] : [],
    content: publishMode === DIRECT_MODE ? directContent.text : value.content || '',
    intro: publishMode === LONG_IMAGE_MODE ? formatIntroWithHashtags(value.intro, value.hashtags) : '',
    hashtags: publishMode === DIRECT_MODE ? (Array.isArray(value.hashtags) && value.hashtags.length ? [...value.hashtags] : directContent.hashtags) : [],
    publishMode,
    modeLocked: Boolean(value.publishMode),
  }
}

function parseHashtags(value) {
  return value.split(/[\s,，#]+/).map((tag) => tag.trim()).filter(Boolean)
}

function splitIntroWithHashtags(value) {
  const raw = String(value || '').trim()
  const tagStart = raw.search(/\n\s*#/) 
  if (tagStart < 0) return { text: raw, hashtags: [] }
  return { text: raw.slice(0, tagStart).trim(), hashtags: parseHashtags(raw.slice(tagStart)) }
}

function formatIntroWithHashtags(intro, legacyHashtags = []) {
  const { text, hashtags } = splitIntroWithHashtags(intro)
  const nextHashtags = hashtags.length ? hashtags : Array.isArray(legacyHashtags) ? legacyHashtags.map((tag) => String(tag).replace(/^#/, '').trim()).filter(Boolean) : []
  return nextHashtags.length ? `${text}\n\n\n${nextHashtags.map((tag) => `#${tag}`).join('  ')}`.trim() : text
}

function formatBodyWithHashtags(content, hashtags = []) {
  return formatIntroWithHashtags(content, hashtags)
}

function toFinalPublish(value, publishMode) {
  const intro = formatIntroWithHashtags(value.intro)
  const directContent = splitIntroWithHashtags(formatBodyWithHashtags(value.content, value.hashtags))
  return {
    title: value.title || '',
    content: publishMode === DIRECT_MODE ? directContent.text : value.content || '',
    intro: publishMode === DIRECT_MODE ? '' : intro,
    hashtags: publishMode === DIRECT_MODE ? directContent.hashtags : splitIntroWithHashtags(intro).hashtags,
    publishMode,
  }
}

function normalizeTitles(value) {
  const values = Array.isArray(value) ? value : [value]
  return values.map((title) => String(title || '').trim()).filter(Boolean).slice(0, 5)
}

function extractChatGptResult(raw) {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const source = (fenced ? fenced[1] : raw).trim()
  const start = source.indexOf('{')
  const end = source.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('没有找到 JSON 内容')
  const parsed = JSON.parse(source.slice(start, end + 1))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('返回内容不是对象')
  return parsed
}

function buildChatGptRequest({ prompt, draft, workingPublish, operation, publishMode }) {
  const isDirect = publishMode === DIRECT_MODE
  const fullResult = isDirect
    ? '请完成直接发布优化，并按约定 JSON 返回 titles、bodyWithHashtags。不要生成引子。'
    : '请完成长文图文优化，并按约定 JSON 返回 titles、body、introWithHashtags。引子正文必须 200～500 字；Hashtag 放在引子后三行空白之后，标签之间两个空格。'
  const operationInstructions = {
    full: fullResult,
    refine: '请基于当前发布工作区继续优化，不要回到从零重写；按约定 JSON 返回完整结果。',
    titles: '只优化标题。请只返回 {"titles":["标题1","标题2","标题3"]}，不要改正文或发布引子。',
    content: isDirect ? '只优化可直接发布的正文和末尾标签。请只返回 {"bodyWithHashtags":"正文\\n\\n\\n#标签1  #标签2"}。' : '只优化长文正文。请只返回 {"body":"优化后的完整正文"}，不要改标题或发布引子。',
    format: isDirect ? '只调整可直接发布的正文和末尾标签排版。请只返回 {"bodyWithHashtags":"重新排版后的正文\\n\\n\\n#标签1  #标签2"}。' : '只调整长文正文的手机阅读排版。请只返回 {"body":"重新排版后的原正文"}，不要改标题或发布引子。',
    voice: '请让当前发布版更像我的原稿口吻，减少 AI 腔，不新增事实；按约定 JSON 返回完整结果。',
    concise: '请在不删掉关键经历和原意的前提下，把当前发布版更精简；按约定 JSON 返回完整结果。',
  }
  const workspace = isDirect
    ? { title: workingPublish.title, bodyWithHashtags: formatBodyWithHashtags(workingPublish.content, workingPublish.hashtags) }
    : { title: workingPublish.title, body: workingPublish.content, introWithHashtags: workingPublish.intro }
  return `${prompt}\n\n--- 发布方式 ---\n${isDirect ? '直接发布：正文不超过 1000 字，正文末尾带 Hashtag。' : '长文图文：正文用于制作图片；另有 200～500 字引子带 Hashtag。'}\n\n--- 本次任务 ---\n${operationInstructions[operation] || operationInstructions.full}\n\n--- 原稿（只能参考，绝不能改写本地原稿）---\n${JSON.stringify({ title: draft.title || '', content: draft.content || '' }, null, 2)}\n\n--- 当前发布工作区（可为空；仅供本轮优化参考）---\n${JSON.stringify(workspace, null, 2)}`
}

function statusLabel(draft) {
  return draft?.status === '灵感' || !draft?.status ? '草稿' : draft.status
}

function sameWorking(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

async function copyText(value, onSuccess) {
  if (!value.trim()) return
  try {
    await navigator.clipboard.writeText(value)
    onSuccess('已复制到剪贴板')
  } catch {
    window.alert('复制失败，请手动选择文本复制。')
  }
}

export function PublishPage({ drafts, draftId, onNavigate, saveDraft, onDirtyChange }) {
  const preferredDraft = useMemo(() => {
    const ordered = [...drafts].sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    return ordered.find((draft) => draft.status !== '已发布') || ordered[0] || null
  }, [drafts])
  const draft = drafts.find((item) => item.id === draftId) || preferredDraft
  const [workingPublish, setWorkingPublish] = useState(blankPublish)
  const [initialPublish, setInitialPublish] = useState(blankPublish)
  const [source, setSource] = useState({ title: '', content: '' })
  const [initialSource, setInitialSource] = useState({ title: '', content: '' })
  const [baseRecordVersion, setBaseRecordVersion] = useState(null)
  const [publishUrl, setPublishUrl] = useState('')
  const [initialUrl, setInitialUrl] = useState('')
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [prompt, setPrompt] = useState(() => localStorage.getItem(PROMPT_STORAGE_KEY) || DEFAULT_PUBLISH_PROMPT)
  const [promptDraft, setPromptDraft] = useState(() => localStorage.getItem(PROMPT_STORAGE_KEY) || DEFAULT_PUBLISH_PROMPT)
  const [importText, setImportText] = useState('')
  const [pendingOperation, setPendingOperation] = useState('full')

  useEffect(() => {
    const next = clonePublish(draft?.finalPublish)
    const nextUrl = draft?.finalPublish?.xiaohongshuUrl || ''
    setWorkingPublish(next)
    setInitialPublish(next)
    setPublishUrl(nextUrl)
    setInitialUrl(nextUrl)
    const nextSource = { title: draft?.title || '', content: draft?.content || '' }
    setSource(nextSource)
    setInitialSource(nextSource)
    setBaseRecordVersion(draft?._recordVersion ?? null)
    setFeedback('')
  }, [draft?.id])

  const publishContentDirty = !sameWorking(workingPublish, initialPublish)
  const sourceDirty = source.title !== initialSource.title || source.content !== initialSource.content
  const workingDirty = sourceDirty || publishContentDirty || publishUrl !== initialUrl
  const currentBodyLength = countContent(workingPublish.content)
  const automaticMode = suggestedPublishMode(workingPublish.content.trim() ? workingPublish.content : draft?.content)
  const publishMode = workingPublish.modeLocked ? workingPublish.publishMode : automaticMode
  const isDirectMode = publishMode === DIRECT_MODE
  const directBodyWithHashtags = formatBodyWithHashtags(workingPublish.content, workingPublish.hashtags)
  useEffect(() => {
    onDirtyChange?.(workingDirty)
    return () => onDirtyChange?.(false)
  }, [workingDirty, onDirtyChange])
  useEffect(() => {
    if (!workingDirty) return
    const warnBeforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [workingDirty])

  if (!draft) {
    return <div className="empty-state"><div className="empty-mark">✦</div><h3>还没有可发布的笔记</h3><p>先在灵感写作台保存一篇草稿，再来整理发布版。</p><button className="button primary" onClick={() => onNavigate('writing')}>去写草稿</button></div>
  }

  const changeDraft = (nextId) => {
    if (nextId === draft.id) return
    if (workingDirty && !window.confirm('当前发布工作区有未保存内容，切换笔记后将丢失。是否继续切换？')) return
    onNavigate(`publish/${encodeURIComponent(nextId)}`)
  }

  const changeWorking = (field, value) => setWorkingPublish((current) => ({ ...current, [field]: value }))
  const choosePublishMode = (nextMode) => setWorkingPublish((current) => ({ ...current, publishMode: nextMode, modeLocked: true }))
  const changeDirectBody = (value) => {
    const next = splitIntroWithHashtags(value)
    setWorkingPublish((current) => ({ ...current, content: next.text, hashtags: next.hashtags }))
  }
  const savePrompt = () => {
    const next = promptDraft.trim()
    if (!next) return setFeedback('Prompt 不能为空。')
    localStorage.setItem(PROMPT_STORAGE_KEY, next)
    setPrompt(next)
    setPromptDraft(next)
    setFeedback('发布优化 Prompt 已保存到本机。')
  }
  const restoreDefaultPrompt = () => {
    localStorage.removeItem(PROMPT_STORAGE_KEY)
    setPrompt(DEFAULT_PUBLISH_PROMPT)
    setPromptDraft(DEFAULT_PUBLISH_PROMPT)
    setFeedback('已恢复默认 Prompt。')
  }
  const copyRequestAndOpenChatGpt = async (operation = 'full') => {
    const request = buildChatGptRequest({ prompt, draft, workingPublish, operation, publishMode })
    try {
      await navigator.clipboard.writeText(request)
      setPendingOperation(operation)
      window.open(CHATGPT_URL, '_blank', 'noopener,noreferrer')
      setFeedback('优化请求已复制，并已打开 ChatGPT。粘贴后发送即可。')
    } catch {
      setFeedback('无法复制优化请求。请检查浏览器剪贴板权限后重试。')
    }
  }
  const importChatGptResult = () => {
    try {
      const result = extractChatGptResult(importText)
      const titles = normalizeTitles(result.titles || result.title)
      const content = typeof result.body === 'string' ? result.body : typeof result.content === 'string' ? result.content : null
      const bodyWithHashtags = typeof result.bodyWithHashtags === 'string' ? result.bodyWithHashtags : content === null ? null : formatBodyWithHashtags(content, result.hashtags)
      const intro = typeof result.introWithHashtags === 'string'
        ? result.introWithHashtags
        : typeof result.intro === 'string' ? formatIntroWithHashtags(result.intro, result.hashtags) : null
      const hashtags = Array.isArray(result.hashtags) ? normalizeTitles(result.hashtags).map((tag) => tag.replace(/^#/, '')) : typeof result.hashtags === 'string' ? parseHashtags(result.hashtags) : null
      const isTitleOnly = pendingOperation === 'titles'
      const isContentOnly = ['content', 'format'].includes(pendingOperation)
      if (isTitleOnly && !titles.length) throw new Error('没有识别到标题候选')
      if (isContentOnly && (isDirectMode ? bodyWithHashtags === null : content === null)) throw new Error('没有识别到正文')
      if (!isTitleOnly && !isContentOnly && !titles.length && content === null && bodyWithHashtags === null && intro === null && hashtags === null) throw new Error('没有识别到可导入字段')
      setWorkingPublish((current) => {
        const next = { ...current }
        if (!isContentOnly && titles.length) {
          next.titles = titles
          next.title = titles[0]
        }
        if (!isTitleOnly && isDirectMode && bodyWithHashtags !== null) {
          const directBody = splitIntroWithHashtags(bodyWithHashtags)
          next.content = directBody.text
          next.hashtags = directBody.hashtags
        } else if (!isTitleOnly && content !== null) next.content = content
        if (!isTitleOnly && !isContentOnly && !isDirectMode && intro !== null) next.intro = formatIntroWithHashtags(intro, hashtags || [])
        else if (!isTitleOnly && !isContentOnly && !isDirectMode && hashtags !== null) next.intro = formatIntroWithHashtags(current.intro, hashtags)
        return next
      })
      setImportText('')
      setFeedback('已导入到右侧临时发布工作区；确认前不会保存为最终发布版。')
    } catch (error) {
      setFeedback(`无法自动识别 ChatGPT 返回格式：${error.message || '请直接手动编辑右侧发布版。'}`)
    }
  }
  const saveOriginal = async () => {
    setSaving(true)
    try {
      const saved = await saveDraft({ ...draft, _recordVersion: baseRecordVersion, title: source.title, content: source.content })
      setInitialSource(source)
      setBaseRecordVersion(saved._recordVersion)
      setFeedback('原稿已保存')
    } catch (error) {
      setFeedback(`原稿保存失败：${error.message}`)
    } finally {
      setSaving(false)
    }
  }

  const introLength = splitIntroWithHashtags(workingPublish.intro).text.length
  const hasValidIntroLength = introLength >= 200 && introLength <= 500
  const canSavePublish = workingPublish.title.trim() && workingPublish.content.trim() && (isDirectMode || hasValidIntroLength)
  const finalize = async () => {
    if (!workingPublish.title.trim() || !workingPublish.content.trim()) return setFeedback('请先填写发布版标题和正文。')
    if (!isDirectMode && !hasValidIntroLength) return setFeedback('长文图文的发布引子正文需为 200～500 字；标签不计入字数。')
    setSaving(true)
    try {
      const finalized = {
        ...toFinalPublish(workingPublish, publishMode),
        finalizedAt: new Date().toISOString(),
      }
      const saved = await saveDraft({ ...draft, _recordVersion: baseRecordVersion, status: '待发布', finalPublish: finalized })
      setBaseRecordVersion(saved._recordVersion)
      const next = clonePublish(finalized)
      setWorkingPublish(next)
      setInitialPublish(next)
      setPublishUrl('')
      setInitialUrl('')
      setFeedback('已保存为最终发布版')
    } catch (error) {
      setFeedback(`保存发布版失败：${error.message}`)
    } finally {
      setSaving(false)
    }
  }

  const markPublished = async () => {
    if (!draft.finalPublish) return setFeedback('请先设为最终发布版，再标记发布。')
    if (publishContentDirty) return setFeedback('发布工作区有未保存修改，请先设为最终发布版。')
    setSaving(true)
    try {
      const finalPublish = { ...draft.finalPublish, publishedAt: new Date().toISOString(), xiaohongshuUrl: publishUrl.trim() }
      const saved = await saveDraft({ ...draft, _recordVersion: baseRecordVersion, status: '已发布', finalPublish })
      setBaseRecordVersion(saved._recordVersion)
      setInitialUrl(finalPublish.xiaohongshuUrl)
      setFeedback('已标记为已发布')
    } catch (error) {
      setFeedback(`标记发布失败：${error.message}`)
    } finally {
      setSaving(false)
    }
  }

  const republish = async () => {
    if (!workingPublish.title.trim() || !workingPublish.content.trim()) return setFeedback('请先填写发布版标题和正文。')
    if (!isDirectMode && !hasValidIntroLength) return setFeedback('长文图文的发布引子正文需为 200～500 字；标签不计入字数。')
    setSaving(true)
    try {
      const finalPublish = {
        ...toFinalPublish(workingPublish, publishMode),
        finalizedAt: new Date().toISOString(),
        publishedAt: new Date().toISOString(),
        xiaohongshuUrl: publishUrl.trim(),
      }
      const saved = await saveDraft({ ...draft, _recordVersion: baseRecordVersion, status: '已发布', finalPublish })
      setBaseRecordVersion(saved._recordVersion)
      const next = clonePublish(finalPublish)
      setWorkingPublish(next)
      setInitialPublish(next)
      setInitialUrl(finalPublish.xiaohongshuUrl)
      setFeedback('已用当前内容重新标记为已发布')
    } catch (error) {
      setFeedback(`重新标记失败：${error.message}`)
    } finally {
      setSaving(false)
    }
  }

  const isPublished = draft.status === '已发布'

  return (
    <div className="publish-page">
      <div className="page-heading publish-heading">
        <div><p className="eyebrow">Publish Desk</p><h1>发布</h1><p>原稿留在左边，发布版只在确认后保存。</p></div>
        <label className="publish-draft-picker"><span>选择笔记</span><select value={draft.id} onChange={(event) => changeDraft(event.target.value)}>{drafts.map((item) => <option value={item.id} key={item.id}>{item.title || '未命名草稿'} · {statusLabel(item)} · {formatDate(item.updatedAt, true)}</option>)}</select></label>
      </div>

      {feedback && <div className="publish-feedback" role="status">{feedback}</div>}
      <div className="publish-layout">
        <section className="card publish-pane source-pane">
          <div className="publish-pane-heading"><div><p className="eyebrow">Original Draft</p><h2>原稿</h2></div><span className="status">{statusLabel(draft)}</span></div>
          <label className="field"><span>原稿标题</span><input value={source.title} onChange={(event) => setSource((current) => ({ ...current, title: event.target.value }))} /></label>
          <label className="field"><span>原稿正文</span><textarea rows="18" value={source.content} onChange={(event) => setSource((current) => ({ ...current, content: event.target.value }))} /></label>
          <div className="publish-pane-actions"><button className="button ghost" disabled={saving} onClick={saveOriginal}>保存原稿</button><span>只保存左侧原稿，不会改变发布版。</span></div>
        </section>

        <section className="card publish-pane work-pane">
          <div className="publish-pane-heading"><div><p className="eyebrow">Publish Workspace</p><h2>发布工作区</h2></div><span className="publish-workspace-state">{workingDirty ? '未保存' : draft.finalPublish ? '已加载最终版' : '临时工作区'}</span></div>
          {isPublished && <div className="publish-notice">当前存档是最后一次实际发布的版本。右侧修改不会自动覆盖它。</div>}
          {!draft.finalPublish && <div className="publish-notice">当前还没有最终发布版。可先手动整理，或通过 ChatGPT Plus 协作后导入。</div>}
          <div className="publish-mode-switcher">
            <div><strong>{publishModeLabel(publishMode)}</strong><span>正文 {currentBodyLength} 字{workingPublish.modeLocked ? ' · 已手动选择' : ' · 自动判断'}</span></div>
            <div className="mode-options" role="group" aria-label="发布方式"><button type="button" className={isDirectMode ? 'selected' : ''} onClick={() => choosePublishMode(DIRECT_MODE)}>直接发布</button><button type="button" className={!isDirectMode ? 'selected' : ''} onClick={() => choosePublishMode(LONG_IMAGE_MODE)}>长文图文</button></div>
          </div>
          <div className="publish-mode-note">{isDirectMode ? '正文 ≤1000 字可直接发布；Hashtag 放在正文末尾。' : '正文用于制作图片；发布页文字使用下方 200–500 字引子和 Hashtag。'}</div>
          <div className="chatgpt-collaboration">
            <div className="chatgpt-collaboration-heading"><div><p className="eyebrow">ChatGPT Plus</p><h3>协作优化</h3></div><button className="button dark" type="button" onClick={() => copyRequestAndOpenChatGpt('full')}>复制优化请求并打开 ChatGPT</button></div>
            <p>当前按「{publishModeLabel(publishMode)}」准备请求。不调用 API；返回结果粘贴到下方后再导入。</p>
            <div className="chatgpt-quick-actions">
              <button type="button" className="text-button" onClick={() => copyRequestAndOpenChatGpt('refine')}>再优化一次</button>
              <button type="button" className="text-button" onClick={() => copyRequestAndOpenChatGpt('titles')}>只改标题</button>
              <button type="button" className="text-button" onClick={() => copyRequestAndOpenChatGpt('content')}>只改正文</button>
              <button type="button" className="text-button" onClick={() => copyRequestAndOpenChatGpt('format')}>调整排版</button>
              <button type="button" className="text-button" onClick={() => copyRequestAndOpenChatGpt('voice')}>更像我一点</button>
              <button type="button" className="text-button" onClick={() => copyRequestAndOpenChatGpt('concise')}>更精简一点</button>
            </div>
          </div>
          <details className="prompt-settings">
            <summary>发布优化 Prompt 设置</summary>
            <p>只保存在这台电脑的浏览器中，不会写入草稿或数据库。</p>
            <textarea rows="12" value={promptDraft} onChange={(event) => setPromptDraft(event.target.value)} />
            <div className="publish-pane-actions"><button className="button ghost" type="button" onClick={savePrompt}>保存 Prompt</button><button className="text-button muted" type="button" onClick={restoreDefaultPrompt}>恢复默认</button></div>
          </details>
          <details className="chatgpt-import" open={Boolean(importText)}>
            <summary>粘贴 ChatGPT 返回结果</summary>
            <p>{isDirectMode ? <>直接发布请使用 <code>bodyWithHashtags</code>；</> : <>长文图文请使用 <code>body</code> 与 <code>introWithHashtags</code>；</>}支持 JSON、```json 代码块和旧格式，无法识别时不会清空当前内容。</p>
            <textarea rows="7" value={importText} onChange={(event) => setImportText(event.target.value)} placeholder={isDirectMode ? '粘贴 ChatGPT 返回的 JSON，例如\n{"titles":["标题"],"bodyWithHashtags":"正文\\n\\n\\n#标签1  #标签2"}' : '粘贴 ChatGPT 返回的 JSON，例如\n{"titles":["标题"],"body":"长文正文","introWithHashtags":"200～500字引子\\n\\n\\n#标签1  #标签2"}'} />
            <div className="publish-pane-actions"><button className="button ghost" type="button" onClick={importChatGptResult}>导入到发布版</button><span>仅更新临时工作区，仍需手动设为最终发布版。</span></div>
          </details>
          <label className="field"><span>发布标题</span><input value={workingPublish.title} onChange={(event) => changeWorking('title', event.target.value)} placeholder="确认后保存为最终标题" /></label>
          {workingPublish.titles.length > 0 && <div className="title-options"><span>标题候选</span><div>{workingPublish.titles.map((title) => <button type="button" className={title === workingPublish.title ? 'selected' : ''} key={title} onClick={() => changeWorking('title', title)}>{title}</button>)}</div></div>}
          {isDirectMode
            ? <><label className="field direct-body"><span>发布正文（含 Hashtag）</span><textarea rows="14" value={directBodyWithHashtags} onChange={(event) => changeDirectBody(event.target.value)} onBlur={(event) => changeDirectBody(formatBodyWithHashtags(event.target.value))} placeholder={'正文直接发布；标签放在最后。\n\n\n#职场  #内容创作'} /></label><div className="direct-body-note">正文 {currentBodyLength} 字 · 标签放在最后，前留三行空白，标签之间两个空格。</div></>
            : <><label className="field"><span>长文正文（用于制作图片）</span><textarea rows="12" value={workingPublish.content} onChange={(event) => changeWorking('content', event.target.value)} placeholder="用于制作长文图片的完整正文" /></label><label className="field intro-with-tags"><span>发布引子（含标签）</span><textarea rows="10" value={workingPublish.intro} onChange={(event) => changeWorking('intro', event.target.value)} onBlur={(event) => changeWorking('intro', formatIntroWithHashtags(event.target.value))} placeholder={'先写 200～500 字引子正文。\n\n\n#职场  #内容创作'} /></label><div className={`intro-length ${hasValidIntroLength ? 'valid' : ''}`}>引子正文 {introLength} / 200–500 字 · 标签请放在最后，前留三行空白，标签之间两个空格。</div></>}
          <label className="field"><span>小红书链接（可选）</span><input value={publishUrl} onChange={(event) => setPublishUrl(event.target.value)} placeholder="发布后可粘贴链接" /></label>
          <div className="publish-actions">
            {!isPublished && <button className="button primary" disabled={saving || !canSavePublish} onClick={finalize}>设为最终发布版</button>}
            {isPublished
              ? <button className="button primary" disabled={saving || !canSavePublish} onClick={republish}>用当前内容重新标记已发布</button>
              : <button className="button dark" disabled={saving || !draft.finalPublish || publishContentDirty} onClick={markPublished}>标记为已发布</button>}
            <button className="button ghost" onClick={() => window.open('https://www.xiaohongshu.com', '_blank', 'noopener,noreferrer')}>打开小红书</button>
          </div>
          <div className="publish-copy-actions"><button className="text-button" onClick={() => copyText(workingPublish.title, setFeedback)}>复制标题</button><button className="text-button" onClick={() => copyText(isDirectMode ? directBodyWithHashtags : workingPublish.content, setFeedback)}>{isDirectMode ? '复制正文（含标签）' : '复制长文正文'}</button>{!isDirectMode && <button className="text-button" onClick={() => copyText(formatIntroWithHashtags(workingPublish.intro), setFeedback)}>复制引子</button>}</div>
        </section>
      </div>
    </div>
  )
}

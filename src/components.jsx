import { useState } from 'react'
import { Icon } from './icons.jsx'
import { daysFrom, formatDate } from './storage.js'

export function Tag({ children, active, onClick }) {
  return (
    <button type="button" className={`tag ${active ? 'active' : ''}`} onMouseDown={onClick}>
      {children}
    </button>
  )
}

export function EmptyState({ title, text, action, onAction }) {
  return (
    <div className="empty-state">
      <div className="empty-mark">✦</div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action && <button className="button primary" onMouseDown={onAction}>{action}</button>}
    </div>
  )
}

export function SectionTitle({ eyebrow, title, action, onAction }) {
  return (
    <div className="section-title">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
      </div>
      {action && <button className="text-button" onClick={onAction}>{action} <Icon name="arrow" /></button>}
    </div>
  )
}

export function MaterialCard({ item, onOpen, onEdit, onDelete }) {
  const visibleTags = item.displayTags || item.tags.slice(0, 2)
  return (
    <article className={`material-card card ${item.compact ? 'compact' : ''} ${onOpen ? 'clickable' : ''}`} onClick={() => onOpen?.(item)}>
      <div className="card-topline">
        <span className="source">{item.source || '未分类'}</span>
        <span>{formatDate(item.updatedAt)}</span>
      </div>
      <h3>{item.title}</h3>
      <p>{item.content}</p>
      <div className="card-footer">
        <div className="tag-list">{visibleTags.map((tag) => <span className="mini-tag" key={tag}>#{tag}</span>)}</div>
        {(onEdit || onDelete) && (
          <div className="icon-actions">
            {onEdit && <button aria-label="编辑素材" onClick={(event) => { event.stopPropagation(); onEdit(item) }}><Icon name="edit" /></button>}
            {onDelete && <button aria-label="删除素材" onClick={(event) => { event.stopPropagation(); onDelete(item.id) }}><Icon name="trash" /></button>}
          </div>
        )}
      </div>
    </article>
  )
}

export function DraftCard({ item, onOpen, onDelete }) {
  const contentLength = (item.content || '').trim().length
  const status = item.status === '灵感' || !item.status ? '草稿' : item.status
  return (
    <article className="draft-card card" onClick={() => onOpen?.(item)}>
      <div className="card-topline">
        <span className={`status status-${status}`}>{status}</span>
        <span>{formatDate(item.updatedAt)}</span>
      </div>
      <h3>{item.title || '未命名草稿'}</h3>
      <p>{item.content || '还没有写下正文。'}</p>
      <div className="card-footer">
        <div className="draft-footer-meta">
          <span className="draft-word-count">正文 {contentLength} 字</span>
          {item.finalPublish && <span className="draft-final-badge">已有最终发布版</span>}
          <div className="tag-list">{item.tags.map((tag) => <span className="mini-tag" key={tag}>#{tag}</span>)}</div>
        </div>
        {onDelete && <button className="delete-link" onClick={(event) => { event.stopPropagation(); onDelete(item) }}>删除</button>}
      </div>
    </article>
  )
}

export function ReminderCard({ stats, compact = false }) {
  const gap = stats.publishGap
  const needsPublish = gap === null || gap > 3
  return (
    <div className={`reminder-card ${compact ? 'compact' : ''}`}>
      <p className="eyebrow">更新提醒</p>
      {!stats.wroteToday && <h3>今天还没有记录灵感，要不要写一点？</h3>}
      {stats.wroteToday && !needsPublish && <h3>今天已经留下记录，慢慢写也算向前走。</h3>}
      {needsPublish && (
        <p className="reminder-detail">
          {gap === null ? '你还没有标记过已发布内容。' : `你已经 ${gap} 天没有发布内容了。`}
          可以从素材库挑一条改写。
        </p>
      )}
      <div className="reminder-meta">
        <span>最近保存 {formatDate(stats.lastSaved, true)}</span>
        <span>最近发布 {formatDate(stats.lastPublished, true)}</span>
      </div>
    </div>
  )
}

export function Modal({ title, children, onClose, wide = false }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal ${wide ? 'wide' : ''}`}>
        <header>
          <h2>{title}</h2>
          <button type="button" aria-label="关闭" className="close-button" onMouseDown={onClose}><Icon name="close" /></button>
        </header>
        {children}
      </section>
    </div>
  )
}

export function Metric({ value, label, accent }) {
  return (
    <div className={`metric ${accent ? 'accent' : ''}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}

export function CheckinCalendar({ checkins }) {
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const today = new Date()
    return new Date(today.getFullYear(), today.getMonth(), 1)
  })
  const countsByDate = checkins.reduce((counts, entry) => {
    const key = new Date(entry.createdAt).toDateString()
    counts.set(key, (counts.get(key) || 0) + 1)
    return counts
  }, new Map())
  const year = visibleMonth.getFullYear()
  const month = visibleMonth.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const dayCount = new Date(year, month + 1, 0).getDate()
  const days = Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(year, month, index + 1)
    const dateKey = date.toDateString()
    return { date, count: countsByDate.get(dateKey) || 0 }
  })
  const calendarCells = [...Array(firstWeekday).fill(null), ...days]
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  const changeMonth = (offset) => setVisibleMonth(new Date(year, month + offset, 1))
  return (
    <div className="calendar-wrap">
      <div className="calendar-toolbar">
        <button type="button" onClick={() => changeMonth(-1)}>上个月</button>
        <strong>{year}年{month + 1}月</strong>
        <button type="button" onClick={() => changeMonth(1)}>下个月</button>
      </div>
      <div className="calendar-weekdays">
        {weekdays.map((weekday) => <span key={weekday}>周{weekday}</span>)}
      </div>
      <div className="calendar-grid">
        {calendarCells.map((day, index) => {
          if (!day) return <span className="calendar-empty" key={`empty-${index}`} />
          const { date, count } = day
          const today = new Date()
          const isToday = date.toDateString() === today.toDateString()
          const dateLabel = date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
          const weekday = date.toLocaleDateString('zh-CN', { weekday: 'long' })
          const tooltip = `${dateLabel} ${weekday} · ${count ? `更新 ${count} 条` : '未更新'}`
          return (
            <div
              key={date.toISOString()}
              className={`calendar-day level-${Math.min(count, 3)} ${isToday ? 'is-today' : ''}`}
              data-tooltip={tooltip}
              tabIndex="0"
              aria-label={tooltip}
            >
              <span className="calendar-date">{date.getDate()}{isToday && <i aria-hidden="true">★</i>}</span>
              {isToday && <span className="calendar-today-label">今天</span>}
              <span className="calendar-count">{count || '0'}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function PublishGap({ value }) {
  return value === null ? '尚未发布' : value === 0 ? '今天发布过' : `${daysFrom(new Date(Date.now() - value * 86400000))} 天前`
}

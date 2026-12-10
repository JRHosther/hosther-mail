import type { MessageSummary } from '@shared/ipc'
import { formatMailDate } from '../format-date'
import { t } from '../i18n/pl'
import { MESSAGE_DRAG_TYPE } from './FolderList'

interface Props {
  messages: MessageSummary[]
  selectedUid: number | null
  hasMore: boolean
  loadingMore: boolean
  onSelect(uid: number): void
  onLoadMore(): void
  /** Delete key on a message */
  onDelete(uid: number): void
}

export function MessageList(props: Props) {
  const { messages, selectedUid, hasMore, loadingMore, onSelect, onLoadMore, onDelete } = props
  return (
    <>
      <ul className="message-list">
        {messages.map((m) => {
          const classes = ['message']
          if (!m.seen) classes.push('unread')
          if (m.uid === selectedUid) classes.push('selected')
          return (
            <li key={m.uid}>
              <button
                type="button"
                className={classes.join(' ')}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(MESSAGE_DRAG_TYPE, String(m.uid))
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onClick={() => onSelect(m.uid)}
                onKeyDown={(e) => {
                  if (e.key === 'Delete') {
                    e.preventDefault()
                    onDelete(m.uid)
                  }
                }}
              >
                <span className="from" title={m.fromAddress}>
                  {!m.seen && <span className="sr-only">{t.unread}: </span>}
                  {m.fromName || m.fromAddress || t.unknownSender}
                </span>
                <span className="meta">
                  {m.warning && (
                    <span
                      className={`warn-mark warn-mark-${m.warning}`}
                      title={t.suspiciousLabel}
                      aria-label={t.suspiciousLabel}
                    >
                      ⚠
                    </span>
                  )}
                  {m.flagged && (
                    <span className="flag-mark" title={t.flag} aria-label={t.flaggedLabel}>
                      ★
                    </span>
                  )}
                  <time className="date" dateTime={m.date}>
                    {formatMailDate(m.date)}
                  </time>
                </span>
                <span className="subject">{m.subject || t.noSubject}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {hasMore && (
        <div className="load-more">
          <button type="button" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? t.loadingOlder : t.loadOlder}
          </button>
        </div>
      )}
    </>
  )
}

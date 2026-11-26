import type { MessageSummary } from '@shared/ipc'
import { formatMailDate } from '../format-date'
import { t } from '../i18n/pl'

interface Props {
  messages: MessageSummary[]
  selectedUid: number | null
  hasMore: boolean
  loadingMore: boolean
  onSelect(uid: number): void
  onLoadMore(): void
}

export function MessageList(props: Props) {
  const { messages, selectedUid, hasMore, loadingMore, onSelect, onLoadMore } = props
  return (
    <>
      <ul className="message-list">
        {messages.map((m) => {
          const classes = ['message']
          if (!m.seen) classes.push('unread')
          if (m.uid === selectedUid) classes.push('selected')
          return (
            <li key={m.uid}>
              <button type="button" className={classes.join(' ')} onClick={() => onSelect(m.uid)}>
                <span className="from" title={m.fromAddress}>
                  {!m.seen && <span className="sr-only">{t.unread}: </span>}
                  {m.fromName || m.fromAddress || t.unknownSender}
                </span>
                <time className="date" dateTime={m.date}>
                  {formatMailDate(m.date)}
                </time>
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

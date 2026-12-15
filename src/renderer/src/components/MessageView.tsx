import type { ErrorCode } from '@shared/errors'
import type { FolderInfo, MessageDetail, SpecialFolder } from '@shared/ipc'
import { formatAddress, formatFullDate, formatLongDay, formatSize } from '../format'
import { t } from '../i18n/pl'
import { ErrorMessage } from './ErrorMessage'
import { FileLinksBar } from './FileLinksBar'

interface Props {
  detail: MessageDetail | null
  loading: boolean
  error?: ErrorCode
  saveError?: ErrorCode
  onShowImages(): void
  onSaveAttachment(id: number): void
  onReply(mode: 'reply' | 'replyAll' | 'forward'): void
  /** Organizing: the open message's state and where it can be moved */
  flagged: boolean
  folderKind?: SpecialFolder
  moveTargets: FolderInfo[]
  onDelete(): void
  onMove(to: string): void
  onMarkUnread(): void
  onToggleFlag(): void
  onSpam(isSpam: boolean): void
  onAddSender(name: string, email: string): void
  onTrustSender(email: string): void
  onNotInvoice(): void
  onSendNow(): void
  onCancelSchedule(): void
  onStopReminding(): void
}

export function MessageView({ detail, loading, error, saveError, ...actions }: Props) {
  const inBin = actions.folderKind === 'trash' || actions.folderKind === 'junk'
  // A message that looks fake must not be trusted with one click.
  const suspicious = detail?.warning?.level === 'danger'
  if (error) {
    return (
      <section className="reader">
        <ErrorMessage code={error} />
      </section>
    )
  }
  if (!detail) {
    return (
      <section className="reader reader-empty">
        <p className="muted">{loading ? t.openingMessage : t.selectMessage}</p>
      </section>
    )
  }

  return (
    <section className="reader">
      <div className="reader-actions">
        <button type="button" onClick={() => actions.onReply('reply')}>
          {t.reply}
        </button>
        <button type="button" onClick={() => actions.onReply('replyAll')}>
          {t.replyAll}
        </button>
        <button type="button" onClick={() => actions.onReply('forward')}>
          {t.forward}
        </button>
        <span className="tool-sep" />
        <button type="button" onClick={actions.onDelete}>
          {inBin ? t.deleteForever : t.delete}
        </button>
        <select
          aria-label={t.moveTo}
          value=""
          onChange={(e) => e.target.value && actions.onMove(e.target.value)}
        >
          <option value="">{t.moveTo}</option>
          {actions.moveTargets.map((f) => (
            <option key={f.path} value={f.path}>
              {`${'  '.repeat(f.depth)}${f.name}`}
            </option>
          ))}
        </select>
        <button type="button" onClick={actions.onMarkUnread}>
          {t.markUnread}
        </button>
        <button type="button" aria-pressed={actions.flagged} onClick={actions.onToggleFlag}>
          {actions.flagged ? `★ ${t.unflag}` : `☆ ${t.flag}`}
        </button>
        {actions.folderKind === 'junk' ? (
          <button type="button" onClick={() => actions.onSpam(false)}>
            {t.notSpam}
          </button>
        ) : (
          <button type="button" onClick={() => actions.onSpam(true)}>
            {t.spam}
          </button>
        )}
      </div>
      {detail.scheduledFor && (
        <div className="info-bar scheduled-bar" role="status">
          <span>{t.scheduledInfo(formatFullDate(detail.scheduledFor))}</span>
          <span className="banner-actions">
            <button type="button" className="primary-inline" onClick={actions.onSendNow}>
              {t.sendNow}
            </button>
            <button type="button" onClick={actions.onCancelSchedule}>
              {t.cancelSchedule}
            </button>
          </span>
        </div>
      )}
      {detail.reminder && (
        <div className="info-bar" role="status">
          <span>{t.reminderInfo(formatLongDay(detail.reminder.dueAt))}</span>
          <button type="button" onClick={actions.onStopReminding}>
            {t.stopReminding}
          </button>
        </div>
      )}
      {detail.fileLinks.length > 0 && (
        <FileLinksBar key={`${detail.folder}:${detail.uid}`} ids={detail.fileLinks} />
      )}
      {detail.sortedInvoice && (
        <div className="info-bar" role="status">
          <span>{t.sortedInvoiceInfo}</span>
          <button type="button" onClick={actions.onNotInvoice}>
            {t.notInvoice}
          </button>
        </div>
      )}
      {detail.warning && (
        <div
          className={`mail-warning mail-warning-${detail.warning.level}`}
          role={detail.warning.level === 'danger' ? 'alert' : 'status'}
        >
          <div className="mail-warning-text">
            <strong>
              ⚠ {detail.warning.level === 'danger' ? t.warningDanger : t.warningCaution}
            </strong>
            <ul>
              {detail.warning.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <p>{t.warningAdvice}</p>
          </div>
          {actions.folderKind !== 'junk' && (
            <button type="button" onClick={() => actions.onSpam(true)}>
              {t.moveToSpam}
            </button>
          )}
        </div>
      )}
      <header className="reader-header">
        <h2>{detail.subject || t.noSubject}</h2>
        <dl>
          {detail.from && (
            <>
              <dt>{t.from}</dt>
              <dd>
                {formatAddress(detail.from)}
                {detail.from.address && !suspicious && (
                  <button
                    type="button"
                    className="link-button add-sender"
                    onClick={() => actions.onAddSender(detail.from!.name, detail.from!.address)}
                  >
                    + {t.addToContacts}
                  </button>
                )}
              </dd>
            </>
          )}
          {detail.to.length > 0 && (
            <>
              <dt>{t.to}</dt>
              <dd>{detail.to.map(formatAddress).join(', ')}</dd>
            </>
          )}
          {detail.cc.length > 0 && (
            <>
              <dt>{t.cc}</dt>
              <dd>{detail.cc.map(formatAddress).join(', ')}</dd>
            </>
          )}
        </dl>
        <time className="muted" dateTime={detail.date}>
          {formatFullDate(detail.date)}
        </time>
      </header>

      {detail.attachments.length > 0 && (
        <div className="attachments" aria-label={t.attachments}>
          {detail.attachments.map((a) => (
            <div key={a.id} className="attachment">
              <span className="attachment-name" title={a.filename}>
                {a.filename}
              </span>
              <span className="muted">{formatSize(a.size)}</span>
              <button type="button" onClick={() => actions.onSaveAttachment(a.id)}>
                {t.save}
              </button>
            </div>
          ))}
        </div>
      )}
      {saveError && <ErrorMessage code={saveError} />}

      {detail.blockedImages > 0 && (
        <div className="images-banner">
          <span>{t.imagesBlocked(detail.blockedImages)}</span>
          <span className="banner-actions">
            <button type="button" onClick={actions.onShowImages}>
              {t.showImages}
            </button>
            {detail.from?.address && !suspicious && (
              <button type="button" onClick={() => actions.onTrustSender(detail.from!.address)}>
                {t.alwaysShowFrom(detail.from.address)}
              </button>
            )}
          </span>
        </div>
      )}

      {/* Empty sandbox: no scripts, no same-origin, no popups, no forms, no top navigation. */}
      <iframe
        key={detail.bodyUrl}
        className="message-body"
        title={t.messageBody}
        sandbox=""
        referrerPolicy="no-referrer"
        src={detail.bodyUrl}
      />
    </section>
  )
}

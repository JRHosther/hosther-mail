import { useState, type DragEvent } from 'react'
import type { FolderInfo, Quota } from '@shared/ipc'
import { formatSize } from '../format'
import { t } from '../i18n/pl'

/** Drag-and-drop payload type for messages dragged from the list. */
export const MESSAGE_DRAG_TYPE = 'application/x-hosther-message'

interface Props {
  folders: FolderInfo[] | null
  current: string
  quota: Quota | null
  onSpace?(action: SpaceAction): void
  onSelect(path: string): void
  onDropMessage(toPath: string, uid: number): void
  onCreate(parent: string | null): void
  onRename(folder: FolderInfo): void
  onDelete(folder: FolderInfo): void
}

export function FolderList(props: Props) {
  const { folders, current, quota, onSelect, onDropMessage } = props
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)

  const isMessageDrag = (e: DragEvent) => e.dataTransfer.types.includes(MESSAGE_DRAG_TYPE)

  return (
    <nav className="folders" aria-label={t.folders} onMouseLeave={() => setMenuFor(null)}>
      <div className="folder-items">
        {folders?.map((f) => {
          const classes = ['folder']
          if (f.path === current) classes.push('active')
          if (dropTarget === f.path) classes.push('drop-target')
          return (
            <div key={f.path} className="folder-row" style={{ paddingLeft: f.depth * 14 }}>
              <button
                type="button"
                className={classes.join(' ')}
                aria-current={f.path === current ? 'page' : undefined}
                onClick={() => onSelect(f.path)}
                onDragOver={(e) => {
                  if (!isMessageDrag(e) || f.path === current) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  setDropTarget(f.path)
                }}
                onDragLeave={() => setDropTarget((p) => (p === f.path ? null : p))}
                onDrop={(e) => {
                  e.preventDefault()
                  setDropTarget(null)
                  const uid = Number(e.dataTransfer.getData(MESSAGE_DRAG_TYPE))
                  if (Number.isInteger(uid) && uid > 0) onDropMessage(f.path, uid)
                }}
              >
                <span className="folder-name">{f.name}</span>
                {f.unread > 0 && (
                  <span className="badge" aria-label={t.unreadCount(f.unread)}>
                    {f.unread}
                  </span>
                )}
              </button>
              {f.editable && (
                <button
                  type="button"
                  className="folder-more"
                  aria-label={t.folderMenu(f.name)}
                  aria-expanded={menuFor === f.path}
                  onClick={() => setMenuFor((m) => (m === f.path ? null : f.path))}
                >
                  ⋯
                </button>
              )}
              {menuFor === f.path && (
                <div className="folder-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuFor(null)
                      props.onCreate(f.path)
                    }}
                  >
                    {t.newSubfolder}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuFor(null)
                      props.onRename(f)
                    }}
                  >
                    {t.renameFolder}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="danger-text"
                    onClick={() => {
                      setMenuFor(null)
                      props.onDelete(f)
                    }}
                  >
                    {t.deleteFolder}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <button type="button" className="link-button new-folder" onClick={() => props.onCreate(null)}>
        + {t.newFolder}
      </button>

      {quota && <QuotaBar quota={quota} onSpace={props.onSpace} />}
    </nav>
  )
}

/** "Posprzątaj największe maile" / "Dokup miejsce" */
export type SpaceAction = 'cleanup' | 'buy'

/** From this fill level the cleanup and buy buttons appear under the folders. */
export const SPACE_ACTIONS_FROM = 80

interface QuotaBarProps {
  quota: Quota
  onSpace?(action: SpaceAction): void
  /** Show the buttons whatever the fill level ("Moja skrzynka") */
  alwaysActions?: boolean
}

export function QuotaBar({ quota, onSpace, alwaysActions = false }: QuotaBarProps) {
  const percent = quota.limit ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : null
  const almostFull = percent !== null && percent >= 90
  const filling = percent !== null && percent >= SPACE_ACTIONS_FROM
  const showActions = onSpace && (alwaysActions || filling)
  return (
    <div className={almostFull ? 'quota warn' : 'quota'}>
      <div className="quota-text">
        {quota.limit
          ? t.quota(formatSize(quota.used), formatSize(quota.limit))
          : t.quotaUsed(formatSize(quota.used))}
      </div>
      {percent !== null && (
        <div
          className="quota-bar"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="quota-fill" style={{ width: `${percent}%` }} />
        </div>
      )}
      {almostFull ? (
        <div className="quota-hint">{t.quotaAlmostFull}</div>
      ) : (
        filling && <div className="quota-hint">{t.quotaFilling}</div>
      )}
      {showActions && (
        <div className="quota-actions">
          <button type="button" className="link-button" onClick={() => onSpace('cleanup')}>
            {t.cleanupOpen}
          </button>
          {quota.limit !== null && (
            <button type="button" className="link-button" onClick={() => onSpace('buy')}>
              {t.buySpace}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

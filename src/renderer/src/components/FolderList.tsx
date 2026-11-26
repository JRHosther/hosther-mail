import type { FolderInfo } from '@shared/ipc'
import { t } from '../i18n/pl'

interface Props {
  folders: FolderInfo[] | null
  current: string
  onSelect(path: string): void
}

export function FolderList({ folders, current, onSelect }: Props) {
  return (
    <nav className="folders" aria-label={t.folders}>
      {folders?.map((f) => (
        <button
          key={f.path}
          type="button"
          className={f.path === current ? 'folder active' : 'folder'}
          style={{ paddingLeft: 14 + f.depth * 14 }}
          aria-current={f.path === current ? 'page' : undefined}
          onClick={() => onSelect(f.path)}
        >
          <span className="folder-name">{f.name}</span>
          {f.unread > 0 && (
            <span className="badge" aria-label={t.unreadCount(f.unread)}>
              {f.unread}
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}

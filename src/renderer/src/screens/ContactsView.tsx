import { useEffect, useMemo, useState } from 'react'
import type { ErrorCode } from '@shared/errors'
import type { AddressBook, Contact, ContactGroup } from '@shared/ipc'
import { ConfirmDialog, type ConfirmRequest } from '../components/ConfirmDialog'
import { ContactForm } from '../components/ContactForm'
import { PromptDialog } from '../components/PromptDialog'
import { errorMessages, t } from '../i18n/pl'

interface Props {
  onWrite(email: string): void
  onToast(text: string): void
  /** Returns true when the error ended the session */
  endsSession(code: ErrorCode): boolean
}

type Filter = { kind: 'all' } | { kind: 'collected' } | { kind: 'group'; id: string }

const EMPTY: Contact = {
  id: '',
  name: '',
  emails: [],
  phone: '',
  company: '',
  note: '',
  groupIds: []
}

/** Lowercase without Polish diacritics, for the contact search box. */
function fold(text: string): string {
  return text
    .toLocaleLowerCase('pl')
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
}

export function ContactsView({ onWrite, onToast, endsSession }: Props) {
  const [book, setBook] = useState<AddressBook | null>(null)
  const [filter, setFilter] = useState<Filter>({ kind: 'all' })
  const [search, setSearch] = useState('')
  // null: nothing open, '': new contact, otherwise the contact id
  const [openId, setOpenId] = useState<string | null>(null)
  const [formError, setFormError] = useState<ErrorCode>()
  const [confirm, setConfirm] = useState<(ConfirmRequest & { resolve(v: boolean): void }) | null>(
    null
  )
  const [groupDialog, setGroupDialog] = useState<{ group: ContactGroup; error?: string } | null>(
    null
  )
  const [groupMenu, setGroupMenu] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void window.hosther.contacts.list().then((res) => {
      if (!live) return
      if (res.ok) setBook(res.data)
      else endsSession(res.code)
    })
    return () => {
      live = false
    }
  }, [endsSession])

  function ask(req: ConfirmRequest): Promise<boolean> {
    return new Promise((resolve) => setConfirm({ ...req, resolve }))
  }

  /** Applies a result that returns the whole address book; false when it failed. */
  function apply(res: Awaited<ReturnType<typeof window.hosther.contacts.list>>): boolean {
    if (res.ok) {
      setBook(res.data)
      return true
    }
    if (!endsSession(res.code)) onToast(errorMessages[res.code])
    return false
  }

  const collator = useMemo(() => new Intl.Collator('pl', { sensitivity: 'base' }), [])
  const contacts = useMemo(() => {
    if (!book) return []
    const q = fold(search.trim())
    return book.contacts
      .filter((c) => filter.kind !== 'group' || c.groupIds.includes(filter.id))
      .filter(
        (c) =>
          !q ||
          fold(c.name).includes(q) ||
          c.emails.some((e) => fold(e).includes(q)) ||
          fold(c.company).includes(q)
      )
      .sort((a, b) => collator.compare(a.name || a.emails[0] || '', b.name || b.emails[0] || ''))
  }, [book, filter, search, collator])

  const collected = useMemo(() => {
    if (!book) return []
    const q = fold(search.trim())
    return book.collected
      .filter((a) => !q || fold(a.email).includes(q))
      .sort((a, b) => b.count - a.count || b.lastUsed.localeCompare(a.lastUsed))
  }, [book, search])

  const open =
    openId === null ? null : openId === '' ? EMPTY : book?.contacts.find((c) => c.id === openId)

  async function saveContact(c: Contact) {
    setFormError(undefined)
    const res = await window.hosther.contacts.save(c)
    if (!res.ok) {
      if (!endsSession(res.code)) setFormError(res.code)
      return
    }
    setBook(res.data)
    // A new contact gets its id from the main process: find it by its first address.
    const saved = c.id
      ? c.id
      : res.data.contacts.find((x) => x.emails[0]?.toLowerCase() === c.emails[0]?.toLowerCase())?.id
    setOpenId(saved ?? null)
    onToast(t.contactSaved)
  }

  async function deleteContact(c: Contact) {
    const yes = await ask({
      message: t.confirmDeleteContact(c.name || c.emails[0] || ''),
      confirmLabel: t.deleteContact,
      danger: true
    })
    if (!yes) return
    if (apply(await window.hosther.contacts.remove(c.id))) setOpenId(null)
  }

  async function submitGroup(name: string) {
    if (!groupDialog) return
    const res = await window.hosther.contacts.saveGroup({ ...groupDialog.group, name })
    if (!res.ok) {
      if (!endsSession(res.code)) setGroupDialog({ ...groupDialog, error: errorMessages[res.code] })
      return
    }
    setBook(res.data)
    setGroupDialog(null)
  }

  async function deleteGroup(g: ContactGroup) {
    const yes = await ask({
      message: t.confirmDeleteGroup(g.name),
      confirmLabel: t.deleteGroup,
      danger: true
    })
    if (!yes) return
    if (apply(await window.hosther.contacts.removeGroup(g.id)) && filter.kind === 'group') {
      setFilter({ kind: 'all' })
    }
  }

  const filterButton = (f: Filter, label: string, count?: number) => {
    const active =
      f.kind === filter.kind &&
      (f.kind !== 'group' || (filter.kind === 'group' && f.id === filter.id))
    return (
      <button
        type="button"
        className={active ? 'folder active' : 'folder'}
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          setFilter(f)
          setOpenId(null)
        }}
      >
        <span className="folder-name">{label}</span>
        {count !== undefined && count > 0 && <span className="badge muted-badge">{count}</span>}
      </button>
    )
  }

  return (
    <div className="panes contacts-panes">
      <nav className="folders" aria-label={t.contacts} onMouseLeave={() => setGroupMenu(null)}>
        <div className="folder-items">
          {filterButton({ kind: 'all' }, t.allContacts, book?.contacts.length)}
          {filterButton({ kind: 'collected' }, t.collected, book?.collected.length)}
          {(book?.groups.length ?? 0) > 0 && <div className="nav-heading">{t.groups}</div>}
          {book?.groups.map((g) => (
            <div key={g.id} className="folder-row">
              {filterButton(
                { kind: 'group', id: g.id },
                g.name,
                book.contacts.filter((c) => c.groupIds.includes(g.id)).length
              )}
              <button
                type="button"
                className="folder-more"
                aria-label={t.groupMenu(g.name)}
                aria-expanded={groupMenu === g.id}
                onClick={() => setGroupMenu((m) => (m === g.id ? null : g.id))}
              >
                ⋯
              </button>
              {groupMenu === g.id && (
                <div className="folder-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setGroupMenu(null)
                      setGroupDialog({ group: g })
                    }}
                  >
                    {t.renameGroup}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="danger-text"
                    onClick={() => {
                      setGroupMenu(null)
                      void deleteGroup(g)
                    }}
                  >
                    {t.deleteGroup}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          className="link-button new-folder"
          onClick={() => setGroupDialog({ group: { id: '', name: '' } })}
        >
          + {t.newGroup}
        </button>
      </nav>

      <section className="list-pane">
        <div className="list-header">
          <h1>
            {filter.kind === 'all'
              ? t.allContacts
              : filter.kind === 'collected'
                ? t.collected
                : (book?.groups.find((g) => g.id === filter.id)?.name ?? t.groups)}
          </h1>
          {filter.kind !== 'collected' && (
            <button
              type="button"
              className="primary-inline"
              onClick={() => {
                setFormError(undefined)
                setOpenId('')
              }}
            >
              {t.newContact}
            </button>
          )}
        </div>
        <div className="search-row">
          <input
            type="search"
            aria-label={t.searchContacts}
            placeholder={t.searchContacts}
            value={search}
            maxLength={100}
            spellCheck={false}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setSearch('')}
          />
        </div>

        {filter.kind === 'collected' ? (
          <>
            <p className="muted pad hint">{t.collectedHint}</p>
            {collected.length === 0 && <p className="muted pad">{t.noCollected}</p>}
            <ul className="contact-list">
              {collected.map((a) => (
                <li key={a.email} className="collected-row">
                  <span className="contact-main">
                    <span className="contact-name">{a.email}</span>
                    <span className="muted">{t.usedTimes(a.count)}</span>
                  </span>
                  <span className="row-actions">
                    <button type="button" onClick={() => onWrite(a.email)}>
                      {t.writeTo}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (apply(await window.hosther.contacts.promoteCollected(a.email))) {
                          onToast(t.addedToContacts)
                        }
                      }}
                    >
                      {t.addToContacts}
                    </button>
                    <button
                      type="button"
                      aria-label={`${t.delete} ${a.email}`}
                      onClick={async () =>
                        apply(await window.hosther.contacts.removeCollected(a.email))
                      }
                    >
                      {t.delete}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            {book && contacts.length === 0 && <p className="muted pad">{t.noContacts}</p>}
            <ul className="contact-list">
              {contacts.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={c.id === openId ? 'contact-item selected' : 'contact-item'}
                    onClick={() => {
                      setFormError(undefined)
                      setOpenId(c.id)
                    }}
                  >
                    <span className="contact-name">{c.name || c.emails[0]}</span>
                    <span className="muted">{c.name ? c.emails[0] : c.company}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="reader contact-detail">
        {open && book ? (
          <ContactForm
            key={open.id || 'new'}
            contact={open}
            groups={book.groups}
            error={formError}
            onSave={(c) => void saveContact(c)}
            onDelete={open.id ? () => void deleteContact(open) : undefined}
            onWrite={open.id ? onWrite : undefined}
          />
        ) : (
          <div className="reader-empty">
            <p className="muted">{t.selectContact}</p>
          </div>
        )}
      </section>

      {confirm && (
        <ConfirmDialog
          {...confirm}
          onAnswer={(yes) => {
            confirm.resolve(yes)
            setConfirm(null)
          }}
        />
      )}
      {groupDialog && (
        <PromptDialog
          key={groupDialog.group.id || 'new-group'}
          title={groupDialog.group.id ? t.renameGroup : t.newGroup}
          label={t.groupName}
          initial={groupDialog.group.name}
          confirmLabel={groupDialog.group.id ? t.rename : t.create}
          error={groupDialog.error}
          onSubmit={(name) => void submitGroup(name)}
          onCancel={() => setGroupDialog(null)}
        />
      )}
    </div>
  )
}

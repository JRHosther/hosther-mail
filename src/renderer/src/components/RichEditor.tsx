import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import Image from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n/pl'

const ALLOWED_LINK = /^(https?:\/\/|mailto:)/i

interface Props {
  initialHtml: string
  placeholder?: string
  disabled?: boolean
  onReady?(editor: Editor): void
  onChange?(): void
  className?: string
  /** Signature editor only: shows embedded images and offers "Wstaw obrazek" */
  onPickImage?(): Promise<string | null>
  /** Writing font (CSS font-family) and size in px, as the recipient will see them */
  fontFamily?: string
  fontSize?: number
}

/** Small formatted-text editor: bold, italic, underline, lists, links. Nothing else. */
export function RichEditor({
  initialHtml,
  placeholder,
  disabled,
  onReady,
  onChange,
  className,
  onPickImage,
  fontFamily,
  fontSize
}: Props) {
  // Latest callbacks, so the editor (created once) never calls stale ones.
  const onChangeRef = useRef(onChange)
  const onReadyRef = useRef(onReady)
  useEffect(() => {
    onChangeRef.current = onChange
    onReadyRef.current = onReady
  })

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        strike: false,
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          protocols: ['http', 'https', 'mailto'],
          defaultProtocol: 'https',
          isAllowedUri: (url) => ALLOWED_LINK.test(url),
          HTMLAttributes: { rel: null, target: null }
        }
      }),
      // The hint stays on the first empty line, so it is clear where to type (above the signature).
      Placeholder.configure({ placeholder: placeholder ?? '', showOnlyCurrent: false }),
      // Embedded (data:) images only, for logos in signatures.
      ...(onPickImage ? [Image.configure({ inline: true, allowBase64: true })] : [])
    ],
    content: initialHtml,
    // Strict CSP: no injected <style> tags; styles come from the app stylesheet.
    injectCSS: false,
    editable: !disabled,
    onUpdate: () => onChangeRef.current?.()
  })

  // Report the live editor instance. Not via onCreate: in React's development mode
  // the first instance is destroyed and replaced, and a kept reference would be dead.
  useEffect(() => {
    if (editor && !editor.isDestroyed) onReadyRef.current?.(editor)
  }, [editor])

  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.isEditable === Boolean(disabled)) {
      editor.setEditable(!disabled)
    }
  }, [editor, disabled])

  return (
    <div className={`rich-editor ${className ?? ''}`}>
      {editor && <Toolbar editor={editor} disabled={disabled} onPickImage={onPickImage} />}
      <EditorContent
        editor={editor}
        className="rich-editor-content"
        style={{ fontFamily, fontSize: fontSize ? `${fontSize}px` : undefined }}
      />
    </div>
  )
}

function Toolbar({
  editor,
  disabled,
  onPickImage
}: {
  editor: Editor
  disabled?: boolean
  onPickImage?(): Promise<string | null>
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
      link: e.isActive('link')
    })
  })
  const [linkOpen, setLinkOpen] = useState(false)
  const [href, setHref] = useState('')
  const [linkError, setLinkError] = useState(false)

  const button = (label: string, text: string, active: boolean, run: () => void) => (
    <button
      type="button"
      className={active ? 'tool active' : 'tool'}
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      {text}
    </button>
  )

  function openLink() {
    setHref((editor.getAttributes('link').href as string | undefined) ?? '')
    setLinkError(false)
    setLinkOpen((v) => !v)
  }

  function applyLink() {
    let url = href.trim()
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url)) url = `mailto:${url}`
    else if (/^www\./i.test(url)) url = `https://${url}`
    if (!ALLOWED_LINK.test(url)) {
      setLinkError(true)
      return
    }
    const chain = editor.chain().focus().extendMarkRange('link')
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain.insertContent({
        type: 'text',
        text: url,
        marks: [{ type: 'link', attrs: { href: url } }]
      })
    } else {
      chain.setLink({ href: url })
    }
    chain.run()
    setLinkOpen(false)
  }

  return (
    <>
      <div className="toolbar" role="toolbar">
        {button(t.bold, 'B', state.bold, () => editor.chain().focus().toggleBold().run())}
        {button(t.italic, 'I', state.italic, () => editor.chain().focus().toggleItalic().run())}
        {button(t.underline, 'U', state.underline, () =>
          editor.chain().focus().toggleUnderline().run()
        )}
        <span className="tool-sep" />
        {button(t.bulletList, '•', state.bulletList, () =>
          editor.chain().focus().toggleBulletList().run()
        )}
        {button(t.orderedList, '1.', state.orderedList, () =>
          editor.chain().focus().toggleOrderedList().run()
        )}
        <span className="tool-sep" />
        {button(t.link, '🔗', state.link || linkOpen, openLink)}
        {onPickImage &&
          button(t.insertImage, '🖼', false, () => {
            void onPickImage().then((src) => {
              if (src && !editor.isDestroyed) editor.chain().focus().setImage({ src }).run()
            })
          })}
      </div>
      {linkOpen && (
        <div className="link-row">
          <label htmlFor="link-href">{t.linkAddress}</label>
          <input
            id="link-href"
            type="text"
            value={href}
            autoFocus
            placeholder="https://"
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                applyLink()
              } else if (e.key === 'Escape') setLinkOpen(false)
            }}
          />
          <button type="button" onClick={applyLink}>
            {t.insertLink}
          </button>
          {state.link && (
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run()
                setLinkOpen(false)
              }}
            >
              {t.removeLink}
            </button>
          )}
          {linkError && <span className="field-error">{t.invalidLink}</span>}
        </div>
      )}
    </>
  )
}

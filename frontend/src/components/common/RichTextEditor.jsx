import React, { useEffect } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import RichTextFontMark, { FONT_CHOICES } from './richTextFontMark'
import styles from './RichTextEditor.module.css'

const FONT_LABELS = { serif: 'Serif', sans: 'Sans-serif', mono: 'Monospace' }

// Only the formatting backend/app/services/rich_text.py's sanitizer allows
// through survives a save: bold, italic, bullet/numbered lists, and the
// three semantic font choices. StarterKit ships a lot more than that
// (headings, code blocks, blockquotes, strikethrough, links...), so those
// extras are switched off below rather than left for the backend to
// silently strip on save.
export default function RichTextEditor ({
  value,
  onChange,
  ariaLabel,
  placeholder = '',
  autoFocus = false,
  disabled = false,
  className = '',
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        code: false,
        horizontalRule: false,
        strike: false,
        link: false,
      }),
      RichTextFontMark,
      Placeholder.configure({ placeholder }),
    ],
    content: value || '',
    editable: !disabled,
    autofocus: autoFocus,
    onUpdate: ({ editor: instance }) => {
      onChange?.(instance.isEmpty ? '' : instance.getHTML())
    },
    editorProps: {
      attributes: {
        'aria-label': ariaLabel,
        class: styles.content,
      },
    },
  })

  useEffect(() => {
    editor?.setEditable(!disabled)
  }, [disabled, editor])

  // Keeps the editor in sync when `value` changes from outside a keystroke
  // in it -- an undo/reset elsewhere reverting the draft, or switching which
  // exam is being edited. A same-content no-op check keeps this from
  // fighting the editor's own onUpdate -> parent state -> value round trip
  // on every keystroke, which would otherwise reset the cursor to the start
  // after each character typed.
  useEffect(() => {
    if (!editor) return
    const next = value || ''
    if (next !== (editor.isEmpty ? '' : editor.getHTML())) {
      editor.commands.setContent(next, { emitUpdate: false })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor])

  if (!editor) return null

  const activeFont = FONT_CHOICES.find((face) => editor.isActive('fontChoice', { face })) || ''

  return (
    <div className={`${styles.wrap} ${className}`}>
      <div className={styles.toolbar} role="toolbar" aria-label={ariaLabel ? `${ariaLabel} formatting` : 'Formatting'}>
        <button
          type="button"
          className={editor.isActive('bold') ? styles.active : ''}
          onClick={() => editor.chain().focus().toggleBold().run()}
          aria-label="Bold"
          aria-pressed={editor.isActive('bold')}
          disabled={disabled}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          className={editor.isActive('italic') ? styles.active : ''}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          aria-label="Italic"
          aria-pressed={editor.isActive('italic')}
          disabled={disabled}
        >
          <em>I</em>
        </button>
        <span className={styles.divider} aria-hidden="true" />
        <button
          type="button"
          className={editor.isActive('bulletList') ? styles.active : ''}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          aria-label="Bullet list"
          aria-pressed={editor.isActive('bulletList')}
          disabled={disabled}
        >
          • List
        </button>
        <button
          type="button"
          className={editor.isActive('orderedList') ? styles.active : ''}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          aria-label="Numbered list"
          aria-pressed={editor.isActive('orderedList')}
          disabled={disabled}
        >
          1. List
        </button>
        <span className={styles.divider} aria-hidden="true" />
        <select
          className={styles.fontSelect}
          aria-label="Font"
          value={activeFont}
          disabled={disabled}
          onChange={(event) => {
            const face = event.target.value
            if (face) editor.chain().focus().setFontChoice(face).run()
            else editor.chain().focus().unsetFontChoice().run()
          }}
        >
          <option value="">Default font</option>
          {FONT_CHOICES.map((face) => (
            <option key={face} value={face}>{FONT_LABELS[face]}</option>
          ))}
        </select>
      </div>
      <EditorContent editor={editor} />
    </div>
  )
}

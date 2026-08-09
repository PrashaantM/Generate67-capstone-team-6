import React from 'react'
import DOMPurify from 'dompurify'
import styles from './RichTextDisplay.module.css'

// Same allowed subset as the editor emits and
// backend/app/services/rich_text.py sanitizes on save -- this is a second,
// independent sanitization pass on the way to dangerouslySetInnerHTML
// (defense in depth: never trust HTML pulled from the database just
// because the backend is also supposed to have cleaned it).
const ALLOWED_TAGS = ['p', 'br', 'b', 'strong', 'i', 'em', 'ul', 'ol', 'li', 'font']
const ALLOWED_ATTR = ['face']

export default function RichTextDisplay ({ html, fallback = '', className = '', as: Tag = 'div' }) {
  const source = html?.trim() ? html : fallback
  const clean = DOMPurify.sanitize(source || '', { ALLOWED_TAGS, ALLOWED_ATTR })

  return <Tag className={`${styles.content} ${className}`} dangerouslySetInnerHTML={{ __html: clean }} />
}

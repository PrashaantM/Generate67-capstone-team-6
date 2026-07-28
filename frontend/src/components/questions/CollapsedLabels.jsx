import React, { useState } from 'react'
import Tooltip from '../common/Tooltip'
import QuestionLabelBadge from './QuestionLabelBadge'
import styles from './CollapsedLabels.module.css'

const VISIBLE_COUNT = 2

// Renders at most two label chips plus a "+N" overflow indicator so a bank
// row/card or question row with many labels never stretches out of shape.
// Hovering the "+N" previews the rest via the shared Tooltip; clicking it
// expands the full list inline. It's a real button (not just a hover
// target) and always stops the click from reaching the row/card underneath
// it, so it never triggers that row's "open" action.
//
// `labels` takes the same shape QuestionLabelBadge expects (`{ name, color?
// }`, e.g. real question labels) — callers with plain strings (bank topics)
// map them to `{ name }` first.
export default function CollapsedLabels ({ labels, emptyText = '—' }) {
  const [expanded, setExpanded] = useState(false)

  if (!labels || labels.length === 0) {
    return <span className={styles.empty}>{emptyText}</span>
  }

  const hiddenCount = labels.length - VISIBLE_COUNT
  const visible = expanded || hiddenCount <= 0 ? labels : labels.slice(0, VISIBLE_COUNT)
  const hidden = expanded ? [] : labels.slice(VISIBLE_COUNT)

  return (
    <div className={styles.row}>
      {visible.map((label) => (
        <QuestionLabelBadge key={label.label_id ?? label.name} label={label} />
      ))}
      {hidden.length > 0 && (
        <Tooltip content={hidden.map((label) => label.name).join(', ')}>
          <button
            type="button"
            className={styles.more}
            onClick={(e) => {
              e.stopPropagation()
              setExpanded(true)
            }}
          >
            +{hidden.length}
          </button>
        </Tooltip>
      )}
    </div>
  )
}

import React from 'react'

// The toolbar shown above the question table while multi-select is active:
// select-all, bulk label add/remove, and the status-dependent
// archive/activate action. Pulled out of QuestionBankDetailPage verbatim --
// same markup, same class names (via the `styles` module passed down from
// the page) -- purely to shrink that file.
export default function QuestionBulkActionsToolbar ({
  selection,
  bankArchived,
  statusFilter,
  bulkStatusUpdating,
  onOpenBulkLabelModal,
  onBulkActivate,
  onBulkArchive,
  styles,
}) {
  if (!selection.selectionMode) return null

  return (
    <div className={styles.selectionToolbar}>
      <div className={styles.selectionToolbarLeft}>
        <label className={styles.selectAllChip}>
          <input
            type="checkbox"
            aria-label="Select all questions"
            checked={selection.allSelected}
            onChange={selection.toggleSelectAll}
          />
          Select All
        </label>
        <span className={styles.selectionCount}>
          {selection.selectedIds.size > 0
            ? `${selection.selectedIds.size} question(s) selected`
            : 'Click, shift-click, or drag across questions to select them'}
        </span>
      </div>

      <div className={styles.headerActions}>
        <span
          className={styles.tooltipWrap}
          data-tooltip={
            bankArchived
              ? 'Archived question banks are read-only'
              : statusFilter === 'archived'
                ? 'Archived questions are read only'
                : undefined
          }
        >
          <button
            type="button"
            className={styles.secondary}
            onClick={() => onOpenBulkLabelModal('add')}
            disabled={selection.selectedIds.size === 0 || bankArchived || statusFilter === 'archived'}
          >
            Add Labels
          </button>
        </span>
        <span
          className={styles.tooltipWrap}
          data-tooltip={
            bankArchived
              ? 'Archived question banks are read-only'
              : statusFilter === 'archived'
                ? 'Archived questions are read only'
                : undefined
          }
        >
          <button
            type="button"
            className={styles.secondary}
            onClick={() => onOpenBulkLabelModal('remove')}
            disabled={selection.selectedIds.size === 0 || bankArchived || statusFilter === 'archived'}
          >
            Remove Labels
          </button>
        </span>
        {statusFilter === 'archived' ? (
          <span
            className={styles.tooltipWrap}
            data-tooltip={bankArchived ? 'Archived question banks are read-only' : undefined}
          >
            <button
              type="button"
              className={styles.secondary}
              onClick={onBulkActivate}
              disabled={selection.selectedIds.size === 0 || bankArchived || bulkStatusUpdating}
            >
              Activate
            </button>
          </span>
        ) : (
          <span
            className={styles.tooltipWrap}
            data-tooltip={bankArchived ? 'Archived question banks are read-only' : undefined}
          >
            <button
              type="button"
              className={styles.danger}
              onClick={onBulkArchive}
              disabled={selection.selectedIds.size === 0 || bankArchived || bulkStatusUpdating}
            >
              Archive
            </button>
          </span>
        )}
        <button
          type="button"
          className={styles.secondary}
          onClick={selection.clearSelection}
          disabled={selection.selectedIds.size === 0}
        >
          Clear Selection
        </button>
        <button
          type="button"
          className={styles.secondary}
          onClick={selection.exitSelectionMode}
        >
          Done
        </button>
      </div>
    </div>
  )
}

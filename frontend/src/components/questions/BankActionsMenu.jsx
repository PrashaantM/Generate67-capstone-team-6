import React from 'react'
import Dropdown from '../common/Dropdown'
import styles from './BankActionsMenu.module.css'

// The "⋮" overflow menu shared by the bank table row and bank card: every
// action beyond the single primary "Open" lives here so the row/card itself
// stays scannable. Takes the exact derived state + handlers produced by
// useBankRowState so this never drifts from what the two views wire up.
export default function BankActionsMenu ({
  isBusy,
  bankStatus,
  statusActionLabel,
  onToggleStatusClick,
  canEdit,
  canManageShares,
  canCopy,
  canToggleStatus,
  onRenameClick,
  onShareClick,
  onCopyClick,
}) {
  const hasIdentityActions = canEdit || canManageShares || canCopy
  return (
    <Dropdown
      align="right"
      placement="top"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          className={styles.trigger}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="More actions"
          onClick={(e) => {
            e.stopPropagation()
            toggle()
          }}
        >
          ⋮
        </button>
      )}
    >
      {({ close }) => (
        <div role="menu" className={styles.menu}>
          {canEdit && (
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              disabled={isBusy}
              onClick={() => {
                onRenameClick()
                close()
              }}
            >
              Rename
            </button>
          )}
          {canManageShares && (
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              disabled={isBusy}
              onClick={() => {
                onShareClick()
                close()
              }}
            >
              Share
            </button>
          )}
          {canCopy && (
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              disabled={isBusy}
              onClick={() => {
                onCopyClick()
                close()
              }}
            >
              Copy to Another Course
            </button>
          )}
          {hasIdentityActions && canToggleStatus && <div className={styles.menuDivider} />}
          {canToggleStatus && (
            <button
              type="button"
              role="menuitem"
              className={`${styles.menuItem} ${bankStatus === 'active' ? styles.menuItemDanger : ''}`}
              disabled={isBusy}
              onClick={(e) => {
                onToggleStatusClick(e)
                close()
              }}
            >
              {statusActionLabel === 'Updating...' ? statusActionLabel : `${statusActionLabel} Bank`}
            </button>
          )}
        </div>
      )}
    </Dropdown>
  )
}

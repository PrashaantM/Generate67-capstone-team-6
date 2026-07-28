import React from 'react'
import Dropdown from '../common/Dropdown'
import styles from './BankActionsMenu.module.css'

// The "⋮" overflow menu shared by the bank table row and bank card: every
// action beyond the single primary "Open" lives here so the row/card itself
// stays scannable. Takes the exact derived state + handlers produced by
// useBankRowState so this never drifts from what the two views wire up.
export default function BankActionsMenu ({
  archived,
  mode,
  isBusy,
  bankStatus,
  assignActionLabel,
  statusActionLabel,
  onAssignClick,
  onUnassignClick,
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
          {hasIdentityActions && <div className={styles.menuDivider} />}
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            disabled={isBusy || archived}
            onClick={(e) => {
              onAssignClick(e)
              close()
            }}
          >
            {mode === 'assign' ? 'Assign to Offering' : 'Switch Offering'}
          </button>
          {mode === 'switch' && (
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              disabled={isBusy}
              onClick={(e) => {
                onUnassignClick(e)
                close()
              }}
            >
              Unassign from Offering
            </button>
          )}
          {canToggleStatus && (
            <>
              <div className={styles.menuDivider} />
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
            </>
          )}
        </div>
      )}
    </Dropdown>
  )
}

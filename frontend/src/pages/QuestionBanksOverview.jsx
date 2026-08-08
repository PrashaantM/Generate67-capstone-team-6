import React, { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { fetchCourses } from '../api/courses'
import {
  fetchQuestionBanks,
  updateQuestionBank,
  updateBankStatus,
  fetchSharedWithMe,
} from '../api/question_bank'
import { getBackendErrorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import StatusBadge from '../components/common/StatusBadge'
import Breadcrumbs from '../components/common/Breadcrumbs'
import Dropdown from '../components/common/Dropdown'
import CollapsedLabels from '../components/questions/CollapsedLabels'
import BankActionsMenu from '../components/questions/BankActionsMenu'
import IconButton from '../components/common/IconButton'
import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import QuestionBankCreateForm from '../components/questions/QuestionBankCreateForm'
import useBankRowState from '../components/questions/useBankRowState'
import useMultiSelect from '../hooks/useMultiSelect'
import QuestionBankExportModal from '../components/questions/QuestionBankExportModal'
import ExportAllBanksModal from '../components/questions/ExportAllBanksModal'
import Modal from '../components/common/Modal'
import EmptyState from '../components/common/EmptyState'
import QuestionBankShareModal from '../components/questions/QuestionBankShareModal'
import CopyToCourseModal from '../components/questions/CopyToCourseModal'
import useCopyBankToCourse from '../components/questions/useCopyBankToCourse'
import styles from './QuestionBanks.module.css'
import ws from './QuestionBanksOverview.module.css'

const VIEW_MODE_STORAGE_KEY = 'questionBanksOverview.viewMode'
const SHARED_VIEW_MODE_STORAGE_KEY = 'questionBanksOverview.sharedViewMode'

// Bank topics are plain strings (unlike real question labels, which are
// {label_id, name, color} objects) — CollapsedLabels expects the latter
// shape, so wrap each topic before handing it over.
function topicsAsLabels (topics) {
  return (topics || []).map((name) => ({ name }))
}

function loadStoredViewMode () {
  try {
    return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY) === 'card' ? 'card' : 'table'
  } catch {
    return 'table'
  }
}

function loadStoredSharedViewMode () {
  try {
    return window.localStorage.getItem(SHARED_VIEW_MODE_STORAGE_KEY) === 'card' ? 'card' : 'table'
  } catch {
    return 'table'
  }
}

// A single-select dropdown filter chip — the shared visual/interaction
// pattern behind "Status ▾ / Course ▾ / Outcome ▾" so they read as one
// cohesive toolbar instead of several different widgets.
function FilterChip ({ label, value, options, onChange }) {
  // `current` can legitimately be missing -- e.g. a deep link sets this
  // filter to a value (a course_id, say) before that value's own option has
  // loaded, or ever will (a course with nothing to filter for isn't listed).
  // Falls back to just the bare label rather than crashing on `.label`.
  const current = options.find((o) => o.value === value)
  const isActive = value !== options[0].value

  return (
    <Dropdown
      trigger={({ toggle, open }) => (
        <button
          type="button"
          className={`${ws.filterChip} ${isActive ? ws.filterChipActive : ''}`}
          aria-expanded={open}
          onClick={toggle}
        >
          {label}{isActive && current ? `: ${current.label}` : ''} <span className={ws.filterChipCaret}>▾</span>
        </button>
      )}
    >
      {({ close }) => (
        <div role="menu" className={ws.filterMenu} aria-label={label}>
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="menuitemradio"
              aria-checked={value === opt.value}
              className={`${ws.filterMenuItem} ${value === opt.value ? ws.filterMenuItemActive : ''}`}
              onClick={() => { onChange(opt.value); close() }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </Dropdown>
  )
}

function LabelsFilterChip ({ labelOptions, labelFilter, onToggleLabel, labelMatchMode, onSetMatchMode, onClear }) {
  const [query, setQuery] = useState('')
  const filteredOptions = labelOptions.filter((l) => l.toLowerCase().includes(query.toLowerCase()))

  return (
    <Dropdown
      panelClassName={ws.labelsPanel}
      trigger={({ toggle, open }) => (
        <button
          type="button"
          className={`${ws.filterChip} ${labelFilter.length > 0 ? ws.filterChipActive : ''}`}
          aria-expanded={open}
          onClick={toggle}
        >
          Labels{labelFilter.length > 0 ? ` (${labelFilter.length})` : ''} <span className={ws.filterChipCaret}>▾</span>
        </button>
      )}
    >
      {() => (
        <div>
          {labelOptions.length > 6 && (
            <input
              type="text"
              className={ws.labelsPanelSearch}
              placeholder="Search labels…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          )}
          <div className={ws.labelsPanelList} role="group" aria-label="Filter by label">
            {filteredOptions.length === 0 && <p className={ws.labelsPanelEmpty}>No matching labels.</p>}
            {filteredOptions.map((label) => (
              <label key={label} className={ws.labelsPanelItem}>
                <input
                  type="checkbox"
                  checked={labelFilter.includes(label)}
                  onChange={() => onToggleLabel(label)}
                />
                {label}
              </label>
            ))}
          </div>
          {labelFilter.length > 1 && (
            <div className={ws.labelsPanelMatchMode} role="radiogroup" aria-label="Label match mode">
              <label>
                <input
                  type="radio"
                  name="bank-overview-label-match"
                  checked={labelMatchMode === 'any'}
                  onChange={() => onSetMatchMode('any')}
                />
                Match any selected label
              </label>
              <label>
                <input
                  type="radio"
                  name="bank-overview-label-match"
                  checked={labelMatchMode === 'all'}
                  onChange={() => onSetMatchMode('all')}
                />
                Match all selected labels
              </label>
            </div>
          )}
          {labelFilter.length > 0 && (
            <button type="button" className={ws.labelsPanelClear} onClick={onClear}>
              Clear labels
            </button>
          )}
        </div>
      )}
    </Dropdown>
  )
}

function BankCard ({
  bank, course, courseId, navigate, busyBankIds,
  onToggleStatus, onExport,
  index, selectionMode, isSelected, onItemMouseDown, onItemMouseEnter, onItemClick,
  onStartEdit, onOpenShareModal, onOpenCopyModal,
}) {
  const {
    isBusy,
    statusActionLabel, openBank,
    handleToggleStatusClick,
  } = useBankRowState({
    bank, courseId, navigate, busyBankIds,
    onToggleStatus,
  })

  function handleClick (e) {
    if (selectionMode) {
      onItemClick(e, bank.bank_id, index)
      return
    }
    openBank(e)
  }

  return (
    <div
      id={`bank-card-${bank.bank_id}`}
      className={`${ws.card} ${isSelected ? ws.cardSelected : ''}`}
      onMouseDown={(e) => onItemMouseDown(e, index)}
      onMouseEnter={() => onItemMouseEnter(index)}
      onClick={handleClick}
    >
      <div className={ws.cardTopRow}>
        {selectionMode && (
          <input
            type="checkbox"
            className={ws.cardSelectCheckbox}
            aria-label={`Select ${bank.bank_name}`}
            checked={isSelected}
            onChange={() => {}}
            tabIndex={-1}
          />
        )}
        <div className={ws.cardTitle} title={bank.bank_name}>{bank.bank_name}</div>
        <div className={ws.cardTitleActions}>
          {bank.can_edit && (
            <IconButton
              icon="edit"
              label="Rename this question bank"
              tooltipPosition="bottom"
              onClick={(e) => { e.stopPropagation(); onStartEdit(bank) }}
            />
          )}
          {bank.can_manage_shares && (
            <IconButton
              icon="share"
              label="Share this question bank"
              tooltipPosition="bottom"
              onClick={(e) => { e.stopPropagation(); onOpenShareModal(bank) }}
            />
          )}
          <IconButton
            icon="export"
            label="Export Question Bank"
            tooltipPosition="bottom"
            onClick={(e) => { e.stopPropagation(); onExport(course, bank) }}
          />
        </div>
      </div>

      <div className={ws.cardMetaRow}>
        <StatusBadge status={bank.status} />
        <span className={ws.countChip}>
          {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
        </span>
        {bank.share_count > 0 && (
          <span
            className={styles.shareBadge}
            title={`Shared with ${bank.share_count} instructor${bank.share_count === 1 ? '' : 's'}`}
          >
            👥 {bank.share_count}
          </span>
        )}
      </div>

      <div className={ws.cardLabelsSlot} data-row-selection-ignore>
        <CollapsedLabels labels={topicsAsLabels(bank.topics)} emptyText="No labels" />
      </div>

      <div className={ws.cardOfferingRow}>
        <span className={ws.cardCourseName} title={course.course_name}>
          {course.course_code || course.course_name}
        </span>
      </div>

      <div className={ws.cardFooter} data-row-selection-ignore onClick={(e) => e.stopPropagation()}>
        <button type="button" className={`${styles.primary} ${ws.openBtn}`} onClick={openBank}>
          Open
        </button>
        <BankActionsMenu
          isBusy={isBusy}
          bankStatus={bank.status}
          statusActionLabel={statusActionLabel}
          onToggleStatusClick={handleToggleStatusClick}
          canCopy={bank.can_copy}
          canToggleStatus={bank.can_delete_bank}
          onCopyClick={() => onOpenCopyModal(bank)}
        />
      </div>
    </div>
  )
}

// UR2.27: a bank another instructor shared with the caller. Lives outside
// any course the caller belongs to, so no course/offering/assign controls
// apply — mirrors BankCard's skeleton (title/actions, meta row, labels,
// footer) with that row swapped for difficulty + learning outcome instead.
function SharedBankCard({ bank, navigate, onExport, onOpenCopyModal }) {
  const outcome = (bank.learning_outcomes || [])[0] || null

  function openBank (e) {
    e?.stopPropagation()
    navigate(`/banks/${bank.bank_id}?courseId=${bank.course_id}`)
  }

  return (
    <div
      className={ws.card}
      role="link"
      tabIndex={0}
      aria-label={`Open question bank ${bank.bank_name}`}
      onClick={openBank}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          openBank()
        }
      }}
    >
      <div className={ws.cardTopRow}>
        <div className={ws.cardTitle} title={bank.bank_name}>{bank.bank_name}</div>
        <div className={ws.cardTitleActions}>
          {bank.can_copy && (
            <IconButton
              icon="duplicate"
              label="Copy to My Course"
              tooltipPosition="bottom"
              onClick={(e) => { e.stopPropagation(); onOpenCopyModal(bank) }}
            />
          )}
          <IconButton
            icon="export"
            label="Export Question Bank"
            tooltipPosition="bottom"
            onClick={(e) => { e.stopPropagation(); onExport(bank) }}
          />
        </div>
      </div>

      <div className={ws.cardMetaRow}>
        <StatusBadge status={bank.status} />
        <span className={ws.countChip}>
          {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
        </span>
        {bank.share_count > 0 && (
          <span
            className={styles.shareBadge}
            title={`Shared with ${bank.share_count} instructor${bank.share_count === 1 ? '' : 's'}`}
          >
            👥 {bank.share_count}
          </span>
        )}
      </div>

      <div className={ws.cardLabelsSlot} data-row-selection-ignore>
        <CollapsedLabels labels={topicsAsLabels(bank.topics)} emptyText="No labels" />
      </div>

      <div className={ws.cardOfferingRow}>
        <span className={ws.cardCourseName}>
          Difficulty: {bank.difficulty || 'n/a'}
        </span>
        <span
          className={`${ws.offeringBadge} ${outcome ? ws.offeringBadgeAssigned : ws.offeringBadgeUnassigned}`}
        >
          {outcome || 'No outcome'}
        </span>
      </div>

      <div className={ws.cardFooter} data-row-selection-ignore onClick={(e) => e.stopPropagation()}>
        <button type="button" className={`${styles.primary} ${ws.openBtn}`} onClick={openBank}>
          Open
        </button>
      </div>
    </div>
  )
}

function SharedBankTableRow ({ bank, navigate, onExport, onOpenCopyModal }) {
  const outcome = (bank.learning_outcomes || [])[0] || null

  function openBank (e) {
    e?.stopPropagation()
    navigate(`/banks/${bank.bank_id}?courseId=${bank.course_id}`)
  }

  return (
    <tr
      role="link"
      tabIndex={0}
      aria-label={`Open question bank ${bank.bank_name}`}
      onClick={openBank}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          openBank()
        }
      }}
    >
      <td className={ws.tableNameCell}>
        <div className={ws.tableNameText}>
          {bank.bank_name}
          {bank.share_count > 0 && (
            <span
              className={styles.shareBadge}
              title={`Shared with ${bank.share_count} instructor${bank.share_count === 1 ? '' : 's'}`}
            >
              👥 {bank.share_count}
            </span>
          )}
        </div>
        {bank.description && <div className={ws.tableOfferingName}>{bank.description}</div>}
      </td>
      <td>{bank.question_count ?? 0}</td>
      <td><StatusBadge status={bank.status} /></td>
      <td data-row-selection-ignore><CollapsedLabels labels={topicsAsLabels(bank.topics)} /></td>
      <td>{outcome || 'No outcome'}</td>
      <td className={ws.tableActionsCell} data-row-selection-ignore onClick={(e) => e.stopPropagation()}>
        <div className={ws.tableActionsCellInner}>
          <button type="button" className={`${styles.primary} ${ws.tableActionBtn}`} onClick={openBank}>
            Open
          </button>
          {bank.can_copy && (
            <IconButton
              icon="duplicate"
              label="Copy to My Course"
              tooltipPosition="bottom"
              onClick={() => onOpenCopyModal(bank)}
            />
          )}
          <IconButton
            icon="export"
            label="Export Question Bank"
            tooltipPosition="bottom"
            onClick={() => onExport(bank)}
          />
        </div>
      </td>
    </tr>
  )
}

function SharedBankTable ({ entries, navigate, onExport, onOpenCopyModal }) {
  return (
    <div className={ws.tableWrap}>
      <table className={ws.table}>
        <thead>
          <tr>
            <th>Bank</th>
            <th>Questions</th>
            <th>Status</th>
            <th>Labels</th>
            <th>Outcome</th>
            <th className={ws.tableActionsHeader}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((bank) => (
            <SharedBankTableRow
              key={bank.bank_id}
              bank={bank}
              navigate={navigate}
              onExport={onExport}
              onOpenCopyModal={onOpenCopyModal}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ManageSharesBankCard({ bank, course, onOpenShareModal }) {
  const shareCount = bank.share_count ?? 0

  function openManage(event) {
    event.stopPropagation()
    onOpenShareModal(bank)
  }

  return (
    <div
      className={`${styles.bankCard} ${styles.manageShareCard}`}
      onClick={openManage}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          openManage(event)
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`Manage access for ${bank.bank_name}`}
    >
      <div className={styles.cardTitle} title={bank.bank_name}>{bank.bank_name}</div>
      <div className={styles.cardMeta}>
        {course.course_code} · {bank.question_count ?? 0} question{(bank.question_count ?? 0) === 1 ? '' : 's'}
      </div>
      <div className={`${styles.cardFooter} ${styles.bankCardFooter}`}>
        <span
          className={styles.shareBadge}
          title={`Shared with ${shareCount} instructor${shareCount === 1 ? '' : 's'}`}
        >
          👥 {shareCount} with access
        </span>
        <div className={styles.cardFooterActions}>
          <button
            type="button"
            className={styles.primary}
            onClick={openManage}
          >
            Manage access
          </button>
        </div>
      </div>
    </div>
  )
}


function BankTableRow ({
  bank, course, courseId, navigate, busyBankIds,
  onToggleStatus, onExport,
  index, selectionMode, isSelected, onItemMouseDown, onItemMouseEnter, onItemClick,
  onStartEdit, onOpenShareModal, onOpenCopyModal,
}) {
  const {
    isBusy,
    statusActionLabel, openBank,
    handleToggleStatusClick,
  } = useBankRowState({
    bank, courseId, navigate, busyBankIds,
    onToggleStatus,
  })

  function handleClick (e) {
    if (selectionMode) {
      onItemClick(e, bank.bank_id, index)
      return
    }
    openBank(e)
  }

  return (
    <tr
      id={`bank-card-${bank.bank_id}`}
      className={isSelected ? ws.tableRowSelected : undefined}
      onMouseDown={(e) => onItemMouseDown(e, index)}
      onMouseEnter={() => onItemMouseEnter(index)}
      onClick={handleClick}
    >
      {selectionMode && (
        <td className={ws.tableCheckboxCell}>
          <input
            type="checkbox"
            className={`${ws.tableCheckbox} ${ws.tableCheckboxVisual}`}
            aria-label={`Select ${bank.bank_name}`}
            checked={isSelected}
            onChange={() => {}}
            tabIndex={-1}
          />
        </td>
      )}
      <td className={ws.tableNameCell}>
        <div className={ws.tableNameText}>{bank.bank_name}</div>
        <div data-row-selection-ignore>
          <CollapsedLabels labels={topicsAsLabels(bank.topics)} />
        </div>
      </td>
      <td>{bank.question_count ?? 0}</td>
      <td><StatusBadge status={bank.status} /></td>
      <td className={ws.tableCourseCell}>
        <div className={ws.tableCourseName}>{course.course_code || course.course_name}</div>
      </td>
      <td className={ws.tableActionsCell} data-row-selection-ignore onClick={(e) => e.stopPropagation()}>
        <div className={ws.tableActionsCellInner}>
          <button type="button" className={`${styles.primary} ${ws.tableActionBtn}`} onClick={openBank}>
            Open
          </button>
          <IconButton
            icon="export"
            label="Export Question Bank"
            tooltipPosition="bottom"
            onClick={() => onExport(course, bank)}
          />
          <BankActionsMenu
            isBusy={isBusy}
            bankStatus={bank.status}
            statusActionLabel={statusActionLabel}
            onToggleStatusClick={handleToggleStatusClick}
            canEdit={bank.can_edit}
            canManageShares={bank.can_manage_shares}
            canCopy={bank.can_copy}
            canToggleStatus={bank.can_delete_bank}
            onRenameClick={() => onStartEdit(bank)}
            onShareClick={() => onOpenShareModal(bank)}
            onCopyClick={() => onOpenCopyModal(bank)}
          />
        </div>
      </td>
    </tr>
  )
}

function BankTable ({
  entries, navigate, busyBankIds, onToggleStatus, onExport,
  selection, onStartEdit, onOpenShareModal, onOpenCopyModal,
}) {
  const [selectAllEl, setSelectAllEl] = useState(null)
  const { selectionMode, isSelected, allSelected, toggleSelectAll, handleItemMouseDown, handleItemMouseEnter, handleItemClick } = selection
  const someSelected = !allSelected && entries.some(({ bank }) => isSelected(bank.bank_id))

  useEffect(() => {
    if (selectAllEl) selectAllEl.indeterminate = someSelected
  }, [selectAllEl, someSelected])

  return (
    <div className={ws.tableWrap}>
      <table className={ws.table}>
        <thead>
          <tr>
            {selectionMode && (
              <th className={ws.tableCheckboxCell}>
                <input
                  ref={setSelectAllEl}
                  type="checkbox"
                  className={ws.tableCheckbox}
                  aria-label="Select all visible banks"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                />
              </th>
            )}
            <th>Name</th>
            <th>Questions</th>
            <th>Status</th>
            <th>Course</th>
            <th className={ws.tableActionsHeader}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(({ bank, course }, index) => (
            <BankTableRow
              key={bank.bank_id}
              bank={bank}
              course={course}
              courseId={course.course_id}
              navigate={navigate}
              busyBankIds={busyBankIds}
              onToggleStatus={onToggleStatus}
              onExport={onExport}
              index={index}
              selectionMode={selectionMode}
              isSelected={isSelected(bank.bank_id)}
              onItemMouseDown={handleItemMouseDown}
              onItemMouseEnter={handleItemMouseEnter}
              onItemClick={handleItemClick}
              onStartEdit={onStartEdit}
              onOpenShareModal={onOpenShareModal}
              onOpenCopyModal={onOpenCopyModal}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CourseIndexSidebar ({
  courseGroups, courseFilter, onSelectCourse, onSelectBank,
  indexOpen, onToggleIndexOpen, expandedCourses, onToggleCourseExpanded,
}) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()

  const filtered = courseGroups.filter(({ course, banks }) => {
    if (!query) return true
    if (course.course_name.toLowerCase().includes(query)) return true
    if (course.course_code?.toLowerCase().includes(query)) return true
    return banks.some((bank) => bank.bank_name.toLowerCase().includes(query))
  })

  return (
    <aside className={`${ws.indexPanel} ${indexOpen ? '' : ws.indexPanelCollapsed}`}>
      <button
        type="button"
        className={ws.indexToggle}
        onClick={onToggleIndexOpen}
        aria-expanded={indexOpen}
      >
        {indexOpen ? 'Hide index ›' : '‹ Courses'}
      </button>

      {indexOpen && (
        <>
          <input
            type="search"
            className={ws.indexSearchInput}
            placeholder="Find a course or bank…"
            aria-label="Search course index"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <nav className={ws.indexBody} aria-label="Courses and question banks index">
            {filtered.map(({ course, banks }) => {
              const expanded = Boolean(expandedCourses[course.course_id]) || Boolean(query)
              return (
                <div key={course.course_id} className={ws.indexCourse}>
                  <div className={ws.indexCourseRow}>
                    <button
                      type="button"
                      className={ws.indexCourseToggle}
                      aria-label={expanded ? `Collapse ${course.course_name}` : `Expand ${course.course_name}`}
                      aria-expanded={expanded}
                      onClick={() => onToggleCourseExpanded(course.course_id)}
                    >
                      <span className={ws.indexCaret}>{expanded ? '▾' : '▸'}</span>
                    </button>
                    <button
                      type="button"
                      className={`${ws.indexCourseName} ${courseFilter === String(course.course_id) ? ws.indexCourseActive : ''}`}
                      onClick={() => onSelectCourse(course.course_id)}
                    >
                      {course.course_name}
                    </button>
                    <span className={ws.indexCountBadge}>{banks.length}</span>
                  </div>

                  {expanded && (
                    <ul className={ws.indexBankList}>
                      {banks.map((bank) => (
                        <li key={bank.bank_id}>
                          <button
                            type="button"
                            className={ws.indexBankLink}
                            onClick={() => onSelectBank(bank.bank_id)}
                          >
                            {bank.bank_name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })}
          </nav>
        </>
      )}
    </aside>
  )
}

export default function QuestionBanksOverview () {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('mine')

  // --- UR2.27: "Shared with me" tab ---
  const [sharedBanks, setSharedBanks] = useState([])
  const [sharedLoading, setSharedLoading] = useState(false)
  const [sharedError, setSharedError] = useState('')
  const [sharedStatusFilter, setSharedStatusFilter] = useState('all')
  const [sharedLabelFilter, setSharedLabelFilter] = useState([])
  const [sharedLabelMatchMode, setSharedLabelMatchMode] = useState('any')
  const [sharedOutcomeFilter, setSharedOutcomeFilter] = useState('all')
  const [sharedSearch, setSharedSearch] = useState('')
  const [sharedViewMode, setSharedViewMode] = useState(loadStoredSharedViewMode)

  useEffect(() => {
    try {
      window.localStorage.setItem(SHARED_VIEW_MODE_STORAGE_KEY, sharedViewMode)
    } catch {
      // localStorage unavailable (e.g. private browsing) — view choice just won't persist.
    }
  }, [sharedViewMode])

  const {
    open: copyModalOpen,
    bank: copyBank,
    courses: copyCourses,
    targetCourseId: copyTargetCourseId,
    name: copyName,
    submitting: copying,
    error: copyError,
    openModal: openCopyModal,
    closeModal: closeCopyModal,
    setTargetCourseId: handleCopyTargetCourseChange,
    setName: setCopyName,
    handleSubmit: handleCopySubmit,
  } = useCopyBankToCourse({
    fetchCourses: () =>
      fetchCourses().then((res) =>
        res.data.filter(
          (course) =>
            user?.user_id != null &&
            Number(course.created_by_user_id) === Number(user.user_id) &&
            course.status !== 'archived'
        )
      ),
    getErrorMessage: (err) => getBackendErrorMessage(err, 'Failed to copy question bank.'),
    onSuccess: (response, { targetCourseId }) =>
      navigate(`/banks/${response.data.bank_id}?courseId=${targetCourseId}`),
  })

  const loadSharedBanks = useCallback(() => {
    setSharedLoading(true)
    setSharedError('')
    fetchSharedWithMe()
      .then((res) => setSharedBanks(res.data || []))
      .catch((err) => setSharedError(getBackendErrorMessage(err, 'Failed to load shared question banks.')))
      .finally(() => {
        setSharedLoading(false)
      })
  }, [])

  useEffect(() => {
    if (activeTab === 'shared') {
      loadSharedBanks()
    }
  }, [activeTab, loadSharedBanks])

  const sharedLabelOptions = Array.from(new Set(sharedBanks.flatMap((bank) => bank.topics || []))).sort()
  const sharedOutcomeOptions = Array.from(
    new Set(sharedBanks.flatMap((bank) => bank.learning_outcomes || []))
  ).sort()

  function toggleSharedLabelFilter (label) {
    setSharedLabelFilter((current) =>
      current.includes(label)
        ? current.filter((item) => item !== label)
        : [...current, label]
    )
  }

  function matchesSharedFilters (bank) {
    if (sharedStatusFilter !== 'all' && bank.status !== sharedStatusFilter) return false
    if (sharedLabelFilter.length > 0) {
      const bankLabels = bank.topics || []
      const matches = sharedLabelMatchMode === 'all'
        ? sharedLabelFilter.every((label) => bankLabels.includes(label))
        : sharedLabelFilter.some((label) => bankLabels.includes(label))
      if (!matches) return false
    }
    if (sharedOutcomeFilter !== 'all' && !(bank.learning_outcomes || []).includes(sharedOutcomeFilter)) return false

    const query = sharedSearch.trim().toLowerCase()
    if (query) {
      const haystack = [bank.bank_name, bank.description, ...(bank.topics || [])]
        .filter(Boolean).join(' ').toLowerCase()
      if (!haystack.includes(query)) return false
    }
    return true
  }

  const filteredSharedBanks = sharedBanks
    .filter(matchesSharedFilters)
    .sort((a, b) => a.bank_name.localeCompare(b.bank_name))

  const hasActiveSharedFilters =
    sharedStatusFilter !== 'all' ||
    sharedOutcomeFilter !== 'all' ||
    sharedLabelFilter.length > 0 ||
    sharedSearch.trim() !== ''

  function clearAllSharedFilters () {
    setSharedStatusFilter('all')
    setSharedOutcomeFilter('all')
    setSharedLabelFilter([])
    setSharedSearch('')
  }

  const sharedOutcomeFilterOptions = [
    { value: 'all', label: 'All' },
    ...sharedOutcomeOptions.map((o) => ({ value: o, label: o })),
  ]

  const [courseGroups, setCourseGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [indexOpen, setIndexOpen] = useState(true)
  const [expandedCourses, setExpandedCourses] = useState({})
  const [statusFilter, setStatusFilter] = useState('all')
  const [courseFilter, setCourseFilter] = useState('all')
  const [labelFilter, setLabelFilter] = useState([])
  const [labelMatchMode, setLabelMatchMode] = useState('any')
  const [outcomeFilter, setOutcomeFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [pendingScrollBankId, setPendingScrollBankId] = useState(null)
  const [busyBankIds, setBusyBankIds] = useState(() => new Set())
  const [statusError, setStatusError] = useState('')
  const [viewMode, setViewMode] = useState(loadStoredViewMode)

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode)
    } catch {
      // localStorage unavailable (e.g. private browsing) — view choice just won't persist.
    }
  }, [viewMode])

  function markBusy (bankId) {
    setBusyBankIds((prev) => new Set(prev).add(bankId))
  }

  function unmarkBusy (bankId) {
    setBusyBankIds((prev) => {
      const next = new Set(prev)
      next.delete(bankId)
      return next
    })
  }

  function bulkUpdateStatus (targetStatus) {
    const toUpdate = []
    courseGroups.forEach((group) => {
      group.banks.forEach((bank) => {
        if (selection.selectedIds.has(bank.bank_id) && bank.status !== targetStatus && bank.can_delete_bank) {
          toUpdate.push({ courseId: group.course.course_id, bank })
        }
      })
    })
    if (toUpdate.length === 0) return

    toUpdate.forEach(({ bank }) => markBusy(bank.bank_id))
    setStatusError('')

    Promise.allSettled(
      toUpdate.map(({ courseId, bank }) => updateBankStatus(bank.bank_id, courseId, targetStatus))
    ).then((results) => {
      const succeededIds = new Set()
      let firstError = ''
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          succeededIds.add(toUpdate[index].bank.bank_id)
        } else if (!firstError) {
          firstError = getBackendErrorMessage(result.reason, 'Failed to update status.')
        }
      })
      if (succeededIds.size > 0) {
        setCourseGroups((prev) => prev.map((group) => ({
          ...group,
          banks: group.banks.map((b) => succeededIds.has(b.bank_id) ? { ...b, status: targetStatus } : b),
        })))
        succeededIds.forEach((id) => selection.toggleOne(id))
      }
      if (firstError) setStatusError(firstError)
    }).finally(() => {
      toUpdate.forEach(({ bank }) => unmarkBusy(bank.bank_id))
    })
  }

  const [editingBankId, setEditingBankId] = useState(null)
  const [editingBank, setEditingBank] = useState(null)
  const [editForm, setEditForm] = useState({ bank_name: '', description: '' })
  const [editFormError, setEditFormError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [shareBank, setShareBank] = useState(null)

  function handleStartEdit(bank) {
    setEditingBankId(bank.bank_id)
    setEditingBank(bank)
    setEditForm({ bank_name: bank.bank_name, description: bank.description || '' })
    setEditFormError('')
  }

  function handleCancelEdit() {
    setEditingBankId(null)
    setEditingBank(null)
    setEditFormError('')
  }

  function handleEditSubmit(e, bank) {
    e.preventDefault()
    const trimmed = editForm.bank_name.trim()
    if (!trimmed) { setEditFormError('Bank name cannot be blank.'); return }
    setEditFormError('')
    setSavingEdit(true)
    updateQuestionBank(bank.bank_id, bank.course_id, { ...editForm, bank_name: trimmed })
      .then((res) => {
        // The rename endpoint only returns the columns it updates (name/
        // description/status/etc.), not the computed can_*/count fields the
        // list endpoint adds -- merge onto the existing bank so those don't
        // vanish (hiding the actions menu) until the next full reload.
        setCourseGroups((prev) =>
          prev.map((group) =>
            group.course.course_id !== bank.course_id
              ? group
              : { ...group, banks: group.banks.map((b) => (b.bank_id === bank.bank_id ? { ...b, ...res.data } : b)) }
          )
        )
        setEditingBankId(null)
        setEditingBank(null)
      })
      .catch((err) => setEditFormError(getBackendErrorMessage(err, 'Failed to update question bank.')))
      .finally(() => setSavingEdit(false))
  }

  const [importCourseOptions, setImportCourseOptions] = useState([])
  const [importCourseId, setImportCourseId] = useState('')

  const [showCreateForm, setShowCreateForm] = useState(false)
  const [createMode, setCreateMode] = useState('manual')
  const [createCourseId, setCreateCourseId] = useState('')
  // Also from that same deep link -- kept around (unlike the one-time nav
  // state) so a "Back to Course Details" breadcrumb can stay available for
  // the whole visit to this page, not just the initial render.
  const [backToCourseId, setBackToCourseId] = useState(null)
  // Set when this page is reached from a draft exam's question-selection
  // panel (the pencil-edit "Question Banks" breadcrumb, or the "Go to
  // Question Banks" empty-state link) -- keeps a "Back to Exam" breadcrumb
  // available for the whole visit, mirroring backToCourseId above.
  const [backToExamId, setBackToExamId] = useState(null)

  const [exportAllModalOpen, setExportAllModalOpen] = useState(false)
  const [exportBankModalState, setExportBankModalState] = useState(null)

  const loadBankGroups = useCallback(async () => {
    try {
      const coursesRes = await fetchCourses()
      const activeCourses = coursesRes.data.filter(c => c.status === 'active')
      setImportCourseOptions(activeCourses)
      const groups = await Promise.all(
        activeCourses.map(async course => {
          try {
            const banksRes = await fetchQuestionBanks(course.course_id)
            return { course, banks: banksRes.data }
          } catch {
            return { course, banks: [] }
          }
        })
      )
      setCourseGroups(groups.filter(g => g.banks.length > 0))
    } catch {
      setError('Failed to load question banks.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadBankGroups()
  }, [loadBankGroups])

  // One-time deep-link intent: arriving from e.g. the Courses Dashboard's
  // "Create Question Bank" button opens this panel with that course
  // preselected. Mirrors the openCreate nav-state pattern used by
  // CoursesDashboard's own Create Course modal.
  useEffect(() => {
    const state = location.state
    if (!state?.openCreateBank || !state?.courseId) return
    setBackToCourseId(String(state.courseId))
    setActiveTab('mine')
    setShowCreateForm(true)
    setCreateMode('manual')
    setCreateCourseId(String(state.courseId))
    navigate(location.pathname, { replace: true, state: {} })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // One-time deep-link intent: arriving from a draft exam's question-
  // selection panel -- prefills the Course filter for that exam's course
  // (so the instructor isn't stuck re-finding it) and keeps a "Back to
  // Exam" breadcrumb available for the rest of this visit.
  useEffect(() => {
    const state = location.state
    if (!state?.backExamId) return
    setBackToExamId(String(state.backExamId))
    setActiveTab('mine')
    if (state.courseId) setCourseFilter(String(state.courseId))
    navigate(location.pathname, { replace: true, state: {} })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleBankImported () {
    setImportCourseId('')
    setShowCreateForm(false)
    setCreateMode('manual')
    loadBankGroups()
  }

  function handleBankCreated () {
    setShowCreateForm(false)
    setCreateMode('manual')
    setCreateCourseId('')
    loadBankGroups()
  }

  function toggleCreateForm () {
    setShowCreateForm((prev) => {
      const next = !prev
      if (next) setCreateMode('manual')
      return next
    })
  }

  function handleToggleStatus (courseId, bank) {
    const newStatus = bank.status === 'active' ? 'archived' : 'active'
    markBusy(bank.bank_id)
    setStatusError('')
    updateBankStatus(bank.bank_id, courseId, newStatus)
      .then(() => {
        setCourseGroups(prev =>
          prev.map(group =>
            group.course.course_id === courseId
              ? {
                  ...group,
                  banks: group.banks.map(b =>
                    b.bank_id === bank.bank_id ? { ...b, status: newStatus } : b
                  ),
                }
              : group
          )
        )
      })
      .catch(err => setStatusError(getBackendErrorMessage(err, 'Failed to update status.')))
      .finally(() => unmarkBusy(bank.bank_id))
  }

  function openExportBankModal (course, bank) {
    setExportBankModalState({ course, bank })
  }

  function closeExportBankModal () {
    setExportBankModalState(null)
  }

  // Shared banks have no `course` object in scope (they live outside any
  // course the caller belongs to) — synthesize the minimal shape the export
  // modal needs (course_id, for the bulk-export endpoint) from the bank row.
  function openSharedExportModal (bank) {
    setExportBankModalState({ course: { course_id: bank.course_id }, bank })
  }

  function handleSelectCourseInIndex (courseId) {
    setCourseFilter((prev) => prev === String(courseId) ? 'all' : String(courseId))
  }

  function handleSelectBankInIndex (bankId) {
    setCourseFilter('all')
    setPendingScrollBankId(bankId)
  }

  function toggleCourseExpanded (courseId) {
    setExpandedCourses((prev) => ({ ...prev, [courseId]: !prev[courseId] }))
  }

  useEffect(() => {
    if (pendingScrollBankId == null) return
    const el = document.getElementById(`bank-card-${pendingScrollBankId}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setPendingScrollBankId(null)
    }
  }, [pendingScrollBankId, courseFilter])

  // One flat list of every bank across every course — the table/card views
  // render straight from this instead of a per-course grouping, since at
  // real scale (dozens of courses, hundreds of banks) a flat, filterable
  // list scans faster than nested sections. The Course filter (and the
  // sidebar index) narrow it down instead of pre-splitting the page.
  const flatEntries = courseGroups.flatMap(({ course, banks }) =>
    banks.map((bank) => ({ bank, course }))
  )

  const labelOptions = Array.from(new Set(flatEntries.flatMap(({ bank }) => bank.topics || []))).sort()
  const outcomeOptions = Array.from(new Set(flatEntries.flatMap(({ bank }) => bank.learning_outcomes || []))).sort()
  // Every active course, not just ones with at least one bank (courseGroups
  // itself is filtered down to those) -- otherwise a course reached with
  // zero banks (e.g. the "Go to Question Banks" empty-state link, or the
  // backExamId deep link below) sets a Course filter value with no matching
  // option, and FilterChip crashes reading .label off the missing option.
  const courseOptions = importCourseOptions

  const totalBanks = flatEntries.length
  const activeBankCount = flatEntries.filter(({ bank }) => bank.status === 'active').length
  const archivedBankCount = flatEntries.filter(({ bank }) => bank.status === 'archived').length
  const totalQuestions = flatEntries.reduce((sum, { bank }) => sum + (bank.question_count || 0), 0)

  function toggleLabelFilter (label) {
    setLabelFilter(current =>
      current.includes(label)
        ? current.filter(item => item !== label)
        : [...current, label]
    )
  }

  function matchesFilters ({ bank, course }) {
    if (statusFilter !== 'all' && bank.status !== statusFilter) return false
    if (courseFilter !== 'all' && String(course.course_id) !== courseFilter) return false
    if (labelFilter.length > 0) {
      const bankLabels = bank.topics || []
      const matches = labelMatchMode === 'all'
        ? labelFilter.every(label => bankLabels.includes(label))
        : labelFilter.some(label => bankLabels.includes(label))
      if (!matches) return false
    }
    if (outcomeFilter !== 'all' && !(bank.learning_outcomes || []).includes(outcomeFilter)) return false

    const query = search.trim().toLowerCase()
    if (query) {
      const haystack = [
        bank.bank_name,
        bank.description,
        ...(bank.topics || []),
        course.course_name,
        course.course_code,
      ].filter(Boolean).join(' ').toLowerCase()
      if (!haystack.includes(query)) return false
    }
    return true
  }

  const filteredEntries = flatEntries.filter(matchesFilters)

  // The same click/shift-click/drag multi-select used for the question
  // list, reused here so bank selection behaves identically instead of
  // growing its own pattern. Range-selection is computed over this exact
  // (filtered) order, so it always matches what's on screen.
  const selection = useMultiSelect(filteredEntries.map(({ bank }) => bank.bank_id))

  // Bulk Archive/Activate mirrors the per-bank menu's can_delete_bank gate
  // (see BankActionsMenu) -- enabled as soon as at least one selected bank
  // qualifies; bulkUpdateStatus itself still skips any that don't.
  const canBulkToggleStatus = filteredEntries.some(
    ({ bank }) => selection.selectedIds.has(bank.bank_id) && bank.can_delete_bank
  )

  const hasActiveFilters =
    statusFilter !== 'all' ||
    courseFilter !== 'all' ||
    outcomeFilter !== 'all' ||
    labelFilter.length > 0 ||
    search.trim() !== ''

  function clearAllFilters () {
    setStatusFilter('all')
    setCourseFilter('all')
    setOutcomeFilter('all')
    setLabelFilter([])
    setSearch('')
  }

  const managedSharedBanks = courseGroups.flatMap(({ course, banks }) =>
    banks
      .filter((bank) => bank.can_manage_shares && (bank.share_count ?? 0) > 0)
      .map((bank) => ({ bank, course }))
  )

  if (loading) return <p style={{ padding: '2rem' }}>Loading question banks...</p>
  if (error) return <p style={{ padding: '2rem', color: 'var(--red)' }}>{error}</p>

  const statusOptions = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'archived', label: 'Archived' },
  ]
  const courseFilterOptions = [
    { value: 'all', label: 'All Courses' },
    ...courseOptions.map((c) => ({ value: String(c.course_id), label: `${c.course_name} (${c.course_code})` })),
  ]
  const outcomeFilterOptions = [
    { value: 'all', label: 'All' },
    ...outcomeOptions.map((o) => ({ value: o, label: o })),
  ]

  return (
    <div className={styles.page}>
      {backToExamId ? (
        <Breadcrumbs
          items={[
            { label: 'Back to Exam', to: `/exams/${backToExamId}` },
            { label: 'Question Banks' },
          ]}
        />
      ) : backToCourseId && (
        <Breadcrumbs
          items={[
            { label: 'Back to Course Details', to: `/?course=${backToCourseId}` },
            { label: 'Question Banks' },
          ]}
        />
      )}
      <div className={styles.header}>
        <div className={styles.titleBlock}>
          <h1>Question Banks</h1>
          {activeTab === 'mine' && (
            <div className={ws.headerActions}>
              <button
                type="button"
                className={styles.primary}
                onClick={toggleCreateForm}
              >
                Create Question Bank
              </button>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => setExportAllModalOpen(true)}
                disabled={courseGroups.length === 0}
              >
                Export All Banks
              </button>
            </div>
          )}
        </div>
      </div>

      <div className={ws.pageTabs} role="tablist" aria-label="Question bank scope">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'mine'}
          className={activeTab === 'mine' ? `${ws.pageTab} ${ws.pageTabActive}` : ws.pageTab}
          onClick={() => setActiveTab('mine')}
        >
          My Question Banks
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'shared'}
          className={activeTab === 'shared' ? `${ws.pageTab} ${ws.pageTabActive}` : ws.pageTab}
          onClick={() => setActiveTab('shared')}
        >
          Shared With Me
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'manage'}
          className={activeTab === 'manage' ? `${ws.pageTab} ${ws.pageTabActive}` : ws.pageTab}
          onClick={() => setActiveTab('manage')}
        >
          Manage Shares
        </button>

        {/* Counts describe the user's own banks, so they only belong next to the
            tabs while that tab is the one being shown. */}
        {activeTab === 'mine' && courseGroups.length > 0 && (
          <p className={ws.statsBar}>
            <strong>{totalBanks}</strong> banks
            <span className={ws.statsDot}>·</span>
            <strong>{activeBankCount}</strong> active
            <span className={ws.statsDot}>·</span>
            <strong>{archivedBankCount}</strong> archived
            <span className={ws.statsDot}>·</span>
            <strong>{totalQuestions}</strong> questions
            <span className={ws.statsDot}>·</span>
            <strong>{labelOptions.length}</strong> labels in use
          </p>
        )}
      </div>

      {activeTab === 'shared' ? (
        <>
          {sharedError && (
            <p className={styles.error} role="alert">{sharedError}</p>
          )}

          {sharedLoading ? (
            <p className={styles.empty}>Loading shared question banks...</p>
          ) : sharedBanks.length === 0 ? (
            <EmptyState
              title="Nothing shared with you yet"
              description="When another instructor shares a question bank with you, it will show up here."
            />
          ) : (
            <>
              <div className={ws.toolbar}>
                <div className={ws.searchBox}>
                  <span className={ws.searchIcon} aria-hidden="true">⌕</span>
                  <input
                    type="search"
                    className={ws.searchInput}
                    aria-label="Search shared question banks"
                    placeholder="Search name, description…"
                    value={sharedSearch}
                    onChange={(e) => setSharedSearch(e.target.value)}
                  />
                </div>

                <FilterChip label="Status" value={sharedStatusFilter} options={statusOptions} onChange={setSharedStatusFilter} />
                {sharedLabelOptions.length > 0 && (
                  <LabelsFilterChip
                    labelOptions={sharedLabelOptions}
                    labelFilter={sharedLabelFilter}
                    onToggleLabel={toggleSharedLabelFilter}
                    labelMatchMode={sharedLabelMatchMode}
                    onSetMatchMode={setSharedLabelMatchMode}
                    onClear={() => setSharedLabelFilter([])}
                  />
                )}
                {sharedOutcomeOptions.length > 0 && (
                  <FilterChip
                    label="Outcome"
                    value={sharedOutcomeFilter}
                    options={sharedOutcomeFilterOptions}
                    onChange={setSharedOutcomeFilter}
                  />
                )}

                <button
                  type="button"
                  className={ws.clearFiltersBtn}
                  onClick={clearAllSharedFilters}
                  disabled={!hasActiveSharedFilters}
                >
                  Clear filters
                </button>

                <div className={ws.toolbarSpacer} />

                <div className={ws.viewToggleGroup} role="group" aria-label="Choose view">
                  <button
                    type="button"
                    className={`${ws.viewToggleBtn} ${sharedViewMode === 'table' ? ws.viewToggleBtnActive : ''}`}
                    aria-pressed={sharedViewMode === 'table'}
                    onClick={() => setSharedViewMode('table')}
                  >
                    ▦ Table
                  </button>
                  <button
                    type="button"
                    className={`${ws.viewToggleBtn} ${sharedViewMode === 'card' ? ws.viewToggleBtnActive : ''}`}
                    aria-pressed={sharedViewMode === 'card'}
                    onClick={() => setSharedViewMode('card')}
                  >
                    ⊞ Cards
                  </button>
                </div>
              </div>

              {filteredSharedBanks.length === 0 ? (
                <div className={ws.emptyState}>
                  <p className={ws.emptyStateTitle}>
                    {sharedSearch.trim() ? 'No banks match your search' : 'No question banks match these filters'}
                  </p>
                  <p>
                    {sharedSearch.trim()
                      ? `Nothing found for "${sharedSearch.trim()}". Try a different term or clear filters.`
                      : 'Try adjusting or clearing the filters above.'}
                  </p>
                  <div className={ws.emptyStateActions}>
                    <button type="button" className={ws.clearFiltersBtn} onClick={clearAllSharedFilters}>
                      Clear filters
                    </button>
                  </div>
                </div>
              ) : sharedViewMode === 'table' ? (
                <SharedBankTable
                  entries={filteredSharedBanks}
                  navigate={navigate}
                  onExport={openSharedExportModal}
                  onOpenCopyModal={openCopyModal}
                />
              ) : (
                <div className={ws.cardGrid}>
                  {filteredSharedBanks.map((bank) => (
                    <SharedBankCard
                      key={bank.bank_id}
                      bank={bank}
                      navigate={navigate}
                      onExport={openSharedExportModal}
                      onOpenCopyModal={openCopyModal}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      ) : activeTab === 'manage' ? (
        <>
          <p className={styles.message}>
            Question banks you have shared with other instructors. Open{' '}
            <strong>Manage access</strong> to change permissions or remove someone.
          </p>
          {managedSharedBanks.length === 0 ? (
            <EmptyState
              title="No shared banks yet"
              description="Share a bank from My Question Banks (share icon). Once someone has access, it appears here so you can revoke or change it."
            />
          ) : (
            <div className={styles.grid}>
              {managedSharedBanks.map(({ bank, course }) => (
                <ManageSharesBankCard
                  key={bank.bank_id}
                  bank={bank}
                  course={course}
                  onOpenShareModal={setShareBank}
                />
              ))}
            </div>
          )}
        </>
      ) : (
      <>
      {statusError && (
        <p className={styles.error} role="alert">
          {statusError}
        </p>
      )}

      <div className={ws.quickAddArea}>
        {showCreateForm && (
          <div className={styles.createPanel}>
            <div className={ws.createPanelHeader}>
              <div className={ws.createTabs} role="tablist" aria-label="Create question bank">
                <button
                  type="button"
                  role="tab"
                  aria-selected={createMode === 'manual'}
                  className={createMode === 'manual' ? `${ws.createTab} ${ws.createTabActive}` : ws.createTab}
                  onClick={() => setCreateMode('manual')}
                >
                  Create manually
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={createMode === 'import'}
                  className={createMode === 'import' ? `${ws.createTab} ${ws.createTabActive}` : ws.createTab}
                  onClick={() => setCreateMode('import')}
                >
                  Import from file
                </button>
              </div>
              <button
                type="button"
                className={ws.createPanelCloseBtn}
                aria-label="Close create question bank panel"
                onClick={() => setShowCreateForm(false)}
              >
                ×
              </button>
            </div>

            {createMode === 'manual' ? (
              <>
                <div className={styles.filters}>
                  <select
                    aria-label="New bank course"
                    className={styles.filterBtn}
                    value={createCourseId}
                    onChange={e => setCreateCourseId(e.target.value)}
                    required
                  >
                    <option value="">Choose a course…</option>
                    {importCourseOptions.map(course => (
                      <option key={course.course_id} value={course.course_id}>
                        {course.course_name} ({course.course_code})
                      </option>
                    ))}
                  </select>

                </div>

                <QuestionBankCreateForm
                  courseId={createCourseId}
                  onCreated={handleBankCreated}
                  onCancel={() => setShowCreateForm(false)}
                />
              </>
            ) : (
              <QuestionBankImportPanel
                courseId={importCourseId ? Number(importCourseId) : null}
                bare
                onImported={handleBankImported}
                selectorsSlot={
                  <>
                    <div className={styles.filters}>
                      <div className={ws.courseFieldGroup}>
                        <span className={ws.courseFieldLabel}>
                          Course <span className={ws.requiredAsterisk} aria-hidden="true">*</span>
                        </span>
                        <select
                          aria-label="Course"
                          className={
                            importCourseId
                              ? styles.filterBtn
                              : `${styles.filterBtn} ${ws.filterBtnRequired}`
                          }
                          value={importCourseId}
                          onChange={e => setImportCourseId(e.target.value)}
                          required
                        >
                          <option value="">Choose a course…</option>
                          {importCourseOptions.map(course => (
                            <option key={course.course_id} value={course.course_id}>
                              {course.course_name} ({course.course_code})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {!importCourseId && (
                      <p className={ws.courseRequiredHint} role="alert">Select a course to import</p>
                    )}
                  </>
                }
              />
            )}
          </div>
        )}
      </div>

      {courseGroups.length === 0 && (
        <div className={ws.emptyState}>
          <p className={ws.emptyStateTitle}>No question banks yet</p>
          <p>Create one manually or import questions from a file to get started.</p>
          <div className={ws.emptyStateActions}>
            <button type="button" className={styles.primary} onClick={toggleCreateForm}>
              Create Question Bank
            </button>
          </div>
        </div>
      )}

      {courseGroups.length > 0 && (
        <>
          <div className={ws.toolbar}>
            <div className={ws.searchBox}>
              <span className={ws.searchIcon} aria-hidden="true">⌕</span>
              <input
                type="search"
                className={ws.searchInput}
                aria-label="Search question banks"
                placeholder="Search name, description, labels, course…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            <FilterChip label="Status" value={statusFilter} options={statusOptions} onChange={setStatusFilter} />
            {courseOptions.length > 1 && (
              <FilterChip label="Course" value={courseFilter} options={courseFilterOptions} onChange={setCourseFilter} />
            )}
            {labelOptions.length > 0 && (
              <LabelsFilterChip
                labelOptions={labelOptions}
                labelFilter={labelFilter}
                onToggleLabel={toggleLabelFilter}
                labelMatchMode={labelMatchMode}
                onSetMatchMode={setLabelMatchMode}
                onClear={() => setLabelFilter([])}
              />
            )}
            {outcomeOptions.length > 0 && (
              <FilterChip label="Outcome" value={outcomeFilter} options={outcomeFilterOptions} onChange={setOutcomeFilter} />
            )}

            <button
              type="button"
              className={ws.clearFiltersBtn}
              onClick={clearAllFilters}
              disabled={!hasActiveFilters}
            >
              Clear filters
            </button>

            <button
              type="button"
              className={`${styles.secondary} ${selection.selectionMode ? ws.selectToggleActive : ''}`}
              onClick={selection.toggleSelectionMode}
            >
              {selection.selectionMode ? 'Exit Selection' : 'Select'}
            </button>

            <div className={ws.toolbarSpacer} />

            <div className={ws.viewToggleGroup} role="group" aria-label="Choose view">
              <button
                type="button"
                className={`${ws.viewToggleBtn} ${viewMode === 'table' ? ws.viewToggleBtnActive : ''}`}
                aria-pressed={viewMode === 'table'}
                onClick={() => setViewMode('table')}
              >
                ▦ Table
              </button>
              <button
                type="button"
                className={`${ws.viewToggleBtn} ${viewMode === 'card' ? ws.viewToggleBtnActive : ''}`}
                aria-pressed={viewMode === 'card'}
                onClick={() => setViewMode('card')}
              >
                ⊞ Cards
              </button>
            </div>
          </div>

          {selection.selectionMode && (
            <div className={ws.bulkBar} role="toolbar" aria-label="Bulk bank actions">
              <label className={ws.bulkBarSelectAllChip}>
                <input
                  type="checkbox"
                  aria-label="Select all visible banks"
                  checked={selection.allSelected}
                  onChange={selection.toggleSelectAll}
                />
                Select All
              </label>
              <span className={ws.bulkBarCount}>
                {selection.selectedIds.size > 0
                  ? `${selection.selectedIds.size} selected`
                  : 'Click, shift-click, or drag across banks to select them'}
              </span>
              <div className={ws.bulkBarSpacer} />
              <button
                type="button"
                className={styles.secondary}
                onClick={() => bulkUpdateStatus('archived')}
                disabled={selection.selectedIds.size === 0 || !canBulkToggleStatus}
              >
                Archive
              </button>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => bulkUpdateStatus('active')}
                disabled={selection.selectedIds.size === 0 || !canBulkToggleStatus}
              >
                Activate
              </button>
              <button
                type="button"
                className={ws.bulkBarClearBtn}
                onClick={selection.clearSelection}
                disabled={selection.selectedIds.size === 0}
              >
                Clear
              </button>
              <button type="button" className={styles.secondary} onClick={selection.exitSelectionMode}>
                Done
              </button>
            </div>
          )}

          {filteredEntries.length === 0 && (
            <div className={ws.emptyState}>
              <p className={ws.emptyStateTitle}>
                {search.trim() ? 'No banks match your search' : 'No question banks match these filters'}
              </p>
              <p>
                {search.trim()
                  ? `Nothing found for "${search.trim()}". Try a different term or clear filters.`
                  : 'Try adjusting or clearing the filters above.'}
              </p>
              <div className={ws.emptyStateActions}>
                <button type="button" className={ws.clearFiltersBtn} onClick={clearAllFilters}>
                  Clear filters
                </button>
              </div>
            </div>
          )}

          {filteredEntries.length > 0 && (
            <div className={styles.overviewLayout}>
              <div className={styles.overviewMain}>
                {viewMode === 'table' ? (
                  <BankTable
                    entries={filteredEntries}
                    navigate={navigate}
                    busyBankIds={busyBankIds}
                    onToggleStatus={handleToggleStatus}
                    onExport={openExportBankModal}
                    selection={selection}
                    onStartEdit={handleStartEdit}
                    onOpenShareModal={setShareBank}
                    onOpenCopyModal={openCopyModal}
                  />
                ) : (
                  <div className={ws.cardGrid}>
                    {filteredEntries.map(({ bank, course }, index) => (
                      <BankCard
                        key={bank.bank_id}
                        bank={bank}
                        course={course}
                        courseId={course.course_id}
                        navigate={navigate}
                        busyBankIds={busyBankIds}
                        onToggleStatus={handleToggleStatus}
                        onExport={openExportBankModal}
                        index={index}
                        selectionMode={selection.selectionMode}
                        isSelected={selection.isSelected(bank.bank_id)}
                        onItemMouseDown={selection.handleItemMouseDown}
                        onItemMouseEnter={selection.handleItemMouseEnter}
                        onItemClick={selection.handleItemClick}
                        onStartEdit={handleStartEdit}
                        onOpenShareModal={setShareBank}
                        onOpenCopyModal={openCopyModal}
                      />
                    ))}
                  </div>
                )}
              </div>

              <CourseIndexSidebar
                courseGroups={courseGroups}
                courseFilter={courseFilter}
                onSelectCourse={handleSelectCourseInIndex}
                onSelectBank={handleSelectBankInIndex}
                indexOpen={indexOpen}
                onToggleIndexOpen={() => setIndexOpen((open) => !open)}
                expandedCourses={expandedCourses}
                onToggleCourseExpanded={toggleCourseExpanded}
              />
            </div>
          )}
        </>
      )}


      <ExportAllBanksModal
        open={exportAllModalOpen}
        onClose={() => setExportAllModalOpen(false)}
        courseGroups={courseGroups}
      />

      {exportBankModalState && (
        <QuestionBankExportModal
          open
          onClose={closeExportBankModal}
          bankIds={[exportBankModalState.bank.bank_id]}
          courseId={exportBankModalState.course.course_id}
        />
      )}

      </>
      )}

      <QuestionBankShareModal
        open={shareBank != null}
        bankId={shareBank?.bank_id}
        bankName={shareBank?.bank_name}
        isCreator={user?.user_id != null && Number(shareBank?.created_by_user_id) === Number(user.user_id)}
        currentUserId={user?.user_id}
        onClose={() => {
          setShareBank(null)
          loadBankGroups()
          if (activeTab === 'shared') {
            loadSharedBanks()
          }
        }}
      />



      <Modal open={editingBankId != null} onClose={handleCancelEdit} title="Rename Question Bank">
        <form className={styles.modalBody} onSubmit={(e) => handleEditSubmit(e, editingBank)}>
          <div className={styles.section}>
            <label className={styles.label} htmlFor="rename-bank-name">
              Bank name
            </label>
            <input
              id="rename-bank-name"
              className={styles.editInput}
              value={editForm.bank_name}
              onChange={(e) => setEditForm({ ...editForm, bank_name: e.target.value })}
              required
            />
          </div>
          <div className={styles.section}>
            <label className={styles.label} htmlFor="rename-bank-description">
              Description (optional)
            </label>
            <input
              id="rename-bank-description"
              className={styles.editInput}
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </div>
          {editFormError && <p className={styles.fieldError} role="alert">{editFormError}</p>}
          <div className={styles.formActions}>
            <button type="button" className={styles.secondary} disabled={savingEdit} onClick={handleCancelEdit}>
              Cancel
            </button>
            <button type="submit" className={styles.primary} disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      <CopyToCourseModal
        open={copyModalOpen}
        bank={copyBank}
        styles={styles}
        idPrefix="shared-copy"
        intro={
          <p className={styles.message}>
            Copy <strong>{copyBank?.bank_name}</strong> into a new bank in a course you own.
          </p>
        }
        courses={copyCourses}
        targetCourseId={copyTargetCourseId}
        onTargetCourseChange={handleCopyTargetCourseChange}
        name={copyName}
        onNameChange={setCopyName}
        emptyCoursesMessage={
          <p className={styles.error} role="alert">
            You don't own any active courses yet. Please{' '}
            <Link className={styles.linkButton} to="/" state={{ openCreate: true }}>
              create a course
            </Link>{' '}
            first before copying this bank.
          </p>
        }
        error={copyError}
        submitting={copying}
        onSubmit={handleCopySubmit}
        onClose={closeCopyModal}
      />
    </div>
  )
}

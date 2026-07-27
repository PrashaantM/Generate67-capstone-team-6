import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourses, fetchCourseOfferings } from '../api/courses'
import {
  fetchQuestionBanks,
  updateBankStatus,
  fetchOfferingBanks,
  assignBankToOffering,
  removeBankFromOffering,
} from '../api/question_bank'
import { getBackendErrorMessage } from '../api/client'
import { formatOfferingLabel } from '../utils/offering'
import StatusBadge from '../components/common/StatusBadge'
import Dropdown from '../components/common/Dropdown'
import CollapsedLabels from '../components/questions/CollapsedLabels'
import BankActionsMenu from '../components/questions/BankActionsMenu'
import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import QuestionBankCreateForm from '../components/questions/QuestionBankCreateForm'
import OfferingAssignModal from '../components/questions/OfferingAssignModal'
import useBankRowState from '../components/questions/useBankRowState'
import useMultiSelect from '../hooks/useMultiSelect'
import QuestionBankExportModal from '../components/questions/QuestionBankExportModal'
import ExportAllBanksModal from '../components/questions/ExportAllBanksModal'
import IconButton from '../components/common/IconButton'
import styles from './QuestionBanks.module.css'
import ws from './QuestionBanksOverview.module.css'

const VIEW_MODE_STORAGE_KEY = 'questionBanksOverview.viewMode'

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

// A single-select dropdown filter chip — the shared visual/interaction
// pattern behind "Status ▾ / Course ▾ / Outcome ▾" so they read as one
// cohesive toolbar instead of several different widgets.
function FilterChip ({ label, value, options, onChange }) {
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
          {label}{isActive ? `: ${current.label}` : ''} <span className={ws.filterChipCaret}>▾</span>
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
  bank, course, offerings, assignedOfferingId, courseId, navigate, busyBankIds,
  onToggleStatus, onOpenAssignModal, onUnassign, onExport,
  index, selectionMode, isSelected, onItemMouseDown, onItemMouseEnter, onItemClick,
}) {
  const {
    archived, mode, assignedOffering, isBusy, inlineError,
    statusActionLabel, assignActionLabel, openBank,
    handleAssignClick, handleUnassignClick, handleToggleStatusClick,
  } = useBankRowState({
    bank, course, offerings, assignedOfferingId, courseId, navigate, busyBankIds,
    onToggleStatus, onOpenAssignModal, onUnassign,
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
      <div className={styles.cardExportButton} onClick={e => e.stopPropagation()}>
        <IconButton
          icon="export"
          label="Export Question Bank"
          tooltipPosition="bottom"
          onClick={() => onExport(course, bank)}
        />
      </div>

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
        <div className={ws.cardTitle}>{bank.bank_name}</div>
      </div>

      <div className={ws.cardMetaRow}>
        <StatusBadge status={bank.status} />
        <span className={ws.countChip}>
          {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
        </span>
      </div>

      <div className={ws.cardLabelsSlot} data-row-selection-ignore>
        <CollapsedLabels labels={topicsAsLabels(bank.topics)} emptyText="No labels" />
      </div>

      <div className={ws.cardOfferingRow}>
        <span className={ws.cardCourseName} title={course.course_name}>
          {course.course_code || course.course_name}
        </span>
        <span
          className={`${ws.offeringBadge} ${assignedOffering ? ws.offeringBadgeAssigned : ws.offeringBadgeUnassigned}`}
        >
          {assignedOffering ? formatOfferingLabel(assignedOffering) : 'Unassigned'}
        </span>
      </div>

      <div className={ws.cardFooter} data-row-selection-ignore onClick={(e) => e.stopPropagation()}>
        <button type="button" className={`${styles.primary} ${ws.openBtn}`} onClick={openBank}>
          Open
        </button>
        <BankActionsMenu
          archived={archived}
          mode={mode}
          isBusy={isBusy}
          bankStatus={bank.status}
          assignActionLabel={assignActionLabel}
          statusActionLabel={statusActionLabel}
          onAssignClick={handleAssignClick}
          onUnassignClick={handleUnassignClick}
          onToggleStatusClick={handleToggleStatusClick}
        />
      </div>

      {/* Space is always reserved here so an inline error never shifts the card's height. */}
      <p className={ws.cardInlineErrorSlot} role={inlineError ? 'alert' : undefined}>
        {inlineError}
      </p>
    </div>
  )
}

function BankTableRow ({
  bank, course, offerings, assignedOfferingId, courseId, navigate, busyBankIds,
  onToggleStatus, onOpenAssignModal, onUnassign, onExport,
  index, selectionMode, isSelected, onItemMouseDown, onItemMouseEnter, onItemClick,
}) {
  const {
    archived, mode, assignedOffering, isBusy, inlineError,
    statusActionLabel, assignActionLabel, openBank,
    handleAssignClick, handleUnassignClick, handleToggleStatusClick,
  } = useBankRowState({
    bank, course, offerings, assignedOfferingId, courseId, navigate, busyBankIds,
    onToggleStatus, onOpenAssignModal, onUnassign,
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
        {inlineError && <div className={ws.tableInlineError} role="alert">{inlineError}</div>}
      </td>
      <td>{bank.question_count ?? 0}</td>
      <td><StatusBadge status={bank.status} /></td>
      <td className={ws.tableCourseCell}>
        <div className={ws.tableCourseName}>{course.course_code || course.course_name}</div>
        <div className={ws.tableOfferingName}>
          {assignedOffering ? formatOfferingLabel(assignedOffering) : 'Unassigned'}
        </div>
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
            archived={archived}
            mode={mode}
            isBusy={isBusy}
            bankStatus={bank.status}
            assignActionLabel={assignActionLabel}
            statusActionLabel={statusActionLabel}
            onAssignClick={handleAssignClick}
            onUnassignClick={handleUnassignClick}
            onToggleStatusClick={handleToggleStatusClick}
          />
        </div>
      </td>
    </tr>
  )
}

function BankTable ({
  entries, navigate, busyBankIds, onToggleStatus, onOpenAssignModal, onUnassign, onExport,
  selection,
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
            <th>Course / Offering</th>
            <th className={ws.tableActionsHeader}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(({ bank, course, offerings, assignedOfferingId }, index) => (
            <BankTableRow
              key={bank.bank_id}
              bank={bank}
              course={course}
              offerings={offerings}
              assignedOfferingId={assignedOfferingId}
              courseId={course.course_id}
              navigate={navigate}
              busyBankIds={busyBankIds}
              onToggleStatus={onToggleStatus}
              onOpenAssignModal={onOpenAssignModal}
              onUnassign={onUnassign}
              onExport={onExport}
              index={index}
              selectionMode={selectionMode}
              isSelected={isSelected(bank.bank_id)}
              onItemMouseDown={handleItemMouseDown}
              onItemMouseEnter={handleItemMouseEnter}
              onItemClick={handleItemClick}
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
        if (selection.selectedIds.has(bank.bank_id) && bank.status !== targetStatus) {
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

  const [importCourseOptions, setImportCourseOptions] = useState([])
  const [importCourseId, setImportCourseId] = useState('')
  const [importOfferingOptions, setImportOfferingOptions] = useState([])
  const [importOfferingId, setImportOfferingId] = useState('')
  const [importOfferingsError, setImportOfferingsError] = useState('')

  const [showCreateForm, setShowCreateForm] = useState(false)
  const [createCourseId, setCreateCourseId] = useState('')
  const [createOfferingOptions, setCreateOfferingOptions] = useState([])
  const [createOfferingId, setCreateOfferingId] = useState('')
  const [createOfferingsError, setCreateOfferingsError] = useState('')

  const [assignModalState, setAssignModalState] = useState(null)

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
            const [banksRes, offeringsRes] = await Promise.all([
              fetchQuestionBanks(course.course_id),
              fetchCourseOfferings(course.course_id),
            ])
            const offerings = offeringsRes.data.filter(o => o.status === 'active')
            const assignedLists = await Promise.all(
              offerings.map(offering => fetchOfferingBanks(offering.offering_id).catch(() => []))
            )
            const bankOfferingMap = {}
            offerings.forEach((offering, index) => {
              assignedLists[index].forEach((assignedBank) => {
                if (!(assignedBank.bank_id in bankOfferingMap)) {
                  bankOfferingMap[assignedBank.bank_id] = offering.offering_id
                }
              })
            })
            return { course, banks: banksRes.data, offerings, bankOfferingMap }
          } catch {
            return { course, banks: [], offerings: [], bankOfferingMap: {} }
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

  useEffect(() => {
    if (!importCourseId) {
      setImportOfferingOptions([])
      setImportOfferingId('')
      return
    }
    setImportOfferingId('')
    setImportOfferingsError('')
    let stale = false
    fetchCourseOfferings(importCourseId)
      .then((res) => {
        if (stale) return // a later course selection superseded this request
        setImportOfferingOptions(res.data.filter(o => o.status === 'active'))
      })
      .catch((err) => {
        if (stale) return
        setImportOfferingsError(getBackendErrorMessage(err, 'Failed to load course offerings.'))
      })
    return () => { stale = true }
  }, [importCourseId])

  useEffect(() => {
    if (!createCourseId) {
      setCreateOfferingOptions([])
      setCreateOfferingId('')
      return
    }
    setCreateOfferingId('')
    setCreateOfferingsError('')
    let stale = false
    fetchCourseOfferings(createCourseId)
      .then((res) => {
        if (stale) return // a later course selection superseded this request
        setCreateOfferingOptions(res.data.filter(o => o.status === 'active'))
      })
      .catch((err) => {
        if (stale) return
        setCreateOfferingsError(getBackendErrorMessage(err, 'Failed to load course offerings.'))
      })
    return () => { stale = true }
  }, [createCourseId])

  function handleBankImported () {
    setImportCourseId('')
    setImportOfferingId('')
    loadBankGroups()
  }

  function handleBankCreated () {
    setShowCreateForm(false)
    setCreateCourseId('')
    setCreateOfferingId('')
    loadBankGroups()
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

  function handleUnassign (course, bank, currentOfferingId) {
    markBusy(bank.bank_id)
    setStatusError('')
    removeBankFromOffering(currentOfferingId, bank.bank_id)
      .then(() => {
        setCourseGroups(prev =>
          prev.map(group => {
            if (group.course.course_id !== course.course_id) return group
            const nextBankOfferingMap = { ...group.bankOfferingMap }
            delete nextBankOfferingMap[bank.bank_id]
            return { ...group, bankOfferingMap: nextBankOfferingMap }
          })
        )
      })
      .catch(err => setStatusError(getBackendErrorMessage(err, 'Failed to unassign bank from offering.')))
      .finally(() => unmarkBusy(bank.bank_id))
  }

  function openAssignModal (course, offerings, bank, mode, currentOfferingId) {
    setAssignModalState({ course, offerings, bank, mode, currentOfferingId, busy: false, error: '' })
  }

  function closeAssignModal () {
    setAssignModalState(null)
  }

  function openExportBankModal (course, bank) {
    setExportBankModalState({ course, bank })
  }

  function closeExportBankModal () {
    setExportBankModalState(null)
  }

  function handleSelectOffering (newOfferingId) {
    if (!assignModalState) return
    const { course, bank, mode, currentOfferingId } = assignModalState

    setAssignModalState(prev => (prev ? { ...prev, busy: true, error: '' } : prev))

    const request = mode === 'switch'
      ? removeBankFromOffering(currentOfferingId, bank.bank_id).then(() =>
          assignBankToOffering(newOfferingId, bank.bank_id)
        )
      : assignBankToOffering(newOfferingId, bank.bank_id)

    request
      .then(() => {
        setCourseGroups(prev =>
          prev.map(group =>
            group.course.course_id === course.course_id
              ? { ...group, bankOfferingMap: { ...group.bankOfferingMap, [bank.bank_id]: newOfferingId } }
              : group
          )
        )
        setAssignModalState(null)
      })
      .catch(err => {
        setAssignModalState(prev =>
          prev
            ? { ...prev, busy: false, error: getBackendErrorMessage(err, 'Failed to update offering assignment.') }
            : prev
        )
      })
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
  const flatEntries = courseGroups.flatMap(({ course, banks, offerings, bankOfferingMap }) =>
    banks.map((bank) => ({
      bank,
      course,
      offerings,
      assignedOfferingId: bankOfferingMap[bank.bank_id] ?? null,
    }))
  )

  const labelOptions = Array.from(new Set(flatEntries.flatMap(({ bank }) => bank.topics || []))).sort()
  const outcomeOptions = Array.from(new Set(flatEntries.flatMap(({ bank }) => bank.learning_outcomes || []))).sort()
  const courseOptions = courseGroups.map(({ course }) => course)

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

  function matchesFilters ({ bank, course, assignedOfferingId, offerings }) {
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
      const assignedOffering = assignedOfferingId == null
        ? null
        : offerings.find((o) => o.offering_id === assignedOfferingId)
      const haystack = [
        bank.bank_name,
        bank.description,
        ...(bank.topics || []),
        course.course_name,
        course.course_code,
        assignedOffering ? formatOfferingLabel(assignedOffering) : null,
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
      <div className={styles.header}>
        <div className={styles.titleBlock}>
          <h1>Question Banks</h1>
          <p>Search, filter, and manage question banks across your active courses.</p>
        </div>
        <div className={ws.headerActions}>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => setExportAllModalOpen(true)}
            disabled={courseGroups.length === 0}
          >
            Export All Banks
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={() => setShowCreateForm(prev => !prev)}
          >
            + New Question Bank
          </button>
        </div>
      </div>

      {statusError && (
        <p className={styles.error} role="alert">
          {statusError}
        </p>
      )}

      {courseGroups.length > 0 && (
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

      <div className={ws.quickAddArea}>
        {showCreateForm && (
          <div className={styles.createPanel}>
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

              <select
                aria-label="New bank course offering (optional)"
                className={styles.filterBtn}
                value={createOfferingId}
                onChange={e => setCreateOfferingId(e.target.value)}
                disabled={!createCourseId || createOfferingOptions.length === 0}
              >
                <option value="">No offering (course only)</option>
                {createOfferingOptions.map(offering => (
                  <option key={offering.offering_id} value={offering.offering_id}>
                    {formatOfferingLabel(offering)}
                  </option>
                ))}
              </select>

              {createOfferingsError && (
                <p className={styles.error} role="alert">{createOfferingsError}</p>
              )}
            </div>

            <QuestionBankCreateForm
              courseId={createCourseId}
              offeringId={createOfferingId}
              onCreated={handleBankCreated}
              onCancel={() => setShowCreateForm(false)}
            />
          </div>
        )}

        <QuestionBankImportPanel
          courseId={importCourseId ? Number(importCourseId) : null}
          offeringId={importOfferingId ? Number(importOfferingId) : null}
          defaultCollapsed
          onImported={handleBankImported}
          selectorsSlot={
            <div className={styles.filters}>
              <select
                aria-label="Course"
                className={styles.filterBtn}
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

              <select
                aria-label="Course offering (optional)"
                className={styles.filterBtn}
                value={importOfferingId}
                onChange={e => setImportOfferingId(e.target.value)}
                disabled={!importCourseId || importOfferingOptions.length === 0}
              >
                <option value="">No offering (course only)</option>
                {importOfferingOptions.map(offering => (
                  <option key={offering.offering_id} value={offering.offering_id}>
                    {formatOfferingLabel(offering)}
                  </option>
                ))}
              </select>

              {importOfferingsError && (
                <p className={styles.error} role="alert">{importOfferingsError}</p>
              )}
            </div>
          }
        />
      </div>

      {courseGroups.length === 0 && (
        <div className={ws.emptyState}>
          <p className={ws.emptyStateTitle}>No question banks yet</p>
          <p>Create one manually or import questions from a file to get started.</p>
          <div className={ws.emptyStateActions}>
            <button type="button" className={styles.primary} onClick={() => setShowCreateForm(true)}>
              + New Question Bank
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
                placeholder="Search name, description, labels, course, offering…"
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
                disabled={selection.selectedIds.size === 0}
              >
                Archive
              </button>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => bulkUpdateStatus('active')}
                disabled={selection.selectedIds.size === 0}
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
                    onOpenAssignModal={openAssignModal}
                    onUnassign={handleUnassign}
                    onExport={openExportBankModal}
                    selection={selection}
                  />
                ) : (
                  <div className={ws.cardGrid}>
                    {filteredEntries.map(({ bank, course, offerings, assignedOfferingId }, index) => (
                      <BankCard
                        key={bank.bank_id}
                        bank={bank}
                        course={course}
                        offerings={offerings}
                        assignedOfferingId={assignedOfferingId}
                        courseId={course.course_id}
                        navigate={navigate}
                        busyBankIds={busyBankIds}
                        onToggleStatus={handleToggleStatus}
                        onOpenAssignModal={openAssignModal}
                        onUnassign={handleUnassign}
                        onExport={openExportBankModal}
                        index={index}
                        selectionMode={selection.selectionMode}
                        isSelected={selection.isSelected(bank.bank_id)}
                        onItemMouseDown={selection.handleItemMouseDown}
                        onItemMouseEnter={selection.handleItemMouseEnter}
                        onItemClick={selection.handleItemClick}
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

      {assignModalState && (
        <OfferingAssignModal
          open
          mode={assignModalState.mode}
          bankName={assignModalState.bank.bank_name}
          offerings={assignModalState.offerings.filter(
            (offering) => offering.offering_id !== assignModalState.currentOfferingId
          )}
          busy={assignModalState.busy}
          error={assignModalState.error}
          onSelect={handleSelectOffering}
          onClose={closeAssignModal}
        />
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
    </div>
  )
}

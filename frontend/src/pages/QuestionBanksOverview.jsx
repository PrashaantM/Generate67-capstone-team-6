import React, { useCallback, useEffect, useRef, useState } from 'react'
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
import Tooltip from '../components/common/Tooltip'
import DifficultyBadge from '../components/questions/DifficultyBadge'
import QuestionLabelBadge from '../components/questions/QuestionLabelBadge'
import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import QuestionBankCreateForm from '../components/questions/QuestionBankCreateForm'
import OfferingAssignModal from '../components/questions/OfferingAssignModal'
import useBankRowState from '../components/questions/useBankRowState'
import styles from './QuestionBanks.module.css'
import ws from './QuestionBanksOverview.module.css'

const COLLAPSED_VISIBLE_COUNT = 4
const VIEW_MODE_STORAGE_KEY = 'questionBanksOverview.viewMode'

function loadStoredViewMode () {
  try {
    return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY) === 'table' ? 'table' : 'card'
  } catch {
    return 'card'
  }
}

// Splits a course's banks into an "Unassigned" bucket and one bucket per
// offering the course has, in the order those offerings were given.
function groupBanksByOffering (banks, offerings, bankOfferingMap) {
  const unassigned = []
  const byOfferingId = new Map(offerings.map((offering) => [offering.offering_id, []]))

  banks.forEach((bank) => {
    const offeringId = bankOfferingMap[bank.bank_id]
    if (offeringId != null && byOfferingId.has(offeringId)) {
      byOfferingId.get(offeringId).push(bank)
    } else {
      unassigned.push(bank)
    }
  })

  const groups = offerings
    .map((offering) => ({ offering, banks: byOfferingId.get(offering.offering_id) }))
    .filter((group) => group.banks.length > 0)

  return { unassigned, groups }
}

function BankCard({
  bank,
  course,
  offerings,
  assignedOfferingId,
  courseId,
  navigate,
  busyBankIds,
  onToggleStatus,
  onOpenAssignModal,
  onUnassign,
  selected,
  onToggleSelect,
}) {
  const {
    archived,
    mode,
    assignedOffering,
    isBusy,
    inlineError,
    statusActionLabel,
    assignActionLabel,
    assignTooltip,
    openBank,
    handleAssignClick,
    handleUnassignClick,
    handleToggleStatusClick,
  } = useBankRowState({
    bank, course, offerings, assignedOfferingId, courseId, navigate, busyBankIds,
    onToggleStatus, onOpenAssignModal, onUnassign,
  })

  return (
    <div
      key={bank.bank_id}
      id={`bank-card-${bank.bank_id}`}
      className={styles.bankCard}
      onClick={() =>
        navigate(`/banks/${bank.bank_id}?courseId=${courseId}`, {
          state: { bankName: bank.bank_name },
        })
      }
    >
      <div className={ws.cardTopMeta}>
        <span
          className={`${ws.offeringBadge} ${assignedOffering ? ws.offeringBadgeAssigned : ws.offeringBadgeUnassigned}`}
        >
          {assignedOffering ? formatOfferingLabel(assignedOffering) : 'Unassigned'}
        </span>
        <input
          type="checkbox"
          className={ws.cardSelectCheckbox}
          aria-label={`Select ${bank.bank_name}`}
          checked={selected}
          onClick={(e) => e.stopPropagation()}
          onChange={() => onToggleSelect(bank.bank_id)}
        />
      </div>

      <div className={ws.cardTopRow}>
        <div className={ws.cardTitleWrap}>
          <div className={styles.cardTitle}>{bank.bank_name}</div>
        </div>
        <div className={ws.cardBadgeCluster}>
          <StatusBadge status={bank.status} />
          {bank.difficulty && <DifficultyBadge difficulty={bank.difficulty} />}
        </div>
      </div>

      {bank.description && <div className={styles.cardDesc}>{bank.description}</div>}

      <div className={ws.cardTopRow}>
        <span className={ws.countChip}>
          {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
        </span>
      </div>

      {bank.topics?.length > 0 && (
        <div className={ws.cardLabelsRow}>
          {bank.topics.map((topic) => (
            <QuestionLabelBadge key={topic} label={{ name: topic }} />
          ))}
        </div>
      )}

      <div className={`${styles.cardFooter} ${styles.bankCardFooter}`}>
        <button type="button" className={`${styles.primary} ${ws.openBtn}`} onClick={openBank}>
          Open
        </button>
        <div className={styles.cardFooterActions}>
          <Tooltip content={assignTooltip}>
            <button
              type="button"
              className={styles.secondary}
              disabled={isBusy || archived}
              onClick={handleAssignClick}
            >
              {assignActionLabel}
            </button>
          </Tooltip>
          {mode === 'switch' && (
            <Tooltip content="Remove from this offering">
              <button
                type="button"
                className={styles.secondary}
                disabled={isBusy}
                onClick={handleUnassignClick}
              >
                Unassign
              </button>
            </Tooltip>
          )}
          <span className={ws.cardActionsDivider} aria-hidden="true" />
          <button
            type="button"
            className={bank.status === 'active' ? styles.danger : styles.secondary}
            disabled={isBusy}
            onClick={handleToggleStatusClick}
          >
            {statusActionLabel}
          </button>
        </div>
      </div>
      {/* Space is always reserved here so an inline error never shifts the card's height. */}
      <p className={styles.cardInlineErrorSlot} role={inlineError ? 'alert' : undefined}>
        {inlineError}
      </p>
    </div>
  )
}

function BankTableRow({
  bank,
  course,
  offerings,
  assignedOfferingId,
  courseId,
  navigate,
  busyBankIds,
  onToggleStatus,
  onOpenAssignModal,
  onUnassign,
  selected,
  onToggleSelect,
}) {
  const {
    archived,
    mode,
    assignedOffering,
    isBusy,
    inlineError,
    statusActionLabel,
    assignActionLabel,
    assignTooltip,
    openBank,
    handleAssignClick,
    handleUnassignClick,
    handleToggleStatusClick,
  } = useBankRowState({
    bank, course, offerings, assignedOfferingId, courseId, navigate, busyBankIds,
    onToggleStatus, onOpenAssignModal, onUnassign,
  })

  return (
    <tr id={`bank-card-${bank.bank_id}`} className={selected ? ws.tableRowSelected : undefined}>
      <td className={ws.tableCheckboxCell}>
        <input
          type="checkbox"
          className={ws.tableCheckbox}
          aria-label={`Select ${bank.bank_name}`}
          checked={selected}
          onChange={() => onToggleSelect(bank.bank_id)}
        />
      </td>
      <td className={ws.tableNameCell}>
        <button type="button" className={ws.tableNameLink} onClick={openBank}>
          {bank.bank_name}
        </button>
        {inlineError && <div className={ws.tableInlineError} role="alert">{inlineError}</div>}
      </td>
      <td>{bank.question_count ?? 0}</td>
      <td>
        {bank.difficulty
          ? <DifficultyBadge difficulty={bank.difficulty} />
          : <span className={ws.tableMuted}>—</span>}
      </td>
      <td>
        <div className={ws.tableLabelsCell}>
          {bank.topics?.length > 0
            ? bank.topics.map((topic) => <QuestionLabelBadge key={topic} label={{ name: topic }} />)
            : <span className={ws.tableMuted}>—</span>}
        </div>
      </td>
      <td><StatusBadge status={bank.status} /></td>
      <td>
        <span
          className={`${ws.offeringBadge} ${assignedOffering ? ws.offeringBadgeAssigned : ws.offeringBadgeUnassigned}`}
        >
          {assignedOffering ? formatOfferingLabel(assignedOffering) : 'Unassigned'}
        </span>
      </td>
      <td>
        <div className={ws.tableActionsCell}>
          <button type="button" className={`${styles.primary} ${ws.tableActionBtn}`} onClick={openBank}>
            Open
          </button>
          <Tooltip content={assignTooltip}>
            <button
              type="button"
              className={`${styles.secondary} ${ws.tableActionBtn}`}
              disabled={isBusy || archived}
              onClick={handleAssignClick}
            >
              {assignActionLabel}
            </button>
          </Tooltip>
          {mode === 'switch' && (
            <Tooltip content="Remove from this offering">
              <button
                type="button"
                className={`${styles.secondary} ${ws.tableActionBtn}`}
                disabled={isBusy}
                onClick={handleUnassignClick}
              >
                Unassign
              </button>
            </Tooltip>
          )}
          <button
            type="button"
            className={`${bank.status === 'active' ? styles.danger : styles.secondary} ${ws.tableActionBtn}`}
            disabled={isBusy}
            onClick={handleToggleStatusClick}
          >
            {statusActionLabel}
          </button>
        </div>
      </td>
    </tr>
  )
}

function BankTable({
  banks,
  course,
  offerings,
  bankOfferingMap,
  navigate,
  busyBankIds,
  onToggleStatus,
  onOpenAssignModal,
  onUnassign,
  selectedBankIds,
  onToggleSelect,
  onToggleSelectAll,
}) {
  const selectAllRef = useRef(null)
  const allSelected = banks.length > 0 && banks.every((bank) => selectedBankIds.has(bank.bank_id))
  const someSelected = !allSelected && banks.some((bank) => selectedBankIds.has(bank.bank_id))

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected
  }, [someSelected])

  return (
    <div className={ws.tableWrap}>
      <table className={ws.table}>
        <thead>
          <tr>
            <th className={ws.tableCheckboxCell}>
              <input
                ref={selectAllRef}
                type="checkbox"
                className={ws.tableCheckbox}
                aria-label={`Select all banks in ${course.course_name}`}
                checked={allSelected}
                onChange={() => onToggleSelectAll(banks.map((bank) => bank.bank_id), !allSelected)}
              />
            </th>
            <th>Name</th>
            <th>Questions</th>
            <th>Difficulty</th>
            <th>Labels</th>
            <th>Status</th>
            <th>Assigned Offering</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {banks.map((bank) => (
            <BankTableRow
              key={bank.bank_id}
              bank={bank}
              course={course}
              offerings={offerings}
              assignedOfferingId={bankOfferingMap[bank.bank_id] ?? null}
              courseId={course.course_id}
              navigate={navigate}
              busyBankIds={busyBankIds}
              onToggleStatus={onToggleStatus}
              onOpenAssignModal={onOpenAssignModal}
              onUnassign={onUnassign}
              selected={selectedBankIds.has(bank.bank_id)}
              onToggleSelect={onToggleSelect}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CourseBankRow({
  course,
  banks,
  offerings,
  bankOfferingMap,
  sectionRef,
  navigate,
  expanded,
  onToggleExpand,
  busyBankIds,
  onToggleStatus,
  onOpenAssignModal,
  onUnassign,
  viewMode,
  selectedBankIds,
  onToggleSelect,
  onToggleSelectAll,
}) {
  const visibleBanks = expanded ? banks : banks.slice(0, COLLAPSED_VISIBLE_COUNT)
  const hiddenCount = banks.length - visibleBanks.length

  const { unassigned, groups } = groupBanksByOffering(visibleBanks, offerings, bankOfferingMap)

  function renderCard(bank) {
    return (
      <BankCard
        key={bank.bank_id}
        bank={bank}
        course={course}
        offerings={offerings}
        assignedOfferingId={bankOfferingMap[bank.bank_id] ?? null}
        courseId={course.course_id}
        navigate={navigate}
        busyBankIds={busyBankIds}
        onToggleStatus={onToggleStatus}
        onOpenAssignModal={onOpenAssignModal}
        onUnassign={onUnassign}
        selected={selectedBankIds.has(bank.bank_id)}
        onToggleSelect={onToggleSelect}
      />
    )
  }

  return (
    <div ref={sectionRef} data-course-id={course.course_id} className={styles.courseSection}>
      <h2 className={styles.courseSectionHeader}>
        {course.course_name} <span>({course.course_code})</span>
      </h2>

      {viewMode === 'table' ? (
        <BankTable
          banks={visibleBanks}
          course={course}
          offerings={offerings}
          bankOfferingMap={bankOfferingMap}
          navigate={navigate}
          busyBankIds={busyBankIds}
          onToggleStatus={onToggleStatus}
          onOpenAssignModal={onOpenAssignModal}
          onUnassign={onUnassign}
          selectedBankIds={selectedBankIds}
          onToggleSelect={onToggleSelect}
          onToggleSelectAll={onToggleSelectAll}
        />
      ) : (
        <div className={styles.offeringColumns}>
          {unassigned.length > 0 && (
            <div className={styles.offeringGroup}>
              <h3 className={styles.offeringGroupHeader}>Unassigned</h3>
              <div className={styles.bankGrid}>
                {unassigned.map(renderCard)}
              </div>
            </div>
          )}

          {groups.map(({ offering, banks: groupBanks }) => (
            <div key={offering.offering_id} className={styles.offeringGroup}>
              <h3 className={styles.offeringGroupHeader}>
                Assigned: {formatOfferingLabel(offering)}
              </h3>
              <div className={styles.bankGrid}>
                {groupBanks.map(renderCard)}
              </div>
            </div>
          ))}
        </div>
      )}

      {banks.length > COLLAPSED_VISIBLE_COUNT && (
        <button type="button" className={styles.showMoreBtn} onClick={onToggleExpand}>
          {expanded ? 'Show fewer banks ^' : `Show ${hiddenCount} more bank${hiddenCount === 1 ? '' : 's'} v`}
        </button>
      )}
    </div>
  )
}

export default function QuestionBanksOverview() {
  const navigate = useNavigate()
  const [courseGroups, setCourseGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [indexOpen, setIndexOpen] = useState(true)
  const [filter, setFilter] = useState('all')
  const [difficultyFilter, setDifficultyFilter] = useState('all')
  const [labelFilter, setLabelFilter] = useState([])
  const [labelMatchMode, setLabelMatchMode] = useState('any')
  const [outcomeFilter, setOutcomeFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [expandedCourses, setExpandedCourses] = useState({})
  const [pendingScrollBankId, setPendingScrollBankId] = useState(null)
  const [busyBankIds, setBusyBankIds] = useState(() => new Set())
  const [statusError, setStatusError] = useState('')
  const [activeCourseId, setActiveCourseId] = useState(null)
  const [viewMode, setViewMode] = useState(loadStoredViewMode)
  const [selectedBankIds, setSelectedBankIds] = useState(() => new Set())
  const sectionRefs = useRef({})

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode)
    } catch {
      // localStorage unavailable (e.g. private browsing) — view choice just won't persist.
    }
  }, [viewMode])

  function markBusy (bankId) {
    setBusyBankIds(prev => new Set(prev).add(bankId))
  }

  function unmarkBusy (bankId) {
    setBusyBankIds(prev => {
      const next = new Set(prev)
      next.delete(bankId)
      return next
    })
  }

  function toggleBankSelection (bankId) {
    setSelectedBankIds(prev => {
      const next = new Set(prev)
      if (next.has(bankId)) next.delete(bankId)
      else next.add(bankId)
      return next
    })
  }

  function toggleSelectAll (bankIds, shouldSelect) {
    setSelectedBankIds(prev => {
      const next = new Set(prev)
      bankIds.forEach(id => { shouldSelect ? next.add(id) : next.delete(id) })
      return next
    })
  }

  function clearSelection () {
    setSelectedBankIds(new Set())
  }

  function bulkUpdateStatus (targetStatus) {
    const toUpdate = []
    courseGroups.forEach(group => {
      group.banks.forEach(bank => {
        if (selectedBankIds.has(bank.bank_id) && bank.status !== targetStatus) {
          toUpdate.push({ courseId: group.course.course_id, bank })
        }
      })
    })
    if (toUpdate.length === 0) return

    toUpdate.forEach(({ bank }) => markBusy(bank.bank_id))
    setStatusError('')

    Promise.allSettled(
      toUpdate.map(({ courseId, bank }) => updateBankStatus(bank.bank_id, courseId, targetStatus))
    ).then(results => {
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
        setCourseGroups(prev => prev.map(group => ({
          ...group,
          banks: group.banks.map(b => succeededIds.has(b.bank_id) ? { ...b, status: targetStatus } : b),
        })))
        setSelectedBankIds(prev => {
          const next = new Set(prev)
          succeededIds.forEach(id => next.delete(id))
          return next
        })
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

  function handleToggleStatus(courseId, bank) {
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

  function handleUnassign(course, bank, currentOfferingId) {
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

  function openAssignModal(course, offerings, bank, mode, currentOfferingId) {
    setAssignModalState({ course, offerings, bank, mode, currentOfferingId, busy: false, error: '' })
  }

  function closeAssignModal() {
    setAssignModalState(null)
  }

  function handleSelectOffering(newOfferingId) {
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

  function scrollToCourse(courseId) {
    sectionRefs.current[courseId]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function scrollToBank(courseId, bankId) {
    setExpandedCourses(prev => ({ ...prev, [courseId]: true }))
    setPendingScrollBankId(bankId)
  }

  useEffect(() => {
    if (pendingScrollBankId == null) return
    const el = document.getElementById(`bank-card-${pendingScrollBankId}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setPendingScrollBankId(null)
    }
  }, [pendingScrollBankId, expandedCourses])

  const allBanks = courseGroups.flatMap(g => g.banks)
  const labelOptions = Array.from(new Set(allBanks.flatMap(b => b.topics || []))).sort()
  const outcomeOptions = Array.from(new Set(allBanks.flatMap(b => b.learning_outcomes || []))).sort()

  const totalBanks = allBanks.length
  const activeBankCount = allBanks.filter(b => b.status === 'active').length
  const archivedBankCount = allBanks.filter(b => b.status === 'archived').length
  const totalQuestions = allBanks.reduce((sum, b) => sum + (b.question_count || 0), 0)

  function toggleLabelFilter (label) {
    setLabelFilter(current =>
      current.includes(label)
        ? current.filter(item => item !== label)
        : [...current, label]
    )
  }

  function matchesFilters(bank) {
    if (filter !== 'all' && bank.status !== filter) return false
    if (difficultyFilter !== 'all' && bank.difficulty !== difficultyFilter) return false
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
        bank.difficulty,
      ].filter(Boolean).join(' ').toLowerCase()
      if (!haystack.includes(query)) return false
    }
    return true
  }

  const filteredGroups = courseGroups
    .map(({ course, banks, offerings, bankOfferingMap }) => ({
      course,
      offerings,
      bankOfferingMap,
      banks: banks.filter(matchesFilters),
    }))
    .filter(g => g.banks.length > 0)

  const hasActiveFilters =
    filter !== 'all' ||
    difficultyFilter !== 'all' ||
    outcomeFilter !== 'all' ||
    labelFilter.length > 0 ||
    search.trim() !== ''

  function clearAllFilters () {
    setFilter('all')
    setDifficultyFilter('all')
    setOutcomeFilter('all')
    setLabelFilter([])
    setSearch('')
  }

  // Highlights the course currently scrolled to the top of the viewport in
  // the index sidebar. IntersectionObserver isn't available in the jsdom
  // test environment, so this is a no-op there and skipped entirely.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined
    const courseIds = filteredGroups.map(g => g.course.course_id)
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter(entry => entry.isIntersecting)
        if (visible.length === 0) return
        const topMost = visible.reduce((a, b) =>
          a.boundingClientRect.top <= b.boundingClientRect.top ? a : b
        )
        const id = Number(topMost.target.dataset.courseId)
        if (!Number.isNaN(id)) setActiveCourseId(id)
      },
      { rootMargin: '-10% 0px -70% 0px', threshold: 0 }
    )
    courseIds.forEach((id) => {
      const el = sectionRefs.current[id]
      if (el) observer.observe(el)
    })
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredGroups.map(g => g.course.course_id).join(',')])

  if (loading) return <p style={{ padding: '2rem' }}>Loading question banks...</p>
  if (error) return <p style={{ padding: '2rem', color: 'var(--red)' }}>{error}</p>

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleBlock}>
          <h1>Question Banks</h1>
          <p>
            Browse every question bank across your active courses. Filter to find what you
            need, drag a card's handle to reorder it, and click a bank to manage its questions.
          </p>
        </div>
        <div className={ws.headerActions}>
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
        <div className={ws.summaryGrid} aria-label="Course summary">
          <div className={ws.statTile}>
            <span className={ws.statValue}>{totalBanks}</span>
            <span className={ws.statLabel}>Total Banks</span>
          </div>
          <div className={`${ws.statTile} ${ws.statActive}`}>
            <span className={ws.statValue}>{activeBankCount}</span>
            <span className={ws.statLabel}>Active</span>
          </div>
          <div className={`${ws.statTile} ${ws.statArchived}`}>
            <span className={ws.statValue}>{archivedBankCount}</span>
            <span className={ws.statLabel}>Archived</span>
          </div>
          <div className={`${ws.statTile} ${ws.statQuestions}`}>
            <span className={ws.statValue}>{totalQuestions}</span>
            <span className={ws.statLabel}>Total Questions</span>
          </div>
          <div className={`${ws.statTile} ${ws.statLabels}`}>
            <span className={ws.statValue}>{labelOptions.length}</span>
            <span className={ws.statLabel}>Labels In Use</span>
          </div>
        </div>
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
            <div className={ws.toolbarRow}>
              <div className={ws.toolbarGroup}>
                <span className={ws.toolbarLabel} aria-hidden="true">Status</span>
                {['all', 'active', 'archived'].map(f => (
                  <button
                    key={f}
                    className={`${styles.filterBtn} ${filter === f ? styles.active : ''}`}
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                  >
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>

              <div className={ws.toolbarGroup}>
                <span className={ws.toolbarLabel} aria-hidden="true">Difficulty</span>
                <select
                  aria-label="Difficulty"
                  className={styles.filterBtn}
                  value={difficultyFilter}
                  onChange={e => setDifficultyFilter(e.target.value)}
                >
                  <option value="all">All difficulties</option>
                  {['easy', 'medium', 'hard'].map(d => (
                    <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>
                  ))}
                </select>
              </div>

              {outcomeOptions.length > 0 && (
                <div className={ws.toolbarGroup}>
                  <span className={ws.toolbarLabel} aria-hidden="true">Outcome</span>
                  <select
                    aria-label="Learning outcome"
                    className={styles.filterBtn}
                    value={outcomeFilter}
                    onChange={e => setOutcomeFilter(e.target.value)}
                  >
                    <option value="all">All learning outcomes</option>
                    {outcomeOptions.map(outcome => (
                      <option key={outcome} value={outcome}>{outcome}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className={ws.toolbarSpacer} />

              <div className={ws.searchBox}>
                <span className={ws.searchIcon} aria-hidden="true">⌕</span>
                <input
                  type="search"
                  className={ws.searchInput}
                  aria-label="Search question banks"
                  placeholder="Search banks, descriptions, labels…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>

              <button
                type="button"
                className={ws.clearFiltersBtn}
                onClick={clearAllFilters}
                disabled={!hasActiveFilters}
              >
                Clear Filters
              </button>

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

            {labelOptions.length > 0 && (
              <div className={ws.labelsRow}>
                <span className={ws.labelsHeading}>
                  Labels
                  {labelFilter.length > 0 && (
                    <span className={ws.activeFilterBadge}>{labelFilter.length}</span>
                  )}
                </span>
                {labelOptions.map(label => {
                  const selected = labelFilter.includes(label)
                  return (
                    <button
                      key={label}
                      type="button"
                      className={`${styles.filterBtn} ${selected ? `${styles.active} ${ws.labelChipSelected}` : ''}`}
                      aria-pressed={selected}
                      onClick={() => toggleLabelFilter(label)}
                    >
                      {label}
                    </button>
                  )
                })}

                {labelFilter.length > 0 && (
                  <button type="button" className={ws.clearLabelsBtn} onClick={() => setLabelFilter([])}>
                    Clear Labels
                  </button>
                )}

                {labelFilter.length > 1 && (
                  <span role="radiogroup" aria-label="Label match mode" className={ws.matchModeGroup}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <input
                        type="radio"
                        name="bank-overview-label-match"
                        checked={labelMatchMode === 'any'}
                        onChange={() => setLabelMatchMode('any')}
                      />
                      Any label
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <input
                        type="radio"
                        name="bank-overview-label-match"
                        checked={labelMatchMode === 'all'}
                        onChange={() => setLabelMatchMode('all')}
                      />
                      All labels
                    </label>
                  </span>
                )}
              </div>
            )}
          </div>

          {filteredGroups.length === 0 && (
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
                  Clear Filters
                </button>
              </div>
            </div>
          )}

          {selectedBankIds.size > 0 && (
            <div className={ws.bulkBar} role="toolbar" aria-label="Bulk bank actions">
              <span className={ws.bulkBarCount}>{selectedBankIds.size} selected</span>
              <button type="button" className={styles.secondary} onClick={() => bulkUpdateStatus('archived')}>
                Archive Selected
              </button>
              <button type="button" className={styles.secondary} onClick={() => bulkUpdateStatus('active')}>
                Activate Selected
              </button>
              <div className={ws.bulkBarSpacer} />
              <button type="button" className={ws.bulkBarClearBtn} onClick={clearSelection}>
                Clear Selection
              </button>
            </div>
          )}

          {filteredGroups.length > 0 && (
            <div className={styles.overviewLayout}>
              <div className={styles.overviewMain}>
                {filteredGroups.map(({ course, banks, offerings, bankOfferingMap }) => (
                  <CourseBankRow
                    key={course.course_id}
                    course={course}
                    banks={banks}
                    offerings={offerings}
                    bankOfferingMap={bankOfferingMap}
                    navigate={navigate}
                    sectionRef={(el) => { sectionRefs.current[course.course_id] = el }}
                    expanded={Boolean(expandedCourses[course.course_id])}
                    onToggleExpand={() =>
                      setExpandedCourses(prev => ({ ...prev, [course.course_id]: !prev[course.course_id] }))
                    }
                    busyBankIds={busyBankIds}
                    onToggleStatus={handleToggleStatus}
                    onOpenAssignModal={openAssignModal}
                    onUnassign={handleUnassign}
                    viewMode={viewMode}
                    selectedBankIds={selectedBankIds}
                    onToggleSelect={toggleBankSelection}
                    onToggleSelectAll={toggleSelectAll}
                  />
                ))}
              </div>

              <aside className={`${styles.indexPanel} ${indexOpen ? '' : styles.indexPanelCollapsed}`}>
                <button
                  type="button"
                  className={styles.indexToggle}
                  onClick={() => setIndexOpen((open) => !open)}
                  aria-expanded={indexOpen}
                >
                  {indexOpen ? 'Hide index ›' : '‹ Courses'}
                </button>

                {indexOpen && (
                  <nav className={styles.indexBody} aria-label="Courses and question banks index">
                    {filteredGroups.map(({ course, banks, offerings, bankOfferingMap }) => {
                      const { unassigned, groups } = groupBanksByOffering(banks, offerings, bankOfferingMap)
                      return (
                        <div key={course.course_id} className={styles.indexCourse}>
                          <div className={ws.indexCourseRow}>
                            <button
                              type="button"
                              className={`${styles.indexCourseName} ${ws.indexCourseNameBig} ${
                                activeCourseId === course.course_id ? ws.indexCourseActive : ''
                              }`}
                              onClick={() => scrollToCourse(course.course_id)}
                            >
                              {course.course_name}
                            </button>
                            <span className={ws.indexCountBadge}>{banks.length}</span>
                          </div>

                          {unassigned.length > 0 && (
                            <div className={styles.indexOffering}>
                              <span className={styles.indexOfferingName}>Unassigned</span>
                              <ul className={styles.indexBankList}>
                                {unassigned.map((bank) => (
                                  <li key={bank.bank_id}>
                                    <button
                                      type="button"
                                      className={`${styles.indexBankLink} ${ws.indexBankLinkBig}`}
                                      onClick={() => scrollToBank(course.course_id, bank.bank_id)}
                                    >
                                      {bank.bank_name}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {groups.map(({ offering, banks: groupBanks }) => (
                            <div key={offering.offering_id} className={styles.indexOffering}>
                              <span className={styles.indexOfferingName}>{formatOfferingLabel(offering)}</span>
                              <ul className={styles.indexBankList}>
                                {groupBanks.map((bank) => (
                                  <li key={bank.bank_id}>
                                    <button
                                      type="button"
                                      className={`${styles.indexBankLink} ${ws.indexBankLinkBig}`}
                                      onClick={() => scrollToBank(course.course_id, bank.bank_id)}
                                    >
                                      {bank.bank_name}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )
                    })}
                  </nav>
                )}
              </aside>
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
    </div>
  )
}

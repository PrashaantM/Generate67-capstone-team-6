import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourses, fetchCourseOfferings } from '../api/courses'
import {
  fetchQuestionBanks,
  updateQuestionBank,
  updateBankStatus,
  fetchOfferingBanks,
  assignBankToOffering,
  removeBankFromOffering,
  fetchSharedWithMe,
  duplicateQuestionBank,
} from '../api/question_bank'
import { getBackendErrorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { formatOfferingLabel } from '../utils/offering'
import StatusBadge from '../components/common/StatusBadge'
import IconButton from '../components/common/IconButton'
import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import QuestionBankCreateForm from '../components/questions/QuestionBankCreateForm'
import OfferingAssignModal from '../components/questions/OfferingAssignModal'
import QuestionBankExportModal from '../components/questions/QuestionBankExportModal'
import ExportAllBanksModal from '../components/questions/ExportAllBanksModal'
import Modal from '../components/common/Modal'
import EmptyState from '../components/common/EmptyState'
import QuestionBankShareModal, { PERMISSION_LABELS } from '../components/questions/QuestionBankShareModal'
import styles from './QuestionBanks.module.css'

const COLLAPSED_VISIBLE_COUNT = 4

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
  busyBankId,
  onToggleStatus,
  onOpenAssignModal,
  onUnassign,
  onExport,
  isEditing,
  editForm,
  editFormError,
  savingEdit,
  onStartEdit,
  onEditFormChange,
  onSubmitEdit,
  onCancelEdit,
  onOpenShareModal,
  onOpenCopyModal,
}) {
  const [inlineError, setInlineError] = useState('')
  const archived = bank.status === 'archived'
  const mode = assignedOfferingId == null ? 'assign' : 'switch'

  function handleAssignClick(e) {
    e.stopPropagation()
    const availableOfferings = offerings.filter((offering) => offering.offering_id !== assignedOfferingId)
    if (availableOfferings.length === 0) {
      setInlineError(
        mode === 'switch'
          ? 'No other active offerings for this course.'
          : 'No active offerings for this course yet.'
      )
      return
    }
    setInlineError('')
    onOpenAssignModal(course, offerings, bank, mode, assignedOfferingId)
  }

  return (
    <div
      key={bank.bank_id}
      id={`bank-card-${bank.bank_id}`}
      className={styles.bankCard}
      onClick={() =>
        !isEditing && navigate(`/banks/${bank.bank_id}?courseId=${courseId}`, {
          state: { bankName: bank.bank_name },
        })
      }
    >
      {isEditing ? (
        <form onSubmit={(e) => onSubmitEdit(e, bank)} onClick={(e) => e.stopPropagation()}>
          <input
            className={styles.editInput}
            value={editForm.bank_name}
            onChange={(e) => onEditFormChange({ ...editForm, bank_name: e.target.value })}
            required
          />
          <input
            className={styles.editInput}
            placeholder="Description (optional)"
            value={editForm.description}
            onChange={(e) => onEditFormChange({ ...editForm, description: e.target.value })}
          />
          {editFormError && <p className={styles.fieldError} role="alert">{editFormError}</p>}
          <div className={styles.formActions} style={{ marginTop: '0.5rem' }}>
            <button type="submit" className={styles.primary} disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              className={styles.secondary}
              disabled={savingEdit}
              onClick={(e) => { e.stopPropagation(); onCancelEdit() }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
        <div className={styles.cardTitleRow}>
          <div className={styles.cardTitle} title={bank.bank_name}>{bank.bank_name}</div>
          {bank.can_edit && (
            <IconButton
              icon="edit"
              label="Edit this question bank"
              tooltipPosition="bottom"
              onClick={(e) => { e.stopPropagation(); onStartEdit(bank) }}
              disabled={busyBankId === bank.bank_id}
            />
          )}
          {bank.can_manage_shares && (
            <IconButton
              icon="share"
              label="Share this question bank"
              tooltipPosition="bottom"
              onClick={(e) => { e.stopPropagation(); onOpenShareModal(bank) }}
              disabled={busyBankId === bank.bank_id}
            />
          )}
          <IconButton
            icon="export"
            label="Export Question Bank"
            tooltipPosition="bottom"
            onClick={(e) => { e.stopPropagation(); onExport(course, bank) }}
          />
        </div>
        {bank.description && <div className={styles.cardDesc}>{bank.description}</div>}
        <div className={styles.cardMetaRow}>
          <div>
            {bank.difficulty && <div className={styles.cardMeta}>Difficulty: {bank.difficulty}</div>}
            <div className={styles.cardMeta}>
              {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
            </div>
          </div>
          {bank.share_count > 0 && (
            bank.can_manage_shares ? (
              <button
                type="button"
                className={`${styles.shareBadge} ${styles.shareBadgeButton}`}
                title={`Shared with ${bank.share_count} instructor${bank.share_count === 1 ? '' : 's'}`}
                onClick={(e) => { e.stopPropagation(); onOpenShareModal(bank) }}
              >
                👥 {bank.share_count}
              </button>
            ) : (
              <span
                className={styles.shareBadge}
                title={`Shared with ${bank.share_count} instructor${bank.share_count === 1 ? '' : 's'}`}
              >
                👥 {bank.share_count}
              </span>
            )
          )}
        </div>
        <div className={`${styles.cardFooter} ${styles.bankCardFooter}`}>
          <StatusBadge status={bank.status} />
          <div className={styles.cardFooterActions}>
            {bank.can_copy && onOpenCopyModal && (
              <button
                type="button"
                className={styles.secondary}
                disabled={busyBankId === bank.bank_id}
                onClick={(e) => { e.stopPropagation(); onOpenCopyModal(bank) }}
              >
                Copy to Another Course
              </button>
            )}
            <span
              className={styles.tooltipWrap}
              data-tooltip={
                archived
                  ? 'Archived banks cannot be assigned'
                  : mode === 'assign' ? 'Assign to an offering' : 'Switch to a different offering'
              }
            >
              <button
                type="button"
                className={styles.secondary}
                disabled={busyBankId === bank.bank_id || archived}
                onClick={handleAssignClick}
              >
                {mode === 'assign' ? 'Assign' : 'Switch'}
              </button>
            </span>
            {mode === 'switch' && (
              <span className={styles.tooltipWrap} data-tooltip="Remove from this offering">
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busyBankId === bank.bank_id}
                  onClick={e => {
                    e.stopPropagation()
                    onUnassign(course, bank, assignedOfferingId)
                  }}
                >
                  Unassign
                </button>
              </span>
            )}
            <span
              className={styles.tooltipWrap}
              data-tooltip={bank.status === 'active' ? 'Archive this question bank' : 'Reactivate this question bank'}
            >
              <button
                type="button"
                className={styles.secondary}
                disabled={busyBankId === bank.bank_id || !bank.can_edit}
                onClick={e => {
                  e.stopPropagation()
                  onToggleStatus(courseId, bank)
                }}
              >
                {busyBankId === bank.bank_id
                  ? 'Updating...'
                  : bank.status === 'active' ? 'Archive' : 'Activate'}
              </button>
            </span>
          </div>
        </div>
        {/* Space is always reserved here so an inline error never shifts the card's height. */}
        <p className={styles.cardInlineErrorSlot} role={inlineError ? 'alert' : undefined}>
          {inlineError}
        </p>
        </>
      )}
    </div>
  )
}

// UR2.27: a bank another instructor shared with the caller. Lives outside
// any course the caller belongs to, so it renders with its permission
// level instead of assign/archive controls.
function SharedBankCard({ bank, navigate, onOpenCopyModal }) {
  return (
    <div
      className={styles.bankCard}
      onClick={() => navigate(`/banks/${bank.bank_id}?courseId=${bank.course_id}`)}
    >
      <div className={styles.cardTitle} title={bank.bank_name}>{bank.bank_name}</div>
      {bank.description && <div className={styles.cardDesc}>{bank.description}</div>}
      {bank.difficulty && <div className={styles.cardMeta}>Difficulty: {bank.difficulty}</div>}
      <div className={styles.cardMeta}>
        {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
      </div>
      <div className={`${styles.cardFooter} ${styles.bankCardFooter}`}>
        <span className={styles.permissionBadge}>{PERMISSION_LABELS[bank.permission]}</span>
        <div className={styles.cardFooterActions}>
          {bank.can_copy && (
            <button
              type="button"
              className={styles.secondary}
              onClick={(e) => { e.stopPropagation(); onOpenCopyModal(bank) }}
            >
              Copy to My Course
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// UR2.27: banks the caller owns that are currently shared out — manage only, no navigation.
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

function CourseBankRow({
  course,
  banks,
  offerings,
  bankOfferingMap,
  sectionRef,
  navigate,
  expanded,
  onToggleExpand,
  busyBankId,
  onToggleStatus,
  onOpenAssignModal,
  onUnassign,
  onExport,
  editingBankId,
  editForm,
  editFormError,
  savingEdit,
  onStartEdit,
  onEditFormChange,
  onSubmitEdit,
  onCancelEdit,
  onOpenShareModal,
  onOpenCopyModal,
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
        busyBankId={busyBankId}
        isEditing={editingBankId === bank.bank_id}
        editForm={editForm}
        editFormError={editFormError}
        savingEdit={savingEdit}
        onStartEdit={onStartEdit}
        onEditFormChange={onEditFormChange}
        onSubmitEdit={onSubmitEdit}
        onCancelEdit={onCancelEdit}
        onOpenShareModal={onOpenShareModal}
        onOpenCopyModal={onOpenCopyModal}
        onToggleStatus={onToggleStatus}
        onOpenAssignModal={onOpenAssignModal}
        onUnassign={onUnassign}
        onExport={onExport}
      />
    )
  }

  return (
    <div ref={sectionRef} className={styles.courseSection}>
      <h2 className={styles.courseSectionHeader}>
        {course.course_name} <span>({course.course_code})</span>
      </h2>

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
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('mine')

  // --- UR2.27: "Shared with me" tab ---
  const [sharedBanks, setSharedBanks] = useState([])
  const [sharedLoading, setSharedLoading] = useState(false)
  const [sharedError, setSharedError] = useState('')
  const [sharedStatusFilter, setSharedStatusFilter] = useState('all')
  const [sharedDifficultyFilter, setSharedDifficultyFilter] = useState('all')

  const [copyBank, setCopyBank] = useState(null)
  const [copyCourses, setCopyCourses] = useState([])
  const [copyTargetCourseId, setCopyTargetCourseId] = useState('')
  const [copyOfferings, setCopyOfferings] = useState([])
  const [copyTargetOfferingId, setCopyTargetOfferingId] = useState('')
  const [copyName, setCopyName] = useState('')
  const [copying, setCopying] = useState(false)
  const [copyError, setCopyError] = useState('')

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

  function openCopyModal(bank) {
    setCopyBank(bank)
    setCopyError('')
    setCopyName('')
    setCopyTargetCourseId('')
    setCopyTargetOfferingId('')
    setCopyOfferings([])
    fetchCourses()
      .then((res) => {
        const ownedCourses = res.data.filter(
          (course) =>
            user?.user_id != null &&
            Number(course.created_by_user_id) === Number(user.user_id) &&
            course.status !== 'archived'
        )
        setCopyCourses(ownedCourses)
      })
      .catch(() => setCopyCourses([]))
  }

  function closeCopyModal() {
    if (copying) return
    setCopyBank(null)
  }

  function handleCopyTargetCourseChange(targetCourseId) {
    setCopyTargetCourseId(targetCourseId)
    setCopyTargetOfferingId('')

    if (!targetCourseId) {
      setCopyOfferings([])
      return
    }

    fetchCourseOfferings(targetCourseId)
      .then((res) => setCopyOfferings(res.data.filter((offering) => offering.status !== 'archived')))
      .catch(() => setCopyOfferings([]))
  }

  async function handleCopySubmit(event) {
    event.preventDefault()
    if (!copyBank || !copyTargetCourseId || copying) return

    setCopying(true)
    setCopyError('')

    try {
      const response = await duplicateQuestionBank(copyBank.bank_id, {
        targetCourseId: Number(copyTargetCourseId),
        targetOfferingId: copyTargetOfferingId ? Number(copyTargetOfferingId) : null,
        newName: copyName,
      })
      setCopyBank(null)
      navigate(`/banks/${response.data.bank_id}?courseId=${copyTargetCourseId}`)
    } catch (requestError) {
      setCopyError(getBackendErrorMessage(requestError, 'Failed to copy question bank.'))
    } finally {
      setCopying(false)
    }
  }

  const filteredSharedBanks = sharedBanks
    .filter((bank) => {
      if (sharedStatusFilter !== 'all' && bank.status !== sharedStatusFilter) return false
      if (sharedDifficultyFilter !== 'all' && bank.difficulty !== sharedDifficultyFilter) return false
      return true
    })
    .sort((a, b) => a.bank_name.localeCompare(b.bank_name))

  const [courseGroups, setCourseGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [indexOpen, setIndexOpen] = useState(true)
  const [filter, setFilter] = useState('all')
  const [difficultyFilter, setDifficultyFilter] = useState('all')
  const [topicFilter, setTopicFilter] = useState('all')
  const [outcomeFilter, setOutcomeFilter] = useState('all')
  const [expandedCourses, setExpandedCourses] = useState({})
  const [pendingScrollBankId, setPendingScrollBankId] = useState(null)
  const [busyBankId, setBusyBankId] = useState(null)
  const [statusError, setStatusError] = useState('')
  const sectionRefs = useRef({})

  const [editingBankId, setEditingBankId] = useState(null)
  const [editForm, setEditForm] = useState({ bank_name: '', description: '' })
  const [editFormError, setEditFormError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [shareBank, setShareBank] = useState(null)

  function handleStartEdit(bank) {
    setEditingBankId(bank.bank_id)
    setEditForm({ bank_name: bank.bank_name, description: bank.description || '' })
    setEditFormError('')
  }

  function handleCancelEdit() {
    setEditingBankId(null)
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
        setCourseGroups((prev) =>
          prev.map((group) =>
            group.course.course_id !== bank.course_id
              ? group
              : { ...group, banks: group.banks.map((b) => (b.bank_id === bank.bank_id ? res.data : b)) }
          )
        )
        setEditingBankId(null)
      })
      .catch((err) => setEditFormError(getBackendErrorMessage(err, 'Failed to update question bank.')))
      .finally(() => setSavingEdit(false))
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

  function handleToggleStatus(courseId, bank) {
    const newStatus = bank.status === 'active' ? 'archived' : 'active'
    setBusyBankId(bank.bank_id)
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
      .finally(() => setBusyBankId(null))
  }

  function handleUnassign(course, bank, currentOfferingId) {
    setBusyBankId(bank.bank_id)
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
      .finally(() => setBusyBankId(null))
  }

  function openAssignModal(course, offerings, bank, mode, currentOfferingId) {
    setAssignModalState({ course, offerings, bank, mode, currentOfferingId, busy: false, error: '' })
  }

  function closeAssignModal() {
    setAssignModalState(null)
  }

  function openExportBankModal(course, bank) {
    setExportBankModalState({ course, bank })
  }

  function closeExportBankModal() {
    setExportBankModalState(null)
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
  const topicOptions = Array.from(new Set(allBanks.flatMap(b => b.topics || []))).sort()
  const outcomeOptions = Array.from(new Set(allBanks.flatMap(b => b.learning_outcomes || []))).sort()

  function matchesFilters(bank) {
    if (filter !== 'all' && bank.status !== filter) return false
    if (difficultyFilter !== 'all' && bank.difficulty !== difficultyFilter) return false
    if (topicFilter !== 'all' && !(bank.topics || []).includes(topicFilter)) return false
    if (outcomeFilter !== 'all' && !(bank.learning_outcomes || []).includes(outcomeFilter)) return false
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

  // Banks the instructor owns that already have at least one share recipient.
  const managedSharedBanks = courseGroups.flatMap(({ course, banks }) =>
    banks
      .filter((bank) => bank.can_manage_shares && (bank.share_count ?? 0) > 0)
      .map((bank) => ({ bank, course }))
  )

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
        {activeTab === 'mine' && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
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
        )}
      </div>

      <div className={styles.pageTabs} role="tablist" aria-label="Question bank scope">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'mine'}
          className={activeTab === 'mine' ? `${styles.pageTab} ${styles.pageTabActive}` : styles.pageTab}
          onClick={() => setActiveTab('mine')}
        >
          My Question Banks
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'shared'}
          className={activeTab === 'shared' ? `${styles.pageTab} ${styles.pageTabActive}` : styles.pageTab}
          onClick={() => setActiveTab('shared')}
        >
          Shared With Me
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'manage'}
          className={activeTab === 'manage' ? `${styles.pageTab} ${styles.pageTabActive}` : styles.pageTab}
          onClick={() => setActiveTab('manage')}
        >
          Manage Shares
        </button>
      </div>

      {activeTab === 'shared' ? (
        <>
          {sharedError && (
            <p className={styles.error} role="alert">{sharedError}</p>
          )}

          <div className={styles.filters}>
            {['all', 'active', 'archived'].map((f) => (
              <button
                key={f}
                className={`${styles.filterBtn} ${sharedStatusFilter === f ? styles.active : ''}`}
                onClick={() => setSharedStatusFilter(f)}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}

            <select
              aria-label="Difficulty"
              className={styles.filterBtn}
              value={sharedDifficultyFilter}
              onChange={(e) => setSharedDifficultyFilter(e.target.value)}
            >
              <option value="all">All difficulties</option>
              {['easy', 'medium', 'hard'].map((d) => (
                <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>
              ))}
            </select>
          </div>

          {sharedLoading ? (
            <p className={styles.empty}>Loading shared question banks...</p>
          ) : filteredSharedBanks.length === 0 ? (
            <EmptyState
              title={sharedBanks.length === 0 ? 'Nothing shared with you yet' : 'No question banks match these filters'}
              description={
                sharedBanks.length === 0
                  ? 'When another instructor shares a question bank with you, it will show up here.'
                  : undefined
              }
            />
          ) : (
            <div className={styles.grid}>
              {filteredSharedBanks.map((bank) => (
                <SharedBankCard
                  key={bank.bank_id}
                  bank={bank}
                  navigate={navigate}
                  onOpenCopyModal={openCopyModal}
                />
              ))}
            </div>
          )}

          <Modal open={copyBank != null} onClose={closeCopyModal} title="Copy Question Bank">
            <form className={styles.modalBody} onSubmit={handleCopySubmit}>
              <p className={styles.message}>
                Copy <strong>{copyBank?.bank_name}</strong> into a new bank in a course you own.
              </p>

              <div className={styles.section}>
                <label className={styles.label} htmlFor="shared-copy-target-course">
                  Target course
                </label>
                <select
                  id="shared-copy-target-course"
                  className={styles.select}
                  value={copyTargetCourseId}
                  onChange={(event) => handleCopyTargetCourseChange(event.target.value)}
                  required
                >
                  <option value="">Select a course...</option>
                  {copyCourses.map((course) => (
                    <option key={course.course_id} value={course.course_id}>
                      {course.course_code} — {course.course_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.section}>
                <label className={styles.label} htmlFor="shared-copy-target-offering">
                  Target offering (optional)
                </label>
                <select
                  id="shared-copy-target-offering"
                  className={styles.select}
                  value={copyTargetOfferingId}
                  onChange={(event) => setCopyTargetOfferingId(event.target.value)}
                  disabled={!copyTargetCourseId || copyOfferings.length === 0}
                >
                  <option value="">No offering</option>
                  {copyOfferings.map((offering) => (
                    <option key={offering.offering_id} value={offering.offering_id}>
                      {formatOfferingLabel(offering)}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.section}>
                <label className={styles.label} htmlFor="shared-copy-bank-name">
                  New bank name (optional — defaults to "Copy of {copyBank?.bank_name}")
                </label>
                <input
                  id="shared-copy-bank-name"
                  className={styles.input}
                  type="text"
                  value={copyName}
                  onChange={(event) => setCopyName(event.target.value)}
                  placeholder={`Copy of ${copyBank?.bank_name ?? ''}`}
                />
              </div>

              {copyCourses.length === 0 && (
                <p className={styles.error} role="alert">
                  You don't own any active courses yet. Please{' '}
                  <button
                    type="button"
                    className={styles.linkButton}
                    onClick={() => navigate('/courses', { state: { openCreate: true } })}
                  >
                    create a course
                  </button>{' '}
                  first before copying this bank.
                </p>
              )}

              {copyError && (
                <p className={styles.error} role="alert">
                  {copyError}
                </p>
              )}

              <div className={styles.modalActions}>
                <button type="button" className={styles.secondary} onClick={closeCopyModal} disabled={copying}>
                  Cancel
                </button>
                <button type="submit" className={styles.primary} disabled={!copyTargetCourseId || copying}>
                  {copying ? 'Copying...' : 'Copy'}
                </button>
              </div>
            </form>
          </Modal>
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

      {courseGroups.length === 0 && (
        <p className={styles.empty}>No question banks found. Create one above or from the Courses page.</p>
      )}

      {courseGroups.length > 0 && (
        <>
          <div className={styles.filters}>
            {['all', 'active', 'archived'].map(f => (
              <button
                key={f}
                className={`${styles.filterBtn} ${filter === f ? styles.active : ''}`}
                onClick={() => setFilter(f)}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}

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

            {topicOptions.length > 0 && (
              <select
                aria-label="Topic"
                className={styles.filterBtn}
                value={topicFilter}
                onChange={e => setTopicFilter(e.target.value)}
              >
                <option value="all">All topics</option>
                {topicOptions.map(topic => (
                  <option key={topic} value={topic}>{topic}</option>
                ))}
              </select>
            )}

            {outcomeOptions.length > 0 && (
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
            )}
          </div>

          {filteredGroups.length === 0 && (
            <div className={styles.empty}>
              <p>No question banks match these filters.</p>
            </div>
          )}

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
                  busyBankId={busyBankId}
                  onToggleStatus={handleToggleStatus}
                  onOpenAssignModal={openAssignModal}
                  onUnassign={handleUnassign}
                  onExport={openExportBankModal}
                  editingBankId={editingBankId}
                  editForm={editForm}
                  editFormError={editFormError}
                  savingEdit={savingEdit}
                  onStartEdit={handleStartEdit}
                  onEditFormChange={setEditForm}
                  onSubmitEdit={handleEditSubmit}
                  onCancelEdit={handleCancelEdit}
                  onOpenShareModal={setShareBank}
                  onOpenCopyModal={openCopyModal}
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
                        <button
                          type="button"
                          className={styles.indexCourseName}
                          onClick={() => scrollToCourse(course.course_id)}
                        >
                          {course.course_name}
                        </button>

                        {unassigned.length > 0 && (
                          <div className={styles.indexOffering}>
                            <span className={styles.indexOfferingName}>Unassigned</span>
                            <ul className={styles.indexBankList}>
                              {unassigned.map((bank) => (
                                <li key={bank.bank_id}>
                                  <button
                                    type="button"
                                    className={styles.indexBankLink}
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
                                    className={styles.indexBankLink}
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
    </div>
  )
}

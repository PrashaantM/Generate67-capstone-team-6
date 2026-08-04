import React, { useCallback, useEffect, useState } from 'react'
import { NavLink, useParams, useNavigate, useSearchParams } from 'react-router-dom'
import {
  fetchQuestionBanks,
  updateBankStatus,
  deleteQuestionBank,
  updateQuestionBank,
  duplicateQuestionBank,
  fetchOfferingBanks,
  assignBankToOffering,
  removeBankFromOffering,
} from '../api/question_bank'
import { fetchCourse, fetchCourseOfferings, fetchCourses } from '../api/courses'
import { getBackendErrorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import StatusBadge from '../components/common/StatusBadge'
import Tooltip from '../components/common/Tooltip'
import Dropdown from '../components/common/Dropdown'
import DifficultyBadge from '../components/questions/DifficultyBadge'
import Modal from '../components/common/Modal'
import IconButton from '../components/common/IconButton'
import menuStyles from '../components/questions/BankActionsMenu.module.css'
import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import QuestionBankCreateForm from '../components/questions/QuestionBankCreateForm'
import QuestionBankShareModal from '../components/questions/QuestionBankShareModal'
import useDragReorder from '../hooks/useDragReorder'
import { loadOrder, saveOrder, applyOrder } from '../utils/dragOrder'
import { useSetPageMeta } from '../components/Layout'
import styles from './QuestionBanks.module.css'
import { MAX_NAME_LENGTH, validateDisplayName } from '../utils/nameValidation'

function getErrorMessage(error, fallback) {
  return getBackendErrorMessage(error, fallback)
}

export default function QuestionBanks() {
  const { courseId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth() || {}
  const [searchParams] = useSearchParams()
  const offeringId = searchParams.get('offeringId')
  const [banks, setBanks] = useState([])
  const [courseArchived, setCourseArchived] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [createMode, setCreateMode] = useState('manual')
  const [filter, setFilter] = useState('all')
  const [difficultyFilter, setDifficultyFilter] = useState('all')
  const [labelFilter, setLabelFilter] = useState([])
  const [labelMatchMode, setLabelMatchMode] = useState('any')
  const [outcomeFilter, setOutcomeFilter] = useState('all')
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [editingBank, setEditingBank] = useState(null)
  const [editForm, setEditForm] = useState({ bank_name: '', description: '' })
  const [editFormError, setEditFormError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [busyBankId, setBusyBankId] = useState(null)
  const [order, setOrder] = useState([])
  const [selectedOffering, setSelectedOffering] = useState(null)
  const [assignedBankIds, setAssignedBankIds] = useState(new Set())
  const [assigningBankId, setAssigningBankId] = useState(null)
  const [assignError, setAssignError] = useState('')
  const [listOpen, setListOpen] = useState(true)
  const [copyBank, setCopyBank] = useState(null)
  const [copyCourses, setCopyCourses] = useState([])
  const [copyTargetCourseId, setCopyTargetCourseId] = useState('')
  const [copyOfferings, setCopyOfferings] = useState([])
  const [copyTargetOfferingId, setCopyTargetOfferingId] = useState('')
  const [copyName, setCopyName] = useState('')
  const [copying, setCopying] = useState(false)
  const [shareBank, setShareBank] = useState(null)
  const [copyError, setCopyError] = useState('')

  const orderKey = `course-${courseId}`

  useSetPageMeta({ hideSidebar: true })

  const loadBanks = useCallback(() => {
    setLoading(true)
    fetchQuestionBanks(courseId)
      .then(res => setBanks(res.data))
      .catch(err => setError(getErrorMessage(err, 'Failed to load question banks.')))
      .finally(() => setLoading(false))

    fetchCourse(courseId)
      .then(res => setCourseArchived(res.data.status === 'archived'))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId])

  useEffect(() => {
    loadBanks()
    setOrder(loadOrder(orderKey))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId])

  function handleBankImported (bank) {
    if (offeringId) {
      setAssignedBankIds(prev => new Set(prev).add(bank.bank_id))
    }
    setShowForm(false)
    setCreateMode('manual')
    loadBanks()
  }

  function toggleCreateForm () {
    setShowForm(prev => {
      const next = !prev
      if (next) setCreateMode('manual')
      return next
    })
  }

  useEffect(() => {
    if (!offeringId) {
      setSelectedOffering(null)
      return
    }
    let stale = false
    fetchCourseOfferings(courseId)
      .then((res) => {
        if (stale) return // a later course/offering change superseded this request
        const match = res.data.find(
          (offering) => String(offering.offering_id) === String(offeringId)
        )
        setSelectedOffering(match ?? null)
      })
      .catch(() => {
        if (stale) return
        setSelectedOffering(null)
      })
    return () => { stale = true }
  }, [courseId, offeringId])

  useEffect(() => {
    if (!offeringId) {
      setAssignedBankIds(new Set())
      return
    }
    let stale = false
    fetchOfferingBanks(offeringId)
      .then((data) => {
        if (stale) return // a later offering change superseded this request
        setAssignedBankIds(new Set(data.map((bank) => bank.bank_id)))
      })
      .catch(() => {
        if (stale) return
        setAssignedBankIds(new Set())
      })
    return () => { stale = true }
  }, [courseId, offeringId])

  function handleAssignToggle(bank) {
    if (!offeringId) return
    setAssigningBankId(bank.bank_id)
    setAssignError('')
    const isAssigned = assignedBankIds.has(bank.bank_id)
    const request = isAssigned
      ? removeBankFromOffering(offeringId, bank.bank_id)
      : assignBankToOffering(offeringId, bank.bank_id)

    request
      .then(() => {
        setAssignedBankIds((prev) => {
          const next = new Set(prev)
          if (isAssigned) {
            next.delete(bank.bank_id)
          } else {
            next.add(bank.bank_id)
          }
          return next
        })
      })
      .catch((err) =>
        setAssignError(getErrorMessage(err, 'Failed to update offering assignment.'))
      )
      .finally(() => setAssigningBankId(null))
  }

  function openCopyModal(bank) {
    setCopyBank(bank)
    setCopyError('')
    setCopyName('')
    setCopyTargetCourseId('')
    setCopyTargetOfferingId('')
    setCopyOfferings([])
    fetchCourses()
      .then((res) => {
        const eligibleOtherCourses = res.data.filter(
          (course) =>
            course.status !== 'archived' && String(course.course_id) !== String(courseId)
        )
        setCopyCourses(eligibleOtherCourses)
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
      .then((res) => {
        setCopyOfferings(res.data.filter((offering) => offering.status !== 'archived'))
      })
      .catch(() => setCopyOfferings([]))
  }

  async function handleCopySubmit(event) {
    event.preventDefault()
    if (!copyBank || !copyTargetCourseId || copying) return
    const nameError = copyName.trim()
      ? validateDisplayName(copyName, 'Bank name')
      : ''
    if (nameError) {
      setCopyError(nameError)
      return
    }

    setCopying(true)
    setCopyError('')

    try {
      const response = await duplicateQuestionBank(copyBank.bank_id, {
        targetCourseId: Number(copyTargetCourseId),
        targetOfferingId: copyTargetOfferingId ? Number(copyTargetOfferingId) : null,
        newName: copyName,
      })
      setCopyBank(null)
      navigate(`/banks/${response.data.bank_id}`)
    } catch (requestError) {
      setCopyError(getErrorMessage(requestError, 'Failed to copy question bank.'))
    } finally {
      setCopying(false)
    }
  }

  function handleBankCreated(bank) {
    setBanks(prev => [...prev, bank])
    setShowForm(false)
    setCreateMode('manual')
    if (offeringId) {
      setAssignedBankIds(prev => new Set(prev).add(bank.bank_id))
    }
  }

  function handleEdit(e, bank) {
    e.stopPropagation()
    setEditingBank(bank.bank_id)
    setEditForm({ bank_name: bank.bank_name, description: bank.description || '' })
    setEditFormError('')
  }

  function handleEditSubmit(e, bank) {
    e.preventDefault()
    e.stopPropagation()
    const trimmed = editForm.bank_name.trim()
    const nameError = validateDisplayName(trimmed, 'Bank name')
    if (nameError) { setEditFormError(nameError); return }
    setEditFormError('')
    setSavingEdit(true)
    updateQuestionBank(bank.bank_id, courseId, { ...editForm, bank_name: trimmed })
      .then(res => {
        setBanks(prev => prev.map(b => b.bank_id === bank.bank_id ? res.data : b))
        setEditingBank(null)
      })
      .catch(err => setEditFormError(getErrorMessage(err, 'Failed to update question bank.')))
      .finally(() => setSavingEdit(false))
  }

  function handleDelete(e, bank) {
    e.stopPropagation()
    setConfirmDelete(bank)
  }

  function confirmDeleteBank() {
    setDeleting(true)
    deleteQuestionBank(confirmDelete.bank_id, courseId)
      .then(() => {
        setBanks(prev => prev.filter(b => b.bank_id !== confirmDelete.bank_id))
        setConfirmDelete(null)
      })
      .catch(err => setError(getErrorMessage(err, 'Failed to delete question bank.')))
      .finally(() => setDeleting(false))
  }

  function handleStatusToggle(e, bank) {
    e.stopPropagation()
    const newStatus = bank.status === 'active' ? 'archived' : 'active'
    setBusyBankId(bank.bank_id)
    updateBankStatus(bank.bank_id, courseId, newStatus)
      .then(() => setBanks(prev => prev.map(b => b.bank_id === bank.bank_id ? { ...b, status: newStatus } : b)))
      .catch(err => setError(getErrorMessage(err, 'Failed to update status.')))
      .finally(() => setBusyBankId(null))
  }

  const labelOptions = Array.from(new Set(banks.flatMap(b => b.topics || []))).sort()
  const outcomeOptions = Array.from(new Set(banks.flatMap(b => b.learning_outcomes || []))).sort()

  const orderedBanks = applyOrder(banks, order)

  function toggleLabelFilter (label) {
    setLabelFilter(current =>
      current.includes(label)
        ? current.filter(item => item !== label)
        : [...current, label]
    )
  }

  const filtered = orderedBanks.filter(bank => {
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
    return true
  })

  const dragEnabled = filter === 'all' && difficultyFilter === 'all' && labelFilter.length === 0 && outcomeFilter === 'all'

  const { handleProps, dropProps, draggedId } = useDragReorder(filtered, 'bank_id', (nextIds) => {
    setOrder(nextIds)
    saveOrder(orderKey, nextIds)
  })

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleBlock}>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <NavLink to="/courses" className={styles.breadcrumbLink}>
              Courses
            </NavLink>
            {selectedOffering && (
              <>
                <span className={styles.breadcrumbSeparator}>{'>'}</span>
                <NavLink
                  to={`/courses/${courseId}?offering=${offeringId}`}
                  className={styles.breadcrumbLink}
                >
                  {selectedOffering.term} {selectedOffering.year} · Section {selectedOffering.section}
                </NavLink>
              </>
            )}
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <span className={styles.breadcrumbCurrent}>Question Banks</span>
          </nav>
          <h1>Question Banks</h1>
          <p className={styles.description}>
            Create and organize this course's question banks. Filter to find what you need,
            drag a card's handle to reorder it, and click a bank to add or edit its questions.
          </p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.5rem' }}>
          {courseArchived && (
            <p className={styles.error} role="alert" style={{ margin: 0 }}>
              Archived course cannot be edited
            </p>
          )}
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <NavLink
              to={`/courses/${courseId}/labels`}
              className={styles.secondary}
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
            >
              Manage Labels
            </NavLink>
            <button
              className={styles.primary}
              onClick={toggleCreateForm}
              disabled={courseArchived}
            >
              + New Question Bank
            </button>
          </div>
        </div>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {assignError && (
        <p className={styles.error} role="alert">
          {assignError}
        </p>
      )}

      {!loading && showForm && (
        <div className={styles.createPanel}>
          <div className={styles.createPanelHeader}>
            <div className={styles.pageTabs} role="tablist" aria-label="Create question bank">
              <button
                type="button"
                role="tab"
                aria-selected={createMode === 'manual'}
                className={createMode === 'manual' ? `${styles.pageTab} ${styles.pageTabActive}` : styles.pageTab}
                onClick={() => setCreateMode('manual')}
              >
                Create manually
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={createMode === 'import'}
                className={createMode === 'import' ? `${styles.pageTab} ${styles.pageTabActive}` : styles.pageTab}
                onClick={() => setCreateMode('import')}
              >
                Import from file
              </button>
            </div>
            <button
              type="button"
              className={styles.createPanelCloseBtn}
              aria-label="Close create question bank panel"
              onClick={() => setShowForm(false)}
            >
              ×
            </button>
          </div>

          {createMode === 'manual' ? (
            <QuestionBankCreateForm
              courseId={courseId}
              offeringId={offeringId}
              onCreated={handleBankCreated}
              onCancel={() => setShowForm(false)}
            />
          ) : (
            <QuestionBankImportPanel
              courseId={Number(courseId)}
              offeringId={offeringId ? Number(offeringId) : null}
              bare
              alwaysHighlightSubmit
              onImported={handleBankImported}
            />
          )}
        </div>
      )}

      {loading && (
        <p className={styles.message}>Loading...</p>
      )}

      {!loading && (
        <div className={styles.listCard}>
      <div className={styles.headingRow}>
        <button
          type="button"
          className={styles.sectionToggle}
          onClick={() => setListOpen(prev => !prev)}
          aria-expanded={listOpen}
        >
          <span className={styles.chevron}>{listOpen ? '▾' : '▸'}</span>
          Question banks
        </button>
      </div>

      {listOpen && (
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
      </div>

      <div className={styles.filters}>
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

      {labelOptions.length > 0 && (
        <div className={styles.filters}>
          <span aria-hidden="true">Labels:</span>
          {labelOptions.map(label => (
            <button
              key={label}
              type="button"
              className={`${styles.filterBtn} ${labelFilter.includes(label) ? styles.active : ''}`}
              aria-pressed={labelFilter.includes(label)}
              onClick={() => toggleLabelFilter(label)}
            >
              {label}
            </button>
          ))}

          {labelFilter.length > 1 && (
            <span role="radiogroup" aria-label="Label match mode" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <input
                  type="radio"
                  name="bank-label-match"
                  checked={labelMatchMode === 'any'}
                  onChange={() => setLabelMatchMode('any')}
                />
                Any label
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <input
                  type="radio"
                  name="bank-label-match"
                  checked={labelMatchMode === 'all'}
                  onChange={() => setLabelMatchMode('all')}
                />
                All labels
              </label>
            </span>
          )}
        </div>
      )}

      {filtered.length === 0 && (
        <div className={styles.empty}>
          <p>No question banks found.</p>
        </div>
      )}

      <div className={styles.grid}>
        {filtered.map(bank => (
          <div
            key={bank.bank_id}
            className={`${styles.card} ${draggedId === bank.bank_id ? styles.dragging : ''}`}
            onClick={() => editingBank !== bank.bank_id && navigate(
              `/banks/${bank.bank_id}${offeringId ? `?offering=${offeringId}` : ''}`,
              { state: { bankName: bank.bank_name } }
            )}
            {...(dragEnabled ? dropProps(bank) : {})}
          >
            {dragEnabled && (
              <Tooltip content="Drag to reorder">
                <span
                  className={styles.dragHandle}
                  aria-label="Drag to reorder"
                  onClick={e => e.stopPropagation()}
                  {...handleProps(bank)}
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <circle cx="7" cy="5" r="1.4" /><circle cx="13" cy="5" r="1.4" />
                    <circle cx="7" cy="10" r="1.4" /><circle cx="13" cy="10" r="1.4" />
                    <circle cx="7" cy="15" r="1.4" /><circle cx="13" cy="15" r="1.4" />
                  </svg>
                </span>
              </Tooltip>
            )}
            {editingBank === bank.bank_id ? (
              <form onSubmit={e => handleEditSubmit(e, bank)} onClick={e => e.stopPropagation()}>
                <input
                  className={styles.editInput}
                  value={editForm.bank_name}
                  maxLength={MAX_NAME_LENGTH}
                  onChange={e => setEditForm(prev => ({ ...prev, bank_name: e.target.value }))}
                  required
                />
                <input
                  className={styles.editInput}
                  placeholder="Description (optional)"
                  value={editForm.description}
                  onChange={e => setEditForm(prev => ({ ...prev, description: e.target.value }))}
                />
                {editFormError && <p className={styles.fieldError} role="alert">{editFormError}</p>}
                <div className={styles.formActions} style={{ marginTop: '0.5rem' }}>
                  <button type="submit" className={styles.primary} disabled={savingEdit}>
                    {savingEdit ? 'Saving...' : 'Save'}
                  </button>
                  <button type="button" className={styles.secondary} disabled={savingEdit} onClick={e => { e.stopPropagation(); setEditingBank(null); setEditFormError('') }}>Cancel</button>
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
                      onClick={e => handleEdit(e, bank)}
                      disabled={busyBankId === bank.bank_id}
                    />
                  )}
                  {bank.can_manage_shares && (
                    <IconButton
                      icon="share"
                      label="Share this question bank"
                      onClick={e => { e.stopPropagation(); setShareBank(bank) }}
                      disabled={busyBankId === bank.bank_id}
                    />
                  )}
                </div>
                {bank.description && <div className={styles.cardDesc}>{bank.description}</div>}
                <div className={styles.cardMetaRow}>
                  <div>
                    {bank.difficulty && (
                      <div className={styles.cardMeta}>
                        Difficulty: <DifficultyBadge difficulty={bank.difficulty} />
                      </div>
                    )}
                    {bank.topics?.length > 0 && (
                      <div className={styles.cardMeta}>Labels: {bank.topics.join(', ')}</div>
                    )}
                    {bank.learning_outcomes?.length > 0 && (
                      <div className={styles.cardMeta}>Learning outcomes: {bank.learning_outcomes.join(', ')}</div>
                    )}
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
                        onClick={e => { e.stopPropagation(); setShareBank(bank) }}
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
                {offeringId && (
                  <div className={styles.assignmentRow} onClick={e => e.stopPropagation()}>
                    <span
                      className={
                        assignedBankIds.has(bank.bank_id)
                          ? styles.assignedBadge
                          : styles.unassignedBadge
                      }
                    >
                      {assignedBankIds.has(bank.bank_id)
                        ? 'Assigned to this offering'
                        : 'Not assigned'}
                    </span>
                    {!assignedBankIds.has(bank.bank_id) && (
                      <Tooltip
                        content={bank.status === 'archived' ? 'Archived banks cannot be assigned' : ''}
                      >
                        <button
                          type="button"
                          className={styles.secondary}
                          disabled={assigningBankId === bank.bank_id || bank.status === 'archived'}
                          onClick={() => handleAssignToggle(bank)}
                        >
                          {assigningBankId === bank.bank_id ? 'Updating...' : 'Assign to this offering'}
                        </button>
                      </Tooltip>
                    )}
                  </div>
                )}
                <div className={styles.cardFooter} onClick={e => e.stopPropagation()}>
                  <StatusBadge status={bank.status || 'active'} />
                  {(bank.can_copy || bank.can_delete_bank || (offeringId && assignedBankIds.has(bank.bank_id))) && (
                    <Dropdown
                      align="right"
                      placement="top"
                      trigger={({ toggle, open }) => (
                        <button
                          type="button"
                          className={menuStyles.trigger}
                          aria-haspopup="menu"
                          aria-expanded={open}
                          aria-label="More actions"
                          onClick={e => { e.stopPropagation(); toggle() }}
                        >
                          ⋮
                        </button>
                      )}
                    >
                      {({ close }) => (
                        <div role="menu" className={menuStyles.menu}>
                          {bank.can_copy && (
                            <button
                              type="button"
                              role="menuitem"
                              className={menuStyles.menuItem}
                              disabled={busyBankId === bank.bank_id}
                              onClick={() => { openCopyModal(bank); close() }}
                            >
                              Copy to Another Course
                            </button>
                          )}
                          {offeringId && assignedBankIds.has(bank.bank_id) && (
                            <button
                              type="button"
                              role="menuitem"
                              className={menuStyles.menuItem}
                              disabled={assigningBankId === bank.bank_id}
                              onClick={() => { handleAssignToggle(bank); close() }}
                            >
                              {assigningBankId === bank.bank_id ? 'Updating...' : 'Unassign from Course Offering'}
                            </button>
                          )}
                          {bank.can_delete_bank && (
                            <>
                              {(bank.can_copy || (offeringId && assignedBankIds.has(bank.bank_id))) && (
                                <div className={menuStyles.menuDivider} />
                              )}
                              <button
                                type="button"
                                role="menuitem"
                                className={menuStyles.menuItem}
                                disabled={busyBankId === bank.bank_id}
                                onClick={e => { handleStatusToggle(e, bank); close() }}
                              >
                                {busyBankId === bank.bank_id ? 'Updating...' : (bank.status === 'active' ? 'Archive' : 'Activate')}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className={`${menuStyles.menuItem} ${menuStyles.menuItemDanger}`}
                                disabled={busyBankId === bank.bank_id}
                                onClick={e => { handleDelete(e, bank); close() }}
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </Dropdown>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
        </>
      )}
        </div>
      )}

      <Modal open={copyBank != null} onClose={closeCopyModal} title="Copy Question Bank">
        <form className={styles.modalBody} onSubmit={handleCopySubmit}>
          <p className={styles.message}>
            Deep-copies every question, answer option, and tag from{' '}
            <strong>{copyBank?.bank_name}</strong> into a new bank in the course you choose.
          </p>

          <div className={styles.section}>
            <label className={styles.label} htmlFor="copy-target-course">
              Target course
            </label>
            <select
              id="copy-target-course"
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
            <label className={styles.label} htmlFor="copy-target-offering">
              Course offering (optional)
            </label>
            <select
              id="copy-target-offering"
              className={styles.select}
              value={copyTargetOfferingId}
              onChange={(event) => setCopyTargetOfferingId(event.target.value)}
              disabled={!copyTargetCourseId || copyOfferings.length === 0}
            >
              <option value="">No offering</option>
              {copyOfferings.map((offering) => (
                <option key={offering.offering_id} value={offering.offering_id}>
                  {offering.term} {offering.year} · Section {offering.section}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.section}>
            <label className={styles.label} htmlFor="copy-bank-name">
              New bank name (optional — defaults to "Copy of {copyBank?.bank_name}")
            </label>
            <input
              id="copy-bank-name"
              className={styles.input}
              type="text"
              value={copyName}
              maxLength={MAX_NAME_LENGTH}
              onChange={(event) => setCopyName(event.target.value)}
              placeholder={`Copy of ${copyBank?.bank_name ?? ''}`}
            />
          </div>

          {copyCourses.length === 0 && (
            <p className={styles.message}>
              You don't own any other active courses to copy this bank into.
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
            <button
              type="submit"
              className={styles.primary}
              disabled={copying || !copyTargetCourseId}
            >
              {copying ? 'Copying...' : 'Copy'}
            </button>
          </div>
        </form>
      </Modal>

      <QuestionBankShareModal
        open={shareBank != null}
        bankId={shareBank?.bank_id}
        bankName={shareBank?.bank_name}
        isCreator={user?.user_id != null && Number(shareBank?.created_by_user_id) === Number(user.user_id)}
        currentUserId={user?.user_id}
        onClose={() => { setShareBank(null); loadBanks() }}
      />

      {confirmDelete && (
        <div className={styles.overlay}>
          <div className={styles.dialog}>
            <h2>Delete Question Bank</h2>
            <p>Are you sure you want to delete "{confirmDelete.bank_name}"? This action cannot be undone.</p>
            <div className={styles.dialogActions}>
              <button className={styles.secondary} disabled={deleting} onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className={styles.danger} disabled={deleting} onClick={confirmDeleteBank}>
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

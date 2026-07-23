import React, { useCallback, useEffect, useState } from 'react'
import { NavLink, useParams, useNavigate, useSearchParams } from 'react-router-dom'
import {
  fetchQuestionBanks,
  createQuestionBank,
  updateBankStatus,
  deleteQuestionBank,
  updateQuestionBank,
  fetchOfferingBanks,
  assignBankToOffering,
  removeBankFromOffering,
} from '../api/question_bank'
import { fetchCourse, fetchCourseOfferings } from '../api/courses'
import { getBackendErrorMessage } from '../api/client'
import StatusBadge from '../components/common/StatusBadge'
import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import useDragReorder from '../hooks/useDragReorder'
import { loadOrder, saveOrder, applyOrder } from '../utils/dragOrder'
import { useSetPageMeta } from '../components/Layout'
import styles from './QuestionBanks.module.css'

function getErrorMessage(error, fallback) {
  return getBackendErrorMessage(error, fallback)
}

export default function QuestionBanks() {
  const { courseId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const offeringId = searchParams.get('offeringId')
  const [banks, setBanks] = useState([])
  const [courseArchived, setCourseArchived] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ bank_name: '', description: '' })
  const [filter, setFilter] = useState('all')
  const [difficultyFilter, setDifficultyFilter] = useState('all')
  const [topicFilter, setTopicFilter] = useState('all')
  const [outcomeFilter, setOutcomeFilter] = useState('all')
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [editingBank, setEditingBank] = useState(null)
  const [editForm, setEditForm] = useState({ bank_name: '', description: '' })
  const [formError, setFormError] = useState('')
  const [editFormError, setEditFormError] = useState('')
  const [creating, setCreating] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [busyBankId, setBusyBankId] = useState(null)
  const [order, setOrder] = useState([])
  const [selectedOffering, setSelectedOffering] = useState(null)
  const [assignedBankIds, setAssignedBankIds] = useState(new Set())
  const [assigningBankId, setAssigningBankId] = useState(null)
  const [assignError, setAssignError] = useState('')
  const [listOpen, setListOpen] = useState(true)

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
    loadBanks()
  }

  useEffect(() => {
    if (!offeringId) {
      setSelectedOffering(null)
      return
    }
    fetchCourseOfferings(courseId)
      .then((res) => {
        const match = res.data.find(
          (offering) => String(offering.offering_id) === String(offeringId)
        )
        setSelectedOffering(match ?? null)
      })
      .catch(() => setSelectedOffering(null))
  }, [courseId, offeringId])

  useEffect(() => {
    if (!offeringId) {
      setAssignedBankIds(new Set())
      return
    }
    fetchOfferingBanks(offeringId)
      .then((data) => setAssignedBankIds(new Set(data.map((bank) => bank.bank_id))))
      .catch(() => setAssignedBankIds(new Set()))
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

  function handleSubmit(e) {
    e.preventDefault()
    const trimmed = form.bank_name.trim()
    if (!trimmed) { setFormError('Bank name cannot be blank.'); return }
    setFormError('')
    setCreating(true)
    createQuestionBank({
      course_id: Number(courseId),
      ...form,
      bank_name: trimmed,
      ...(offeringId ? { offering_id: Number(offeringId) } : {}),
    })
      .then(res => {
        setBanks(prev => [...prev, res.data])
        setShowForm(false)
        setForm({ bank_name: '', description: '' })
        if (offeringId) {
          setAssignedBankIds(prev => new Set(prev).add(res.data.bank_id))
        }
      })
      .catch(err => setFormError(getErrorMessage(err, 'Failed to create question bank.')))
      .finally(() => setCreating(false))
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
    if (!trimmed) { setEditFormError('Bank name cannot be blank.'); return }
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

  const topicOptions = Array.from(new Set(banks.flatMap(b => b.topics || []))).sort()
  const outcomeOptions = Array.from(new Set(banks.flatMap(b => b.learning_outcomes || []))).sort()

  const orderedBanks = applyOrder(banks, order)

  const filtered = orderedBanks.filter(bank => {
    if (filter !== 'all' && bank.status !== filter) return false
    if (difficultyFilter !== 'all' && bank.difficulty !== difficultyFilter) return false
    if (topicFilter !== 'all' && !(bank.topics || []).includes(topicFilter)) return false
    if (outcomeFilter !== 'all' && !(bank.learning_outcomes || []).includes(outcomeFilter)) return false
    return true
  })

  const dragEnabled = filter === 'all' && difficultyFilter === 'all' && topicFilter === 'all' && outcomeFilter === 'all'

  const { handleProps, dropProps, draggedId } = useDragReorder(filtered, 'bank_id', (nextIds) => {
    setOrder(nextIds)
    saveOrder(orderKey, nextIds)
  })

  const newBankBlock = (
    <div className={styles.newBankBlock}>
      <button
        type="button"
        className={styles.secondary}
        onClick={() => setShowForm(prev => !prev)}
        disabled={courseArchived}
      >
        + New Question Bank
      </button>
      {showForm && (
        <div className={styles.form}>
          <form onSubmit={handleSubmit}>
            <input
              placeholder="Bank Name"
              value={form.bank_name}
              onChange={e => setForm(prev => ({ ...prev, bank_name: e.target.value }))}
              required
            />
            <input
              placeholder="Description (optional)"
              value={form.description}
              onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
            />
            {formError && <p className={styles.fieldError} role="alert">{formError}</p>}
            <div className={styles.formActions}>
              <button type="submit" className={styles.primary} disabled={creating}>
                {creating ? 'Creating...' : 'Create'}
              </button>
              <button type="button" className={styles.secondary} disabled={creating} onClick={() => { setShowForm(false); setFormError('') }}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )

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
        {courseArchived && (
          <p className={styles.error} role="alert" style={{ margin: 0 }}>
            Archived course cannot be edited
          </p>
        )}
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

      <div className={styles.importWrapper}>
        {!courseArchived ? (
          <QuestionBankImportPanel
            courseId={Number(courseId)}
            offeringId={offeringId ? Number(offeringId) : null}
            onImported={handleBankImported}
            fileButtonExtra={newBankBlock}
          />
        ) : (
          newBankBlock
        )}
      </div>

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
              <span
                className={styles.dragHandle}
                title="Drag to reorder"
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
            )}
            {editingBank === bank.bank_id ? (
              <form onSubmit={e => handleEditSubmit(e, bank)} onClick={e => e.stopPropagation()}>
                <input
                  className={styles.editInput}
                  value={editForm.bank_name}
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
                <div className={styles.cardTitle}>{bank.bank_name}</div>
                {bank.description && <div className={styles.cardDesc}>{bank.description}</div>}
                {bank.difficulty && <div className={styles.cardMeta}>Difficulty: {bank.difficulty}</div>}
                {bank.topics?.length > 0 && (
                  <div className={styles.cardMeta}>Topics: {bank.topics.join(', ')}</div>
                )}
                {bank.learning_outcomes?.length > 0 && (
                  <div className={styles.cardMeta}>Learning outcomes: {bank.learning_outcomes.join(', ')}</div>
                )}
                <div className={styles.cardMeta}>
                  {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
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
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={
                        assigningBankId === bank.bank_id ||
                        (!assignedBankIds.has(bank.bank_id) && bank.status === 'archived')
                      }
                      title={
                        !assignedBankIds.has(bank.bank_id) && bank.status === 'archived'
                          ? 'Archived banks cannot be assigned'
                          : undefined
                      }
                      onClick={() => handleAssignToggle(bank)}
                    >
                      {assigningBankId === bank.bank_id
                        ? 'Updating...'
                        : assignedBankIds.has(bank.bank_id)
                          ? 'Unassign'
                          : 'Assign to this offering'}
                    </button>
                  </div>
                )}
                <div className={styles.cardFooter}>
                  <StatusBadge status={bank.status || 'active'} />
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <button className={styles.secondary} disabled={busyBankId === bank.bank_id} onClick={e => handleEdit(e, bank)}>Edit</button>
                    <button className={styles.secondary} disabled={busyBankId === bank.bank_id} onClick={e => handleStatusToggle(e, bank)}>
                      {busyBankId === bank.bank_id ? 'Updating...' : (bank.status === 'active' ? 'Archive' : 'Activate')}
                    </button>
                    <button className={styles.danger} disabled={busyBankId === bank.bank_id} onClick={e => handleDelete(e, bank)}>Delete</button>
                  </div>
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

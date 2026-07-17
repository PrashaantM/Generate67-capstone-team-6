import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  archiveCourseOffering,
  createCourseOffering,
  fetchCourse,
  fetchCourseOfferings,
  unarchiveCourseOffering,
  updateCourseOffering,
} from '../api/courses'
import { addRosterStudent, fetchRoster } from '../api/roster'
import { fetchQuestionBanks } from '../api/question_bank'
import { fetchExams, getBackendErrorMessage } from '../api/client'
import CourseOfferingModal from '../components/courseOffering/CourseOfferingModal'
import StatusBadge from '../components/common/StatusBadge'
import OverflowMenu from '../components/common/OverflowMenu'
import EmptyState from '../components/common/EmptyState'
import PlusIconButton from '../components/common/PlusIconButton'
import Modal from '../components/common/Modal'
import FormField from '../components/common/FormField'
import { useSetPageMeta } from '../components/Layout'
import styles from './CourseDetail.module.css'

function offeringLabel(offering) {
  return `${offering.term} ${offering.year} · Section ${offering.section}`
}

const EMPTY_STUDENT_FORM = { student_number: '', first_name: '', last_name: '', email: '' }

function AddStudentModal({ open, onClose, onAdded, offeringId }) {
  const [form, setForm] = useState(EMPTY_STUDENT_FORM)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await addRosterStudent(offeringId, {
        student_number: form.student_number.trim(),
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
      })
      setForm(EMPTY_STUDENT_FORM)
      onAdded()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to add student.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Add Student">
      <form
        onSubmit={handleSubmit}
        className={styles.form}
        id="add-student-form"
      >
        <FormField label="Student number">
          <input
            required
            value={form.student_number}
            onChange={(e) => updateField('student_number', e.target.value)}
          />
        </FormField>
        <FormField label="First name">
          <input
            required
            value={form.first_name}
            onChange={(e) => updateField('first_name', e.target.value)}
          />
        </FormField>
        <FormField label="Last name">
          <input
            required
            value={form.last_name}
            onChange={(e) => updateField('last_name', e.target.value)}
          />
        </FormField>
        <FormField label="Email">
          <input
            type="email"
            required
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
          />
        </FormField>

        {error && <p className={styles.error} role="alert">{error}</p>}

        <div className={styles.modalActions}>
          <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={styles.primaryButton} disabled={saving}>
            {saving ? 'Adding…' : 'Add Student'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function CourseDetail() {
  const { courseId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [course, setCourse] = useState(null)
  const [offerings, setOfferings] = useState([])
  const [selectedOfferingId, setSelectedOfferingId] = useState(searchParams.get('offering'))
  const [editingOffering, setEditingOffering] = useState(null)
  const [showOfferingModal, setShowOfferingModal] = useState(false)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [error, setError] = useState('')
  const [offeringError, setOfferingError] = useState('')

  const [banks, setBanks] = useState([])
  const [banksLoading, setBanksLoading] = useState(true)

  const [roster, setRoster] = useState([])
  const [rosterLoading, setRosterLoading] = useState(false)
  const [rosterError, setRosterError] = useState('')
  const [showAddStudent, setShowAddStudent] = useState(false)

  const [exams, setExams] = useState([])
  const [examsLoading, setExamsLoading] = useState(false)

  useSetPageMeta({ hideSidebar: true })

  const loadCourseWorkspace = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [courseResponse, offeringsResponse] = await Promise.all([
        fetchCourse(courseId),
        fetchCourseOfferings(courseId),
      ])

      setCourse(courseResponse.data)
      setOfferings(offeringsResponse.data)
    } catch {
      setError('Failed to load course workspace.')
    } finally {
      setLoading(false)
    }
  }, [courseId])

  useEffect(() => {
    loadCourseWorkspace()
  }, [loadCourseWorkspace])

  useEffect(() => {
    setBanksLoading(true)
    fetchQuestionBanks(courseId)
      .then((res) => setBanks(res.data))
      .catch(() => setBanks([]))
      .finally(() => setBanksLoading(false))
  }, [courseId])

  useEffect(() => {
    setExamsLoading(true)
    fetchExams()
      .then((res) => setExams(res.data || []))
      .catch(() => setExams([]))
      .finally(() => setExamsLoading(false))
  }, [courseId])

  const activeOfferings = useMemo(
    () => offerings.filter((offering) => offering.status === 'active'),
    [offerings]
  )
  const archivedOfferings = useMemo(
    () => offerings.filter((offering) => offering.status === 'archived'),
    [offerings]
  )
  const sortedOfferings = useMemo(
    () => [...activeOfferings, ...archivedOfferings],
    [activeOfferings, archivedOfferings]
  )

  useEffect(() => {
    if (sortedOfferings.length === 0) return
    const stillExists = sortedOfferings.some(
      (offering) => String(offering.offering_id) === String(selectedOfferingId)
    )
    if (!stillExists) {
      const fallbackId = String(sortedOfferings[0].offering_id)
      setRosterLoading(true)
      setSelectedOfferingId(fallbackId)
      const next = new URLSearchParams(searchParams)
      next.set('offering', fallbackId)
      setSearchParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedOfferings])

  const selectedOffering =
    sortedOfferings.find(
      (offering) => String(offering.offering_id) === String(selectedOfferingId)
    ) || null

  const rosterRequestRef = useRef(0)

  const loadRoster = useCallback(() => {
    rosterRequestRef.current += 1
    const requestId = rosterRequestRef.current

    if (!selectedOffering) {
      setRoster([])
      setRosterError('')
      setRosterLoading(false)
      return
    }
    setRosterLoading(true)
    setRosterError('')
    fetchRoster(selectedOffering.offering_id)
      .then((data) => {
        if (requestId !== rosterRequestRef.current) return
        setRoster(data)
      })
      .catch((err) => {
        if (requestId !== rosterRequestRef.current) return
        setRosterError(getBackendErrorMessage(err, 'Failed to load roster.'))
      })
      .finally(() => {
        if (requestId !== rosterRequestRef.current) return
        setRosterLoading(false)
      })
  }, [selectedOffering])

  useEffect(() => {
    loadRoster()
  }, [loadRoster])

  const offeringExams = useMemo(() => {
    if (!selectedOffering) return []
    return exams.filter(
      (exam) => String(exam.offering_id) === String(selectedOffering.offering_id)
    )
  }, [exams, selectedOffering])

  function handleSelectOffering(offeringId) {
    setRosterLoading(true)
    setSelectedOfferingId(offeringId)
    const next = new URLSearchParams(searchParams)
    next.set('offering', offeringId)
    setSearchParams(next, { replace: true })
  }

  function openCreateOfferingModal() {
    setEditingOffering(null)
    setOfferingError('')
    setShowOfferingModal(true)
  }

  function openEditOfferingModal(offering) {
    setEditingOffering(offering)
    setOfferingError('')
    setShowOfferingModal(true)
  }

  function closeOfferingModal() {
    setEditingOffering(null)
    setOfferingError('')
    setShowOfferingModal(false)
  }

  async function handleSaveOffering(payload) {
    setSaving(true)
    setOfferingError('')

    try {
      if (editingOffering) {
        await updateCourseOffering(courseId, editingOffering.offering_id, payload)
      } else {
        await createCourseOffering(courseId, payload)
      }

      closeOfferingModal()
      await loadCourseWorkspace()
    } catch (err) {
      const fallback = editingOffering
        ? 'Failed to update course offering.'
        : 'Failed to create course offering.'

      setOfferingError(getBackendErrorMessage(err, fallback))
    } finally {
      setSaving(false)
    }
  }

  async function handleArchiveOffering(offeringId) {
    setSaving(true)
    setError('')

    try {
      await archiveCourseOffering(courseId, offeringId)
      await loadCourseWorkspace()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to archive course offering.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleUnarchiveOffering(offeringId) {
    setSaving(true)
    setError('')

    try {
      await unarchiveCourseOffering(courseId, offeringId)
      await loadCourseWorkspace()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to unarchive course offering.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <p>Loading course...</p>
  }

  if (error && !course) {
    return <p role="alert">{error}</p>
  }

  const isCourseArchived = course.status === 'archived'

  const offeringMenuItems = selectedOffering
    ? selectedOffering.status === 'archived'
      ? [
          {
            label: 'Unarchive Offering',
            onClick: () => handleUnarchiveOffering(selectedOffering.offering_id),
            disabled: saving || isCourseArchived,
          },
        ]
      : [
          {
            label: 'Edit Offering',
            onClick: () => openEditOfferingModal(selectedOffering),
            disabled: saving || isCourseArchived,
          },
          {
            label: 'Archive Offering',
            onClick: () => handleArchiveOffering(selectedOffering.offering_id),
            disabled: saving || isCourseArchived,
            danger: true,
          },
        ]
    : []

  const canMutateOffering = Boolean(
    selectedOffering && !isCourseArchived && selectedOffering.status !== 'archived'
  )

  const rosterMenuItems = canMutateOffering
    ? [
        {
          label: 'Manage Roster (CSV import)',
          onClick: () =>
            navigate(`/offerings/${selectedOffering.offering_id}/roster?courseId=${courseId}`),
        },
      ]
    : []

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <NavLink to="/courses" className={styles.breadcrumbLink}>
          Courses
        </NavLink>
        <span className={styles.breadcrumbSeparator}>{'>'}</span>
        <span className={styles.breadcrumbCurrent}>
          {selectedOffering ? offeringLabel(selectedOffering) : course.course_name}
        </span>
      </nav>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <section className={styles.card}>
        <div className={styles.code}>{course.course_code}</div>

        <div className={styles.titleRow}>
          <h1>{course.course_name}</h1>
          <StatusBadge status={course.status} />
        </div>

        <p>{course.course_description || 'No description added.'}</p>
      </section>

      <section className={styles.offeringBar}>
        <FormField label="Offering">
          <select
            className={styles.offeringSelect}
            value={selectedOfferingId || ''}
            onChange={(event) => handleSelectOffering(event.target.value)}
            disabled={offerings.length === 0}
          >
            {activeOfferings.length > 0 && (
              <optgroup label="Active">
                {activeOfferings.map((offering) => (
                  <option key={offering.offering_id} value={offering.offering_id}>
                    {offeringLabel(offering)}
                  </option>
                ))}
              </optgroup>
            )}
            {archivedOfferings.length > 0 && (
              <optgroup label="Archived">
                {archivedOfferings.map((offering) => (
                  <option key={offering.offering_id} value={offering.offering_id}>
                    {offeringLabel(offering)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </FormField>

        {selectedOffering && (
          <div className={styles.offeringMeta}>
            <span className={styles.offeringDates}>
              {selectedOffering.start_date || 'No start date'} – {selectedOffering.end_date || 'No end date'}
            </span>
            <StatusBadge status={selectedOffering.status} />
            <OverflowMenu label="Offering actions" items={offeringMenuItems} />
          </div>
        )}

        {!isCourseArchived && (
          <PlusIconButton label="Add New Offering" onClick={openCreateOfferingModal} />
        )}
      </section>

      {offerings.length === 0 ? (
        <EmptyState
          title="No offerings yet"
          description="Create a term/section offering to manage its roster, question banks, and exams."
          actionLabel={!isCourseArchived ? '+ New Offering' : undefined}
          onAction={!isCourseArchived ? openCreateOfferingModal : undefined}
        />
      ) : (
        selectedOffering && (
          <div className={styles.workspaceGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2>Student Roster</h2>
                <div className={styles.panelHeaderActions}>
                  {canMutateOffering && (
                    <PlusIconButton label="Add Student" onClick={() => setShowAddStudent(true)} />
                  )}
                  <OverflowMenu label="Roster actions" items={rosterMenuItems} />
                </div>
              </div>

              {rosterError && (
                <p className={styles.error} role="alert">
                  {rosterError}
                </p>
              )}

              {rosterLoading ? (
                <p className={styles.panelLoading}>Loading roster…</p>
              ) : roster.length === 0 ? (
                <EmptyState
                  title="No students yet"
                  description="Add students individually or import a CSV roster."
                  actionLabel={canMutateOffering ? 'Add Student' : undefined}
                  onAction={canMutateOffering ? () => setShowAddStudent(true) : undefined}
                />
              ) : (
                <ul className={styles.rosterList}>
                  {roster.map((student) => (
                    <li key={student.offering_roster_id} className={styles.rosterRow}>
                      <div>
                        <div className={styles.rosterName}>
                          {student.first_name} {student.last_name}
                        </div>
                        <div className={styles.rosterSub}>{student.student_number}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2>Question Banks</h2>
                {canMutateOffering && (
                  <button
                    type="button"
                    className={styles.linkButton}
                    onClick={() => navigate(`/courses/${courseId}/banks`)}
                  >
                    + New Bank
                  </button>
                )}
              </div>

              {banksLoading ? (
                <p className={styles.panelLoading}>Loading question banks…</p>
              ) : banks.length === 0 ? (
                <EmptyState
                  title="No question banks yet"
                  description="Create a question bank to start writing questions for this course."
                  actionLabel={canMutateOffering ? '+ New Bank' : undefined}
                  onAction={canMutateOffering ? () => navigate(`/courses/${courseId}/banks`) : undefined}
                />
              ) : (
                <ul className={styles.linkList}>
                  {banks.map((bank) => (
                    <li key={bank.bank_id}>
                      <button
                        type="button"
                        className={styles.linkRow}
                        onClick={() => navigate(
                          `/banks/${bank.bank_id}${selectedOfferingId ? `?offering=${selectedOfferingId}` : ''}`
                        )}
                      >
                        <span className={styles.linkRowTitle}>{bank.bank_name}</span>
                        <span className={styles.linkRowMeta}>{bank.question_count ?? 0} questions</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2>Exams</h2>
                {canMutateOffering && (
                  <button
                    type="button"
                    className={styles.linkButton}
                    onClick={() => navigate(`/exams/new?offering=${selectedOfferingId}`)}
                  >
                    + New Exam
                  </button>
                )}
              </div>

              {examsLoading ? (
                <p className={styles.panelLoading}>Loading exams…</p>
              ) : offeringExams.length === 0 ? (
                <EmptyState
                  title="No exams for this offering"
                  description="Create an exam and assign it to this offering."
                  actionLabel={canMutateOffering ? '+ New Exam' : undefined}
                  onAction={canMutateOffering ? () => navigate(`/exams/new?offering=${selectedOfferingId}`) : undefined}
                />
              ) : (
                <ul className={styles.linkList}>
                  {offeringExams.map((exam) => (
                    <li key={exam.exam_id}>
                      <button
                        type="button"
                        className={styles.linkRow}
                        onClick={() => navigate(`/exams/${exam.exam_id}`)}
                      >
                        <span className={styles.linkRowTitle}>{exam.exam_title}</span>
                        <StatusBadge status={exam.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )
      )}

      {showOfferingModal && (
        <CourseOfferingModal
          courseId={courseId}
          offering={editingOffering}
          saving={saving}
          error={offeringError}
          onClose={closeOfferingModal}
          onSubmit={handleSaveOffering}
        />
      )}

      {selectedOffering && (
        <AddStudentModal
          open={showAddStudent}
          offeringId={selectedOffering.offering_id}
          onClose={() => setShowAddStudent(false)}
          onAdded={() => {
            setShowAddStudent(false)
            loadRoster()
          }}
        />
      )}
    </div>
  )
}

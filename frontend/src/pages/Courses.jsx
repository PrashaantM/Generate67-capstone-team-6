import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  archiveCourse,
  createCourse,
  fetchCourseOfferings,
  fetchCourses,
  unarchiveCourse,
  updateCourse,
} from '../api/courses'
import { getBackendErrorMessage } from '../api/client'
import StatusBadge from '../components/common/StatusBadge'
import OverflowMenu from '../components/common/OverflowMenu'
import styles from './Courses.module.css'
import { MAX_NAME_LENGTH, validateDisplayName } from '../utils/nameValidation'

const emptyForm = {
  course_name: '',
  course_code: '',
}

export default function Courses() {
  const navigate = useNavigate()
  const location = useLocation()
  const [courses, setCourses] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingCourse, setEditingCourse] = useState(null)
  const [showModal, setShowModal] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [archivedOpen, setArchivedOpen] = useState(false)
  const [archivedTerms, setArchivedTerms] = useState({})

  async function loadCourses() {
    setLoading(true)
    setError('')

    try {
      const response = await fetchCourses()
      setCourses(response.data)
      loadArchivedTerms(response.data)
    } catch {
      setError('Failed to load courses.')
    } finally {
      setLoading(false)
    }
  }

  function loadArchivedTerms(allCourses) {
    const archived = allCourses.filter((course) => course.status === 'archived')

    archived.forEach((course) => {
      fetchCourseOfferings(course.course_id)
        .then((response) => {
          const terms = [...response.data]
            .sort((a, b) => b.year - a.year)
            .map((offering) => `${offering.term} ${offering.year}`)

          setArchivedTerms((current) => ({ ...current, [course.course_id]: terms }))
        })
        .catch(() => {
          setArchivedTerms((current) => ({ ...current, [course.course_id]: [] }))
        })
    })
  }

  useEffect(() => {
    loadCourses()
  }, [])

  // Lets other pages (e.g. the Shared Question Banks copy flow) send the
  // instructor here with the Create Course modal already open, instead of
  // making them land on a blank list and hunt for the button themselves.
  useEffect(() => {
    if (location.state?.openCreate) {
      openCreateModal()
      navigate(location.pathname, { replace: true, state: {} })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  function openCreateModal() {
    setEditingCourse(null)
    setForm(emptyForm)
    setError('')
    setShowModal(true)
  }

  function openEditModal(course) {
    setEditingCourse(course)
    setForm({
      course_name: course.course_name,
      course_code: course.course_code,
    })
    setError('')
    setShowModal(true)
  }

  function closeModal() {
    setShowModal(false)
    setEditingCourse(null)
    setForm(emptyForm)
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const nameError = validateDisplayName(form.course_name, 'Course name')
    if (nameError) {
      setError(nameError)
      return
    }
    setSaving(true)
    setError('')

    const payload = {
      course_name: form.course_name.trim(),
      course_code: form.course_code.trim(),
    }

    try {
      if (editingCourse) {
        await updateCourse(editingCourse.course_id, payload)
      } else {
        await createCourse(payload)
      }

      closeModal()
      await loadCourses()
    } catch (error) {
      setError(getBackendErrorMessage(error, editingCourse ? 'Failed to update course.' : 'Failed to create course.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleArchive(event, courseId) {
    event.stopPropagation()
    setSaving(true)
    setError('')

    try {
      await archiveCourse(courseId)
      await loadCourses()
    } catch (error) {
      setError(getBackendErrorMessage(error, 'Failed to archive course.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleUnarchive(event, courseId) {
    event.stopPropagation()
    setSaving(true)
    setError('')

    try {
      await unarchiveCourse(courseId)
      await loadCourses()
    } catch (error) {
      setError(getBackendErrorMessage(error, 'Failed to unarchive course.'))
    } finally {
      setSaving(false)
    }
  }

  const activeCourses = courses.filter((course) => course.status === 'active')
  const archivedCourses = courses.filter((course) => course.status === 'archived')

  function renderCourseCard(course, archived = false) {
    const menuItems = archived
      ? [
          {
            label: 'Unarchive',
            onClick: () => handleUnarchive({ stopPropagation() {} }, course.course_id),
            disabled: saving,
          },
        ]
      : [
          { label: 'Edit', onClick: () => openEditModal(course) },
          {
            label: 'Archive',
            onClick: () => handleArchive({ stopPropagation() {} }, course.course_id),
            disabled: saving,
            danger: true,
          },
        ]

    return (
      <article
        key={course.course_id}
        className={`${styles.card} ${archived ? styles.archivedCard : ''}`}
        onClick={() => navigate(`/courses/${course.course_id}`)}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter') navigate(`/courses/${course.course_id}`)
        }}
      >
        <div className={styles.cardTop}>
          <div className={styles.cardCode}>{course.course_code}</div>
          <div onClick={(event) => event.stopPropagation()}>
            <OverflowMenu label={`Actions for ${course.course_name}`} items={menuItems} />
          </div>
        </div>

        <div>
          <h3>{course.course_name}</h3>
          {archived ? (
            <p className={styles.archivedTerms}>
              {archivedTerms[course.course_id]?.length
                ? `Active: ${archivedTerms[course.course_id].join(', ')}`
                : 'No offerings on record.'}
            </p>
          ) : null}
        </div>

        <div className={styles.cardFooter}>
          <StatusBadge status={course.status} />
        </div>
      </article>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Courses</h1>
        </div>

        <button className={styles.primaryButton} onClick={openCreateModal}>
          + Create Course
        </button>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      <section>
        <h2>Active Courses</h2>

        {loading ? (
          <p className={styles.empty}>Loading courses...</p>
        ) : activeCourses.length === 0 ? (
          <p className={styles.empty}>No active courses yet.</p>
        ) : (
          <div className={styles.grid}>
            {activeCourses.map((course) => renderCourseCard(course))}
          </div>
        )}
      </section>

      <section className={styles.accordion}>
        <button
          type="button"
          className={styles.accordionHeader}
          onClick={() => setArchivedOpen((open) => !open)}
          aria-expanded={archivedOpen}
        >
          <span>Archived Courses ({archivedCourses.length})</span>
          <svg
            className={`${styles.accordionChevron} ${archivedOpen ? styles.open : ''}`}
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {archivedOpen && (
          <div className={styles.accordionBody}>
            {loading ? (
              <p className={styles.empty}>Loading archived courses...</p>
            ) : archivedCourses.length === 0 ? (
              <p className={styles.empty}>No archived courses.</p>
            ) : (
              <div className={styles.grid}>
                {archivedCourses.map((course) => renderCourseCard(course, true))}
              </div>
            )}
          </div>
        )}
      </section>

      {showModal && (
        <div className={styles.overlay}>
          <div className={styles.modal}>
            <h2>{editingCourse ? 'Edit Course' : 'Create Course'}</h2>

            <form onSubmit={handleSubmit} className={styles.form}>
              <label>
                Course code
                <input
                  value={form.course_code}
                  onChange={(event) => updateForm('course_code', event.target.value)}
                  required
                />
              </label>

              <div>
                <label htmlFor="course-name-input">Course name</label>
                <input
                  id="course-name-input"
                  value={form.course_name}
                  maxLength={MAX_NAME_LENGTH}
                  onChange={(event) => updateForm('course_name', event.target.value)}
                  required
                />
                <small className={styles.inputHint}>Up to {MAX_NAME_LENGTH} characters; letters, numbers, spaces, and common punctuation.</small>
              </div>

              {error && <p className={styles.error} role="alert">{error}</p>}

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className={styles.primaryButton} disabled={saving}>
                  {saving
                    ? 'Saving...'
                    : editingCourse
                      ? 'Save Course'
                      : 'Create Course'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

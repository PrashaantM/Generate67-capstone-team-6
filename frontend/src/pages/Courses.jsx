import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  archiveCourse,
  createCourse,
  fetchCourses,
  unarchiveCourse,
  updateCourse,
} from '../api/courses'
import { getBackendErrorMessage } from '../api/client'
import styles from './Courses.module.css'

const emptyForm = {
  course_name: '',
  course_code: '',
  course_description: '',
}

export default function Courses() {
  const navigate = useNavigate()
  const [courses, setCourses] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingCourse, setEditingCourse] = useState(null)
  const [showModal, setShowModal] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [archivedOpen, setArchivedOpen] = useState(false)

  async function loadCourses() {
    setLoading(true)
    setError('')

    try {
      const response = await fetchCourses()
      setCourses(response.data)
    } catch {
      setError('Failed to load courses.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCourses()
  }, [])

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
      course_description: course.course_description || '',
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
    setSaving(true)
    setError('')

    const payload = {
      course_name: form.course_name.trim(),
      course_code: form.course_code.trim(),
      course_description: form.course_description.trim() || null,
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
        <div>
          <div className={styles.cardCode}>{course.course_code}</div>
          <h3>{course.course_name}</h3>
          <p>{course.course_description || 'No description added.'}</p>
        </div>

        <div className={styles.cardFooter}>
          <span className={archived ? styles.archivedBadge : styles.activeBadge}>
            {course.status}
          </span>

          <div className={styles.actions}>
            {!archived && (
              <>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    openEditModal(course)
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={(event) => handleArchive(event, course.course_id)}
                  disabled={saving}
                >
                  Archive
                </button>
              </>
            )}

            {archived && (
              <button
                type="button"
                onClick={(event) => handleUnarchive(event, course.course_id)}
                disabled={saving}
              >
                Unarchive
              </button>
            )}
          </div>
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

              <label>
                Course name
                <input
                  value={form.course_name}
                  onChange={(event) => updateForm('course_name', event.target.value)}
                  required
                />
              </label>

              <label>
                Description
                <textarea
                  value={form.course_description}
                  onChange={(event) =>
                    updateForm('course_description', event.target.value)
                  }
                />
              </label>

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
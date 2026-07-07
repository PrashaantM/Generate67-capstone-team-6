import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  archiveCourseOffering,
  createCourseOffering,
  fetchCourse,
  fetchCourseOfferings,
  unarchiveCourseOffering,
  updateCourseOffering,
} from '../api/courses'
import CourseOfferingList from '../components/courseOffering/CourseOfferingList'
import CourseOfferingModal from '../components/courseOffering/CourseOfferingModal'
import styles from './CourseDetail.module.css'

export default function CourseDetail() {
  const { courseId } = useParams()
  const navigate = useNavigate()
  const [course, setCourse] = useState(null)
  const [offerings, setOfferings] = useState([])
  const [editingOffering, setEditingOffering] = useState(null)
  const [showOfferingModal, setShowOfferingModal] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function loadCourseWorkspace() {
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
  }

  useEffect(() => {
    loadCourseWorkspace()
  }, [courseId])

  function openCreateOfferingModal() {
    setEditingOffering(null)
    setShowOfferingModal(true)
  }

  function openEditOfferingModal(offering) {
    setEditingOffering(offering)
    setShowOfferingModal(true)
  }

  function closeOfferingModal() {
    setEditingOffering(null)
    setShowOfferingModal(false)
  }

  async function handleSaveOffering(payload) {
    setSaving(true)
    setError('')

    try {
      if (editingOffering) {
        await updateCourseOffering(courseId, editingOffering.offering_id, payload)
      } else {
        await createCourseOffering(courseId, payload)
      }

      closeOfferingModal()
      await loadCourseWorkspace()
    } catch (err) {
      const detail = err.response?.data?.detail
      const fallback = editingOffering
        ? 'Failed to update course offering.'
        : 'Failed to create course offering.'
      setError(typeof detail === 'string' ? detail : fallback)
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
    } catch {
      setError('Failed to archive course offering.')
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
    } catch {
      setError('Failed to unarchive course offering.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p>Loading course...</p>
  if (error && !course) return <p role="alert">{error}</p>

  const activeOfferings = offerings.filter((offering) => offering.status === 'active')
  const archivedOfferings = offerings.filter((offering) => offering.status === 'archived')

  return (
    <div className={styles.page}>
      <button className={styles.backButton} onClick={() => navigate('/courses')}>
        Back to Courses
      </button>

      {error && <p className={styles.error} role="alert">{error}</p>}

      <section className={styles.card}>
        <div className={styles.code}>{course.course_code}</div>
        <h1>{course.course_name}</h1>
        <p>{course.course_description || 'No description added.'}</p>
        <span className={styles.badge}>{course.status}</span>
      </section>

      <section className={styles.nextSteps}>
        <h2>Course workspace</h2>
        <div
          className={styles.workspaceCard}
          onClick={() => navigate(`/courses/${courseId}/banks`)}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter') navigate(`/courses/${courseId}/banks`)
          }}
        >
          <h3>Question Banks</h3>
          <p>Create, edit, archive, and manage question banks for this course.</p>
        </div>
      </section>

      <section className={styles.workspaceHeader}>
        <div>
          <h2>Course Offerings</h2>
          <p>Manage terms, sections, and historical offerings for this course.</p>
        </div>

        {course.status === 'active' && (
          <button
            type="button"
            className={styles.primaryButton}
            onClick={openCreateOfferingModal}
          >
            + Create Offering
          </button>
        )}
      </section>

      <CourseOfferingList
        title="Active Offerings"
        emptyMessage="No active offerings yet."
        courseId={courseId}
        offerings={activeOfferings}
        saving={saving}
        onEdit={openEditOfferingModal}
        onArchive={handleArchiveOffering}
        onUnarchive={handleUnarchiveOffering}
      />

      <CourseOfferingList
        title="Archived Offerings"
        emptyMessage="No archived offerings."
        courseId={courseId}
        offerings={archivedOfferings}
        archived
        saving={saving}
        onEdit={openEditOfferingModal}
        onArchive={handleArchiveOffering}
        onUnarchive={handleUnarchiveOffering}
      />

      {showOfferingModal && (
        <CourseOfferingModal
          courseId={courseId}
          offering={editingOffering}
          saving={saving}
          onClose={closeOfferingModal}
          onSubmit={handleSaveOffering}
        />
      )}
    </div>
  )
}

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
import { getBackendErrorMessage } from '../api/client'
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
  const [offeringError, setOfferingError] = useState('')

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
        await updateCourseOffering(
          courseId,
          editingOffering.offering_id,
          payload
        )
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
      setError(
        getBackendErrorMessage(
          err,
          'Failed to archive course offering.'
        )
      )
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
      setError(
        getBackendErrorMessage(
          err,
          'Failed to unarchive course offering.'
        )
      )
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

  const activeOfferings = offerings.filter(
    (offering) => offering.status === 'active'
  )

  const archivedOfferings = offerings.filter(
    (offering) => offering.status === 'archived'
  )

  return (
    <div className={styles.page}>
      <button
        className={styles.backButton}
        onClick={() => navigate('/courses')}
      >
        Back to Courses
      </button>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <section className={styles.card}>
        <div className={styles.code}>{course.course_code}</div>

        <div className={styles.titleRow}>
          <h1>{course.course_name}</h1>
          <span className={isCourseArchived ? styles.archivedBadge : styles.activeBadge}>
            {course.status}
          </span>
        </div>

        <p>
          {course.course_description || 'No description added.'}
        </p>
      </section>

      <section className={styles.workspaceHeader}>
        <div>
          <h2>Course Offerings</h2>
          <p>
            Manage terms, sections, and historical offerings for this
            course.
          </p>
        </div>

        {!isCourseArchived && (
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
        courseArchived={isCourseArchived}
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
        courseArchived={isCourseArchived}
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
          error={offeringError}
          onClose={closeOfferingModal}
          onSubmit={handleSaveOffering}
        />
      )}
    </div>
  )
}
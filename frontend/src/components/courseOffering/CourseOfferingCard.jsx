import React from 'react'
import { useNavigate } from 'react-router-dom'
import styles from '../../pages/CourseDetail.module.css'

export default function CourseOfferingCard({
  courseId,
  offering,
  archived = false,
  courseArchived = false,
  saving = false,
  onEdit,
  onArchive,
  onUnarchive,
}) {
  const actionsDisabled = saving || courseArchived
  const navigate = useNavigate()
  const offeringId = offering.offering_id

  function openOfferingWorkspace() {
    navigate(`/courses/${courseId}/offerings/${offeringId}`)
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openOfferingWorkspace()
    }
  }

  function stopCardNavigation(event) {
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <article
      className={`${styles.offeringCard} ${styles.clickableOfferingCard}`}
      role="link"
      tabIndex={0}
      onClick={openOfferingWorkspace}
      onKeyDown={handleKeyDown}
      aria-label={`Open ${offering.term} ${offering.year} section ${offering.section} workspace`}
    >
      <div>
        <div className={styles.offeringTitle}>
          {offering.term} {offering.year}
        </div>

        <p>Section {offering.section}</p>

        <p>
          {offering.start_date || 'No start date'} - {offering.end_date || 'No end date'}
        </p>

      </div>

      <div className={styles.offeringFooter}>
        <span className={archived ? styles.offeringArchivedBadge : styles.offeringActiveBadge}>
          {offering.status}
        </span>

        <div className={styles.offeringActions}>
          {!archived && (
            <>
              <button
                type="button"
                onClick={(event) => {
                  stopCardNavigation(event)
                  onEdit(offering)
                }}
                disabled={actionsDisabled}
              >
                Edit
              </button>

              <button
                type="button"
                onClick={(event) => {
                  stopCardNavigation(event)
                  onArchive(offering.offering_id)
                }}
                disabled={actionsDisabled}
              >
                Archive
              </button>
            </>
          )}

          {archived && (
            <button
              type="button"
              onClick={(event) => {
                stopCardNavigation(event)
                onUnarchive(offering.offering_id)
              }}
              disabled={actionsDisabled}
            >
              Unarchive
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

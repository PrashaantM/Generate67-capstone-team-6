import React from 'react'
import { Link } from 'react-router-dom'
import styles from '../../pages/CourseDetail.module.css'

export default function CourseOfferingCard({
  courseId,
  offering,
  archived = false,
  saving = false,
  onEdit,
  onArchive,
  onUnarchive,
}) {
  const offeringId = offering.offering_id

  return (
    <article className={styles.offeringCard}>
      <div>
        <div className={styles.offeringTitle}>
          {offering.term} {offering.year}
        </div>
        <p>Section {offering.section}</p>
        <p>
          {offering.start_date || 'No start date'} - {offering.end_date || 'No end date'}
        </p>
      </div>

      {!archived && (
        <div className={styles.workspaceLinks} aria-label="Offering workspace links">
          <Link to={`/offerings/${offeringId}/roster`}>
            Roster
          </Link>

          <Link to={`/courses/${courseId}/banks?offeringId=${offeringId}`}>
            Question Banks
          </Link>

          <Link to={`/exams?courseId=${courseId}&offeringId=${offeringId}`}>
            Exams
          </Link>

          <Link to={`/analysis?courseId=${courseId}&offeringId=${offeringId}`}>
            Analytics
          </Link>

          <Link to={`/results?courseId=${courseId}&offeringId=${offeringId}`}>
            Results
          </Link>
        </div>
      )}

      <div className={styles.offeringFooter}>
        <span className={archived ? styles.offeringArchivedBadge : styles.offeringActiveBadge}>
          {offering.status}
        </span>

        <div className={styles.offeringActions}>
          {!archived && (
            <>
              <button type="button" onClick={() => onEdit(offering)} disabled={saving}>
                Edit
              </button>
              <button type="button" onClick={() => onArchive(offering.offering_id)} disabled={saving}>
                Archive
              </button>
            </>
          )}

          {archived && (
            <button type="button" onClick={() => onUnarchive(offering.offering_id)} disabled={saving}>
              Unarchive
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
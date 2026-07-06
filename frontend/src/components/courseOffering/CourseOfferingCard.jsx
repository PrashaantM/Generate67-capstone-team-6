import React from 'react'
import styles from '../../pages/CourseDetail.module.css'

export default function CourseOfferingCard({
  offering,
  archived = false,
  saving = false,
  onEdit,
  onArchive,
  onUnarchive,
}) {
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
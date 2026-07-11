import React from 'react'
import CourseOfferingCard from './CourseOfferingCard'
import styles from '../../pages/CourseDetail.module.css'

export default function CourseOfferingList({
  title,
  emptyMessage,
  courseId,
  offerings,
  archived = false,
  courseArchived = false,
  saving = false,
  onEdit,
  onArchive,
  onUnarchive,
}) {
  return (
    <section>
      <h2>{title}</h2>

      {offerings.length === 0 ? (
        <p className={styles.empty}>{emptyMessage}</p>
      ) : (
        <div className={styles.offeringGrid}>
          {offerings.map((offering) => (
            <CourseOfferingCard
              key={offering.offering_id}
              courseId={courseId}
              offering={offering}
              archived={archived}
              courseArchived={courseArchived}
              saving={saving}
              onEdit={onEdit}
              onArchive={onArchive}
              onUnarchive={onUnarchive}
            />
          ))}
        </div>
      )}
    </section>
  )
}
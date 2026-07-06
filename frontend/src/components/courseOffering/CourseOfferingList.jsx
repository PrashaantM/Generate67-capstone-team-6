import React from 'react'
import CourseOfferingCard from './CourseOfferingCard'

export default function CourseOfferingList({
  title,
  emptyMessage,
  offerings,
  archived = false,
  saving = false,
  onArchive,
  onUnarchive,
}) {
  return (
    <section>
      <h2>{title}</h2>

      {offerings.length === 0 ? (
        <p className="empty-text">{emptyMessage}</p>
      ) : (
        <div className="offering-grid">
          {offerings.map((offering) => (
            <CourseOfferingCard
              key={offering.offering_id}
              offering={offering}
              archived={archived}
              saving={saving}
              onArchive={onArchive}
              onUnarchive={onUnarchive}
            />
          ))}
        </div>
      )}
    </section>
  )
}
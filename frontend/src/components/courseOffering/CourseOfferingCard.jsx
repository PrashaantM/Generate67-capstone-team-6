import React from 'react'

export default function CourseOfferingCard({
  offering,
  archived = false,
  saving = false,
  onArchive,
  onUnarchive,
}) {
  return (
    <article className="offering-card">
      <div>
        <div className="offering-title">
          {offering.term} {offering.year}
        </div>
        <p>Section {offering.section}</p>
        <p>
          {offering.start_date || 'No start date'} — {offering.end_date || 'No end date'}
        </p>
      </div>

      <div className="offering-footer">
        <span className={archived ? 'status-badge archived' : 'status-badge active'}>
          {offering.status}
        </span>

        {archived ? (
          <button
            type="button"
            onClick={() => onUnarchive(offering.offering_id)}
            disabled={saving}
          >
            Unarchive
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onArchive(offering.offering_id)}
            disabled={saving}
          >
            Archive
          </button>
        )}
      </div>
    </article>
  )
}
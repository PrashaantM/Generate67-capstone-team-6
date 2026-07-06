import React, { useState } from 'react'

const emptyForm = {
  section: '',
  term: '',
  year: '',
  start_date: '',
  end_date: '',
}

export default function CourseOfferingModal({ courseId, saving, onClose, onSubmit }) {
  const [form, setForm] = useState(emptyForm)

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function handleSubmit(event) {
    event.preventDefault()

    onSubmit({
      course_id: Number(courseId),
      section: form.section.trim(),
      term: form.term.trim(),
      year: Number(form.year),
      start_date: form.start_date || null,
      end_date: form.end_date || null,
    })
  }

  return (
    <div className="overlay">
      <div className="modal">
        <h2>Create Course Offering</h2>

        <form onSubmit={handleSubmit} className="form">
          <label>
            Term
            <input
              value={form.term}
              onChange={(event) => updateForm('term', event.target.value)}
              placeholder="Winter Term 1"
              required
            />
          </label>

          <label>
            Year
            <input
              type="number"
              value={form.year}
              onChange={(event) => updateForm('year', event.target.value)}
              min="2000"
              max="2100"
              required
            />
          </label>

          <label>
            Section
            <input
              value={form.section}
              onChange={(event) => updateForm('section', event.target.value)}
              placeholder="001"
              required
            />
          </label>

          <label>
            Start date
            <input
              type="date"
              value={form.start_date}
              onChange={(event) => updateForm('start_date', event.target.value)}
            />
          </label>

          <label>
            End date
            <input
              type="date"
              value={form.end_date}
              onChange={(event) => updateForm('end_date', event.target.value)}
            />
          </label>

          <div className="modal-actions">
            <button type="button" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="primary-action" disabled={saving}>
              {saving ? 'Creating...' : 'Create Offering'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
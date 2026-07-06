import React, { useEffect, useState } from 'react'
import {
  archiveCourse,
  createCourse,
  fetchCourses,
  unarchiveCourse,
  updateCourse,
} from '../api/courses'

const emptyForm = {
  course_name: '',
  course_code: '',
  course_description: '',
}

export default function Courses() {
  const [courses, setCourses] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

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

  function updateForm(field, value) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }))
  }

  function startCreate() {
    setEditingId(null)
    setForm(emptyForm)
    setError('')
  }

  function startEdit(course) {
    setEditingId(course.course_id)
    setForm({
      course_name: course.course_name,
      course_code: course.course_code,
      course_description: course.course_description || '',
    })
    setError('')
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
      if (editingId) {
        await updateCourse(editingId, payload)
      } else {
        await createCourse(payload)
      }

      setEditingId(null)
      setForm(emptyForm)
      await loadCourses()
    } catch {
      setError(editingId ? 'Failed to update course.' : 'Failed to create course.')
    } finally {
      setSaving(false)
    }
  }

  async function handleArchive(courseId) {
    setSaving(true)
    setError('')

    try {
      await archiveCourse(courseId)
      await loadCourses()
    } catch {
      setError('Failed to archive course.')
    } finally {
      setSaving(false)
    }
  }

  async function handleUnarchive(courseId) {
    setSaving(true)
    setError('')

    try {
      await unarchiveCourse(courseId)
      await loadCourses()
    } catch {
      setError('Failed to unarchive course.')
    } finally {
      setSaving(false)
    }
  }

  const activeCourses = courses.filter((course) => course.status === 'active')
  const archivedCourses = courses.filter((course) => course.status === 'archived')

  return (
    <div>
      <h1>Courses</h1>
      <p>Create and manage instructor-owned courses.</p>

      {error && <p role="alert">{error}</p>}

      <section aria-labelledby="course-form-title">
        <h2 id="course-form-title">
          {editingId ? 'Edit Course' : 'Create Course'}
        </h2>

        <form onSubmit={handleSubmit}>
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

          <button type="submit" disabled={saving}>
            {editingId ? 'Save Course' : 'Create Course'}
          </button>

          {editingId && (
            <button type="button" onClick={startCreate} disabled={saving}>
              Cancel
            </button>
          )}
        </form>
      </section>

      <section aria-labelledby="active-courses-title">
        <h2 id="active-courses-title">Active Courses</h2>

        {loading ? (
          <p>Loading courses...</p>
        ) : activeCourses.length === 0 ? (
          <p>No active courses yet.</p>
        ) : (
          activeCourses.map((course) => (
            <article key={course.course_id}>
              <h3>{course.course_code}</h3>
              <p>{course.course_name}</p>
              {course.course_description && <p>{course.course_description}</p>}

              <button type="button" onClick={() => startEdit(course)}>
                Edit
              </button>
              <button
                type="button"
                onClick={() => handleArchive(course.course_id)}
                disabled={saving}
              >
                Archive
              </button>
            </article>
          ))
        )}
      </section>

      <section aria-labelledby="archived-courses-title">
        <h2 id="archived-courses-title">Archived Courses</h2>

        {loading ? (
          <p>Loading archived courses...</p>
        ) : archivedCourses.length === 0 ? (
          <p>No archived courses.</p>
        ) : (
          archivedCourses.map((course) => (
            <article key={course.course_id}>
              <h3>{course.course_code}</h3>
              <p>{course.course_name}</p>
              {course.course_description && <p>{course.course_description}</p>}

              <button
                type="button"
                onClick={() => handleUnarchive(course.course_id)}
                disabled={saving}
              >
                Unarchive
              </button>
            </article>
          ))
        )}
      </section>
    </div>
  )
}
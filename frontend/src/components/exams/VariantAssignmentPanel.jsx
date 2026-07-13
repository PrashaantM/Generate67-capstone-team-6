import React, { useCallback, useEffect, useState } from 'react'
import { fetchRoster } from '../../api/roster'
import { fetchVariants, formatVariantDisplayLabel } from '../../api/variants'
import {
  fetchVariantAssignments,
  upsertVariantAssignment,
  deleteVariantAssignment,
} from '../../api/variantAssignments'
import styles from './VariantAssignmentPanel.module.css'

function shuffle(items) {
  const shuffled = [...items]
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

export default function VariantAssignmentPanel({ examId, offeringId, examStatus }) {
  const isFinalized = examStatus === 'finalized'
  const [students, setStudents] = useState([])
  const [variants, setVariants] = useState([])
  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [editingStudentId, setEditingStudentId] = useState(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [rosterData, variantsData, assignmentsData] = await Promise.all([
        fetchRoster(offeringId),
        fetchVariants(examId),
        fetchVariantAssignments(examId),
      ])
      setStudents(rosterData)
      setVariants(variantsData)
      setAssignments(assignmentsData)
    } catch (err) {
      const detail = err.response?.data?.detail
      setLoadError(typeof detail === 'string' ? detail : 'Failed to load data')
      setStudents([])
      setVariants([])
      setAssignments([])
    } finally {
      setLoading(false)
    }
  }, [examId, offeringId])

  useEffect(() => {
    if (isFinalized && offeringId) {
      loadData()
    } else {
      setLoading(false)
      setStudents([])
      setVariants([])
      setAssignments([])
    }
  }, [isFinalized, offeringId, loadData])

  function getAssignedVariant(studentId) {
    const assignment = assignments.find((a) => a.student_id === studentId)
    return assignment ? assignment.variant_id : null
  }

  function applyAssignment(assignment) {
    setAssignments((current) => [
      ...current.filter((a) => a.student_id !== assignment.student_id),
      assignment,
    ])
  }

  async function handleAssignVariant(studentId, variantId) {
    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)
    try {
      const assignment = await upsertVariantAssignment(examId, studentId, { variant_id: variantId })
      applyAssignment(assignment)
      setSuccessMessage('Variant assigned successfully.')
      setEditingStudentId(null)
    } catch (err) {
      const detail = err.response?.data?.detail
      if (err.response?.status === 403) {
        setActionError('You do not have permission to manage variant assignments for this exam.')
      } else if (err.response?.status === 404) {
        setActionError('Student not found on offering roster or variant does not belong to this exam.')
      } else {
        setActionError(typeof detail === 'string' ? detail : 'Failed to assign variant.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRemoveAssignment(studentId) {
    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)
    try {
      await deleteVariantAssignment(examId, studentId)
      setAssignments((current) => current.filter((a) => a.student_id !== studentId))
      setSuccessMessage('Variant assignment removed.')
    } catch (err) {
      const detail = err.response?.data?.detail
      if (err.response?.status === 404) {
        setActionError('Assignment not found.')
      } else {
        setActionError(typeof detail === 'string' ? detail : 'Failed to remove assignment.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAutoAssignAll() {
    if (submitting || variants.length === 0 || students.length === 0) return

    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)
    setEditingStudentId(null)

    const shuffledStudents = shuffle(students)

    const results = await Promise.allSettled(
      shuffledStudents.map((student, index) =>
        upsertVariantAssignment(examId, student.student_id, {
          variant_id: variants[index % variants.length].variant_id,
        })
      )
    )

    const succeeded = results
      .filter((result) => result.status === 'fulfilled')
      .map((result) => result.value)
    const failedCount = results.length - succeeded.length

    if (succeeded.length > 0) {
      setAssignments((current) => {
        const succeededIds = new Set(succeeded.map((a) => a.student_id))
        return [...current.filter((a) => !succeededIds.has(a.student_id)), ...succeeded]
      })
    }

    if (failedCount > 0) {
      setActionError(`Auto-assigned ${succeeded.length} student(s); ${failedCount} failed.`)
    } else {
      setSuccessMessage(`Auto-assigned variants to ${succeeded.length} student(s).`)
    }

    setSubmitting(false)
  }

  if (!isFinalized) {
    return (
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Variant Assignments</h2>
        <p className={styles.hint}>
          Finalize this exam and generate variants before assigning them to students.
        </p>
      </section>
    )
  }

  if (!offeringId) {
    return (
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Variant Assignments</h2>
        <p className={styles.hint}>
          This exam is not associated with a course offering.
        </p>
      </section>
    )
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>Variant Assignments</h2>
        {!loading && students.length > 0 && variants.length > 0 && (
          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={handleAutoAssignAll}
              disabled={submitting}
            >
              {submitting ? 'Assigning…' : 'Auto-assign All'}
            </button>
          </div>
        )}
      </div>

      {loadError && <div className={`${styles.alert} ${styles.alertError}`}>{loadError}</div>}
      {actionError && <div className={`${styles.alert} ${styles.alertError}`}>{actionError}</div>}
      {successMessage && (
        <div className={`${styles.alert} ${styles.alertSuccess}`}>{successMessage}</div>
      )}

      <div className={styles.tableWrap}>
        {loading ? (
          <div className={styles.loading}>Loading assignments…</div>
        ) : students.length === 0 ? (
          <div className={styles.emptyState}>No students on roster yet.</div>
        ) : variants.length === 0 ? (
          <div className={styles.emptyState}>
            No variants generated yet. Generate variants first before assigning them to students.
          </div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Student #</th>
                <th>Name</th>
                <th>Assigned Variant</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => {
                const assignedVariantId = getAssignedVariant(student.student_id)
                const assignedVariant = variants.find((v) => v.variant_id === assignedVariantId)
                const isEditing = editingStudentId === student.student_id
                const studentName = `${student.first_name} ${student.last_name}`

                return (
                  <tr key={student.student_id}>
                    <td>{student.student_number}</td>
                    <td>{studentName}</td>
                    <td>
                      {isEditing ? (
                        <div className={styles.variantPicker} role="group" aria-label={`Choose variant for ${studentName}`}>
                          {variants.map((variant) => (
                            <button
                              key={variant.variant_id}
                              type="button"
                              className={
                                variant.variant_id === assignedVariantId
                                  ? `${styles.variantChip} ${styles.variantChipSelected}`
                                  : styles.variantChip
                              }
                              onClick={() => handleAssignVariant(student.student_id, variant.variant_id)}
                              disabled={submitting}
                            >
                              {formatVariantDisplayLabel(variant)}
                            </button>
                          ))}
                          <button
                            type="button"
                            className={styles.btnLink}
                            onClick={() => setEditingStudentId(null)}
                            disabled={submitting}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : assignedVariant ? (
                        <span className={styles.variantBadge}>
                          {formatVariantDisplayLabel(assignedVariant)}
                        </span>
                      ) : (
                        <span className={styles.unassigned}>Not assigned</span>
                      )}
                    </td>
                    <td>
                      <div className={styles.actions}>
                        {!isEditing && (
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnSecondary}`}
                            onClick={() => setEditingStudentId(student.student_id)}
                            disabled={submitting}
                            aria-label={`Change variant for ${studentName}`}
                          >
                            Change
                          </button>
                        )}
                        {assignedVariantId && !isEditing && (
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnDanger}`}
                            onClick={() => handleRemoveAssignment(student.student_id)}
                            disabled={submitting}
                            aria-label={`Remove assignment for ${studentName}`}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {students.length > 0 && variants.length > 0 && (
        <div className={styles.summary}>
          <p className={styles.summaryText}>
            <strong>Summary:</strong> {assignments.length} of {students.length} students assigned
            {' · '}
            {variants.length} variant(s) available
          </p>
        </div>
      )}
    </section>
  )
}

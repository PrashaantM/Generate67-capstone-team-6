import React, { useCallback, useEffect, useState } from 'react'
import { fetchRoster } from '../../api/roster'
import { fetchVariants } from '../../api/variants'
import {
  fetchVariantAssignments,
  upsertVariantAssignment,
  deleteVariantAssignment,
} from '../../api/variantAssignments'
import styles from './VariantAssignmentPanel.module.css'

function upsertAssignmentRow(assignments, updatedRow) {
  const withoutStudent = assignments.filter(
    (assignment) => assignment.student_id !== updatedRow.student_id
  )
  return [...withoutStudent, updatedRow]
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

  async function handleAssignVariant(studentId, variantId) {
    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)
    try {
      const updated = await upsertVariantAssignment(examId, studentId, {
        variant_id: variantId,
      })
      setAssignments((current) => upsertAssignmentRow(current, updated))
      setSuccessMessage('Variant assigned successfully.')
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
      setAssignments((current) =>
        current.filter((assignment) => assignment.student_id !== studentId)
      )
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
    if (submitting || students.length === 0 || variants.length === 0) return

    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)

    try {
      let nextAssignments = [...assignments]

      for (let index = 0; index < students.length; index += 1) {
        const student = students[index]
        const variant = variants[index % variants.length]
        const updated = await upsertVariantAssignment(examId, student.student_id, {
          variant_id: variant.variant_id,
        })
        nextAssignments = upsertAssignmentRow(nextAssignments, updated)
      }

      setAssignments(nextAssignments)
      setSuccessMessage('All students auto-assigned to variants.')
    } catch (err) {
      const detail = err.response?.data?.detail
      setActionError(typeof detail === 'string' ? detail : 'Failed to auto-assign variants.')
    } finally {
      setSubmitting(false)
    }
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
        {students.length > 0 && variants.length > 0 && (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={handleAutoAssignAll}
            disabled={submitting}
          >
            {submitting ? 'Assigning...' : 'Auto-assign all'}
          </button>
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

                return (
                  <tr key={student.student_id}>
                    <td>{student.student_number}</td>
                    <td>
                      {student.first_name} {student.last_name}
                    </td>
                    <td>
                      {assignedVariant ? (
                        <span className={styles.variantBadge}>
                          Variant {assignedVariant.variant_label}
                        </span>
                      ) : (
                        <span className={styles.unassigned}>Not assigned</span>
                      )}
                    </td>
                    <td>
                      <div className={styles.actions}>
                        <select
                          className={styles.select}
                          value={assignedVariantId || ''}
                          onChange={(e) => {
                            const variantId = Number(e.target.value)
                            if (variantId) {
                              handleAssignVariant(student.student_id, variantId)
                            }
                          }}
                          disabled={submitting}
                          aria-label={`Assign variant to ${student.first_name} ${student.last_name}`}
                        >
                          <option value="">Select variant...</option>
                          {variants.map((variant) => (
                            <option key={variant.variant_id} value={variant.variant_id}>
                              Variant {variant.variant_label}
                            </option>
                          ))}
                        </select>
                        {assignedVariantId && (
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnDanger}`}
                            onClick={() => handleRemoveAssignment(student.student_id)}
                            disabled={submitting}
                            aria-label={`Remove assignment for ${student.first_name} ${student.last_name}`}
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

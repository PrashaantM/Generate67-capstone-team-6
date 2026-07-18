import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, useParams, useSearchParams } from 'react-router-dom'
import Papa from 'papaparse'
import {
  addRosterStudent,
  fetchRoster,
  importRosterCsv,
  removeRosterStudent,
} from '../api/roster'
import { fetchCourse, fetchCourseOfferings } from '../api/courses'
import { getBackendErrorMessage } from '../api/client'
import { useSetPageMeta } from '../components/Layout'
import CsvImportPanel from '../components/common/CsvImportPanel'
import CsvPreviewTable from '../components/common/CsvPreviewTable'
import CsvValidationSummary from '../components/common/CsvValidationSummary'
import { buildRosterStructuralChecks, validateRosterRows } from '../utils/csvRosterValidation'
import styles from './OfferingRoster.module.css'

const EMPTY_FORM = {
  student_number: '',
  first_name: '',
  last_name: '',
  email: '',
}

function validateForm(form) {
  const errors = {}
  if (!form.student_number.trim()) errors.student_number = 'Required'
  else if (!/^\d{8}$/.test(form.student_number.trim())) {
    errors.student_number = 'Must be an 8-digit number'
  }
  if (!form.first_name.trim()) errors.first_name = 'Required'
  if (!form.last_name.trim()) errors.last_name = 'Required'
  if (!form.email.trim()) errors.email = 'Required'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'Invalid email'
  return errors
}

export default function OfferingRoster() {
  const { offeringId } = useParams()
  const [searchParams] = useSearchParams()
  const courseId = searchParams.get('courseId')

  const [students, setStudents] = useState([])
  const [offeringLabel, setOfferingLabel] = useState(`Offering #${offeringId}`)
  const [selectedOffering, setSelectedOffering] = useState(null)
  const [isCourseArchived, setIsCourseArchived] = useState(false)
  const [isOfferingArchived, setIsOfferingArchived] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)
  const [csvFile, setCsvFile] = useState(null)
  const [csvPreview, setCsvPreview] = useState(null)
  const [importing, setImporting] = useState(false)
  const [importErrors, setImportErrors] = useState([])

  const loadRoster = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchRoster(offeringId)
      setStudents(data)

      if (courseId) {
        const [courseResponse, offeringsResponse] = await Promise.all([
          fetchCourse(courseId),
          fetchCourseOfferings(courseId),
        ])
        const selectedOffering = offeringsResponse.data.find(
          (offering) => String(offering.offering_id) === String(offeringId)
        )

        setIsCourseArchived(courseResponse.data.status === 'archived')

        if (selectedOffering) {
          setOfferingLabel(`${selectedOffering.term} ${selectedOffering.year}`)
          setSelectedOffering(selectedOffering)
          setIsOfferingArchived(selectedOffering.status === 'archived')
        }
      }
    } catch (err) {
      setLoadError(getBackendErrorMessage(err, 'Failed to load roster'))
      setStudents([])
    } finally {
      setLoading(false)
    }
  }, [courseId, offeringId])

  useEffect(() => {
    loadRoster()
  }, [loadRoster])

  function updateField(field) {
    return (e) => {
      setForm((prev) => ({ ...prev, [field]: e.target.value }))
      setFormErrors((prev) => ({ ...prev, [field]: undefined }))
      setActionError(null)
    }
  }

  async function handleAddStudent(e) {
    e.preventDefault()
    const errors = validateForm(form)
    if (Object.keys(errors).length) {
      setFormErrors(errors)
      return
    }

    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)
    try {
      await addRosterStudent(offeringId, {
        student_number: form.student_number.trim(),
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
      })
      setForm(EMPTY_FORM)
      setSuccessMessage('Student added to roster.')
      await loadRoster()
    } catch (err) {
      setActionError(getBackendErrorMessage(err, 'Failed to add student.'))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRemove(studentId) {
    setActionError(null)
    setSuccessMessage(null)
    try {
      await removeRosterStudent(offeringId, studentId)
      setSuccessMessage('Student removed from roster.')
      await loadRoster()
    } catch (err) {
      setActionError(getBackendErrorMessage(err, 'Failed to remove student.'))
    }
  }

  function handleCsvFileSelect(file) {
    setCsvFile(file)
    setImportErrors([])
    setActionError(null)
    setSuccessMessage(null)
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        setCsvPreview({
          headers: results.meta.fields || [],
          rows: results.data,
          totalRowCount: results.data.length,
        })
      },
      error: () => setCsvPreview(null),
    })
  }

  function handleCsvRemoveFile() {
    setCsvFile(null)
    setCsvPreview(null)
    setImportErrors([])
  }

  function handleCsvCancel() {
    setCsvFile(null)
    setCsvPreview(null)
    setImportErrors([])
    setActionError(null)
  }

  async function handleImportCsv(e) {
    e.preventDefault()
    if (!csvFile || hasBlockingCsvErrors) return

    setImporting(true)
    setImportErrors([])
    setActionError(null)
    setSuccessMessage(null)
    try {
      const result = await importRosterCsv(offeringId, csvFile)
      const rejected = csvPreview ? csvPreview.totalRowCount - result.added : 0
      setSuccessMessage(`Imported ${result.added} student(s), ${rejected} rejected.`)
      setCsvFile(null)
      setCsvPreview(null)
      await loadRoster()
    } catch (err) {
      const detail = err.response?.data?.detail
      if (detail?.errors?.length) {
        setImportErrors(detail.errors)
      } else if (typeof detail === 'string') {
        setImportErrors([{ row: 0, message: detail }])
      } else {
        setImportErrors([{ row: 0, message: getBackendErrorMessage(err, 'CSV import failed.') }])
      }
    } finally {
      setImporting(false)
    }
  }

  const csvStructuralChecks = useMemo(
    () => (csvPreview ? buildRosterStructuralChecks(csvPreview.headers, csvPreview.totalRowCount) : []),
    [csvPreview]
  )
  const csvRowResults = useMemo(
    () => (csvPreview ? validateRosterRows(csvPreview.rows) : []),
    [csvPreview]
  )
  const hasBlockingCsvErrors =
    csvStructuralChecks.some((check) => !check.ok) ||
    csvRowResults.some((row) => row.errors.length > 0)

  const isArchived = isCourseArchived || isOfferingArchived
  const archivedMessage = isCourseArchived
    ? 'Archived course cannot be edited'
    : 'Archived course offering cannot be edited'

  useSetPageMeta({ hideSidebar: true })

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <NavLink to="/courses" className={styles.breadcrumbLink}>
          Courses
        </NavLink>
        {courseId && selectedOffering && (
          <>
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <NavLink
              to={`/courses/${courseId}?offering=${offeringId}`}
              className={styles.breadcrumbLink}
            >
              {selectedOffering.term} {selectedOffering.year} · Section {selectedOffering.section}
            </NavLink>
          </>
        )}
        <span className={styles.breadcrumbSeparator}>{'>'}</span>
        <span className={styles.breadcrumbCurrent}>Roster</span>
      </nav>

      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Student Roster</h1>
          <p className={styles.subtitle}>{offeringLabel}</p>
        </div>
        {isArchived && (
          <div className={`${styles.alert} ${styles.alertError}`} role="alert">
            {archivedMessage}
          </div>
        )}
      </div>

      {loadError && <div className={`${styles.alert} ${styles.alertError}`} role="alert">{loadError}</div>}
      {actionError && <div className={`${styles.alert} ${styles.alertError}`} role="alert">{actionError}</div>}
      {successMessage && (
        <div className={`${styles.alert} ${styles.alertSuccess}`}>{successMessage}</div>
      )}

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Add Student</h2>
        <form onSubmit={handleAddStudent} noValidate>
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="student_number">Student Number</label>
              <input
                id="student_number"
                className={`${styles.input} ${formErrors.student_number ? styles.inputError : ''}`}
                value={form.student_number}
                onChange={updateField('student_number')}
              />
              {formErrors.student_number && (
                <span className={styles.fieldError}>{formErrors.student_number}</span>
              )}
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="first_name">First Name</label>
              <input
                id="first_name"
                className={`${styles.input} ${formErrors.first_name ? styles.inputError : ''}`}
                value={form.first_name}
                onChange={updateField('first_name')}
              />
              {formErrors.first_name && (
                <span className={styles.fieldError}>{formErrors.first_name}</span>
              )}
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="last_name">Last Name</label>
              <input
                id="last_name"
                className={`${styles.input} ${formErrors.last_name ? styles.inputError : ''}`}
                value={form.last_name}
                onChange={updateField('last_name')}
              />
              {formErrors.last_name && (
                <span className={styles.fieldError}>{formErrors.last_name}</span>
              )}
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                className={`${styles.input} ${formErrors.email ? styles.inputError : ''}`}
                value={form.email}
                onChange={updateField('email')}
              />
              {formErrors.email && <span className={styles.fieldError}>{formErrors.email}</span>}
            </div>
            <button
              type="submit"
              className={`${styles.btn} ${styles.btnPrimary}`}
              disabled={submitting || isArchived}
            >
              {submitting ? 'Adding…' : 'Add Student'}
            </button>
          </div>
        </form>
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Import CSV</h2>
        <p className={styles.hint}>
          Required columns: student_number, first_name, last_name, email
        </p>
        <CsvImportPanel
          fileInputId="roster-csv-input"
          fileInputLabel="Student roster CSV file"
          file={csvFile}
          onFileSelect={handleCsvFileSelect}
          onRemoveFile={handleCsvRemoveFile}
          onCancel={csvFile ? handleCsvCancel : undefined}
          onSubmit={handleImportCsv}
          submitting={importing}
          submitLabel="Import Students"
          canSubmit={!hasBlockingCsvErrors}
          disabled={isArchived}
        >
          {csvPreview && (
            <div className={styles.csvPreviewSection}>
              <CsvPreviewTable
                headers={csvPreview.headers}
                rows={csvPreview.rows}
                totalRowCount={csvPreview.totalRowCount}
                maxRows={csvPreview.rows.length}
                rowMeta={csvRowResults}
              />
              <CsvValidationSummary checks={csvStructuralChecks} />
            </div>
          )}
        </CsvImportPanel>
        {importErrors.length > 0 && (
          <div className={`${styles.alert} ${styles.alertError}`} style={{ marginTop: 12 }} role="alert">
            <strong>CSV validation failed:</strong>
            <ul className={styles.errorList}>
              {importErrors.map((err) => (
                <li key={`${err.row}-${err.message}`}>
                  {err.row > 0 ? `Row ${err.row}: ` : ''}
                  {err.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className={styles.tableWrap}>
        {loading ? (
          <div className={styles.loading}>Loading roster…</div>
        ) : students.length === 0 ? (
          <div className={styles.emptyState}>No students on this roster yet.</div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Student #</th>
                <th>First Name</th>
                <th>Last Name</th>
                <th>Email</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.offering_roster_id}>
                  <td>{student.student_number}</td>
                  <td>{student.first_name}</td>
                  <td>{student.last_name}</td>
                  <td>{student.email}</td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnDanger}`}
                      onClick={() => handleRemove(student.student_id)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

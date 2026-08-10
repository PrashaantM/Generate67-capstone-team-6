import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import Papa from 'papaparse'
import {
  addRosterStudent,
  fetchRoster,
  importRosterCsv,
  removeRosterStudent,
  updateRosterStudent,
} from '../api/roster'
import { fetchCourse, fetchCourseOfferings } from '../api/courses'
import { getBackendErrorMessage } from '../api/client'
import { useSetPageMeta } from '../components/Layout'
import Breadcrumbs from '../components/common/Breadcrumbs'
import { useAuth } from '../context/AuthContext'
import CsvImportPanel from '../components/common/CsvImportPanel'
import CsvPreviewTable from '../components/common/CsvPreviewTable'
import EditableText from '../components/common/EditableText'
import {
  buildCsvRowFromValues,
  buildRosterStructuralChecks,
  getRosterFieldErrors,
  mapRosterFieldErrorsFromResponse,
  validateRosterRows,
} from '../utils/csvRosterValidation'
import { downloadTextFile } from '../utils/downloadTextFile'
import { ROSTER_IMPORT_TEMPLATE } from '../utils/rosterImportTemplate'
import previewTableStyles from '../components/common/CsvPreviewTable.module.css'
import styles from './OfferingRoster.module.css'

const EMPTY_FORM = {
  student_number: '',
  first_name: '',
  last_name: '',
  email: '',
}

function formatEnrolledDate(value) {
  if (!value) return 'Unknown'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// `offeringId`/`courseId` props let this page be embedded directly inside
// the Courses Dashboard workspace (Section 2), where it isn't mounted at
// its own /offerings/:offeringId/roster route so useParams() has nothing
// to read. Standalone route usage is unaffected — the props simply fall
// back to the route/search params it already relied on.
export default function OfferingRoster({
  offeringId: offeringIdProp,
  courseId: courseIdProp,
  embedded = false,
  onOpenReports,
} = {}) {
  const params = useParams()
  const [searchParams] = useSearchParams()
  const offeringId = offeringIdProp ?? params.offeringId
  const courseId = courseIdProp ?? searchParams.get('courseId')
  const { role } = useAuth() || {}
  const canManageRoster = role !== 'ta'

  const [students, setStudents] = useState([])
  const [offeringLabel, setOfferingLabel] = useState(`Offering #${offeringId}`)
  const [selectedOffering, setSelectedOffering] = useState(null)
  const [isCourseArchived, setIsCourseArchived] = useState(false)
  const [isOfferingArchived, setIsOfferingArchived] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)
  const [anonymizeIds, setAnonymizeIds] = useState(false)

  const [csvPanelOpen, setCsvPanelOpen] = useState(true)
  const [rosterPanelOpen, setRosterPanelOpen] = useState(true)

  const [csvFile, setCsvFile] = useState(null)
  const [csvPreview, setCsvPreview] = useState(null)
  const [importing, setImporting] = useState(false)
  const [importErrors, setImportErrors] = useState([])

  const [showAddRow, setShowAddRow] = useState(false)
  const [addForm, setAddForm] = useState(EMPTY_FORM)
  const [addTouched, setAddTouched] = useState(false)
  const [addingStudent, setAddingStudent] = useState(false)
  const [addServerFieldErrors, setAddServerFieldErrors] = useState({})
  const [addRowError, setAddRowError] = useState(null)

  const [selectedStudentIds, setSelectedStudentIds] = useState(() => new Set())
  const [bulkRemoving, setBulkRemoving] = useState(false)
  const [bulkRemoveError, setBulkRemoveError] = useState(null)

  const displayStudents = students

  const loadRoster = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchRoster(offeringId, { anonymize: anonymizeIds })
      setStudents(data)
      const stillPresent = new Set(data.map((student) => student.student_id))
      setSelectedStudentIds((prev) => {
        const next = new Set([...prev].filter((id) => stillPresent.has(id)))
        return next.size === prev.size ? prev : next
      })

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
  }, [anonymizeIds, courseId, offeringId])

  useEffect(() => {
    loadRoster()
  }, [loadRoster])

  function updateAddField(field) {
    return (e) => {
      setAddForm((prev) => ({ ...prev, [field]: e.target.value }))
      setAddTouched(true)
      setAddRowError(null)
      setAddServerFieldErrors((prev) => {
        if (!prev[field]) return prev
        const next = { ...prev }
        delete next[field]
        return next
      })
    }
  }

  function openAddRow() {
    setShowAddRow(true)
    setAddForm(EMPTY_FORM)
    setAddTouched(false)
    setAddServerFieldErrors({})
    setAddRowError(null)
    setSuccessMessage(null)
  }

  function cancelAddRow() {
    setShowAddRow(false)
    setAddForm(EMPTY_FORM)
    setAddTouched(false)
    setAddServerFieldErrors({})
    setAddRowError(null)
  }

  const addRowIssues = useMemo(
    () => validateRosterRows([addForm])[0].errors,
    [addForm]
  )
  const addRowHasIssues = addTouched && addRowIssues.length > 0

  const addClientFieldErrors = useMemo(
    () => (addTouched ? getRosterFieldErrors(addForm) : {}),
    [addForm, addTouched]
  )
  const addFieldErrors = { ...addClientFieldErrors, ...addServerFieldErrors }

  async function handleAddStudent() {
    if (addRowIssues.length) {
      setAddTouched(true)
      return
    }

    setAddingStudent(true)
    setAddRowError(null)
    setAddServerFieldErrors({})
    setSuccessMessage(null)
    try {
      await addRosterStudent(offeringId, {
        student_number: addForm.student_number.trim(),
        first_name: addForm.first_name.trim(),
        last_name: addForm.last_name.trim(),
        email: addForm.email.trim(),
      })
      cancelAddRow()
      setSuccessMessage('Student added to roster.')
      await loadRoster()
    } catch (err) {
      const fieldErrors = mapRosterFieldErrorsFromResponse(err)
      if (fieldErrors) {
        setAddServerFieldErrors(fieldErrors)
      } else {
        setAddRowError(getBackendErrorMessage(err, 'Failed to add student.'))
      }
    } finally {
      setAddingStudent(false)
    }
  }

  async function handleFieldSave(student, field, value) {
    try {
      const updated = await updateRosterStudent(offeringId, student.student_id, { [field]: value })
      setStudents((prev) =>
        prev.map((s) => (s.offering_roster_id === student.offering_roster_id ? updated : s))
      )
      setSuccessMessage('Student updated.')
    } catch (err) {
      throw new Error(getBackendErrorMessage(err, 'Failed to update student.'))
    }
  }

  function toggleSelectStudent(studentId) {
    setBulkRemoveError(null)
    setSelectedStudentIds((prev) => {
      const next = new Set(prev)
      if (next.has(studentId)) {
        next.delete(studentId)
      } else {
        next.add(studentId)
      }
      return next
    })
  }

  function toggleSelectAllStudents() {
    setBulkRemoveError(null)
    setSelectedStudentIds((prev) =>
      prev.size === students.length ? new Set() : new Set(students.map((student) => student.student_id))
    )
  }

  function clearSelection() {
    setBulkRemoveError(null)
    setSelectedStudentIds(new Set())
  }

  async function handleBulkRemove() {
    const selectedStudents = students.filter((student) => selectedStudentIds.has(student.student_id))
    if (selectedStudents.length === 0) return

    const confirmed = window.confirm(
      selectedStudents.length === 1
        ? `Are you sure you want to remove ${selectedStudents[0].first_name} ${selectedStudents[0].last_name} from the roster?`
        : `Are you sure you want to remove ${selectedStudents.length} students from the roster? This action cannot be undone.`
    )
    if (!confirmed) return

    setBulkRemoving(true)
    setBulkRemoveError(null)
    setSuccessMessage(null)
    const results = await Promise.allSettled(
      selectedStudents.map((student) => removeRosterStudent(offeringId, student.student_id))
    )
    const failedCount = results.filter((result) => result.status === 'rejected').length
    const removedCount = results.length - failedCount

    setSelectedStudentIds(new Set())
    await loadRoster()
    setBulkRemoving(false)

    if (failedCount === 0) {
      setSuccessMessage(`${removedCount} student${removedCount === 1 ? '' : 's'} removed from roster.`)
    } else {
      setBulkRemoveError(
        `Removed ${removedCount} student(s). ${failedCount} could not be removed.`
      )
    }
  }

  function handleCsvFileSelect(file) {
    setCsvFile(file)
    setImportErrors([])
    setSuccessMessage(null)
    Papa.parse(file, {
      header: false,
      skipEmptyLines: true,
      complete: (results) => {
        const [headerRow, ...dataRows] = results.data
        const headers = headerRow || []
        const rows = dataRows.map((values) => buildCsvRowFromValues(headers, values))
        setCsvPreview({
          headers,
          rows,
          totalRowCount: rows.length,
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
  }

  function handleDownloadSample() {
    downloadTextFile(
      ROSTER_IMPORT_TEMPLATE.downloadContent,
      ROSTER_IMPORT_TEMPLATE.downloadFilename,
      ROSTER_IMPORT_TEMPLATE.downloadMimeType,
    )
  }

  async function handleImportCsv(e) {
    e.preventDefault()
    if (!csvFile || hasBlockingCsvErrors) return

    setImporting(true)
    setImportErrors([])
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

  function handleExportRoster() {
    const header = anonymizeIds
      ? ['Anonymous ID', 'Enrolled']
      : ['Student Number', 'First Name', 'Last Name', 'Email', 'Enrolled']
    const rows = students.map((student) => (
      anonymizeIds
        ? [student.anonymous_id, student.enrolled_at || '']
        : [
            student.student_number,
            student.first_name,
            student.last_name,
            student.email,
            student.enrolled_at || '',
          ]
    ))
    const csvText = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = anonymizeIds
      ? `roster-offering-${offeringId}-anonymized.csv`
      : `roster-offering-${offeringId}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const csvStructuralChecks = useMemo(
    () => (csvPreview ? buildRosterStructuralChecks(csvPreview.headers, csvPreview.totalRowCount) : []),
    [csvPreview]
  )
  const csvRowResults = useMemo(
    () => (csvPreview ? validateRosterRows(csvPreview.rows, csvPreview.headers, students) : []),
    [csvPreview, students]
  )
  const failedStructuralChecks = csvStructuralChecks.filter((check) => !check.ok)
  const hasBlockingCsvErrors =
    failedStructuralChecks.length > 0 ||
    csvRowResults.some((row) => row.errors.length > 0)
  const csvReadyToImport = Boolean(csvPreview) && !hasBlockingCsvErrors

  const isArchived = isCourseArchived || isOfferingArchived
  const archivedMessage = isCourseArchived
    ? 'Archived course cannot be edited'
    : 'Archived course offering cannot be edited'

  useSetPageMeta({ hideSidebar: true })

  return (
    <div className={styles.page}>
      {!embedded && (
        <Breadcrumbs
          items={[
            { label: 'Courses', to: '/' },
            ...(courseId && selectedOffering
              ? [{
                  label: `${selectedOffering.term} ${selectedOffering.year} · Section ${selectedOffering.section}`,
                  to: `/?course=${courseId}`,
                }]
              : []),
            { label: 'Roster' },
          ]}
        />
      )}

      <div className={styles.pageHeader}>
        {!embedded && (
          <div>
            <h1 className={styles.title}>Student Roster</h1>
            <p className={styles.subtitle}>{offeringLabel}</p>
          </div>
        )}
        {isArchived && (
          <div className={`${styles.alert} ${styles.alertError}`} role="alert">
            {archivedMessage}
          </div>
        )}
      </div>

      {embedded && (
        <div className={styles.embeddedActionBar}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={openAddRow}
            disabled={isArchived}
          >
            Add a Student
          </button>
          {onOpenReports && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary} ${styles.btnWithIcon}`}
              onClick={onOpenReports}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="5" y1="21" x2="5" y2="12" /><line x1="12" y1="21" x2="12" y2="7" /><line x1="19" y1="21" x2="19" y2="15" />
              </svg>
              Student Reports
            </button>
          )}
        </div>
      )}

      {loadError && <div className={`${styles.alert} ${styles.alertError}`} role="alert">{loadError}</div>}
      {successMessage && (
        <div className={`${styles.alert} ${styles.alertSuccess}`}>{successMessage}</div>
      )}

      {canManageRoster && (
      <section className={styles.panel}>
        <CsvImportPanel
          fileInputId="roster-csv-input"
          fileInputLabel="Student roster CSV file"
          heading={
            <button
              type="button"
              className={styles.sectionToggle}
              onClick={() => setCsvPanelOpen((open) => !open)}
              aria-expanded={csvPanelOpen}
            >
              <span className={styles.chevron} aria-hidden="true">{csvPanelOpen ? '▾' : '▸'}</span>
              Import students CSV File
              {csvPreview && <span className={styles.previewTitle}> [ PREVIEW ]</span>}
            </button>
          }
          headerCenter={
            failedStructuralChecks.length > 0 ? (
              <p className={styles.structuralErrorMessage} role="alert">
                {failedStructuralChecks.map((check) => `✕ ${check.message}`).join(' ')}
              </p>
            ) : (
              csvReadyToImport && (
                <p className={styles.readyMessage}>
                  {`✓ All ${csvPreview.totalRowCount} row${csvPreview.totalRowCount === 1 ? '' : 's'} ${csvPreview.totalRowCount === 1 ? 'is' : 'are'} valid and ready to import!`}
                </p>
              )
            )
          }
          collapsed={!csvPanelOpen}
          file={csvFile}
          onFileSelect={handleCsvFileSelect}
          onRemoveFile={handleCsvRemoveFile}
          onCancel={csvFile ? handleCsvCancel : undefined}
          onSubmit={handleImportCsv}
          submitting={importing}
          submitLabel={
            csvPreview
              ? `Import ${csvPreview.totalRowCount} Student${csvPreview.totalRowCount === 1 ? '' : 's'}`
              : 'Import Students'
          }
          canSubmit={!hasBlockingCsvErrors}
          submitEmphasized={csvReadyToImport}
          disabled={isArchived}
          chooseFileLabel="Choose CSV File"
        >
          <div className={styles.hintRow}>
            <p className={styles.hint}>
              Required columns: student_number, first_name, last_name, email
            </p>
            <button
              type="button"
              className={styles.sampleDownload}
              onClick={handleDownloadSample}
            >
              {ROSTER_IMPORT_TEMPLATE.downloadLabel}
            </button>
          </div>

          {csvPreview && (
            <div className={styles.csvPreviewSection}>
              <CsvPreviewTable
                headers={csvPreview.headers}
                rows={csvPreview.rows}
                totalRowCount={csvPreview.totalRowCount}
                maxRows={csvPreview.rows.length}
                rowMeta={csvRowResults}
                headerHasError={failedStructuralChecks.length > 0}
              />
            </div>
          )}

          {importErrors.length > 0 && (
            <div className={`${styles.alert} ${styles.alertError}`} role="alert">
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

          {!csvPreview && (showAddRow ? (
            <div className={styles.addRowWrapper}>
              <div className={styles.addRowContent}>
                <div className={`${previewTableStyles.wrapper} ${styles.addRowTableWrapper}`}>
                  <div className={previewTableStyles.tableScroll}>
                    <table className={`${previewTableStyles.table} ${styles.addRowTable}`}>
                      <colgroup>
                        <col className={styles.addRowCol} />
                        <col className={styles.addRowCol} />
                        <col className={styles.addRowCol} />
                        <col className={styles.addRowCol} />
                      </colgroup>
                      <thead>
                        <tr>
                          <th>Student Number <span className={styles.required}>*</span></th>
                          <th>First Name <span className={styles.required}>*</span></th>
                          <th>Last Name <span className={styles.required}>*</span></th>
                          <th>Email <span className={styles.required}>*</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className={addRowHasIssues ? previewTableStyles.invalidRow : undefined}>
                          <td>
                            <input
                              aria-label="New student number"
                              className={`${styles.addRowInput} ${addFieldErrors.student_number ? styles.invalidInput : ''}`}
                              value={addForm.student_number}
                              onChange={updateAddField('student_number')}
                              disabled={addingStudent}
                            />
                            <p className={styles.fieldError}>{addFieldErrors.student_number}</p>
                          </td>
                          <td>
                            <input
                              aria-label="New student first name"
                              className={`${styles.addRowInput} ${addFieldErrors.first_name ? styles.invalidInput : ''}`}
                              value={addForm.first_name}
                              onChange={updateAddField('first_name')}
                              disabled={addingStudent}
                            />
                            <p className={styles.fieldError}>{addFieldErrors.first_name}</p>
                          </td>
                          <td>
                            <input
                              aria-label="New student last name"
                              className={`${styles.addRowInput} ${addFieldErrors.last_name ? styles.invalidInput : ''}`}
                              value={addForm.last_name}
                              onChange={updateAddField('last_name')}
                              disabled={addingStudent}
                            />
                            <p className={styles.fieldError}>{addFieldErrors.last_name}</p>
                          </td>
                          <td>
                            <input
                              aria-label="New student email"
                              type="email"
                              className={`${styles.addRowInput} ${addFieldErrors.email ? styles.invalidInput : ''}`}
                              value={addForm.email}
                              onChange={updateAddField('email')}
                              disabled={addingStudent}
                            />
                            <p className={styles.fieldError}>{addFieldErrors.email}</p>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className={styles.addRowActions}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={handleAddStudent}
                    disabled={addingStudent || isArchived}
                  >
                    {addingStudent ? 'Adding…' : 'Add a Student'}
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={cancelAddRow}
                    disabled={addingStudent}
                  >
                    Cancel
                  </button>
                </div>
                {addRowError && (
                  <p className={styles.addRowErrorText} role="alert">{addRowError}</p>
                )}
              </div>
            </div>
          ) : (
            !embedded && (
              <button
                type="button"
                className={styles.addStudentToggle}
                onClick={openAddRow}
                disabled={isArchived}
              >
                Add a Student
              </button>
            )
          ))}
        </CsvImportPanel>
      </section>
      )}

      <section className={styles.panel}>
        <div className={styles.rosterHeaderRow}>
          <button
            type="button"
            className={styles.sectionToggle}
            onClick={() => setRosterPanelOpen((open) => !open)}
            aria-expanded={rosterPanelOpen}
          >
            <span className={styles.chevron} aria-hidden="true">{rosterPanelOpen ? '▾' : '▸'}</span>
            Roster ({students.length})
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={handleExportRoster}
            disabled={students.length === 0}
          >
            Export
          </button>
        </div>

        {rosterPanelOpen && (
          <>
            {canManageRoster && !loading && students.length > 0 && (
              <label className={styles.anonymizeToggle}>
                <input
                  type="checkbox"
                  checked={anonymizeIds}
                  onChange={(event) => {
                    setSelectedStudentIds(new Set())
                    setBulkRemoveError(null)
                    setAnonymizeIds(event.target.checked)
                  }}
                />
                Use anonymized IDs
              </label>
            )}
            {loading ? (
              <div className={previewTableStyles.wrapper}>
                <div className={styles.loading}>Loading roster…</div>
              </div>
            ) : students.length === 0 ? (
              <div className={previewTableStyles.wrapper}>
                <div className={styles.emptyState}>No students on this roster yet.</div>
              </div>
            ) : null}
            {!loading && students.length > 0 && (
              <div className={styles.actionBarSlot}>
                {(selectedStudentIds.size > 0 || bulkRemoveError) && (
                  <div className={styles.actionBar}>
                    {selectedStudentIds.size > 0 && (
                      <span className={styles.actionBarCount}>
                        {selectedStudentIds.size} selected
                      </span>
                    )}
                    {bulkRemoveError && (
                      <span className={styles.actionBarError} role="alert">{bulkRemoveError}</span>
                    )}
                    <div className={styles.actionBarButtons}>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSecondary}`}
                        onClick={clearSelection}
                        disabled={bulkRemoving}
                      >
                        Clear selection
                      </button>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnDanger}`}
                        onClick={handleBulkRemove}
                        disabled={bulkRemoving || isArchived}
                      >
                        {bulkRemoving ? 'Removing…' : 'Remove selected'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {!loading && students.length > 0 && (
              <div className={styles.rosterLayout}>
                <div className={`${previewTableStyles.wrapper} ${styles.rosterTableWrapper}`}>
                  <div className={previewTableStyles.tableScroll}>
                    <table className={`${previewTableStyles.table} ${styles.rosterTable}`}>
                      <thead>
                        <tr>
                          {!anonymizeIds && canManageRoster && <th className={styles.checkboxHeaderCell}>
                            <input
                              type="checkbox"
                              aria-label="Select all students"
                              checked={students.length > 0 && selectedStudentIds.size === students.length}
                              ref={(el) => {
                                if (el) {
                                  el.indeterminate =
                                    selectedStudentIds.size > 0 && selectedStudentIds.size < students.length
                                }
                              }}
                              onChange={toggleSelectAllStudents}
                              disabled={bulkRemoving}
                            />
                            <span
                              className={`${styles.checkboxHeaderLabel} ${selectedStudentIds.size > 0 ? styles.checkboxHeaderLabelActive : ''}`}
                            >
                              {selectedStudentIds.size > 0 ? `Delete (${selectedStudentIds.size})` : 'Delete'}
                            </span>
                          </th>}
                          {!anonymizeIds && <th>Student #</th>}
                          {!anonymizeIds && <th>First Name</th>}
                          {!anonymizeIds && <th>Last Name</th>}
                          {!anonymizeIds && <th>Email</th>}
                          <th>Anonymous ID</th>
                          <th>Enrolled</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayStudents.map((student) => (
                          <tr key={student.offering_roster_id}>
                            {!anonymizeIds && canManageRoster && <td className={styles.checkboxCell}>
                              <input
                                type="checkbox"
                                aria-label={`Select ${student.first_name} ${student.last_name}`}
                                checked={selectedStudentIds.has(student.student_id)}
                                onChange={() => toggleSelectStudent(student.student_id)}
                                disabled={bulkRemoving}
                              />
                            </td>}
                            {!anonymizeIds && (
                              <>
                                <EditableText
                                  as="td"
                                  value={student.student_number}
                                  disabled={!canManageRoster || isArchived}
                                  ariaLabel={`Student number for ${student.first_name} ${student.last_name}`}
                                  onSave={(value) => handleFieldSave(student, 'student_number', value)}
                                />
                                <EditableText
                                  as="td"
                                  value={student.first_name}
                                  disabled={!canManageRoster || isArchived}
                                  ariaLabel={`First name for ${student.first_name} ${student.last_name}`}
                                  onSave={(value) => handleFieldSave(student, 'first_name', value)}
                                />
                                <EditableText
                                  as="td"
                                  value={student.last_name}
                                  disabled={!canManageRoster || isArchived}
                                  ariaLabel={`Last name for ${student.first_name} ${student.last_name}`}
                                  onSave={(value) => handleFieldSave(student, 'last_name', value)}
                                />
                                <EditableText
                                  as="td"
                                  type="email"
                                  value={student.email}
                                  disabled={!canManageRoster || isArchived}
                                  ariaLabel={`Email for ${student.first_name} ${student.last_name}`}
                                  onSave={(value) => handleFieldSave(student, 'email', value)}
                                />
                              </>
                            )}
                            <td>{student.anonymous_id || '—'}</td>
                            <td className={styles.enrolledCell}>{formatEnrolledDate(student.enrolled_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}

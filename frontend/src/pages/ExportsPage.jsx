import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchExamById, fetchExams } from '../api/client'
import { fetchCourseOfferingsBulk, fetchCourses } from '../api/courses'
import Breadcrumbs from '../components/common/Breadcrumbs'
import ExamSelectDropdown from '../components/exams/ExamSelectDropdown'
import ExportVariantList from '../components/exams/ExportVariantList'
import FormatToggle from '../components/exams/FormatToggle'
import useExamExport from '../hooks/useExamExport'
import toolStyles from './ExamToolPage.module.css'
import styles from './ExportsPage.module.css'

const STATUS_FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Finalized', value: 'finalized' },
  { label: 'Draft', value: 'draft' },
  { label: 'Exported', value: 'published' },
  { label: 'Archived', value: 'archived' },
]

export default function ExportsPage() {
  const [searchParams] = useSearchParams()
  const preselectedExamId = searchParams.get('examId') || ''
  const [exams, setExams] = useState([])
  const [selectedExamId, setSelectedExamId] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [courseFilter, setCourseFilter] = useState('all')
  const [termFilter, setTermFilter] = useState('all')
  const [sortOrder, setSortOrder] = useState('newest')
  const [examsLoading, setExamsLoading] = useState(true)
  const [offeringIndex, setOfferingIndex] = useState({})
  const [error, setError] = useState('')

  const [selectedExam, setSelectedExam] = useState(null)
  const [selectedExamLoading, setSelectedExamLoading] = useState(false)
  // Shared by both bulk buttons at the bottom -- "Export Selected"/"Export
  // All" download whichever format this is set to, instead of each format
  // getting its own pair of buttons.
  const [bulkFormat, setBulkFormat] = useState('pdf')

  const {
    variants,
    variantsLoading,
    selectedVariantIds,
    toggleVariantSelected,
    selectAllVariants,
    selectVariantRange,
    clearVariantSelection,
    downloadingVariant,
    downloadingSelected,
    downloadingAll,
    downloadingOriginal,
    handleDownloadVariant,
    handleDownloadSelected,
    handleDownloadAllVariants,
    handleDownloadOriginal,
    error: variantsError,
    lastDownloadedFormat,
  } = useExamExport(selectedExamId)

  useEffect(() => {
    fetchExams()
      .then(res => {
        setExams(res.data)
        if (preselectedExamId && res.data.some(exam => String(exam.exam_id) === preselectedExamId)) {
          setSelectedExamId(preselectedExamId)
        }
      })
      .catch(() => setError('Failed to load exams.'))
      .finally(() => setExamsLoading(false))
    // Only re-run if the deep-linked exam id itself changes.
  }, [preselectedExamId])

  useEffect(() => {
    fetchCourses()
      .then(async (coursesRes) => {
        const courses = coursesRes.data
        if (courses.length === 0) {
          setOfferingIndex({})
          return
        }
        const coursesById = new Map(courses.map((course) => [course.course_id, course]))
        const offeringsRes = await fetchCourseOfferingsBulk(courses.map((course) => course.course_id))
        const index = {}
        offeringsRes.data.forEach((offering) => {
          const course = coursesById.get(offering.course_id)
          if (course) {
            index[offering.offering_id] = { course, offering }
          }
        })
        setOfferingIndex(index)
      })
      .catch(() => {
        // Course/term filters just stay empty if this fails — exam selection itself doesn't depend on it.
      })
  }, [])

  // The exam list endpoint doesn't carry offering_section/term/year (needed
  // for the front page letterhead) or instructions -- fetch the full detail
  // once an exam is actually picked, same as the old per-variant Preview
  // modal did before opening.
  useEffect(() => {
    if (!selectedExamId) {
      setSelectedExam(null)
      return undefined
    }
    let cancelled = false
    setSelectedExamLoading(true)
    fetchExamById(selectedExamId)
      .then(res => { if (!cancelled) setSelectedExam(res.data) })
      .catch(() => { if (!cancelled) setSelectedExam(null) })
      .finally(() => { if (!cancelled) setSelectedExamLoading(false) })
    return () => { cancelled = true }
  }, [selectedExamId])

  function examCourse (exam) {
    return offeringIndex[exam.offering_id]?.course ?? null
  }

  function examOffering (exam) {
    return offeringIndex[exam.offering_id]?.offering ?? null
  }

  const courseOptions = useMemo(() => {
    const seen = new Map()
    exams.forEach((exam) => {
      const course = examCourse(exam)
      if (course && !seen.has(course.course_id)) seen.set(course.course_id, course)
    })
    return [...seen.values()].sort((a, b) => a.course_name.localeCompare(b.course_name))
  }, [exams, offeringIndex])

  const termOptions = useMemo(() => {
    const seen = new Map()
    exams.forEach((exam) => {
      const offering = examOffering(exam)
      const course = examCourse(exam)
      if (!offering || !course) return
      if (courseFilter !== 'all' && String(course.course_id) !== courseFilter) return
      if (!seen.has(offering.offering_id)) seen.set(offering.offering_id, offering)
    })
    return [...seen.values()].sort((a, b) => b.year - a.year)
  }, [exams, offeringIndex, courseFilter])

  function handleExamChange (nextExamId) {
    setSelectedExamId(nextExamId)
  }

  // Archived exams only show up once "Archived" is explicitly selected, not
  // lumped into "All" -- same convention as Manage Exams (ExamListView), so
  // an archived exam doesn't clutter the default course/exam picker here.
  function matchesStatusFilter (exam, status) {
    return exam.status === 'archived'
      ? status === 'archived'
      : status === 'all' || exam.status === status
  }

  function visibleExamsFor ({ status = statusFilter, course = courseFilter, term = termFilter }) {
    return exams.filter((exam) => {
      if (!matchesStatusFilter(exam, status)) return false
      if (course !== 'all' && String(examCourse(exam)?.course_id) !== course) return false
      if (term !== 'all' && String(exam.offering_id) !== term) return false
      return true
    })
  }

  const filteredExams = useMemo(() => {
    const result = visibleExamsFor({})

    return [...result].sort((a, b) => {
      const aTime = a.created_at ? new Date(a.created_at).getTime() : 0
      const bTime = b.created_at ? new Date(b.created_at).getTime() : 0
      return sortOrder === 'newest' ? bTime - aTime : aTime - bTime
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams, statusFilter, courseFilter, termFilter, sortOrder, offeringIndex])

  const groupedExams = useMemo(() => {
    const groups = new Map()
    filteredExams.forEach((exam) => {
      const course = examCourse(exam)
      const key = course ? course.course_id : 'other'
      const label = course ? `${course.course_name} (${course.course_code})` : 'Other'
      if (!groups.has(key)) groups.set(key, { key, label, exams: [] })
      groups.get(key).exams.push(exam)
    })
    return [...groups.values()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredExams, offeringIndex])

  function resetSelectionIfHidden (nextFilteredExams) {
    if (!nextFilteredExams.some(e => String(e.exam_id) === selectedExamId)) {
      setSelectedExamId('')
    }
  }

  function handleFilterChange (value) {
    setStatusFilter(value)
    resetSelectionIfHidden(visibleExamsFor({ status: value }))
  }

  function handleCourseFilterChange (value) {
    setCourseFilter(value)
    setTermFilter('all')
    resetSelectionIfHidden(visibleExamsFor({ course: value, term: 'all' }))
  }

  function handleTermFilterChange (value) {
    setTermFilter(value)
    resetSelectionIfHidden(visibleExamsFor({ term: value }))
  }

  function handleToggleSelectAll () {
    if (selectedVariantIds.size === variants.length) clearVariantSelection()
    else selectAllVariants()
  }

  const anyExportBusy = Boolean(downloadingVariant) || Boolean(downloadingSelected) ||
    Boolean(downloadingAll) || Boolean(downloadingOriginal)

  return (
    <div className={toolStyles.page}>
      {selectedExamId && (
        <Breadcrumbs
          items={[
            { label: 'Back to Exam Details', to: `/exams/${selectedExamId}` },
            { label: 'Export' },
          ]}
        />
      )}

      <header className={toolStyles.header}>
        <h1 className={toolStyles.title}>Export Exam</h1>
      </header>

      {error && <div className={toolStyles.alertError}>{error}</div>}

      <section className={toolStyles.card}>
        <div className={styles.topFilterRow} data-preserve-dropdown>
          <div className={styles.filterCluster}>
            <label className={toolStyles.inlineFilter}>
              <span>Course</span>
              <select
                className={toolStyles.smallSelect}
                value={courseFilter}
                onChange={(e) => handleCourseFilterChange(e.target.value)}
              >
                <option value="all">All courses</option>
                {courseOptions.map((course) => (
                  <option key={course.course_id} value={course.course_id}>
                    {course.course_name}
                  </option>
                ))}
              </select>
            </label>

            <label className={toolStyles.inlineFilter}>
              <span>Term</span>
              <select
                className={toolStyles.smallSelect}
                value={termFilter}
                onChange={(e) => handleTermFilterChange(e.target.value)}
                disabled={termOptions.length === 0}
              >
                <option value="all">All terms</option>
                {termOptions.map((offering) => (
                  <option key={offering.offering_id} value={offering.offering_id}>
                    {offering.term} {offering.year}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className={toolStyles.sortToggle}
              onClick={() => setSortOrder((order) => (order === 'newest' ? 'oldest' : 'newest'))}
              aria-label={`Currently sorted by ${sortOrder === 'newest' ? 'newest' : 'oldest'} created first. Click to reverse.`}
            >
              {sortOrder === 'newest' ? '↓ Newest created' : '↑ Oldest created'}
            </button>
          </div>

          <div className={styles.statusPillRow}>
            {STATUS_FILTERS.map(f => (
              <button
                key={f.value}
                type="button"
                className={`${styles.bigFilterPill} ${statusFilter === f.value ? styles.bigFilterPillActive : ''}`}
                onClick={() => handleFilterChange(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <hr className={styles.sectionDivider} />

        <div className={styles.examDropdownRow}>
          <div className={styles.examDropdownHalf}>
            <ExamSelectDropdown
              groupedExams={groupedExams}
              value={selectedExamId}
              onChange={handleExamChange}
              loading={examsLoading}
            />
          </div>
        </div>
      </section>

      <section className={toolStyles.card}>
        {!selectedExamId ? (
          <p className={styles.emptyExamHint}>Select an exam above to see its variants.</p>
        ) : (
          <>
            {lastDownloadedFormat && !variantsError && (
              <div className={toolStyles.alertSuccess}>{lastDownloadedFormat.toUpperCase()} downloaded.</div>
            )}

            <ExportVariantList
              examId={selectedExamId}
              exam={selectedExam}
              variants={variants}
              variantsLoading={variantsLoading || selectedExamLoading}
              variantsError={variantsError}
              selectedVariantIds={selectedVariantIds}
              onToggleSelect={toggleVariantSelected}
              onToggleSelectAll={handleToggleSelectAll}
              onSelectRange={selectVariantRange}
              downloadingVariant={downloadingVariant}
              onDownloadVariant={handleDownloadVariant}
              downloadingOriginal={downloadingOriginal}
              onDownloadOriginal={handleDownloadOriginal}
              disabled={anyExportBusy}
            />

            {variants.length > 0 && (
              <div className={styles.bottomExportBar}>
                <FormatToggle value={bulkFormat} onChange={setBulkFormat} label="Bulk export format" disabled={anyExportBusy} />
                <button
                  type="button"
                  className={`${styles.bottomExportButton} ${bulkFormat === 'pdf' ? styles.bottomExportPdf : styles.bottomExportDocx}`}
                  disabled={selectedVariantIds.size === 0 || anyExportBusy}
                  onClick={() => handleDownloadSelected(bulkFormat)}
                >
                  {downloadingSelected === bulkFormat ? 'Exporting selected…' : `Export Selected (${bulkFormat.toUpperCase()})`}
                </button>
                <button
                  type="button"
                  className={`${styles.bottomExportButton} ${bulkFormat === 'pdf' ? styles.bottomExportPdf : styles.bottomExportDocx}`}
                  disabled={anyExportBusy}
                  onClick={() => handleDownloadAllVariants(bulkFormat)}
                >
                  {downloadingAll === bulkFormat ? 'Exporting all…' : `Export All (${bulkFormat.toUpperCase()})`}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}

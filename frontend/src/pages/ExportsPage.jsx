import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchExams } from '../api/client'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import Breadcrumbs from '../components/common/Breadcrumbs'
import ExamExportPanel from '../components/exams/ExamExportPanel'
import ExamOriginalExportPanel from '../components/exams/ExamOriginalExportPanel'
import styles from './ExportsPage.module.css'

const STATUS_FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Finalized', value: 'finalized' },
  { label: 'Draft', value: 'draft' },
  { label: 'Exported', value: 'published' },
  { label: 'Archived', value: 'archived' },
]

const STATUS_NOTES = {
  draft: 'This exam is still a draft — questions, marks, or variants may still change before it’s finalized. What you download now may not match the final version.',
  published: 'This exam has already been exported — you’re downloading the same finalized version that was previously distributed.',
  archived: 'This exam is archived — you’re exporting a historical copy, not an active exam.',
}

export default function ExportsPage() {
  const [searchParams] = useSearchParams()
  const preselectedExamId = searchParams.get('examId') || ''
  // Set only by the "Export Exam" header button on a finalized/completed/
  // analytics-available exam's own page -- constrains step 2 to a plain
  // original-exam download instead of the full variant picker. "Export
  // Variants" (from that same exam's Exam Variants section) links here
  // without this param, so it keeps the full variant-picking flow.
  const originalOnly = searchParams.get('scope') === 'original'
  const [exams, setExams] = useState([])
  const [selectedExamId, setSelectedExamId] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [courseFilter, setCourseFilter] = useState('all')
  const [termFilter, setTermFilter] = useState('all')
  const [sortOrder, setSortOrder] = useState('newest')
  const [examsLoading, setExamsLoading] = useState(true)
  const [offeringIndex, setOfferingIndex] = useState({})
  const [error, setError] = useState('')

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedExamId])

  useEffect(() => {
    fetchCourses()
      .then(async (coursesRes) => {
        const courses = coursesRes.data
        const offeringLists = await Promise.all(
          courses.map((course) =>
            fetchCourseOfferings(course.course_id)
              .then((res) => res.data.map((offering) => ({ course, offering })))
              .catch(() => [])
          )
        )
        const index = {}
        offeringLists.flat().forEach(({ course, offering }) => {
          index[offering.offering_id] = { course, offering }
        })
        setOfferingIndex(index)
      })
      .catch(() => {
        // Course/term filters just stay empty if this fails — exam selection itself doesn't depend on it.
      })
  }, [])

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

  function handleExamChange(e) {
    setSelectedExamId(e.target.value)
  }

  const filteredExams = useMemo(() => {
    let result = exams

    if (statusFilter !== 'all') {
      result = result.filter(e => e.status === statusFilter)
    }
    if (courseFilter !== 'all') {
      result = result.filter(e => String(examCourse(e)?.course_id) === courseFilter)
    }
    if (termFilter !== 'all') {
      result = result.filter(e => String(e.offering_id) === termFilter)
    }

    result = [...result].sort((a, b) => {
      const aTime = a.created_at ? new Date(a.created_at).getTime() : 0
      const bTime = b.created_at ? new Date(b.created_at).getTime() : 0
      return sortOrder === 'newest' ? bTime - aTime : aTime - bTime
    })

    return result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams, statusFilter, courseFilter, termFilter, sortOrder, offeringIndex])

  const groupedExams = useMemo(() => {
    const groups = new Map()
    filteredExams.forEach((exam) => {
      const course = examCourse(exam)
      const key = course ? course.course_id : 'other'
      const label = course ? `${course.course_name} (${course.course_code})` : 'Other'
      if (!groups.has(key)) groups.set(key, { label, exams: [] })
      groups.get(key).exams.push(exam)
    })
    return [...groups.values()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredExams, offeringIndex])

  function resetSelectionIfHidden(nextFilteredExams) {
    if (!nextFilteredExams.some(e => String(e.exam_id) === selectedExamId)) {
      setSelectedExamId('')
    }
  }

  function handleFilterChange(value) {
    setStatusFilter(value)
    const nextFiltered = value === 'all' ? exams : exams.filter(e => e.status === value)
    resetSelectionIfHidden(nextFiltered)
  }

  function handleCourseFilterChange(value) {
    setCourseFilter(value)
    setTermFilter('all')
    resetSelectionIfHidden(
      value === 'all' ? exams : exams.filter(e => String(examCourse(e)?.course_id) === value)
    )
  }

  function handleTermFilterChange(value) {
    setTermFilter(value)
    resetSelectionIfHidden(
      value === 'all' ? exams : exams.filter(e => String(e.offering_id) === value)
    )
  }

  const selectedExam = exams.find(exam => String(exam.exam_id) === selectedExamId)

  return (
    <div className={styles.page}>
      {selectedExamId && (
        <Breadcrumbs
          items={[
            { label: 'Back to Exam Details', to: `/exams/${selectedExamId}` },
            { label: 'Export' },
          ]}
        />
      )}

      <header className={styles.header}>
        <h1 className={styles.title}>Export Exam</h1>
        <p className={styles.description}>
          Download a ready-to-print instructor copy of a generated exam variant, with the answer key
          included at the end of the file.
        </p>
      </header>

      {error && <div className={styles.alertError}>{error}</div>}

      <div className={styles.layout}>
        <ol className={styles.steps}>
          <li className={styles.step}>
            <div className={styles.stepNum}>1</div>
            <div className={styles.stepBody}>
              <h2 className={styles.stepTitle}>Choose an exam</h2>
              <p className={styles.stepHint}>
                Filter by status first — it changes what you're exporting. <strong>Finalized</strong> exams
                are locked, so their export is the final version students will see. <strong>Draft</strong> exams
                can still change, so treat any export as a preview only. <strong>Archived</strong> exams are
                read-only historical copies.
              </p>

              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="exam-select">
                  Exam
                </label>
                <div className={styles.filterRow}>
                  {STATUS_FILTERS.map(f => (
                    <button
                      key={f.value}
                      type="button"
                      className={`${styles.filterPill} ${statusFilter === f.value ? styles.filterPillActive : ''}`}
                      onClick={() => handleFilterChange(f.value)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className={styles.moreFiltersRow}>
                  <label className={styles.inlineFilter}>
                    <span>Course</span>
                    <select
                      className={styles.smallSelect}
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

                  <label className={styles.inlineFilter}>
                    <span>Term</span>
                    <select
                      className={styles.smallSelect}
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
                    className={styles.sortToggle}
                    onClick={() => setSortOrder((order) => (order === 'newest' ? 'oldest' : 'newest'))}
                    aria-label={`Currently sorted by ${sortOrder === 'newest' ? 'newest' : 'oldest'} created first. Click to reverse.`}
                  >
                    {sortOrder === 'newest' ? '↓ Newest created' : '↑ Oldest created'}
                  </button>
                </div>

                {examsLoading ? (
                  <p className={styles.muted}>Loading exams…</p>
                ) : (
                  <select
                    id="exam-select"
                    className={styles.select}
                    value={selectedExamId}
                    onChange={handleExamChange}
                  >
                    <option value="">— Select an exam —</option>
                    {groupedExams.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.exams.map(exam => (
                          <option key={exam.exam_id} value={exam.exam_id}>
                            {exam.exam_title}{' '}
                            {exam.status !== 'finalized' ? `(${exam.status})` : ''}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                )}
              </div>

              {selectedExam && STATUS_NOTES[selectedExam.status] && (
                <p className={styles.statusNote}>
                  {STATUS_NOTES[selectedExam.status]}
                </p>
              )}
            </div>
          </li>

          <li className={styles.step}>
            <div className={styles.stepNum}>2</div>
            <div className={styles.stepBody}>
              {originalOnly ? (
                <>
                  <h2 className={styles.stepTitle}>Download the original exam</h2>
                  <p className={styles.stepHint}>
                    Downloads the original exam as it was built, before any variant shuffling, as an
                    instructor copy with the answer key included.
                  </p>
                  <ExamOriginalExportPanel examId={selectedExamId} />
                </>
              ) : (
                <>
                  <h2 className={styles.stepTitle}>Choose a variant &amp; download</h2>
                  <p className={styles.stepHint}>
                    Each variant is a separately shuffled version of this exam's questions and answer choices,
                    generated so students sitting side-by-side don't have matching papers. Pick the variant
                    whose instructor answer key you need, then download it as PDF or DOCX.
                  </p>
                  <ExamExportPanel examId={selectedExamId} />
                </>
              )}
            </div>
          </li>
        </ol>

        <aside className={styles.sidebar}>
          <h3 className={styles.sidebarTitle}>How exporting works</h3>
          <dl className={styles.sidebarList}>
            <div className={styles.sidebarItem}>
              <dt>Status</dt>
              <dd>
                Controls whether what you export is final. Only finalized exams are guaranteed not to
                change after you download them.
              </dd>
            </div>
            <div className={styles.sidebarItem}>
              <dt>Variant</dt>
              <dd>
                A unique shuffled copy of the exam. Each variant needs its own export if you want that
                specific version's answer key.
              </dd>
            </div>
            <div className={styles.sidebarItem}>
              <dt>PDF vs. DOCX</dt>
              <dd>
                Both include the instructor answer key at the end. Use DOCX if you need to edit the exam
                text after downloading, PDF if you just need to print it.
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  )
}

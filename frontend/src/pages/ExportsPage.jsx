import React, { useEffect, useState } from 'react'
import { fetchExams } from '../api/client'
import ExamExportPanel from '../components/exams/ExamExportPanel'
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
  const [exams, setExams] = useState([])
  const [selectedExamId, setSelectedExamId] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [examsLoading, setExamsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchExams()
      .then(res => setExams(res.data))
      .catch(() => setError('Failed to load exams.'))
      .finally(() => setExamsLoading(false))
  }, [])

  function handleExamChange(e) {
    setSelectedExamId(e.target.value)
  }

  const filteredExams = statusFilter === 'all'
    ? exams
    : exams.filter(e => e.status === statusFilter)

  function handleFilterChange(value) {
    setStatusFilter(value)
    const nextFiltered = value === 'all' ? exams : exams.filter(e => e.status === value)
    if (!nextFiltered.some(e => String(e.exam_id) === selectedExamId)) {
      setSelectedExamId('')
    }
  }

  const selectedExam = exams.find(exam => String(exam.exam_id) === selectedExamId)

  return (
    <div className={styles.page}>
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
                    {filteredExams.map(exam => (
                      <option key={exam.exam_id} value={exam.exam_id}>
                        {exam.exam_title}{' '}
                        {exam.status !== 'finalized' ? `(${exam.status})` : ''}
                      </option>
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
              <h2 className={styles.stepTitle}>Choose a variant &amp; download</h2>
              <p className={styles.stepHint}>
                Each variant is a separately shuffled version of this exam's questions and answer choices,
                generated so students sitting side-by-side don't have matching papers. Pick the variant
                whose instructor answer key you need, then download it as PDF or DOCX.
              </p>

              <ExamExportPanel examId={selectedExamId} />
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

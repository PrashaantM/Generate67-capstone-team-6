import React, { useEffect, useState } from 'react'
import { fetchExams } from '../api/client'
import ExamExportPanel from '../components/exams/ExamExportPanel'
import styles from './ExportsPage.module.css'

const STATUS_FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Finalized', value: 'finalized' },
  { label: 'Draft', value: 'draft' },
  { label: 'Archived', value: 'archived' },
]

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

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>UR2.11</p>
          <h1 className={styles.title}>Export Exam</h1>
          <p className={styles.description}>
            Download an instructor copy of any generated exam variant. Exports include an answer key appendix.
          </p>
        </div>
      </header>

      {error && <div className={styles.alertError}>{error}</div>}

      <div className={styles.card}>
        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="exam-select">
            Exam
          </label>
          <div className={styles.filterRow}>
            {STATUS_FILTERS.map(f => (
              <button
                key={f.value}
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

        <ExamExportPanel examId={selectedExamId} />
      </div>
    </div>
  )
}

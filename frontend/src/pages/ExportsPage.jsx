import React, { useEffect, useState } from 'react'
import { downloadExport, fetchExams, fetchVariants } from '../api/client'
import styles from './ExportsPage.module.css'

const STATUS_FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Finalized', value: 'finalized' },
  { label: 'Draft', value: 'draft' },
  { label: 'Archived', value: 'archived' },
]

export default function ExportsPage() {
  const [exams, setExams] = useState([])
  const [variants, setVariants] = useState([])
  const [selectedExamId, setSelectedExamId] = useState('')
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [examsLoading, setExamsLoading] = useState(true)
  const [variantsLoading, setVariantsLoading] = useState(false)
  const [downloading, setDownloading] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchExams()
      .then(res => setExams(res.data))
      .catch(() => setError('Failed to load exams.'))
      .finally(() => setExamsLoading(false))
  }, [])

  function handleExamChange(e) {
    const examId = e.target.value
    setSelectedExamId(examId)
    setSelectedVariantId('')
    setVariants([])
    setError('')

    if (!examId) return

    setVariantsLoading(true)
    fetchVariants(examId)
      .then(res => {
        if (res.data.length === 0) {
          setError('This exam has no generated variants. Generate variants in the Exam Detail page first.')
        }
        setVariants(res.data)
      })
      .catch(() => setError('Failed to load variants for this exam.'))
      .finally(() => setVariantsLoading(false))
  }

  async function handleDownload(format) {
    if (!selectedExamId || !selectedVariantId) return
    setDownloading(format)
    setError('')
    try {
      await downloadExport(selectedExamId, selectedVariantId, format)
    } catch (err) {
      const detail = err.response?.data?.detail
      setError(typeof detail === 'string' ? detail : `Failed to download ${format.toUpperCase()}.`)
    } finally {
      setDownloading(null)
    }
  }

  const filteredExams = statusFilter === 'all'
    ? exams
    : exams.filter(e => e.status === statusFilter)

  function handleFilterChange(value) {
    setStatusFilter(value)
    const nextFiltered = value === 'all' ? exams : exams.filter(e => e.status === value)
    if (!nextFiltered.some(e => String(e.exam_id) === selectedExamId)) {
      setSelectedExamId('')
      setSelectedVariantId('')
      setVariants([])
      setError('')
    }
  }

  const selectedVariant = variants.find(v => String(v.variant_id) === String(selectedVariantId))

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

        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="variant-select">
            Variant
          </label>
          {variantsLoading ? (
            <p className={styles.muted}>Loading variants…</p>
          ) : (
            <select
              id="variant-select"
              className={styles.select}
              value={selectedVariantId}
              onChange={e => { setSelectedVariantId(e.target.value); setError('') }}
              disabled={!selectedExamId || variants.length === 0}
            >
              <option value="">— Select a variant —</option>
              {variants.map(v => (
                <option key={v.variant_id} value={v.variant_id}>
                  Variant {v.variant_label}
                </option>
              ))}
            </select>
          )}
        </div>

        {selectedVariant && (
          <div className={styles.variantMeta}>
            <span className={styles.badge}>
              Variant {selectedVariant.variant_label}
            </span>
            <span className={styles.muted}>
              Status: {selectedVariant.status}
            </span>
          </div>
        )}

        <div className={styles.actions}>
          <button
            className={styles.btnPdf}
            disabled={!selectedVariantId || downloading !== null}
            onClick={() => handleDownload('pdf')}
          >
            {downloading === 'pdf' ? 'Generating PDF…' : 'Download Instructor PDF with Answer Key'}
          </button>
          <button
            className={styles.btnDocx}
            disabled={!selectedVariantId || downloading !== null}
            onClick={() => handleDownload('docx')}
          >
            {downloading === 'docx' ? 'Generating DOCX…' : 'Download Instructor DOCX with Answer Key'}
          </button>
        </div>
      </div>
    </div>
  )
}

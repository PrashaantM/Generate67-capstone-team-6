import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { fetchExam } from '../api/exams'
import { getBackendErrorMessage } from '../api/client'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'
import ExamParametersPanel from '../components/exams/ExamParametersPanel'
import ExamExportPanel from '../components/exams/ExamExportPanel'
import StatusBadge from '../components/common/StatusBadge'
import Tabs from '../components/common/Tabs'
import { useSetPageMeta } from '../components/Layout'
import { updateSearchParam } from '../utils/searchParams'
import {
  EXAM_WORKFLOW_TAB_OPTIONS,
  resolveActiveExamWorkflowTab,
  resolveExamWorkflowTab,
} from './examWorkflowTabs'
import styles from './ExamDetailPage.module.css'

export default function ExamDetailPage() {
  const { examId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [exam, setExam] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const loadExam = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchExam(examId)
      setExam(data)
    } catch (err) {
      setLoadError(getBackendErrorMessage(err, 'Failed to load exam'))
      setExam(null)
    } finally {
      setLoading(false)
    }
  }, [examId])

  useEffect(() => {
    loadExam()
  }, [loadExam])


  useSetPageMeta({ title: 'Exam Details', hideSidebar: true })

  // Derive the tab from the URL (and exam status when `?tab=` is absent) so
  // React state cannot drift from searchParams the way a mirrored useState can.
  const activeTab = useMemo(
    () => resolveActiveExamWorkflowTab(searchParams.get('tab'), exam?.status),
    [searchParams, exam?.status],
  )

  function handleTabChange(nextTab) {
    const resolved = resolveExamWorkflowTab(nextTab)
    // Merge like CourseDetail's offering picker so sibling query params stay put.
    updateSearchParam(searchParams, setSearchParams, 'tab', resolved)
  }

  if (loading) {
    return <div className={styles.loading}>Loading exam…</div>
  }

  if (loadError) {
    return <div className={styles.alertError}>{loadError}</div>
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <button
          type="button"
          className={styles.backButton}
          onClick={() => navigate('/exams')}
        >
          <span aria-hidden="true">←</span>
          Back to Exams
        </button>

        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <NavLink to="/courses" className={styles.breadcrumbLink}>
            Courses
          </NavLink>
          <span className={styles.breadcrumbSeparator}>{'>'}</span>
          <NavLink
            to={`/courses/${exam.course_id}?offering=${exam.offering_id}`}
            className={styles.breadcrumbLink}
          >
            {exam.offering_term} {exam.offering_year} · Section {exam.offering_section}
          </NavLink>
          <span className={styles.breadcrumbSeparator}>{'>'}</span>
          <span className={styles.breadcrumbCurrent}>{exam.exam_title}</span>
        </nav>
        <div className={styles.headerMain}>
          <div className={styles.headerCopy}>
            <h1 className={styles.title}>{exam.exam_title}</h1>
            <p className={styles.subtitle}>Exam #{exam.exam_id}</p>
            <p className={styles.meta}>
              Status: <StatusBadge status={exam.status} />
              {exam.exam_date ? ` · Date: ${new Date(exam.exam_date).toLocaleDateString()}` : ''}
            </p>
          </div>

          {exam.status === 'finalized' && (
            <button
              type="button"
              className={styles.uploadResultsButton}
              onClick={() => {
                const offering = [
                  exam.course_name || exam.course_code,
                  exam.offering_section
                    ? `Section ${exam.offering_section}`
                    : null,
                  exam.offering_term && exam.offering_year
                    ? `${exam.offering_term} ${exam.offering_year}`
                    : exam.offering_term || exam.offering_year,
                ]
                  .filter(Boolean)
                  .join(' · ')

                navigate(`/exams/${examId}/results/upload`, {
                  state: {
                    examTitle: exam.exam_title,
                    offering,
                    uploadOrigin: 'exam-detail',
                  },
                })
              }}
            >
              Upload Results
            </button>
          )}
        </div>

        {exam.status === 'draft' && (
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.finalizeButton}
              onClick={() => navigate(`/exams/${examId}/build`)}
            >
              Review &amp; Finalize in Builder
            </button>
            <p className={styles.finalizeHint}>
              Finalize this exam before uploading results. Preview and lock its
              structure in the builder first.
            </p>
          </div>
        )}
      </header>

      <div className={styles.workflowTabs}>
        <Tabs
          value={activeTab}
          onChange={handleTabChange}
          options={EXAM_WORKFLOW_TAB_OPTIONS}
          ariaLabel="Exam workflow"
        />
        <p className={styles.workflowHint}>
          Move through parameters, variants, and export for this exam without leaving the page.
        </p>
      </div>

      {activeTab === 'parameters' && (
        <section className={styles.panel} role="tabpanel" aria-label="Parameters">
          <ExamParametersPanel examId={examId} examStatus={exam.status} />
        </section>
      )}

      {activeTab === 'variants' && (
        <section className={styles.panel} role="tabpanel" aria-label="Variants">
          <ExamVariantPanel examId={examId} examStatus={exam.status} />
        </section>
      )}

      {activeTab === 'export' && (
        <section className={styles.panel} role="tabpanel" aria-label="Export">
          <ExamExportPanel examId={examId} />
        </section>
      )}
    </div>
  )
}

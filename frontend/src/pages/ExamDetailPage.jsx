import React, { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import { fetchExam } from '../api/exams'
import { getBackendErrorMessage } from '../api/client'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'
import ExamParametersPanel from '../components/exams/ExamParametersPanel'
import StatusBadge from '../components/common/StatusBadge'
import { useSetPageMeta } from '../components/Layout'
import styles from './ExamDetailPage.module.css'

export default function ExamDetailPage() {
  const { examId } = useParams()
  const navigate = useNavigate()
  const [exam, setExam] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionsOpen, setActionsOpen] = useState(false)
  const actionsRef = useRef(null)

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

  useEffect(() => {
    if (!actionsOpen) return undefined

    const handlePointerDown = (event) => {
      if (!actionsRef.current?.contains(event.target)) {
        setActionsOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setActionsOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [actionsOpen])

  useSetPageMeta({ hideSidebar: true })

  if (loading) {
    return <div className={styles.loading}>Loading exam…</div>
  }

  if (loadError) {
    return <div className={styles.alertError}>{loadError}</div>
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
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
            <div className={styles.actionsMenu} ref={actionsRef}>
              <button
                type="button"
                className={styles.actionsTrigger}
                aria-haspopup="menu"
                aria-expanded={actionsOpen}
                onClick={() => setActionsOpen((open) => !open)}
              >
                Actions
                <span
                  className={`${styles.actionsChevron}${actionsOpen ? ` ${styles.actionsChevronOpen}` : ''}`}
                  aria-hidden="true"
                >
                  ▾
                </span>
              </button>

              {actionsOpen && (
                <div className={styles.actionsDropdown} role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.actionsItem}
                    onClick={() => {
                      setActionsOpen(false)
                      navigate(`/exams/${examId}/results/upload`, {
                        state: {
                          examTitle: exam.exam_title,
                          offering: exam.offering_context || null,
                          uploadOrigin: 'exam-detail',
                        },
                      })
                    }}
                  >
                    Upload Results
                  </button>
                </div>
              )}
            </div>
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

      <section className={styles.panel}>
        <ExamParametersPanel examId={examId} examStatus={exam.status} />
      </section>

      <section className={styles.panel}>
        <ExamVariantPanel examId={examId} examStatus={exam.status} />
      </section>
    </div>
  )
}

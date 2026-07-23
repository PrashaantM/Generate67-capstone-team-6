import React, { useEffect, useState } from 'react'
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { fetchCourse, fetchCourseOfferings } from '../api/courses'
import { getBackendErrorMessage } from '../api/client'
import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import { useSetPageMeta } from '../components/Layout'
import styles from './OfferingBankImport.module.css'

export default function OfferingBankImport () {
  const { offeringId } = useParams()
  const [searchParams] = useSearchParams()
  const courseId = searchParams.get('courseId')
  const navigate = useNavigate()

  const [selectedOffering, setSelectedOffering] = useState(null)
  const [isArchived, setIsArchived] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)

  useSetPageMeta({ hideSidebar: true })

  useEffect(() => {
    if (!courseId) {
      setLoading(false)
      return
    }
    setLoading(true)
    Promise.all([fetchCourse(courseId), fetchCourseOfferings(courseId)])
      .then(([courseResponse, offeringsResponse]) => {
        const offering = offeringsResponse.data.find(
          (item) => String(item.offering_id) === String(offeringId)
        )
        setSelectedOffering(offering ?? null)
        setIsArchived(
          courseResponse.data.status === 'archived' || offering?.status === 'archived'
        )
      })
      .catch((err) => setLoadError(getBackendErrorMessage(err, 'Failed to load offering details.')))
      .finally(() => setLoading(false))
  }, [courseId, offeringId])

  function handleImported (bank) {
    navigate(`/banks/${bank.bank_id}?offering=${offeringId}`)
  }

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <NavLink to="/courses" className={styles.breadcrumbLink}>Courses</NavLink>
        {courseId && (
          <>
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <NavLink to={`/courses/${courseId}?offering=${offeringId}`} className={styles.breadcrumbLink}>
              {selectedOffering
                ? `${selectedOffering.term} ${selectedOffering.year} · Section ${selectedOffering.section}`
                : `Offering #${offeringId}`}
            </NavLink>
          </>
        )}
        <span className={styles.breadcrumbSeparator}>{'>'}</span>
        <span className={styles.breadcrumbCurrent}>Import Question Bank</span>
      </nav>

      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Import Question Bank</h1>
          <p className={styles.subtitle}>
            Import creates a new question bank in this course, assigned to this offering.
          </p>
        </div>
        {isArchived && (
          <div className={styles.alertError} role="alert">
            Archived courses and offerings cannot be modified
          </div>
        )}
      </div>

      {loadError && <div className={styles.alertError} role="alert">{loadError}</div>}

      {!loading && !isArchived && courseId && (
        <QuestionBankImportPanel
          courseId={Number(courseId)}
          offeringId={Number(offeringId)}
          defaultCollapsed={false}
          onImported={handleImported}
        />
      )}
    </div>
  )
}

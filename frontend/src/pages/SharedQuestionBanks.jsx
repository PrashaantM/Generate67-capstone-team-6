import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchSharedWithMe, duplicateQuestionBank } from '../api/question_bank'
import { fetchCourses, fetchCourseOfferings } from '../api/courses'
import { getBackendErrorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import Modal from '../components/common/Modal'
import FormField from '../components/common/FormField'
import EmptyState from '../components/common/EmptyState'
import { PERMISSION_LABELS } from '../components/questions/QuestionBankShareModal'
import styles from './SharedQuestionBanks.module.css'

const CAN_COPY = new Set(['copy', 'edit', 'manage'])

// UR2.27 discovery surface: banks another instructor has shared with the
// current user, which otherwise wouldn't show up under any course they
// belong to. Copy reuses the same POST /banks/{bank_id}/duplicate flow as
// QuestionBanks.jsx's "Copy to Another Course" modal.
export default function SharedQuestionBanks() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [banks, setBanks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [copyBank, setCopyBank] = useState(null)
  const [copyCourses, setCopyCourses] = useState([])
  const [copyTargetCourseId, setCopyTargetCourseId] = useState('')
  const [copyOfferings, setCopyOfferings] = useState([])
  const [copyTargetOfferingId, setCopyTargetOfferingId] = useState('')
  const [copyName, setCopyName] = useState('')
  const [copying, setCopying] = useState(false)
  const [copyError, setCopyError] = useState('')

  const loadBanks = useCallback(() => {
    setLoading(true)
    fetchSharedWithMe()
      .then((res) => setBanks(res.data || []))
      .catch((err) => setError(getBackendErrorMessage(err, 'Failed to load shared question banks.')))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadBanks()
  }, [loadBanks])

  function openCopyModal(bank) {
    setCopyBank(bank)
    setCopyError('')
    setCopyName('')
    setCopyTargetCourseId('')
    setCopyTargetOfferingId('')
    setCopyOfferings([])
    fetchCourses()
      .then((res) => {
        const ownedCourses = res.data.filter(
          (course) =>
            user?.user_id != null &&
            Number(course.created_by_user_id) === Number(user.user_id) &&
            course.status !== 'archived'
        )
        setCopyCourses(ownedCourses)
      })
      .catch(() => setCopyCourses([]))
  }

  function closeCopyModal() {
    if (copying) return
    setCopyBank(null)
  }

  function handleCopyTargetCourseChange(targetCourseId) {
    setCopyTargetCourseId(targetCourseId)
    setCopyTargetOfferingId('')

    if (!targetCourseId) {
      setCopyOfferings([])
      return
    }

    fetchCourseOfferings(targetCourseId)
      .then((res) => setCopyOfferings(res.data.filter((offering) => offering.status !== 'archived')))
      .catch(() => setCopyOfferings([]))
  }

  async function handleCopySubmit(event) {
    event.preventDefault()
    if (!copyBank || !copyTargetCourseId || copying) return

    setCopying(true)
    setCopyError('')

    try {
      const response = await duplicateQuestionBank(copyBank.bank_id, {
        targetCourseId: Number(copyTargetCourseId),
        targetOfferingId: copyTargetOfferingId ? Number(copyTargetOfferingId) : null,
        newName: copyName,
      })
      setCopyBank(null)
      navigate(`/banks/${response.data.bank_id}`)
    } catch (requestError) {
      setCopyError(getBackendErrorMessage(requestError, 'Failed to copy question bank.'))
    } finally {
      setCopying(false)
    }
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>Shared With Me</h1>
      <p className={styles.hint}>
        Question banks other instructors have shared with you (UR2.27). Copy or edit
        access lets you reuse a bank in a course you manage.
      </p>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {loading ? (
        <p className={styles.loading}>Loading…</p>
      ) : banks.length === 0 ? (
        <EmptyState
          title="Nothing shared with you yet"
          description="When another instructor shares a question bank with you, it will show up here."
        />
      ) : (
        <div className={styles.list}>
          {banks.map((bank) => (
            <div key={bank.bank_id} className={styles.card}>
              <div className={styles.cardBody}>
                <div className={styles.cardTitleRow}>
                  <h3 className={styles.cardTitle}>{bank.bank_name}</h3>
                  <span className={styles.permissionBadge}>{PERMISSION_LABELS[bank.permission]}</span>
                </div>
                {bank.description && <p className={styles.description}>{bank.description}</p>}
                <p className={styles.meta}>{bank.question_count} question{bank.question_count === 1 ? '' : 's'}</p>
              </div>
              <div className={styles.cardFooter}>
                <button className={styles.secondary} onClick={() => navigate(`/banks/${bank.bank_id}`)}>
                  Open
                </button>
                {CAN_COPY.has(bank.permission) && (
                  <button className={styles.secondary} onClick={() => openCopyModal(bank)}>
                    Copy to My Course
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={copyBank != null} onClose={closeCopyModal} title="Copy Question Bank">
        <form onSubmit={handleCopySubmit}>
          <p className={styles.modalHint}>
            Copy <strong>{copyBank?.bank_name}</strong> into a new bank in a course you own.
          </p>

          {copyError && <p className={styles.error} role="alert">{copyError}</p>}

          <FormField label="Target course">
            <select
              value={copyTargetCourseId}
              onChange={(event) => handleCopyTargetCourseChange(event.target.value)}
              required
            >
              <option value="">Select a course…</option>
              {copyCourses.map((course) => (
                <option key={course.course_id} value={course.course_id}>
                  {course.course_name} ({course.course_code})
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Target offering (optional)">
            <select
              value={copyTargetOfferingId}
              onChange={(event) => setCopyTargetOfferingId(event.target.value)}
              disabled={!copyTargetCourseId || copyOfferings.length === 0}
            >
              <option value="">No offering</option>
              {copyOfferings.map((offering) => (
                <option key={offering.offering_id} value={offering.offering_id}>
                  {offering.section} — {offering.term} {offering.year}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label={`New bank name (optional — defaults to "Copy of ${copyBank?.bank_name ?? ''}")`}>
            <input
              type="text"
              value={copyName}
              onChange={(event) => setCopyName(event.target.value)}
              placeholder={`Copy of ${copyBank?.bank_name ?? ''}`}
            />
          </FormField>

          <div className={styles.modalActions}>
            <button type="button" className={styles.secondary} onClick={closeCopyModal} disabled={copying}>
              Cancel
            </button>
            <button type="submit" className={styles.primary} disabled={!copyTargetCourseId || copying}>
              {copying ? 'Copying...' : 'Copy'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

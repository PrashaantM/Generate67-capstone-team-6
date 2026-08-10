import React, { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import client, { getBackendErrorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import LegalNoticeContent from '../components/legal/LegalNoticeContent'
import SiteFooter from '../components/common/SiteFooter'
import {
  LEGAL_NOTICE_VERSION,
  hasAcceptedCurrentLegalNotice,
} from '../content/legalNotice'
import styles from './AcceptLegalNoticePage.module.css'

export default function AcceptLegalNoticePage() {
  const { token, role, user, updateUser, logout } = useAuth()
  const navigate = useNavigate()
  const [agreed, setAgreed] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!token) return <Navigate to="/login" replace />
  if (hasAcceptedCurrentLegalNotice(user)) {
    return <Navigate to={role === 'admin' ? '/dashboard' : '/'} replace />
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!agreed) {
      setError('You must agree to continue.')
      return
    }

    setError('')
    setSubmitting(true)
    try {
      const response = await client.post('/auth/legal-notice/accept', {
        version: LEGAL_NOTICE_VERSION,
      })
      updateUser({
        legal_notice_accepted: true,
        legal_notice_version: response.data.legal_notice_version || LEGAL_NOTICE_VERSION,
      })
      navigate(role === 'admin' ? '/dashboard' : '/', { replace: true })
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Could not record acceptance. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.bgCircles} />
      <main className={styles.panel}>
        <p className={styles.intro}>
          Quick one-time step: read the notice below and agree before you go in.
          You will not be asked again for this version.
        </p>
        <div className={styles.scrollBox}>
          <LegalNoticeContent />
        </div>
        <form onSubmit={handleSubmit} className={styles.form}>
          <label className={styles.agreeLabel}>
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              aria-label="I agree to the Legal and Privacy Notice"
            />
            <span>
              I have read and agree to the{' '}
              <Link to="/legal" target="_blank" rel="noreferrer">
                legal notice
              </Link>
              .
            </span>
          </label>
          {error && (
            <p role="alert" className={styles.error}>{error}</p>
          )}
          <div className={styles.actions}>
            <button type="submit" className={styles.submitBtn} disabled={submitting}>
              {submitting ? 'Saving…' : 'Continue'}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => {
                logout()
                navigate('/login', { replace: true })
              }}
            >
              Sign out
            </button>
          </div>
        </form>
      </main>
      <SiteFooter className={styles.footer} />
    </div>
  )
}

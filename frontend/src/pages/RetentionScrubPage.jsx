import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import client, { getBackendErrorMessage } from '../api/client'
import styles from './RetentionScrubPage.module.css'

function formatCount(value) {
  if (value == null) return '—'
  return Number(value).toLocaleString()
}

export default function RetentionScrubPage() {
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(null)

  const [studentNumber, setStudentNumber] = useState('')
  const [studentEmail, setStudentEmail] = useState('')
  const [offeringId, setOfferingId] = useState('')
  const [forceScrub, setForceScrub] = useState(false)

  async function loadOverview() {
    setLoading(true)
    setError(null)
    try {
      const res = await client.get('/admin/retention/overview')
      setOverview(res.data)
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Could not load retention overview.'))
      setOverview(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadOverview()
  }, [])

  async function runAction(key, request) {
    setBusy(key)
    setNotice(null)
    setError(null)
    try {
      const message = await request()
      setNotice(message)
      await loadOverview()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Retention action failed.'))
    } finally {
      setBusy(null)
    }
  }

  const inventory = overview?.inventory
  const policy = overview?.policy

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Data retention</h1>
          <p className={styles.description}>
            Clear student name and email when needed. Student numbers and anonymous
            IDs stay for scoring and reports.
          </p>
        </div>
        <div className={styles.headerLinks}>
          <Link className={styles.secondaryLink} to="/admin/privacy">
            Legal notice
          </Link>
          <Link className={styles.secondaryLink} to="/admin/audit-logs">
            Audit logs
          </Link>
        </div>
      </header>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}

      <section className={styles.panel}>
        <h2>Policy</h2>
        {loading && !overview ? (
          <p className={styles.muted}>Loading…</p>
        ) : (
          <>
            <p>{policy?.notes}</p>
            <p className={styles.muted}>
              Default window: {policy?.student_pii_retention_months ?? 12} months after
              offering end date.
            </p>
          </>
        )}
      </section>

      <section className={styles.panel} aria-label="Student PII inventory">
        <h2>Inventory</h2>
        <div className={styles.statGrid}>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Students</span>
            <span className={styles.statValue}>{formatCount(inventory?.students_total)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>With name</span>
            <span className={styles.statValue}>{formatCount(inventory?.students_with_name)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>With email</span>
            <span className={styles.statValue}>{formatCount(inventory?.students_with_email)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Offerings past window</span>
            <span className={styles.statValue}>
              {formatCount(inventory?.offerings_eligible_for_scrub)}
            </span>
          </div>
        </div>
      </section>

      <div className={styles.actionsGrid}>
        <section className={styles.panel}>
          <h2>Anonymize one student</h2>
          <p className={styles.hint}>
            Clears first name, last name, and email. Keeps student number and anonymous ID.
          </p>
          <label className={styles.field}>
            <span>Student number</span>
            <input
              value={studentNumber}
              onChange={(e) => setStudentNumber(e.target.value)}
              placeholder="12345678"
              aria-label="Student number"
            />
          </label>
          <label className={styles.field}>
            <span>Or email</span>
            <input
              type="email"
              value={studentEmail}
              onChange={(e) => setStudentEmail(e.target.value)}
              placeholder="student@example.com"
              aria-label="Student email"
            />
          </label>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={busy === 'student' || (!studentNumber.trim() && !studentEmail.trim())}
            onClick={() => {
              if (!window.confirm('Clear this student’s name and email from the database?')) return
              runAction('student', async () => {
                const res = await client.post('/admin/retention/anonymize-student', {
                  student_number: studentNumber.trim() || null,
                  email: studentEmail.trim() || null,
                })
                setStudentNumber('')
                setStudentEmail('')
                return `Cleared PII for student ${res.data.student_number}.`
              })
            }}
          >
            {busy === 'student' ? 'Working…' : 'Anonymize student'}
          </button>
        </section>

        <section className={styles.panel}>
          <h2>Scrub offering</h2>
          <p className={styles.hint}>
            Clears name/email for students on an offering past the retention window.
            Skips anyone still on a recent offering. Dry run first.
          </p>
          <label className={styles.field}>
            <span>Offering ID</span>
            <input
              value={offeringId}
              onChange={(e) => setOfferingId(e.target.value)}
              placeholder="42"
              aria-label="Offering ID"
            />
          </label>
          <label className={styles.checkRow}>
            <input
              type="checkbox"
              checked={forceScrub}
              onChange={(e) => setForceScrub(e.target.checked)}
              aria-label="Force scrub before retention window"
            />
            <span>Force scrub even if still inside the 12-month window</span>
          </label>
          <div className={styles.buttonRow}>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={busy === 'dry' || !offeringId.trim()}
              onClick={() => runAction('dry', async () => {
                const res = await client.post('/admin/retention/scrub-offering', {
                  offering_id: Number(offeringId),
                  dry_run: true,
                  force: forceScrub,
                })
                return res.data.message
              })}
            >
              {busy === 'dry' ? 'Working…' : 'Dry run'}
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy === 'scrub' || !offeringId.trim()}
              onClick={() => {
                if (!window.confirm('Permanently clear name/email for eligible students on this offering?')) {
                  return
                }
                runAction('scrub', async () => {
                  const res = await client.post('/admin/retention/scrub-offering', {
                    offering_id: Number(offeringId),
                    dry_run: false,
                    force: forceScrub,
                  })
                  return res.data.message
                })
              }}
            >
              {busy === 'scrub' ? 'Working…' : 'Scrub offering'}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import client, { getBackendErrorMessage } from '../api/client'
import { useNotify } from '../context/NotificationContext'
import styles from './AdminRetention.module.css'

const CANONICAL_ID_PATTERN = /^STU-[0-9A-F]{24}$/

function Stat({ label, value }) {
  return (
    <div className={styles.statCard}>
      <span className={styles.statLabel}>{label}</span>
      <strong className={styles.statValue}>{value ?? '—'}</strong>
    </div>
  )
}

function StatusBadge({ eligible, alreadyScrubbed = false }) {
  const label = alreadyScrubbed ? 'Already scrubbed' : eligible ? 'Eligible' : 'Not eligible'
  const className = alreadyScrubbed
    ? styles.badgeNeutral
    : eligible
      ? styles.badgeSuccess
      : styles.badgeWarning
  return <span className={`${styles.badge} ${className}`}>{label}</span>
}

function StudentPreview({ preview, onExecute, executing }) {
  const [confirmation, setConfirmation] = useState('')
  const canExecute = preview.eligible && !preview.already_scrubbed
  const confirmationMatches = confirmation.trim().toUpperCase() === preview.anonymous_id

  useEffect(() => { setConfirmation('') }, [preview.anonymous_id])

  return (
    <section className={styles.previewCard} aria-label="Student retention preview">
      <div className={styles.previewHeader}>
        <div>
          <p className={styles.eyebrow}>Student preview</p>
          <h3 className={styles.previewTitle}>{preview.anonymous_id}</h3>
        </div>
        <StatusBadge eligible={preview.eligible} alreadyScrubbed={preview.already_scrubbed} />
      </div>
      <p className={styles.reason}>{preview.reason}</p>

      <div className={styles.detailGrid}>
        <div>
          <h4>Fields removed</h4>
          {preview.fields_to_remove?.length ? (
            <ul>{preview.fields_to_remove.map((field) => <li key={field}>{field}</li>)}</ul>
          ) : <p className={styles.muted}>No remaining direct PII fields.</p>}
        </div>
        <div>
          <h4>History retained</h4>
          <ul>{(preview.retained_data ?? []).map((field) => <li key={field}>{field}</li>)}</ul>
        </div>
      </div>

      <h4>Linked offering eligibility</h4>
      {preview.offerings?.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr><th>Offering</th><th>End date</th><th>Eligible on</th><th>Status</th><th>Reason</th></tr>
            </thead>
            <tbody>
              {preview.offerings.map((offering) => (
                <tr key={offering.offering_id}>
                  <td>
                    <strong>{offering.course_code}</strong>
                    <div className={styles.contextLine}>
                      {offering.term} {offering.year} · Section {offering.section} · ID {offering.offering_id}
                    </div>
                  </td>
                  <td>{offering.end_date || 'Unknown'}</td>
                  <td>{offering.eligible_on || 'Unknown'}</td>
                  <td><StatusBadge eligible={offering.eligible} /></td>
                  <td>{offering.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className={styles.muted}>No linked offering history.</p>}

      {canExecute ? (
        <div className={styles.dangerZone}>
          <div>
            <strong>Permanent PII scrub</strong>
            <p>The listed direct identity fields are removed while canonical identity and academic history are retained.</p>
          </div>
          <div className={styles.confirmControl}>
            <label htmlFor="student-retention-confirm">
              Type <span className={styles.monospace}>{preview.anonymous_id}</span> to confirm
            </label>
            <input
              id="student-retention-confirm"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
            />
            <button
              type="button"
              className={styles.dangerButton}
              onClick={() => onExecute(confirmation.trim().toUpperCase())}
              disabled={executing || !confirmationMatches}
            >
              {executing ? 'Scrubbing…' : 'Scrub student PII'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function OfferingPreview({ preview, onExecute, executing }) {
  const [confirmation, setConfirmation] = useState('')
  const canExecute = preview.eligible && preview.students_eligible > 0
  const expectedConfirmation = String(preview.offering_id)
  const confirmationMatches = confirmation.trim() === expectedConfirmation

  useEffect(() => { setConfirmation('') }, [preview.offering_id])

  return (
    <section className={styles.previewCard} aria-label="Offering retention preview">
      <div className={styles.previewHeader}>
        <div>
          <p className={styles.eyebrow}>Offering preview</p>
          <h3 className={styles.previewTitle}>{preview.course_code}</h3>
          <p className={styles.contextLine}>
            {preview.term} {preview.year} · Section {preview.section} · Offering ID {preview.offering_id}
          </p>
        </div>
        <StatusBadge eligible={preview.eligible} />
      </div>
      <p className={styles.reason}>{preview.reason}</p>

      <div className={styles.miniStats}>
        <Stat label="Students" value={preview.students_total} />
        <Stat label="Eligible now" value={preview.students_eligible} />
        <Stat label="Already scrubbed" value={preview.students_already_scrubbed} />
        <Stat label="Skipped" value={preview.students_skipped} />
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr><th>Anonymous ID</th><th>Status</th><th>Fields to remove</th><th>Reason</th></tr>
          </thead>
          <tbody>
            {(preview.students ?? []).map((student) => (
              <tr key={student.anonymous_id}>
                <td className={styles.monospace}>{student.anonymous_id}</td>
                <td><StatusBadge eligible={student.eligible} alreadyScrubbed={student.already_scrubbed} /></td>
                <td>{student.fields_to_remove?.join(', ') || 'None'}</td>
                <td>{student.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {canExecute ? (
        <div className={styles.dangerZone}>
          <div>
            <strong>Batch PII scrub</strong>
            <p>Eligible students are scrubbed atomically; students still inside another retention window are skipped.</p>
          </div>
          <div className={styles.confirmControl}>
            <label htmlFor="offering-retention-confirm">
              Type offering ID <span className={styles.monospace}>{expectedConfirmation}</span> to confirm
            </label>
            <input
              id="offering-retention-confirm"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              inputMode="numeric"
              autoComplete="off"
            />
            <button
              type="button"
              className={styles.dangerButton}
              onClick={() => onExecute(confirmation.trim())}
              disabled={executing || !confirmationMatches}
            >
              {executing ? 'Scrubbing…' : 'Scrub eligible students'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

export default function AdminRetention() {
  const notify = useNotify()
  const [overview, setOverview] = useState(null)
  const [overviewError, setOverviewError] = useState('')
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [studentId, setStudentId] = useState('')
  const [studentPreview, setStudentPreview] = useState(null)
  const [studentLoading, setStudentLoading] = useState(false)
  const [studentExecuting, setStudentExecuting] = useState(false)
  const [offeringId, setOfferingId] = useState('')
  const [offeringPreview, setOfferingPreview] = useState(null)
  const [offeringLoading, setOfferingLoading] = useState(false)
  const [offeringExecuting, setOfferingExecuting] = useState(false)

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true)
    setOverviewError('')
    try {
      const response = await client.get('/admin/retention/overview')
      setOverview(response.data)
    } catch (error) {
      const message = getBackendErrorMessage(error, 'Could not load privacy retention overview.')
      setOverviewError(message)
      notify.error(message)
    } finally {
      setOverviewLoading(false)
    }
  }, [notify])

  useEffect(() => { loadOverview() }, [loadOverview])

  const normalizedStudentId = useMemo(() => studentId.trim().toUpperCase(), [studentId])

  async function previewStudent(event) {
    event.preventDefault()
    setStudentPreview(null)
    if (!CANONICAL_ID_PATTERN.test(normalizedStudentId)) {
      notify.error('Enter a canonical anonymous ID in the form STU- plus 24 hexadecimal characters.')
      return
    }
    setStudentLoading(true)
    try {
      const response = await client.post('/admin/retention/student/preview', { anonymous_id: normalizedStudentId })
      setStudentPreview(response.data)
    } catch (error) {
      notify.error(getBackendErrorMessage(error, 'Could not preview student retention.'))
    } finally {
      setStudentLoading(false)
    }
  }

  async function executeStudent(confirmation) {
    if (!studentPreview?.eligible || studentPreview?.already_scrubbed) return
    if (confirmation !== studentPreview.anonymous_id) {
      notify.error('Type the canonical anonymous ID exactly before scrubbing student PII.')
      return
    }
    setStudentExecuting(true)
    try {
      const response = await client.post('/admin/retention/student/execute', {
        anonymous_id: studentPreview.anonymous_id,
        confirm: true,
      })
      notify.success(response.data?.message || 'Student PII scrub completed.')
      const refreshed = await client.post('/admin/retention/student/preview', {
        anonymous_id: studentPreview.anonymous_id,
      })
      setStudentPreview(refreshed.data)
      await loadOverview()
    } catch (error) {
      notify.error(getBackendErrorMessage(error, 'Could not scrub student PII.'))
    } finally {
      setStudentExecuting(false)
    }
  }

  async function previewOffering(event) {
    event.preventDefault()
    setOfferingPreview(null)
    const parsed = Number(offeringId)
    if (!Number.isInteger(parsed) || parsed < 1) {
      notify.error('Enter a valid positive offering ID.')
      return
    }
    setOfferingLoading(true)
    try {
      const response = await client.post('/admin/retention/offering/preview', { offering_id: parsed })
      setOfferingPreview(response.data)
    } catch (error) {
      notify.error(getBackendErrorMessage(error, 'Could not preview offering retention.'))
    } finally {
      setOfferingLoading(false)
    }
  }

  async function executeOffering(confirmation) {
    if (!offeringPreview?.eligible || offeringPreview?.students_eligible < 1) return
    if (confirmation !== String(offeringPreview.offering_id)) {
      notify.error('Type the offering ID exactly before running the batch PII scrub.')
      return
    }
    setOfferingExecuting(true)
    try {
      const response = await client.post('/admin/retention/offering/execute', {
        offering_id: offeringPreview.offering_id,
        confirm: true,
      })
      notify.success(response.data?.message || 'Offering retention scrub completed.')
      const refreshed = await client.post('/admin/retention/offering/preview', {
        offering_id: offeringPreview.offering_id,
      })
      setOfferingPreview(refreshed.data)
      await loadOverview()
    } catch (error) {
      notify.error(getBackendErrorMessage(error, 'Could not run offering retention scrub.'))
    } finally {
      setOfferingExecuting(false)
    }
  }

  const inventory = overview?.inventory
  const policy = overview?.policy

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>FR12.1 application controls</p>
          <h1>Privacy & Retention</h1>
          <p className={styles.lead}>
            Review retention eligibility and remove direct student PII while preserving canonical anonymous identities and academic history.
          </p>
        </div>
        <button type="button" className={styles.secondaryButton} onClick={loadOverview} disabled={overviewLoading}>
          {overviewLoading ? 'Refreshing…' : 'Refresh overview'}
        </button>
      </header>

      {overviewError ? (
        <div className={styles.alert} role="alert">
          <span>{overviewError}</span>
          <button type="button" onClick={loadOverview}>Retry</button>
        </div>
      ) : null}

      <section className={styles.panel} aria-label="Retention overview">
        <div className={styles.panelHeading}>
          <div>
            <h2>Retention overview</h2>
            <p>Eligibility uses calendar-month dates and fails closed when linked offering history is missing or undated.</p>
          </div>
          {policy ? <span className={styles.policyPill}>{policy.student_pii_retention_months} month policy</span> : null}
        </div>

        <div className={styles.statGrid}>
          <Stat label="Students total" value={inventory?.students_total} />
          <Stat label="Students with PII" value={inventory?.students_with_pii} />
          <Stat label="Students scrubbed" value={inventory?.students_scrubbed} />
          <Stat label="Students eligible" value={inventory?.students_currently_eligible} />
          <Stat label="Offerings total" value={inventory?.offerings_total} />
          <Stat label="Offerings eligible" value={inventory?.offerings_currently_eligible} />
        </div>

        {policy ? (
          <div className={styles.policyDetails}>
            <p><strong>Rule:</strong> {policy.eligibility_rule}</p>
            <p><strong>Direct fields removed:</strong> {policy.fields_removed.join(', ')}</p>
            <p><strong>History retained:</strong> {policy.history_retained.join(', ')}</p>
          </div>
        ) : null}
      </section>

      <div className={styles.twoColumn}>
        <section className={styles.panel}>
          <h2>Student PII scrub</h2>
          <p className={styles.sectionDescription}>Search by persistent canonical anonymous ID. Direct identity values are not returned in the preview.</p>
          <form className={styles.lookupForm} onSubmit={previewStudent}>
            <label htmlFor="retention-student-id">Anonymous ID</label>
            <div className={styles.inputRow}>
              <input
                id="retention-student-id"
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
                placeholder="STU-0123456789ABCDEF01234567"
                autoComplete="off"
                spellCheck="false"
              />
              <button type="submit" disabled={studentLoading}>{studentLoading ? 'Checking…' : 'Preview'}</button>
            </div>
          </form>
          {studentPreview ? <StudentPreview preview={studentPreview} onExecute={executeStudent} executing={studentExecuting} /> : null}
        </section>

        <section className={styles.panel}>
          <h2>Offering retention batch</h2>
          <p className={styles.sectionDescription}>Preview the roster; only students whose complete linked offering history is outside the retention window are scrubbed.</p>
          <form className={styles.lookupForm} onSubmit={previewOffering}>
            <label htmlFor="retention-offering-id">Offering ID</label>
            <div className={styles.inputRow}>
              <input
                id="retention-offering-id"
                type="number"
                min="1"
                value={offeringId}
                onChange={(event) => setOfferingId(event.target.value)}
                placeholder="123"
              />
              <button type="submit" disabled={offeringLoading}>{offeringLoading ? 'Checking…' : 'Preview'}</button>
            </div>
          </form>
          {offeringPreview ? <OfferingPreview preview={offeringPreview} onExecute={executeOffering} executing={offeringExecuting} /> : null}
        </section>
      </div>
    </main>
  )
}

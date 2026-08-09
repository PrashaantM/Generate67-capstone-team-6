import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchCollaboratorCandidates,
  inviteCollaboratorsBatch,
  inviteInstructorCollaborator,
  inviteTeachingAssistant,
} from '../../api/courses'
import { getBackendErrorMessage } from '../../api/client'
import styles from '../../pages/CoursesDashboard.module.css'

const TA_PERMISSION_OPTIONS = [
  ['can_view_exams', 'Exams'],
  ['can_view_roster', 'Roster'],
  ['can_view_results', 'Results'],
  ['can_view_analytics', 'Analytics'],
]

const EMPTY_PERSON = { first_name: '', last_name: '', email: '' }

function displayName (person) {
  return `${person.first_name} ${person.last_name}`.trim() || person.email
}

function roleLabel (role) {
  return role === 'ta' ? 'TA' : 'Instructor'
}

export default function CollaboratorInviteForm ({
  courseId,
  offerings = [],
  onInvited,
  onError,
}) {
  const [query, setQuery] = useState('')
  const [candidates, setCandidates] = useState([])
  const [loadingCandidates, setLoadingCandidates] = useState(false)
  const [selected, setSelected] = useState([])
  const [menuOpen, setMenuOpen] = useState(true)
  const [permissions, setPermissions] = useState({})
  const [sending, setSending] = useState(false)
  const [instructorInvite, setInstructorInvite] = useState(EMPTY_PERSON)
  const [taInvite, setTaInvite] = useState(EMPTY_PERSON)
  const [invitingNewInstructor, setInvitingNewInstructor] = useState(false)
  const [invitingNewTa, setInvitingNewTa] = useState(false)
  const wrapRef = useRef(null)
  const searchRef = useRef(null)

  const selectedIds = useMemo(
    () => new Set(selected.map((person) => person.user_id)),
    [selected]
  )
  const activeOfferings = useMemo(
    () => offerings.filter((offering) => offering.status !== 'archived'),
    [offerings]
  )

  useEffect(() => {
    if (!courseId) return undefined
    let cancelled = false
    setLoadingCandidates(true)
    const handle = setTimeout(async () => {
      try {
        const response = await fetchCollaboratorCandidates(courseId, query)
        if (!cancelled) setCandidates(response.data || [])
      } catch (err) {
        if (!cancelled) {
          onError?.(getBackendErrorMessage(err, 'Failed to load collaborators directory.'))
        }
      } finally {
        if (!cancelled) setLoadingCandidates(false)
      }
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(handle)
    }
  }, [courseId, query, onError])

  useEffect(() => {
    function handlePointerDown (event) {
      if (wrapRef.current?.contains(event.target)) return
      setMenuOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  const visibleCandidates = candidates.filter((person) => !selectedIds.has(person.user_id))

  function togglePerson (person) {
    setSelected((current) => {
      if (current.some((item) => item.user_id === person.user_id)) {
        return current.filter((item) => item.user_id !== person.user_id)
      }
      return [...current, person]
    })
    setQuery('')
    setMenuOpen(true)
    searchRef.current?.focus()
  }

  function removePerson (userId) {
    setSelected((current) => current.filter((person) => person.user_id !== userId))
  }

  function togglePermission (offeringId, permission) {
    setPermissions((current) => {
      const key = String(offeringId)
      const assignment = current[key] || { offering_id: Number(offeringId) }
      return {
        ...current,
        [key]: {
          ...assignment,
          [permission]: !assignment[permission],
        },
      }
    })
  }

  function buildAssignments () {
    return Object.values(permissions)
      .map((assignment) => ({
        offering_id: Number(assignment.offering_id),
        can_view_exams: Boolean(assignment.can_view_exams),
        can_view_roster: Boolean(assignment.can_view_roster),
        can_view_results: Boolean(assignment.can_view_results),
        can_view_analytics: Boolean(assignment.can_view_analytics),
      }))
      .filter((assignment) => (
        assignment.can_view_exams
        || assignment.can_view_roster
        || assignment.can_view_results
        || assignment.can_view_analytics
      ))
  }

  async function handleSendInvites (event) {
    event.preventDefault()
    if (!courseId || selected.length === 0) return
    setSending(true)
    onError?.('')
    try {
      const response = await inviteCollaboratorsBatch(courseId, {
        user_ids: selected.map((person) => person.user_id),
        assignments: buildAssignments(),
      })
      const data = response.data || {}
      setSelected([])
      setPermissions({})
      setQuery('')
      setMenuOpen(false)
      onInvited?.(data)
    } catch (err) {
      onError?.(getBackendErrorMessage(err, 'Failed to send collaborator invites.'))
    } finally {
      setSending(false)
    }
  }

  async function handleInviteNewInstructor (event) {
    event.preventDefault()
    if (!courseId) return
    setInvitingNewInstructor(true)
    onError?.('')
    try {
      const response = await inviteInstructorCollaborator(courseId, instructorInvite)
      setInstructorInvite(EMPTY_PERSON)
      onInvited?.({
        results: [{
          ...response.data,
          status: 'added',
          role: 'co_instructor',
        }],
        added_count: 1,
        error_count: 0,
        activation_email_sent: response.data?.activation_email_sent,
        new_instructor: true,
      })
    } catch (err) {
      onError?.(getBackendErrorMessage(err, 'Failed to invite instructor collaborator.'))
    } finally {
      setInvitingNewInstructor(false)
    }
  }

  async function handleInviteNewTa (event) {
    event.preventDefault()
    if (!courseId) return
    setInvitingNewTa(true)
    onError?.('')
    try {
      const response = await inviteTeachingAssistant(courseId, {
        ...taInvite,
        assignments: buildAssignments(),
      })
      setTaInvite(EMPTY_PERSON)
      onInvited?.({
        results: [{
          ...response.data,
          status: 'added',
          role: 'ta',
        }],
        added_count: 1,
        error_count: 0,
        activation_email_sent: response.data?.activation_email_sent,
        new_ta: true,
      })
    } catch (err) {
      onError?.(getBackendErrorMessage(err, 'Failed to invite teaching assistant.'))
    } finally {
      setInvitingNewTa(false)
    }
  }

  return (
    <div className={styles.collaboratorInviteForm}>
      <h3 className={styles.addCollaboratorHeading}>Invite collaborators</h3>
      <p className={styles.collaboratorsHint}>
        Search instructors and teaching assistants already in the system. Select one or more, set TA page access, then send invites.
      </p>

      <form className={styles.addCollaboratorForm} onSubmit={handleSendInvites}>
        <div className={styles.collaboratorSearchWrap} ref={wrapRef}>
          <div className={styles.collaboratorSelectedChips} aria-label="Selected collaborators">
            {selected.map((person) => (
              <button
                key={person.user_id}
                type="button"
                className={styles.collaboratorChip}
                onClick={() => removePerson(person.user_id)}
                aria-label={`Remove ${displayName(person)}`}
              >
                {displayName(person)}
                <span className={styles.collaboratorChipRole}>{roleLabel(person.role)}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
            <input
              ref={searchRef}
              type="search"
              className={styles.collaboratorSearchInput}
              placeholder={selected.length ? 'Add another…' : 'Search instructors and TAs'}
              aria-label="Search collaborators"
              aria-expanded={menuOpen}
              aria-controls="collaborator-candidate-list"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setMenuOpen(true)
              }}
              onFocus={() => setMenuOpen(true)}
            />
          </div>

          {menuOpen && (
            <ul
              id="collaborator-candidate-list"
              className={styles.collaboratorCandidateList}
              role="listbox"
              aria-label="Collaborator candidates"
            >
              {loadingCandidates && (
                <li className={styles.collaboratorCandidateEmpty}>Searching…</li>
              )}
              {!loadingCandidates && visibleCandidates.length === 0 && (
                <li className={styles.collaboratorCandidateEmpty}>
                  No matching instructors or TAs found.
                </li>
              )}
              {visibleCandidates.map((person) => (
                <li key={person.user_id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selectedIds.has(person.user_id)}
                    className={styles.collaboratorCandidateOption}
                    onClick={() => togglePerson(person)}
                  >
                    <span>{displayName(person)}</span>
                    <span className={styles.collaboratorCandidateMeta}>
                      {roleLabel(person.role)} · {person.email}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {activeOfferings.length > 0 && (
          <fieldset className={styles.invitePermissions}>
            <legend>TA page access</legend>
            <p className={styles.collaboratorsHint}>
              Applied to invited teaching assistants. Co-instructors keep full course access.
            </p>
            {activeOfferings.map((offering) => {
              const key = String(offering.offering_id)
              const assignment = permissions[key] || {}
              return (
                <div key={offering.offering_id} className={styles.invitePermissionOffering}>
                  <span className={styles.invitePermissionLabel}>
                    {offering.term} {offering.year} · Section {offering.section}
                  </span>
                  <div className={styles.invitePermissionChecks}>
                    {TA_PERMISSION_OPTIONS.map(([permission, label]) => (
                      <label key={permission} className={styles.invitePermissionCheck}>
                        <input
                          type="checkbox"
                          checked={Boolean(assignment[permission])}
                          onChange={() => togglePermission(offering.offering_id, permission)}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              )
            })}
          </fieldset>
        )}

        <button
          type="submit"
          className={styles.addCollaboratorAction}
          disabled={sending || selected.length === 0}
        >
          {sending
            ? 'Sending invites…'
            : `Send invite${selected.length === 1 ? '' : 's'}${selected.length ? ` (${selected.length})` : ''}`}
        </button>
      </form>

      <h3 className={styles.addCollaboratorHeading}>Invite new instructor by email</h3>
      <form className={styles.addCollaboratorForm} onSubmit={handleInviteNewInstructor}>
        <input
          value={instructorInvite.first_name}
          onChange={(event) => setInstructorInvite({ ...instructorInvite, first_name: event.target.value })}
          placeholder="Instructor first name"
          aria-label="Instructor first name"
          required
        />
        <input
          value={instructorInvite.last_name}
          onChange={(event) => setInstructorInvite({ ...instructorInvite, last_name: event.target.value })}
          placeholder="Instructor last name"
          aria-label="Instructor last name"
          required
        />
        <input
          type="email"
          value={instructorInvite.email}
          onChange={(event) => setInstructorInvite({ ...instructorInvite, email: event.target.value })}
          placeholder="instructor@example.com"
          aria-label="Instructor email"
          required
        />
        <button type="submit" className={styles.addCollaboratorAction} disabled={invitingNewInstructor}>
          {invitingNewInstructor ? 'Inviting…' : 'Invite new instructor'}
        </button>
      </form>

      <h3 className={styles.addCollaboratorHeading}>Invite new teaching assistant by email</h3>
      <form className={styles.addCollaboratorForm} onSubmit={handleInviteNewTa}>
        <input
          value={taInvite.first_name}
          onChange={(event) => setTaInvite({ ...taInvite, first_name: event.target.value })}
          placeholder="TA first name"
          aria-label="TA first name"
          required
        />
        <input
          value={taInvite.last_name}
          onChange={(event) => setTaInvite({ ...taInvite, last_name: event.target.value })}
          placeholder="TA last name"
          aria-label="TA last name"
          required
        />
        <input
          type="email"
          value={taInvite.email}
          onChange={(event) => setTaInvite({ ...taInvite, email: event.target.value })}
          placeholder="ta@example.com"
          aria-label="TA email"
          required
        />
        <button type="submit" className={styles.addCollaboratorAction} disabled={invitingNewTa}>
          {invitingNewTa ? 'Inviting…' : 'Invite new TA'}
        </button>
      </form>
    </div>
  )
}

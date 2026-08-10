import React, { useEffect, useMemo, useRef, useState } from 'react'
import { fetchCollaboratorCandidates, inviteCollaboratorsBatch } from '../../api/courses'
import { getBackendErrorMessage } from '../../api/client'
import styles from '../../pages/CoursesDashboard.module.css'

const TA_PERMISSION_OPTIONS = [
  ['can_view_exams', 'Exams'],
  ['can_view_roster', 'Roster'],
  ['can_view_results', 'Results'],
  ['can_view_analytics', 'Analytics'],
  ['can_grade', 'Grading (in Analysis)'],
]

// Mirrors CoursesDashboard: Grading writes scores, so it needs Results to see
// what is being graded, and Analytics because the grading queue is a tab inside
// the Analysis page. Kept in step with the copy there rather than shared, since
// the two lists are separate today.
const TA_PERMISSION_IMPLICATIONS = {
  can_grade: ['can_view_results', 'can_view_analytics'],
}

function displayName (person) {
  return `${person.first_name} ${person.last_name}`.trim() || person.email
}

function roleLabel (role) {
  return role === 'ta' ? 'TA' : 'Instructor'
}

export default function AddCollaboratorForm ({
  courseId,
  offerings = [],
  onAdded,
  onError,
}) {
  const [query, setQuery] = useState('')
  const [candidates, setCandidates] = useState([])
  const [loadingCandidates, setLoadingCandidates] = useState(false)
  const [selected, setSelected] = useState([])
  const [menuOpen, setMenuOpen] = useState(true)
  const [permissions, setPermissions] = useState({})
  const [confirming, setConfirming] = useState(false)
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
  const selectedHasTa = useMemo(
    () => selected.some((person) => person.role === 'ta'),
    [selected]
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
      const nextValue = !assignment[permission]
      const nextAssignment = { ...assignment, [permission]: nextValue }
      if (nextValue) {
        for (const implied of TA_PERMISSION_IMPLICATIONS[permission] ?? []) {
          nextAssignment[implied] = true
        }
      }
      return {
        ...current,
        [key]: nextAssignment,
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
        can_grade: Boolean(assignment.can_grade),
      }))
      .filter((assignment) => (
        assignment.can_view_exams
        || assignment.can_view_roster
        || assignment.can_view_results
        || assignment.can_view_analytics
        || assignment.can_grade
      ))
  }

  async function handleConfirm (event) {
    event.preventDefault()
    if (!courseId || selected.length === 0) return
    setConfirming(true)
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
      onAdded?.(data)
    } catch (err) {
      onError?.(getBackendErrorMessage(err, 'Failed to add collaborators.'))
    } finally {
      setConfirming(false)
    }
  }

  return (
    <div className={styles.collaboratorInviteForm}>
      <h3 className={styles.addCollaboratorHeading}>Add collaborator</h3>

      <form className={styles.addCollaboratorForm} onSubmit={handleConfirm}>
        <div
          className={`${styles.collaboratorSearchWrap}${menuOpen ? ` ${styles.collaboratorSearchWrapMenuOpen}` : ''}`}
          ref={wrapRef}
        >
          <div className={styles.collaboratorSelectedChips} aria-label="Selected collaborators">
            {selected.map((person) => (
              <button
                key={person.user_id}
                type="button"
                className={styles.collaboratorChip}
                onClick={() => removePerson(person.user_id)}
                aria-label={`Remove ${displayName(person)} from selection`}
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
              onWheel={(event) => event.stopPropagation()}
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

        {activeOfferings.length > 0 && selectedHasTa && (
          <fieldset className={styles.invitePermissions}>
            <legend>Resource access</legend>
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
          disabled={confirming || selected.length === 0}
        >
          {confirming
            ? 'Adding…'
            : `Confirm collaborator${selected.length === 1 ? '' : 's'}${selected.length ? ` (${selected.length})` : ''}`}
        </button>
      </form>
    </div>
  )
}

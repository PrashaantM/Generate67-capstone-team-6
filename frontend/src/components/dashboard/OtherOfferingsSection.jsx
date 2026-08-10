import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import IconButton from '../common/IconButton'
import Modal from '../common/Modal'
import { duplicateExam, getBackendErrorMessage } from '../../api/client'
import { formatOfferingLabel } from '../../utils/offering'
import styles from './OtherOfferingsSection.module.css'

// The three buckets an exam outside the selected offering can fall into.
// Order matters: it's the order the groups render in, oldest-context first.
//
// "Archived Offerings" is about the *offering* being archived (a past term,
// whatever the exam's own status), while the two "Other Sections" groups are
// live offerings the instructor also has access to, split by whether the
// exam itself has been archived. An exam can only ever match one of them.
const BUCKETS = [
  {
    key: 'archivedOfferings',
    title: 'Archived Offerings',
    matches: (exam) => exam.offering_status === 'archived',
  },
  {
    key: 'otherSections',
    title: 'Other Sections',
    matches: (exam) => exam.offering_status === 'active' && exam.status !== 'archived',
  },
  {
    key: 'otherSectionsArchived',
    title: 'Other Sections (Archived)',
    matches: (exam) => exam.offering_status === 'active' && exam.status === 'archived',
  },
]

function creatorName (exam) {
  return [exam.created_by_first_name, exam.created_by_last_name].filter(Boolean).join(' ')
}

// Archived-offering rows lead with the term they belong to, since "which
// past term is this from" is the useful distinction there. Live sibling
// sections lead with the section and whose exam it is instead -- the term is
// the same one the instructor is already looking at.
function rowMeta (exam, bucketKey) {
  if (bucketKey === 'archivedOfferings') {
    return [
      formatOfferingLabel({
        term: exam.offering_term,
        year: exam.offering_year,
        section: exam.offering_section,
      }),
    ]
  }
  return [`Section ${exam.offering_section}`, creatorName(exam)].filter(Boolean)
}

/**
 * Exams that belong to the course but not to the offering currently selected
 * in the sidebar -- past terms, and sibling sections taught alongside this
 * one. They stay openable and duplicable from here; duplicating pulls a copy
 * into the selected offering as a fresh draft.
 */
export default function OtherOfferingsSection ({
  exams,
  currentOffering,
  onOpenExam,
  onDuplicated = () => {},
}) {
  const navigate = useNavigate()
  const [duplicateDialogExam, setDuplicateDialogExam] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const groups = useMemo(
    () =>
      BUCKETS.map((bucket) => ({
        ...bucket,
        exams: exams.filter(bucket.matches),
      })).filter((group) => group.exams.length > 0),
    [exams]
  )

  // Mirrors ExamListView's and ExamDetailPage's duplicate handlers so the
  // three entry points can't drift -- same keep/discard-variants gate, same
  // post-create navigation. The one addition is target_offering_id, which
  // lands the copy in the offering the instructor is actually working in
  // rather than beside its source.
  async function runDuplicate (exam, keepVariants) {
    if (busy) return
    setBusy(true)
    setError('')

    try {
      const response = await duplicateExam(exam.exam_id, {
        keep_variants: keepVariants,
        target_offering_id: currentOffering?.offering_id,
      })
      onDuplicated(response.data)
      navigate(`/exams/${response.data.exam_id}`, {
        state: { freshlyCreated: true, duplicated: true },
      })
    } catch (requestError) {
      setError(getBackendErrorMessage(requestError, 'Unable to duplicate this exam.'))
      setBusy(false)
    }
  }

  function handleDuplicateClick (exam) {
    if (exam.status === 'ready' || exam.status === 'analytics_available') {
      setDuplicateDialogExam(exam)
      return
    }
    runDuplicate(exam, false)
  }

  function confirmDuplicateWithVariants (keepVariants) {
    const exam = duplicateDialogExam
    setDuplicateDialogExam(null)
    if (!exam) return
    runDuplicate(exam, keepVariants)
  }

  return (
    <section className={styles.section}>
      <h4 className={styles.sectionTitle}>Other Offerings</h4>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {groups.length === 0 ? (
        <p className={styles.emptyMessage}>
          Exams from archived offerings or other sections will show up here.
        </p>
      ) : (
        groups.map((group) => (
          <div key={group.key} className={styles.group}>
            <p className={styles.groupTitle}>{group.title}</p>
            <div className={styles.rows}>
              {group.exams.map((exam) => (
                <div key={exam.exam_id} className={styles.row}>
                  <button
                    type="button"
                    className={styles.rowMain}
                    onClick={() => onOpenExam(exam)}
                  >
                    <span className={styles.rowTitle}>{exam.exam_title}</span>
                    {rowMeta(exam, group.key).map((part) => (
                      <span key={part} className={styles.rowMeta}>
                        {part}
                      </span>
                    ))}
                    {group.key === 'otherSectionsArchived' && (
                      <span className={styles.archivedPill}>Archived</span>
                    )}
                  </button>
                  <IconButton
                    icon="duplicate"
                    label="Duplicate"
                    className={styles.duplicateButton}
                    disabled={busy || !currentOffering}
                    onClick={() => handleDuplicateClick(exam)}
                  />
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      <Modal
        open={Boolean(duplicateDialogExam)}
        onClose={() => setDuplicateDialogExam(null)}
        title="Duplicate Exam"
        footer={
          <>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setDuplicateDialogExam(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => confirmDuplicateWithVariants(false)}
            >
              Discard Variants
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={() => confirmDuplicateWithVariants(true)}
            >
              Keep Variants
            </button>
          </>
        }
      >
        <p>
          This action creates a new draft copy of "{duplicateDialogExam?.exam_title}." The
          original exam and its variants are unchanged.
        </p>
        <ul className={styles.duplicateVariantsList}>
          <li><strong>Keep Variants:</strong> Copies the existing variants to the new draft.</li>
          <li><strong>Discard Variants:</strong> Creates the draft without variants. Generate new ones when it's ready.</li>
          <li>Analytics and imported results are not copied.</li>
        </ul>
      </Modal>
    </section>
  )
}

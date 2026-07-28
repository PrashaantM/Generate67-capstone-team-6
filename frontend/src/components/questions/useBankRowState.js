import { useState } from 'react'

// Shared data model + action handlers for a single bank row/card on the
// cross-course Question Banks overview. Both the card view and the table
// view render from this same hook so their behavior (assign/switch/unassign/
// archive, the "no offerings available" inline error, navigation) can never
// drift apart — only the JSX differs between the two presentations.
export default function useBankRowState ({
  bank,
  course,
  offerings,
  assignedOfferingId,
  courseId,
  navigate,
  busyBankIds,
  onToggleStatus,
  onOpenAssignModal,
  onUnassign,
}) {
  const [inlineError, setInlineError] = useState('')

  const archived = bank.status === 'archived'
  const mode = assignedOfferingId == null ? 'assign' : 'switch'
  const assignedOffering = assignedOfferingId == null
    ? null
    : offerings.find((offering) => offering.offering_id === assignedOfferingId)
  const isBusy = busyBankIds.has(bank.bank_id)

  function openBank (e) {
    e?.stopPropagation()
    navigate(`/banks/${bank.bank_id}?courseId=${courseId}`, {
      state: { bankName: bank.bank_name },
    })
  }

  function handleAssignClick (e) {
    e.stopPropagation()
    const availableOfferings = offerings.filter((offering) => offering.offering_id !== assignedOfferingId)
    if (availableOfferings.length === 0) {
      setInlineError(
        mode === 'switch'
          ? 'No other active offerings for this course.'
          : 'No active offerings for this course yet.'
      )
      return
    }
    setInlineError('')
    onOpenAssignModal(course, offerings, bank, mode, assignedOfferingId)
  }

  function handleUnassignClick (e) {
    e.stopPropagation()
    onUnassign(course, bank, assignedOfferingId)
  }

  function handleToggleStatusClick (e) {
    e.stopPropagation()
    onToggleStatus(courseId, bank)
  }

  const statusActionLabel = isBusy ? 'Updating...' : bank.status === 'active' ? 'Archive' : 'Activate'
  const assignActionLabel = mode === 'assign' ? 'Assign' : 'Switch'
  const assignTooltip = archived
    ? 'Archived banks cannot be assigned'
    : mode === 'assign' ? 'Assign to an offering' : 'Switch to a different offering'

  return {
    archived,
    mode,
    assignedOffering,
    isBusy,
    inlineError,
    statusActionLabel,
    assignActionLabel,
    assignTooltip,
    openBank,
    handleAssignClick,
    handleUnassignClick,
    handleToggleStatusClick,
  }
}

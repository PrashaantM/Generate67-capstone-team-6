// Shared data model + action handlers for a single bank row/card on the
// cross-course Question Banks overview. Both the card view and the table
// view render from this same hook so their behavior (archive/activate,
// navigation) can never drift apart — only the JSX differs between the two
// presentations.
export default function useBankRowState ({
  bank,
  courseId,
  navigate,
  busyBankIds,
  onToggleStatus,
}) {
  const archived = bank.status === 'archived'
  const isBusy = busyBankIds.has(bank.bank_id)

  function openBank (e) {
    e?.stopPropagation()
    navigate(`/banks/${bank.bank_id}?courseId=${courseId}`, {
      state: { bankName: bank.bank_name },
    })
  }

  function handleToggleStatusClick (e) {
    e.stopPropagation()
    onToggleStatus(courseId, bank)
  }

  const statusActionLabel = isBusy ? 'Updating...' : bank.status === 'active' ? 'Archive' : 'Activate'

  return {
    archived,
    isBusy,
    statusActionLabel,
    openBank,
    handleToggleStatusClick,
  }
}

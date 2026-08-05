// Shared by AdminAccounts and InstructorAccounts, which both render the
// same Active/Pending/Inactive status derived from an account's activation
// state.
export function deriveAccountStatus(account) {
  if (!account.is_active) return 'Inactive'
  if (!account.activated_at) return 'Pending'
  return 'Active'
}

export const ACCOUNT_STATUS_FILTER_OPTIONS = ['All', 'Active', 'Inactive', 'Pending'].map((label) => ({
  value: label,
  label,
}))

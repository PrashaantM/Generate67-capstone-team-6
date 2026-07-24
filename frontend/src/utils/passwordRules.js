/**
 * Shared password strength rules for activation and forgot-password.
 * Must stay aligned with backend/app/security/password_rules.py
 */
export const PASSWORD_RULES_MESSAGE =
  'Password must be at least 8 characters and include a letter and a number'

export function validateNewPassword (password) {
  if (!password || password.length < 8) return PASSWORD_RULES_MESSAGE
  if (!/[A-Za-z]/.test(password)) return PASSWORD_RULES_MESSAGE
  if (!/\d/.test(password)) return PASSWORD_RULES_MESSAGE
  return null
}

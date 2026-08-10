/**
 * Shared password strength rules for activation and forgot-password.
 * Must stay aligned with backend/app/security/password_rules.py
 */
export const PASSWORD_RULES_MESSAGE =
  'Password must be at least 8 characters and include a letter and a number'

export const PASSWORD_COMMON_MESSAGE =
  'Choose a stronger password that is not a common demo password'

const DISALLOWED_PASSWORDS = new Set([
  'password1',
  'password12',
  'password123',
  'password1234',
  'admin123',
  'admin1234',
  'welcome1',
  'welcome123',
  'changeme1',
  'letmein1',
  'qwerty123',
])

export function validateNewPassword (password) {
  if (!password || password.length < 8) return PASSWORD_RULES_MESSAGE
  if (!/[A-Za-z]/.test(password)) return PASSWORD_RULES_MESSAGE
  if (!/\d/.test(password)) return PASSWORD_RULES_MESSAGE
  if (DISALLOWED_PASSWORDS.has(password.toLowerCase())) return PASSWORD_COMMON_MESSAGE
  return null
}

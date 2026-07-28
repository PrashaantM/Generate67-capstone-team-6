export const MAX_NAME_LENGTH = 100

// Names remain readable in navigation, exports, and audit messages. Unicode
// letters/numbers are supported, together with common title punctuation.
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} &'().,_:/#%\-]*$/u

export function validateDisplayName(value, label = 'Name') {
  const trimmed = value.trim()

  if (!trimmed) return `${label} is required.`
  if (trimmed.length > MAX_NAME_LENGTH) {
    return `${label} must be ${MAX_NAME_LENGTH} characters or fewer.`
  }
  if (!NAME_PATTERN.test(trimmed)) {
    return `${label} may contain letters, numbers, spaces, and common punctuation ( - _ / # % ' & . , : ( ) ).`
  }

  return ''
}

export function nameInputProps(value) {
  return {
    maxLength: MAX_NAME_LENGTH,
    value,
  }
}

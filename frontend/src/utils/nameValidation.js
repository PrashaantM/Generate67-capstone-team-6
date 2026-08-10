export const MAX_NAME_LENGTH = 100

// Names remain readable in navigation, exports, and audit messages. Unicode
// letters/numbers are supported, together with common title punctuation.
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} &'().,_:/#%-]*$/u
// The body class above, on its own, so a rejected name can be reported as the
// specific characters the instructor has to delete rather than as a list of
// everything that happens to be legal.
const ALLOWED_CHARACTER = /[\p{L}\p{N} &'().,_:/#%-]/u

// Deduplicated, in first-appearance order — a title with three `*`s should
// only say `*` once, and the order should match how the name reads.
export function findDisallowedCharacters (value) {
  const disallowed = []

  for (const character of value) {
    if (!ALLOWED_CHARACTER.test(character) && !disallowed.includes(character)) {
      disallowed.push(character)
    }
  }

  return disallowed
}

// Structured result so a field can render the offending characters as
// individually highlighted chips inline; callers that only have room for a
// sentence should use validateDisplayName instead.
export function checkDisplayName (value) {
  const trimmed = value.trim()

  if (!trimmed) return { code: 'required' }
  if (trimmed.length > MAX_NAME_LENGTH) return { code: 'too_long' }

  const characters = findDisallowedCharacters(trimmed)
  if (characters.length > 0) return { code: 'disallowed_characters', characters }

  // Every character is legal somewhere in a name, so the only rule left that
  // NAME_PATTERN can fail on is the letter-or-number start.
  if (!NAME_PATTERN.test(trimmed)) return { code: 'bad_first_character' }

  return { code: 'ok' }
}

export function validateDisplayName (value, label = 'Name') {
  const result = checkDisplayName(value)

  switch (result.code) {
    case 'required':
      return `${label} is required.`
    case 'too_long':
      return `${label} must be ${MAX_NAME_LENGTH} characters or fewer.`
    case 'disallowed_characters':
      return `Remove these characters from ${label.toLowerCase()}: ${result.characters.join(' ')}`
    case 'bad_first_character':
      return `${label} must start with a letter or number.`
    default:
      return ''
  }
}

export function nameInputProps (value) {
  return {
    maxLength: MAX_NAME_LENGTH,
    value,
  }
}

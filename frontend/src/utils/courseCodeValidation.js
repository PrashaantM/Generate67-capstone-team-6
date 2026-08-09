/** Course codes: 3–4 letter subject + exactly 3 digits (stored compact uppercase). */

export const COURSE_CODE_MIN_LETTERS = 3
export const COURSE_CODE_MAX_LETTERS = 4
export const COURSE_CODE_DIGIT_COUNT = 3
export const COURSE_CODE_EXAMPLE = 'COSC 101'
export const COURSE_CODE_PATTERN_HINT = 'AAA(A) 000'

// Splits a raw, as-typed course code into its subject/number halves without
// dropping or reordering anything the user typed — validation is the only
// place allowed to reject or rewrite the value, and only on submit.
export function splitCourseCodeParts(trimmed) {
  const parts = trimmed.split(/\s+/)
  if (parts.length === 1) {
    const digitIndex = parts[0].search(/\d/)
    if (digitIndex === -1) return { subject: parts[0], number: '' }
    return { subject: parts[0].slice(0, digitIndex), number: parts[0].slice(digitIndex) }
  }
  return { subject: parts[0], number: parts.slice(1).join('') }
}

export function validateCourseCode(value) {
  const trimmed = String(value ?? '').trim()
  if (trimmed === '') {
    return { error: 'Course code is required.' }
  }

  const { subject, number } = splitCourseCodeParts(trimmed)

  if (
    subject.length < COURSE_CODE_MIN_LETTERS ||
    subject.length > COURSE_CODE_MAX_LETTERS ||
    !/^[A-Za-z]+$/.test(subject)
  ) {
    return {
      error: `Course code must contain 3 or 4 letters followed by a 3-digit course number (e.g., ${COURSE_CODE_EXAMPLE} or MATH 200).`,
    }
  }
  if (number === '') {
    return {
      error: `Enter a course number after the 3- or 4-letter subject code (e.g., ${COURSE_CODE_EXAMPLE}).`,
    }
  }
  if (!/^\d+$/.test(number)) {
    return { error: `Enter a valid course number (e.g., ${COURSE_CODE_EXAMPLE}).` }
  }
  if (number.length !== COURSE_CODE_DIGIT_COUNT) {
    return { error: `Enter a complete course code (e.g., ${COURSE_CODE_EXAMPLE}).` }
  }

  return { normalized: `${subject.toUpperCase()}${number}` }
}

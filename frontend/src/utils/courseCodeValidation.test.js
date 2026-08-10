import { describe, expect, it } from 'vitest'
import { validateCourseCode } from './courseCodeValidation'

describe('validateCourseCode', () => {
  it.each([
    ['COSC101', 'COSC101'],
    ['cosc 101', 'COSC101'],
    ['MATH 200', 'MATH200'],
    ['bio110', 'BIO110'],
    ['BIO 110', 'BIO110'],
  ])('accepts %j as %j', (raw, normalized) => {
    expect(validateCourseCode(raw)).toEqual({ normalized })
  })

  it.each([
    ['', 'Course code is required.'],
    ['EN 101', 'Course code must contain 3 or 4 letters followed by a 3-digit course number (e.g., COSC 101 or MATH 200).'],
    ['ENGLX101', 'Course code must contain 3 or 4 letters followed by a 3-digit course number (e.g., COSC 101 or MATH 200).'],
    ['COSC', 'Enter a course number after the 3- or 4-letter subject code (e.g., COSC 101).'],
    ['COSC ABC', 'Enter a valid course number (e.g., COSC 101).'],
    ['COSC 1', 'Enter a complete course code (e.g., COSC 101).'],
    ['CÖSC101', 'Course code must contain 3 or 4 letters followed by a 3-digit course number (e.g., COSC 101 or MATH 200).'],
  ])('rejects %j', (raw, message) => {
    expect(validateCourseCode(raw)).toEqual({ error: message })
  })
})

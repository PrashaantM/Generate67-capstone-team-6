import { describe, expect, it } from 'vitest'
import { detectImportFormat } from '../utils/importFormat'

describe('detectImportFormat', () => {
  it('detects Blackboard when the first non-blank line starts with a type code and a tab', () => {
    expect(detectImportFormat('MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n')).toBe('blackboard')
  })

  it('detects Blackboard even when preceded by blank lines', () => {
    expect(detectImportFormat('\n\nTF\tThe sky is blue.\ttrue\n')).toBe('blackboard')
  })

  it('detects AIKEN for standard question-text-first content', () => {
    expect(detectImportFormat('What is 2+2?\nA. 3\nB. 4\nANSWER: B\n')).toBe('aiken')
  })

  it('defaults to AIKEN for an empty file', () => {
    expect(detectImportFormat('')).toBe('aiken')
  })

  it('defaults to AIKEN when the first line has no tab at all', () => {
    expect(detectImportFormat('MC just prose with no tab\n')).toBe('aiken')
  })

  it('defaults to AIKEN when the first field before the tab is not all-caps', () => {
    expect(detectImportFormat('Mc\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n')).toBe('aiken')
  })
})

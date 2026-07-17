import { describe, expect, it } from 'vitest'

import {
  DEFAULT_EXAM_WORKFLOW_TAB,
  EXAM_WORKFLOW_TAB_OPTIONS,
  defaultExamWorkflowTab,
  resolveActiveExamWorkflowTab,
  resolveExamWorkflowTab,
} from '../pages/examWorkflowTabs'

describe('examWorkflowTabs', () => {
  it('exposes parameters, variants, and export options', () => {
    expect(EXAM_WORKFLOW_TAB_OPTIONS.map((option) => option.value)).toEqual([
      'parameters',
      'variants',
      'export',
    ])
  })

  it('resolves known tabs and falls back for invalid values', () => {
    expect(resolveExamWorkflowTab('export')).toBe('export')
    expect(resolveExamWorkflowTab('not-a-tab')).toBe(DEFAULT_EXAM_WORKFLOW_TAB)
    expect(resolveExamWorkflowTab(null)).toBe(DEFAULT_EXAM_WORKFLOW_TAB)
  })

  it('defaults finalized exams to the variants tab', () => {
    expect(defaultExamWorkflowTab('draft')).toBe('parameters')
    expect(defaultExamWorkflowTab('finalized')).toBe('variants')
    expect(defaultExamWorkflowTab('published')).toBe('variants')
  })

  it('prefers an explicit tab query and resets to the status default when it is missing', () => {
    expect(resolveActiveExamWorkflowTab('export', 'finalized')).toBe('export')
    expect(resolveActiveExamWorkflowTab(null, 'finalized')).toBe('variants')
    expect(resolveActiveExamWorkflowTab(undefined, 'draft')).toBe('parameters')
    expect(resolveActiveExamWorkflowTab('not-a-tab', 'finalized')).toBe('parameters')
  })
})

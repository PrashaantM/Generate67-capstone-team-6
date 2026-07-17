export const EXAM_WORKFLOW_TAB_OPTIONS = [
  { value: 'parameters', label: 'Parameters' },
  { value: 'variants', label: 'Variants' },
  { value: 'export', label: 'Export' },
]

export const DEFAULT_EXAM_WORKFLOW_TAB = 'parameters'

export const EXAM_WORKFLOW_TAB_VALUES = EXAM_WORKFLOW_TAB_OPTIONS.map(
  (option) => option.value
)

export function resolveExamWorkflowTab(candidate, fallback = DEFAULT_EXAM_WORKFLOW_TAB) {
  if (EXAM_WORKFLOW_TAB_VALUES.includes(candidate)) {
    return candidate
  }

  return fallback
}

export function defaultExamWorkflowTab(status) {
  if (status === 'finalized' || status === 'published' || status === 'results_uploaded') {
    return 'variants'
  }

  return DEFAULT_EXAM_WORKFLOW_TAB
}

/**
 * Resolve the active workflow tab from the URL, falling back to the
 * status-aware default when `?tab=` is missing or invalid.
 */
export function resolveActiveExamWorkflowTab(tabParam, examStatus) {
  if (tabParam) {
    return resolveExamWorkflowTab(tabParam)
  }

  return defaultExamWorkflowTab(examStatus)
}

import React from 'react'
import { fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fetchVariants,
  generateVariants,
  fetchVariantGenerationJob,
  fetchVariantDetail,
  fetchVariantAnswerKey,
  fetchOriginalExamDetail,
  fetchOriginalExamAnswerKey,
} from '../api/variants'
import { duplicateExam } from '../api/client'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'

// ExamVariantPanel now navigates to the exports page via useNavigate (see
// "Export Variants"), which requires a Router context -- every existing
// `render(<ExamVariantPanel ... />)` call site below keeps working
// unchanged by having this local `render` wrap with MemoryRouter. The
// sibling <Routes> reacts to that navigation without ExamVariantPanel
// itself needing to be mounted through a <Route>.
function render (ui) {
  return rtlRender(
    <MemoryRouter initialEntries={['/exams/5']}>
      {ui}
      <Routes>
        <Route path="/exports" element={<p>Exports page opened</p>} />
        {/* Catch-all so the initial /exams/5 location itself matches
            something -- ExamVariantPanel is rendered as a sibling above,
            not mounted through this <Route> tree, but <Routes> still warns
            on every render if nothing matches the current location. */}
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>
  )
}

vi.mock('../api/variants', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchVariants: vi.fn(),
    generateVariants: vi.fn(),
    fetchVariantGenerationJob: vi.fn(),
    fetchVariantDetail: vi.fn(),
    fetchVariantAnswerKey: vi.fn(),
    fetchOriginalExamDetail: vi.fn(),
    fetchOriginalExamAnswerKey: vi.fn(),
  }
})

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    duplicateExam: vi.fn(),
  }
})

const VARIANT_A = {
  variant_id: 1,
  exam_id: 5,
  variant_label: '1',
  version_number: 1,
  status: 'generated',
  generated_at: '2026-07-01T00:00:00Z',
  generation_id: 11,
  strategy: 'both',
  generation_count: 2,
}

const VARIANT_B = {
  variant_id: 2,
  exam_id: 5,
  variant_label: '1',
  version_number: 2,
  status: 'exported',
  generated_at: '2026-07-02T00:00:00Z',
  generation_id: 12,
  strategy: 'questions',
  generation_count: 1,
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchVariants.mockResolvedValue([])
  // generateVariants now enqueues a worker job (202, { job_id, status }); the
  // final result comes back from polling fetchVariantGenerationJob instead
  // of the POST response directly.
  generateVariants.mockResolvedValue({ job_id: 1, status: 'queued' })
  fetchVariantGenerationJob.mockResolvedValue({
    job_id: 1,
    status: 'completed',
    result: { variants: [VARIANT_A] },
    error_message: null,
  })
  fetchVariantDetail.mockResolvedValue({
    variant_id: 1,
    exam_id: 5,
    variant_label: '1',
    version_number: 1,
    status: 'generated',
    generated_at: '2026-07-01T00:00:00Z',
    exam_title: 'Midterm',
    instructions: 'Answer all.',
    standard_rules: '<ul><li>Bring your student ID.</li></ul>',
    integrity_statement: '<p>Custom pledge text.</p>',
    questions: [
      {
        exam_question_id: 41,
        question_number: 1,
        question_text: 'What is a loop?',
        answer_options: [
          { answer_option_id: 501, option_label: 'A', option_text: 'A control structure' },
          { answer_option_id: 502, option_label: 'B', option_text: 'A variable' },
        ],
      },
    ],
  })
  fetchVariantAnswerKey.mockResolvedValue({
    variant_id: 1,
    exam_id: 5,
    variant_label: '1',
    version_number: 1,
    status: 'generated',
    generated_at: '2026-07-01T00:00:00Z',
    exam_title: 'Midterm',
    is_valid: true,
    issue_count: 0,
    issues: [],
    questions: [
      {
        exam_question_id: 41,
        question_number: 1,
        question_text: 'What is a loop?',
        correct_labels: ['A'],
        correct_options: [
          { answer_option_id: 501, option_label: 'A', option_text: 'A control structure' },
        ],
        is_valid: true,
      },
    ],
  })
  duplicateExam.mockResolvedValue({ data: { exam_id: 99, exam_title: 'Edited Midterm copy' } })
})

describe('ExamVariantPanel', () => {
  it('hides generate button for draft exams', () => {
    render(<ExamVariantPanel examId="5" examStatus="draft" />)
    expect(screen.getByText(/Mark this exam as ready before generating variants/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate Variants' })).not.toBeInTheDocument()
    expect(fetchVariants).not.toHaveBeenCalled()
  })

  it.each(['analytics_available', 'archived'])(
    'still shows existing variants once %s, but hides the Generate Variants button and still shows Export Variants',
    async (examStatus) => {
      fetchVariants.mockResolvedValueOnce([VARIANT_A])
      render(<ExamVariantPanel examId="5" examStatus={examStatus} />)

      expect(await screen.findByText('V1')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Generate Variants' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Export Variants' })).toBeInTheDocument()
      expect(screen.queryByText(/new variants can no longer be generated/i)).not.toBeInTheDocument()
    }
  )

  it('shows generate button and a V0 original row with its own Preview/Answer Key when no variants exist', async () => {
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    expect(await screen.findByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
    expect(screen.getByText('V0')).toBeInTheDocument()
    const v0Row = screen.getByText('V0').closest('tr')
    expect(within(v0Row).getByRole('button', { name: 'Preview' })).toBeInTheDocument()
    expect(within(v0Row).getByRole('button', { name: 'Answer Key' })).toBeInTheDocument()
  })

  it('opens a preview of the original exam from the V0 row', async () => {
    fetchOriginalExamDetail.mockResolvedValueOnce({
      exam_id: 5,
      exam_title: 'Midterm',
      instructions: 'Answer all.',
      questions: [
        {
          exam_question_id: 41,
          question_number: 1,
          question_text: 'What is a loop?',
          answer_options: [
            { answer_option_id: 501, option_label: 'A', option_text: 'A control structure' },
            { answer_option_id: 502, option_label: 'B', option_text: 'A variable' },
          ],
        },
      ],
    })
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')

    const v0Row = screen.getByText('V0').closest('tr')
    fireEvent.click(within(v0Row).getByRole('button', { name: 'Preview' }))

    await waitFor(() => expect(fetchOriginalExamDetail).toHaveBeenCalledWith('5'))
    expect(fetchVariantDetail).not.toHaveBeenCalled()
    expect(await screen.findByText('Midterm — V0')).toBeInTheDocument()
    expect(screen.getByText('What is a loop?')).toBeInTheDocument()
  })

  it('opens the original exam\'s answer key from the V0 row', async () => {
    fetchOriginalExamAnswerKey.mockResolvedValueOnce({
      exam_id: 5,
      exam_title: 'Midterm',
      is_valid: true,
      issue_count: 0,
      issues: [],
      questions: [
        {
          exam_question_id: 41,
          question_number: 1,
          question_text: 'What is a loop?',
          correct_labels: ['A'],
          answer_options: [
            { answer_option_id: 501, option_label: 'A', option_text: 'A control structure' },
            { answer_option_id: 502, option_label: 'B', option_text: 'A variable' },
          ],
          correct_options: [
            { answer_option_id: 501, option_label: 'A', option_text: 'A control structure' },
          ],
          is_valid: true,
        },
      ],
    })
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')

    const v0Row = screen.getByText('V0').closest('tr')
    fireEvent.click(within(v0Row).getByRole('button', { name: 'Answer Key' }))

    await waitFor(() => expect(fetchOriginalExamAnswerKey).toHaveBeenCalledWith('5'))
    expect(fetchVariantAnswerKey).not.toHaveBeenCalled()
    expect(await screen.findByText('Midterm — V0')).toBeInTheDocument()
    expect(screen.getByText('Answer key is valid.')).toBeInTheDocument()
  })

  it('does not explain the V0/V1 numbering scheme in a hint anymore', async () => {
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByRole('button', { name: 'Generate Variants' })
    expect(
      screen.queryByText(/original exam is V0.*each generated variant/i)
    ).not.toBeInTheDocument()
  })

  it('shows a collapse toggle for a ready exam that hides the table when collapsed', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)

    await screen.findByText('V1')
    const toggle = screen.getByRole('button', { name: /Exam Variants/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('V1')).not.toBeInTheDocument()
    // The action buttons themselves stay visible while collapsed, same as the draft panel's tabs.
    expect(screen.getByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()

    fireEvent.click(toggle)
    expect(await screen.findByText('V1')).toBeInTheDocument()
  })

  it('navigates to the exports page when Export Variants is clicked', async () => {
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByRole('button', { name: 'Generate Variants' })

    fireEvent.click(screen.getByRole('button', { name: 'Export Variants' }))

    expect(await screen.findByText('Exports page opened')).toBeInTheDocument()
  })

  it('navigates to the exports page from Export Variants once analytics are available', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="analytics_available" />)
    await screen.findByText('V1')

    fireEvent.click(screen.getByRole('button', { name: 'Export Variants' }))

    expect(await screen.findByText('Exports page opened')).toBeInTheDocument()
  })

  it('collapses a ready exam\'s variants table too, using the same toggle', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(screen.getByRole('button', { name: /Exam Variants/ }))

    expect(screen.queryByText('V1')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export Variants' })).toBeInTheDocument()
  })

  it('lets teaching assistants inspect variants without mutation controls', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" readOnly />)

    expect(await screen.findByText('V1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate Variants' })).not.toBeInTheDocument()

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Preview' }))
    const dialog = await screen.findByRole('dialog')
    // Read-only for a TA means the front page isn't in edit mode at all --
    // no title input, no rich-text editors, just plain read-only text.
    expect(within(dialog).queryByLabelText('Exam title')).not.toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Instructions to Students')).not.toBeInTheDocument()
    expect(within(dialog).getAllByText('Midterm').length).toBeGreaterThan(0)
    expect(within(dialog).queryByRole('button', { name: 'Create edited draft copy' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Undo edit' })).not.toBeInTheDocument()
  })

  it('displays generation metadata for each generated variant', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A, VARIANT_B])

    render(<ExamVariantPanel examId="5" examStatus="ready" />)

    expect(await screen.findByText('V1')).toBeInTheDocument()

    const firstRow = screen.getByText('V1').closest('tr')
    expect(within(firstRow).getByText('Generated')).toBeInTheDocument()
    expect(within(firstRow).getByText('Questions and answers')).toBeInTheDocument()
    expect(within(firstRow).getByText(/batch of 2/i)).toBeInTheDocument()

    const secondRow = screen.getByText('V2').closest('tr')
    expect(within(secondRow).getByText('Exported')).toBeInTheDocument()
    expect(within(secondRow).getByText('Questions only')).toBeInTheDocument()
    expect(within(secondRow).getByText(/batch of 1/i)).toBeInTheDocument()
  })

  it('opens generate modal with count input only', async () => {
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')

    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    expect(screen.getByRole('dialog', { name: 'Generate Exam Variants' })).toBeInTheDocument()
    expect(screen.getByLabelText('Number of Variants to Generate')).toHaveValue(1)
    expect(screen.queryByRole('radio', { name: 'Shuffle questions and answers' })).not.toBeInTheDocument()
  })

  it('validates count before generate submit', async () => {
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    fireEvent.change(screen.getByLabelText('Number of Variants to Generate'), {
      target: { value: '150' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByText('Count must be between 1 and 100.')).toBeInTheDocument()
    expect(generateVariants).not.toHaveBeenCalled()
  })

  it('refreshes the displayed list after generation and reports the generated count', async () => {
    fetchVariants.mockResolvedValueOnce([]).mockResolvedValueOnce([VARIANT_A])

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    fireEvent.change(screen.getByLabelText('Number of Variants to Generate'), {
      target: { value: '1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    await waitFor(() => {
      expect(generateVariants).toHaveBeenCalledWith('5', { count: 1, strategy: 'both' })
      expect(fetchVariants).toHaveBeenCalledTimes(2)
    })
    expect(await screen.findByText('Generated 1 new variant(s) (V1).')).toBeInTheDocument()
    expect(screen.getByText('V1')).toBeInTheDocument()
  })

  it('reports the actual returned variant count when the echoed count disagrees', async () => {
    fetchVariants
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([VARIANT_A])
    generateVariants.mockResolvedValueOnce({ job_id: 2, status: 'queued' })
    fetchVariantGenerationJob.mockResolvedValueOnce({
      job_id: 2,
      status: 'completed',
      result: { count: 99, variants: [VARIANT_A] },
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(
      await screen.findByText('Generated 1 new variant(s) (V1).')
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/Generated 99 new variant/)
    ).not.toBeInTheDocument()
    expect(screen.getAllByText('V1')).toHaveLength(1)
  })

  it('shows a loading state while generation is in progress', async () => {
    // Generation now happens asynchronously in the worker: the POST just
    // enqueues a job, and the UI polls fetchVariantGenerationJob until it
    // reports completed/failed — so the loading state now spans the poll,
    // not the enqueue call.
    const jobPoll = createDeferred()
    generateVariants.mockResolvedValueOnce({ job_id: 9, status: 'queued' })
    fetchVariantGenerationJob.mockReturnValueOnce(jobPoll.promise)
    fetchVariants.mockResolvedValueOnce([]).mockResolvedValueOnce([VARIANT_A])

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByRole('button', { name: 'Generating…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    jobPoll.resolve({
      job_id: 9,
      status: 'completed',
      result: { count: 1, variants: [VARIANT_A] },
    })

    expect(await screen.findByText('Generated 1 new variant(s) (V1).')).toBeInTheDocument()
  })

  it('gives up with a friendly message when the job never finishes before the poll timeout', async () => {
    fetchVariants.mockResolvedValueOnce([])
    generateVariants.mockResolvedValueOnce({ job_id: 42, status: 'queued' })
    // Never resolves to completed/failed -- forces the poll loop to run
    // until ExamVariantPanel's JOB_POLL_TIMEOUT_MS deadline is hit.
    fetchVariantGenerationJob.mockResolvedValue({ job_id: 42, status: 'processing' })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

      // Past ExamVariantPanel's JOB_POLL_TIMEOUT_MS (3 minutes).
      await vi.advanceTimersByTimeAsync(3 * 60 * 1000 + 5_000)

      await vi.waitFor(() => {
        expect(
          screen.getByText(/taking longer than expected/)
        ).toBeInTheDocument()
      })
      // The modal must be closable again instead of staying stuck on
      // "Generating…" forever.
      expect(screen.getByRole('button', { name: 'Generate' })).not.toBeDisabled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('aborts the in-flight poll and ignores its result after the panel unmounts', async () => {
    const jobPoll = createDeferred()
    fetchVariants.mockResolvedValueOnce([])
    generateVariants.mockResolvedValueOnce({ job_id: 7, status: 'queued' })
    fetchVariantGenerationJob.mockReturnValueOnce(jobPoll.promise)

    const { unmount } = render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V0')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    await screen.findByRole('button', { name: 'Generating…' })

    expect(fetchVariantGenerationJob).toHaveBeenCalledWith(
      '5',
      7,
      { signal: expect.any(AbortSignal) }
    )
    const { signal } = fetchVariantGenerationJob.mock.calls[0][2]
    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)

    // Resolving the poll after unmount must not throw (e.g. from calling
    // setState on an unmounted component).
    expect(() =>
      jobPoll.resolve({
        job_id: 7,
        status: 'completed',
        result: { variants: [VARIANT_A] },
      })
    ).not.toThrow()
  })

  it('surfaces the worker error message when the generation job fails', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    generateVariants.mockResolvedValueOnce({ job_id: 6, status: 'queued' })
    fetchVariantGenerationJob.mockResolvedValueOnce({
      job_id: 6,
      status: 'failed',
      result: null,
      error_message: 'Exam has no questions to generate variants from',
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(
      await screen.findByText('Exam has no questions to generate variants from')
    ).toBeInTheDocument()
    expect(screen.getByText('V1')).toBeInTheDocument()
    expect(fetchVariants).toHaveBeenCalledTimes(1)
  })

  it('preserves existing variants when generation fails', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    generateVariants.mockRejectedValueOnce({
      response: { data: { detail: 'Generation failed' } },
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByText('Generation failed')).toBeInTheDocument()
    expect(screen.getByText('V1')).toBeInTheDocument()
    expect(fetchVariants).toHaveBeenCalledTimes(1)
  })

  it('preserves variants and uses the purpose-built message for a network refresh failure', async () => {
    fetchVariants
      .mockResolvedValueOnce([VARIANT_A])
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: undefined,
        message: 'Network Error',
      })
    generateVariants.mockResolvedValueOnce({ job_id: 3, status: 'queued' })
    fetchVariantGenerationJob.mockResolvedValueOnce({
      job_id: 3,
      status: 'completed',
      result: { count: 1, variants: [VARIANT_B] },
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(
      await screen.findByText(
        'Variants were generated, but the latest list could not be refreshed. Displayed variants were preserved.'
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByText(
        'Unable to reach the server. Check your connection and try again.'
      )
    ).not.toBeInTheDocument()
    expect(screen.getByText('Generated 1 new variant(s) (V2).')).toBeInTheDocument()
    expect(screen.getByText('V1')).toBeInTheDocument()
    expect(screen.getByText('V2')).toBeInTheDocument()
  })

  it('does not add duplicate variant rows when the refreshed list repeats an id', async () => {
    fetchVariants
      .mockResolvedValueOnce([VARIANT_A])
      .mockResolvedValueOnce([VARIANT_A, VARIANT_B, VARIANT_B])
    generateVariants.mockResolvedValueOnce({ job_id: 4, status: 'queued' })
    fetchVariantGenerationJob.mockResolvedValueOnce({
      job_id: 4,
      status: 'completed',
      result: { count: 1, variants: [VARIANT_B] },
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    await screen.findByText('Generated 1 new variant(s) (V2).')
    expect(screen.getAllByText('V1')).toHaveLength(1)
    expect(screen.getAllByText('V2')).toHaveLength(1)
  })

  it('labels generated variants sequentially starting at V1', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A, VARIANT_B])

    render(<ExamVariantPanel examId="5" examStatus="ready" />)

    expect(await screen.findByText('V1')).toBeInTheDocument()
    expect(screen.getByText('V2')).toBeInTheDocument()
  })

  it('shows load error when variant fetch fails', async () => {
    fetchVariants.mockRejectedValueOnce({
      response: { data: { detail: 'Exam not found' } },
    })
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    expect(await screen.findByText('Exam not found')).toBeInTheDocument()
  })

  it('opens variant preview with shuffled questions and options', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Preview' }))

    await waitFor(() => {
      expect(fetchVariantDetail).toHaveBeenCalledWith('5', 1)
    })
    expect(await screen.findByText('Midterm — V1')).toBeInTheDocument()
    expect(screen.getByText('What is a loop?')).toBeInTheDocument()
    expect(screen.getByLabelText('Answer 1 A')).toHaveValue('A control structure')
  })

  it('renders the variant\'s own custom Standard Rules and Academic Integrity Statement in the preview', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Preview' }))

    expect(await screen.findByText('Bring your student ID.')).toBeInTheDocument()
    expect(screen.getByText('Custom pledge text.')).toBeInTheDocument()
    // Editable via the same in-place rich-text fields as Instructions, not read-only text.
    expect(screen.getByLabelText('Standard Rules')).toHaveAttribute('contenteditable', 'true')
    expect(screen.getByLabelText('Academic Integrity Statement')).toHaveAttribute('contenteditable', 'true')
  })

  it('sends stable question and option identifiers when creating an edited copy', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Preview' }))
    const question = await screen.findByRole('textbox', { name: 'Question 1' })
    fireEvent.change(question, { target: { value: 'Edited prompt' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Answer 1 A' }), {
      target: { value: 'Edited option' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create edited draft copy' }))

    await waitFor(() => expect(duplicateExam).toHaveBeenCalled())
    expect(duplicateExam.mock.calls[0][1]).toMatchObject({
      edited_questions: {
        41: {
          question_text: 'Edited prompt',
          answer_options: [
            { answer_option_id: 501, option_label: 'A', option_text: 'Edited option' },
            { answer_option_id: 502, option_label: 'B', option_text: 'A variable' },
          ],
        },
      },
    })
  })

  it('includes a cleared title in the duplicate request', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Preview' }))
    fireEvent.change(await screen.findByLabelText('Exam title'), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create edited draft copy' }))

    await waitFor(() => expect(duplicateExam).toHaveBeenCalled())
    expect(duplicateExam.mock.calls[0][1]).toMatchObject({
      exam_title: '',
    })
  })

  it('undoes an edit against the saved variant source', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')
    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Preview' }))

    const question = await screen.findByRole('textbox', { name: 'Question 1' })
    fireEvent.change(question, { target: { value: 'Edited prompt' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo edit' })[0])

    expect(screen.getByRole('textbox', { name: 'Question 1' })).toHaveValue('What is a loop?')
  })

  it('keeps correct-answer mappings accurate while editing and undoing option text', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    fetchVariantAnswerKey.mockResolvedValueOnce({
      variant_id: 1,
      exam_id: 5,
      variant_label: '1',
      version_number: 1,
      status: 'generated',
      generated_at: '2026-07-01T00:00:00Z',
      exam_title: 'Midterm',
      is_valid: true,
      issue_count: 0,
      issues: [],
      questions: [
        {
          exam_question_id: 41,
          question_number: 1,
          question_text: 'What is a loop?',
          correct_labels: ['A'],
          answer_options: [
            { answer_option_id: 501, option_label: 'A', option_text: 'A control structure' },
            { answer_option_id: 502, option_label: 'B', option_text: 'A variable' },
          ],
          correct_options: [
            { answer_option_id: 501, option_label: 'A', option_text: 'A control structure' },
          ],
          is_valid: true,
        },
      ],
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')
    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Answer Key' }))

    const correctOption = await screen.findByRole('textbox', { name: 'Answer 1 A' })
    fireEvent.change(correctOption, { target: { value: 'Updated correct answer' } })
    expect(screen.getByText(/Mapped option text: Updated correct answer/)).toBeInTheDocument()

    const incorrectOption = screen.getByRole('textbox', { name: 'Answer 1 B' })
    fireEvent.change(incorrectOption, { target: { value: 'Edited incorrect answer' } })
    expect(screen.queryByText(/Mapped option text: Edited incorrect answer/)).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Undo edit' })[0])
    expect(screen.getByText(/Mapped option text: Updated correct answer/)).toBeInTheDocument()
    expect(screen.queryByText(/Mapped option text: Edited incorrect answer/)).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Undo edit' })[0])
    expect(screen.getByText(/Mapped option text: A control structure/)).toBeInTheDocument()
    expect(screen.queryByText(/Mapped option text: A variable/)).not.toBeInTheDocument()
  })

  it('clears edits when switching from Preview to another variant view', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')
    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Preview' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Question 1' }), {
      target: { value: 'Temporary edit' },
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0])

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Answer Key' }))
    expect(await screen.findByRole('textbox', { name: 'Question 1' })).toHaveValue('What is a loop?')
  })

  it('allows editing from the Answer Key view', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')
    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Answer Key' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Question 1' }), {
      target: { value: 'Edited from answer key' },
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Create edited draft copy' })[0])

    await waitFor(() => expect(duplicateExam).toHaveBeenCalled())
    expect(duplicateExam.mock.calls[0][1].edited_questions[41].question_text).toBe(
      'Edited from answer key'
    )
  })

  it('shows preview error when detail fetch fails', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    fetchVariantDetail.mockRejectedValueOnce({
      response: { data: { detail: 'Variant not found' } },
    })
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('Variant not found')).toBeInTheDocument()
  })

  it('opens answer key modal and shows valid validation state', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Answer Key' }))

    await waitFor(() => {
      expect(fetchVariantAnswerKey).toHaveBeenCalledWith('5', 1)
    })
    expect(await screen.findByText('Answer key is valid.')).toBeInTheDocument()
    expect(screen.getByText('Midterm — V1')).toBeInTheDocument()
    expect(screen.getByText(/Correct label:/)).toBeInTheDocument()
    expect(screen.getByText(/Selected label/)).toBeInTheDocument()
    expect(screen.getByText(/Mapped option text:/)).toBeInTheDocument()
    expect(screen.getByText(/A control structure/)).toBeInTheDocument()
  })

  it('shows answer key validation issues', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    fetchVariantAnswerKey.mockResolvedValueOnce({
      variant_id: 1,
      exam_id: 5,
      variant_label: '1',
      version_number: 1,
      status: 'generated',
      generated_at: '2026-07-01T00:00:00Z',
      exam_title: 'Midterm',
      is_valid: false,
      issue_count: 1,
      issues: [
        {
          question_number: 1,
          issue: 'No correct answer is mapped for this variant question.',
        },
      ],
      questions: [
        {
          question_number: 1,
          question_text: 'What is a loop?',
          correct_labels: [],
          correct_options: [],
          is_valid: false,
        },
      ],
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Answer Key' }))

    expect(await screen.findByText('Answer key has 1 issue(s).')).toBeInTheDocument()
    expect(
      screen.getByText('Q1: No correct answer is mapped for this variant question.')
    ).toBeInTheDocument()
    expect(screen.getByText(/Missing/)).toBeInTheDocument()
  })

  it('shows answer key load error when answer key fetch fails', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    fetchVariantAnswerKey.mockRejectedValueOnce({
      response: { data: { detail: 'Variant has no questions' } },
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Answer Key' }))

    expect(await screen.findByText('Variant has no questions')).toBeInTheDocument()
  })
  it('shows a hand-graded question as graded manually, not as a missing label', async () => {
    /**
     * "Correct label: Missing" describes a hand-graded question wrongly twice
     * over: nothing is missing, and there is no lettered label to have. Its key
     * is the accepted answers the grader marks against.
     */
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    fetchVariantAnswerKey.mockResolvedValueOnce({
      variant_id: 1,
      exam_id: 5,
      variant_label: '1',
      version_number: 1,
      status: 'generated',
      generated_at: '2026-07-01T00:00:00Z',
      exam_title: 'Midterm',
      is_valid: true,
      issue_count: 0,
      issues: [],
      questions: [
        {
          exam_question_id: 42,
          question_number: 1,
          question_text: 'Water freezes at (a) and boils at (b).',
          question_type: 'cloze',
          graded_manually: true,
          accepted_answers: [
            { blank_key: 'a', answers: ['0C', 'zero'] },
            { blank_key: 'b', answers: ['100C'] },
          ],
          answer_options: [],
          correct_labels: [],
          correct_options: [],
          is_valid: true,
        },
      ],
    })

    render(<ExamVariantPanel examId="5" examStatus="ready" />)
    await screen.findByText('V1')

    fireEvent.click(within(screen.getByText('V1').closest('tr')).getByRole('button', { name: 'Answer Key' }))

    expect(await screen.findByText('Graded manually')).toBeInTheDocument()
    expect(screen.getByText('Accepted answers')).toBeInTheDocument()
    expect(screen.getByText('Blank (a)')).toBeInTheDocument()
    expect(screen.getByText('0C, zero')).toBeInTheDocument()
    expect(screen.queryByText(/Correct label:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Missing')).not.toBeInTheDocument()
  })

  /**
   * The prompt is editable on both the Preview and the Answer Key, and both
   * save through the same "Create edited draft copy". A fill in the blank
   * prompt has to be locked on both, or the unlocked one silently accepts
   * typing that the copy then has no way to apply consistently: its (a)/(b)
   * markers live in the prompt while the blanks themselves live on the hidden
   * accepted-answer rows, and only the question bank's form keeps the two in
   * step.
   */
  describe.each([
    ['Preview', fetchVariantDetail],
    ['Answer Key', fetchVariantAnswerKey],
  ])('a fill in the blank prompt on the %s', (buttonName, fetchView) => {
    const FILL_IN_QUESTION = {
      exam_question_id: 42,
      question_number: 1,
      question_text: 'Water freezes at (a) and boils at (b).',
      question_type: 'cloze',
      graded_manually: true,
      blank_keys: ['a', 'b'],
      accepted_answers: [
        { blank_key: 'a', answers: ['0C'] },
        { blank_key: 'b', answers: ['100C'] },
      ],
      answer_options: [],
      correct_labels: [],
      correct_options: [],
      is_valid: true,
    }

    async function openViewWithFillInQuestion () {
      fetchVariants.mockResolvedValueOnce([VARIANT_A])
      fetchView.mockResolvedValueOnce({
        variant_id: 1,
        exam_id: 5,
        variant_label: '1',
        version_number: 1,
        status: 'generated',
        generated_at: '2026-07-01T00:00:00Z',
        exam_title: 'Midterm',
        is_valid: true,
        issue_count: 0,
        issues: [],
        questions: [FILL_IN_QUESTION],
      })

      render(<ExamVariantPanel examId="5" examStatus="ready" />)
      await screen.findByText('V1')
      fireEvent.click(
        within(screen.getByText('V1').closest('tr')).getByRole('button', { name: buttonName })
      )

      return screen.findByText('Water freezes at (a) and boils at (b).')
    }

    it('is not an input at all', async () => {
      /**
       * Rendered as text rather than a read-only textarea: a read-only input
       * still takes focus and draws the browser's focus ring, which reads as an
       * invitation to type.
       */
      const prompt = await openViewWithFillInQuestion()

      expect(prompt.tagName).toBe('P')
      expect(screen.queryByRole('textbox', { name: 'Question 1' })).not.toBeInTheDocument()
      // Nothing was edited, so there is nothing to save a copy of.
      expect(
        screen.getByRole('button', { name: 'Create edited draft copy' })
      ).toBeDisabled()
    })

    it('says where it can be edited instead', async () => {
      await openViewWithFillInQuestion()

      expect(
        screen.getByText('Fill in the blank questions can only be edited in the question bank.')
      ).toBeInTheDocument()
    })
  })
})

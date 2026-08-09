import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchVariantDetail, fetchVariantAnswerKey } from '../api/variants'
import ExportVariantList from '../components/exams/ExportVariantList'

vi.mock('../api/variants', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchVariantDetail: vi.fn(),
    fetchVariantAnswerKey: vi.fn(),
  }
})

const EXAM = {
  exam_id: 5,
  course_name: 'Intro to CS',
  offering_section: '001',
  offering_term: 'Winter',
  offering_year: 2026,
  exam_date: '2026-10-15',
  total_marks: 100,
  instructions: 'Answer all questions.',
}

const VARIANTS = [
  { variant_id: 1, variant_label: 'A', version_number: 1, status: 'generated', strategy: 'both', generated_at: '2026-01-01T00:00:00Z' },
  { variant_id: 2, variant_label: 'B', version_number: 2, status: 'generated', strategy: 'both', generated_at: '2026-01-02T00:00:00Z' },
]

const VARIANT_DETAIL = {
  variant_id: 1,
  exam_title: 'Midterm 1',
  instructions: 'Answer all questions.',
  version_number: 1,
  questions: [
    {
      exam_question_id: 1,
      question_number: 1,
      question_text: 'What is 2 + 2?',
      answer_options: [
        { answer_option_id: 1, option_label: 'A', option_text: '3' },
        { answer_option_id: 2, option_label: 'B', option_text: '4' },
      ],
    },
  ],
}

const ANSWER_KEY = {
  variant_id: 1,
  exam_title: 'Midterm 1',
  version_number: 1,
  is_valid: true,
  issue_count: 0,
  issues: [],
  questions: [
    {
      exam_question_id: 1,
      question_number: 1,
      question_text: 'What is 2 + 2?',
      answer_options: [
        { answer_option_id: 1, option_label: 'A', option_text: '3' },
        { answer_option_id: 2, option_label: 'B', option_text: '4' },
      ],
      correct_labels: ['B'],
      correct_options: [{ option_label: 'B', option_text: '4' }],
      is_valid: true,
    },
  ],
}

function baseProps (overrides = {}) {
  return {
    examId: '5',
    exam: EXAM,
    variants: VARIANTS,
    variantsLoading: false,
    variantsError: '',
    selectedVariantIds: new Set(),
    onToggleSelect: vi.fn(),
    onToggleSelectAll: vi.fn(),
    downloadingVariant: null,
    onDownloadVariant: vi.fn(),
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchVariantDetail.mockResolvedValue(VARIANT_DETAIL)
  fetchVariantAnswerKey.mockResolvedValue(ANSWER_KEY)
})

describe('ExportVariantList', () => {
  it('renders a row per variant with Preview, Answer Key, and PDF/DOCX export buttons', () => {
    render(<ExportVariantList {...baseProps()} />)

    expect(screen.getByText('V1')).toBeInTheDocument()
    expect(screen.getByText('V2')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Preview' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Answer Key' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'PDF' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'DOCX' })).toHaveLength(2)
  })

  it('shows a loading message while variants are loading, and nothing when there are none', () => {
    const { rerender } = render(<ExportVariantList {...baseProps({ variantsLoading: true, variants: [] })} />)
    expect(screen.getByText(/loading variants/i)).toBeInTheDocument()

    rerender(<ExportVariantList {...baseProps({ variants: [] })} />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows the variants error banner', () => {
    render(<ExportVariantList {...baseProps({ variantsError: 'Failed to load variants for this exam.' })} />)
    expect(screen.getByText('Failed to load variants for this exam.')).toBeInTheDocument()
  })

  it('calls onToggleSelect when a row checkbox is clicked', () => {
    const onToggleSelect = vi.fn()
    render(<ExportVariantList {...baseProps({ onToggleSelect })} />)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select V1' }))
    expect(onToggleSelect).toHaveBeenCalledWith(1)
  })

  it('calls onToggleSelectAll from the header checkbox', () => {
    const onToggleSelectAll = vi.fn()
    render(<ExportVariantList {...baseProps({ onToggleSelectAll })} />)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all variants' }))
    expect(onToggleSelectAll).toHaveBeenCalled()
  })

  it('checks the header checkbox once every row is selected', () => {
    render(<ExportVariantList {...baseProps({ selectedVariantIds: new Set([1, 2]) })} />)
    expect(screen.getByRole('checkbox', { name: 'Select all variants' })).toBeChecked()
  })

  it('calls onDownloadVariant with the row variant id and format', () => {
    const onDownloadVariant = vi.fn()
    render(<ExportVariantList {...baseProps({ onDownloadVariant })} />)

    const pdfButtons = screen.getAllByRole('button', { name: 'PDF' })
    fireEvent.click(pdfButtons[1])
    expect(onDownloadVariant).toHaveBeenCalledWith(2, 'pdf')

    const docxButtons = screen.getAllByRole('button', { name: 'DOCX' })
    fireEvent.click(docxButtons[0])
    expect(onDownloadVariant).toHaveBeenCalledWith(1, 'docx')
  })

  it('disables every row export button while disabled is true', () => {
    render(<ExportVariantList {...baseProps({ disabled: true })} />)
    screen.getAllByRole('button', { name: 'PDF' }).forEach(btn => expect(btn).toBeDisabled())
    screen.getAllByRole('button', { name: 'DOCX' }).forEach(btn => expect(btn).toBeDisabled())
  })

  it('opens a read-only Preview of the variant with its front page and questions', async () => {
    render(<ExportVariantList {...baseProps()} />)

    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[0])

    await waitFor(() => expect(fetchVariantDetail).toHaveBeenCalledWith('5', 1))
    expect(await screen.findByText('What is 2 + 2?')).toBeInTheDocument()
    expect(screen.getByText('Intro to CS')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('opens a read-only Answer Key showing the correct option', async () => {
    render(<ExportVariantList {...baseProps()} />)

    fireEvent.click(screen.getAllByRole('button', { name: 'Answer Key' })[0])

    await waitFor(() => expect(fetchVariantAnswerKey).toHaveBeenCalledWith('5', 1))
    expect(await screen.findByText('B')).toBeInTheDocument()
    expect(screen.getByText('Mapped option text: 4')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })
})

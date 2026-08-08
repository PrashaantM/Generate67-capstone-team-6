import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchVariants, downloadExport, fetchExamById } from '../api/client'
import { fetchVariantDetail } from '../api/variants'
import ExamExportPanel from '../components/exams/ExamExportPanel'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchVariants: vi.fn(),
    downloadExport: vi.fn(),
    fetchExamById: vi.fn(),
  }
})

vi.mock('../api/variants', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchVariantDetail: vi.fn(),
  }
})

const VARIANT = { variant_id: 1, variant_label: 'A', version_number: 1, status: 'generated' }

const EXAM = {
  exam_id: 5,
  course_name: 'Intro to CS',
  offering_section: '001',
  offering_term: 'Winter',
  offering_year: 2026,
  exam_date: '2026-10-15',
  total_marks: 100,
}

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

beforeEach(() => {
  vi.clearAllMocks()
  fetchVariants.mockResolvedValue({ data: [VARIANT] })
  downloadExport.mockResolvedValue({})
  fetchExamById.mockResolvedValue({ data: EXAM })
  fetchVariantDetail.mockResolvedValue(VARIANT_DETAIL)
})

describe('ExamExportPanel preview', () => {
  it('disables Preview until a variant is selected', async () => {
    render(<ExamExportPanel examId="5" />)
    await screen.findByText('V1')

    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled()
  })

  it('opens a front-page preview of the selected variant', async () => {
    render(<ExamExportPanel examId="5" />)
    await screen.findByText('V1')

    fireEvent.change(screen.getByLabelText('Variant'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    await waitFor(() => {
      expect(fetchExamById).toHaveBeenCalledWith('5')
      expect(fetchVariantDetail).toHaveBeenCalledWith('5', '1')
    })

    expect(await screen.findByRole('heading', { name: /Midterm 1/ })).toBeInTheDocument()
    expect(screen.getByText('Intro to CS')).toBeInTheDocument()
    expect(screen.getByText('What is 2 + 2?')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
  })
})

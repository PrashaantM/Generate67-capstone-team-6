import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import ExportsPage from '../pages/ExportsPage'
import { downloadExport, fetchExams, fetchVariants } from '../api/client'

vi.mock('../api/client', () => ({
  default: { get: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
  fetchExams: vi.fn(),
  fetchVariants: vi.fn(),
  downloadExport: vi.fn(),
}))

const EXAMS = [
  { exam_id: 1, exam_title: 'Midterm', status: 'finalized' },
  { exam_id: 2, exam_title: 'Draft Quiz', status: 'draft' },
]

const VARIANTS = [
  { variant_id: 11, variant_label: 'A', status: 'generated' },
  { variant_id: 12, variant_label: 'B', status: 'generated' },
]

beforeEach(() => {
  vi.clearAllMocks()
  fetchExams.mockResolvedValue({ data: EXAMS })
  fetchVariants.mockResolvedValue({ data: VARIANTS })
  downloadExport.mockResolvedValue({})
})

describe('ExportsPage', () => {
  it('loads exams and shows answer-key warning copy', async () => {
    render(<ExportsPage />)

    expect(await screen.findByText('Midterm')).toBeInTheDocument()
    expect(screen.getByText(/exports include an answer key appendix/i)).toBeInTheDocument()
  })

  it('filters exams by status', async () => {
    render(<ExportsPage />)

    await screen.findByText('Midterm')
    fireEvent.click(screen.getByRole('button', { name: 'Draft' }))

    expect(screen.queryByText('Midterm')).not.toBeInTheDocument()
    expect(screen.getByText(/Draft Quiz/i)).toBeInTheDocument()
  })

  it('loads variants after selecting an exam', async () => {
    render(<ExportsPage />)

    const examSelect = await screen.findByLabelText('Exam')
    fireEvent.change(examSelect, { target: { value: '1' } })

    await waitFor(() => expect(fetchVariants).toHaveBeenCalledWith('1'))
    expect(await screen.findByText('Variant A')).toBeInTheDocument()
  })

  it('downloads selected PDF instructor copy with answer key', async () => {
    render(<ExportsPage />)

    fireEvent.change(await screen.findByLabelText('Exam'), { target: { value: '1' } })
    fireEvent.change(await screen.findByLabelText('Variant'), { target: { value: '11' } })

    fireEvent.click(screen.getByRole('button', { name: /download instructor pdf with answer key/i }))

    await waitFor(() => expect(downloadExport).toHaveBeenCalledWith('1', '11', 'pdf'))
  })

  it('downloads selected DOCX instructor copy with answer key', async () => {
    render(<ExportsPage />)

    fireEvent.change(await screen.findByLabelText('Exam'), { target: { value: '1' } })
    fireEvent.change(await screen.findByLabelText('Variant'), { target: { value: '12' } })

    fireEvent.click(screen.getByRole('button', { name: /download instructor docx with answer key/i }))

    await waitFor(() => expect(downloadExport).toHaveBeenCalledWith('1', '12', 'docx'))
  })

  it('shows an error when an exam has no generated variants', async () => {
    fetchVariants.mockResolvedValueOnce({ data: [] })
    render(<ExportsPage />)

    fireEvent.change(await screen.findByLabelText('Exam'), { target: { value: '1' } })

    expect(await screen.findByText(/no generated variants/i)).toBeInTheDocument()
  })

  it('shows download errors returned by the API', async () => {
    downloadExport.mockRejectedValueOnce({ response: { data: { detail: 'Variant has no questions to export' } } })
    render(<ExportsPage />)

    fireEvent.change(await screen.findByLabelText('Exam'), { target: { value: '1' } })
    fireEvent.change(await screen.findByLabelText('Variant'), { target: { value: '11' } })
    fireEvent.click(screen.getByRole('button', { name: /download instructor pdf with answer key/i }))

    expect(await screen.findByText('Variant has no questions to export')).toBeInTheDocument()
  })
})

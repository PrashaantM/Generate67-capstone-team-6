import React from 'react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '../api/client'
import * as analysisApi from '../api/analysis'
import ExamAnalysisPage from '../pages/ExamAnalysisPage'

vi.mock('../api/client', () => ({
  default: {
    get: vi.fn(),
  },
}))

const SIMILARITY_RESPONSE = {
  exam_id: 10,
  variant_count: 2,
  question_count: 2,
  overall_similarity_score: 0.85,
  questions: [
    {
      question_number: 1,
      similarity_score: 0.9,
      variants: [],
    },
  ],
}

function renderPage(examId = '10') {
  return render(
    <MemoryRouter initialEntries={[`/exams/${examId}/analysis`]}>
      <Routes>
        <Route path="/exams/:examId/analysis" element={<ExamAnalysisPage />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('analysis api', () => {
  it('fetches exam similarity results for an exam', async () => {
    const mockResponse = {
      exam_id: 1,
      variant_count: 2,
      question_count: 1,
      overall_similarity_score: 1,
      questions: [],
    }

    api.get.mockResolvedValueOnce({ data: mockResponse })

    const result = await analysisApi.getExamSimilarity(1)

    expect(api.get).toHaveBeenCalledWith('/analysis/exams/1/similarity')
    expect(result).toEqual(mockResponse)
  })
})

describe('ExamAnalysisPage', () => {
  beforeEach(() => {
    vi.spyOn(analysisApi, 'getExamSimilarity')
  })

  it('shows loading state while similarity data is fetched', () => {
    analysisApi.getExamSimilarity.mockImplementation(() => new Promise(() => {}))

    renderPage()

    expect(screen.getByText('Loading exam similarity analysis...')).toBeInTheDocument()
  })

  it('shows error message when the API call fails', async () => {
    analysisApi.getExamSimilarity.mockRejectedValue(new Error('network error'))

    renderPage()

    expect(
      await screen.findByText('Unable to load exam similarity analysis.')
    ).toBeInTheDocument()
  })

  it('shows empty state when no similarity questions are returned', async () => {
    analysisApi.getExamSimilarity.mockResolvedValue({
      exam_id: 10,
      variant_count: 2,
      question_count: 0,
      overall_similarity_score: 1,
      questions: [],
    })

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Exam Similarity Analysis' })).toBeInTheDocument()
    expect(
      screen.getByText('No variant similarity data is available for this exam yet.')
    ).toBeInTheDocument()
  })

  it('renders similarity data when the API returns questions', async () => {
    analysisApi.getExamSimilarity.mockResolvedValue(SIMILARITY_RESPONSE)

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Exam Similarity Analysis' })).toBeInTheDocument()
    expect(screen.getByText(/Compares correctness rates/)).toBeInTheDocument()
    expect(screen.getByText('Overall Similarity')).toBeInTheDocument()
    expect(screen.getByText('85%')).toBeInTheDocument()
    expect(screen.getByText('Variants Compared')).toBeInTheDocument()
    expect(screen.getByText('Questions Analyzed')).toBeInTheDocument()
    expect(screen.getAllByText('2')).toHaveLength(2)
    expect(screen.getByText('Question-Level Similarity')).toBeInTheDocument()
    expect(screen.getByText('90%')).toBeInTheDocument()
  })

  it('loads similarity for the exam id from the route', async () => {
    analysisApi.getExamSimilarity.mockResolvedValue(SIMILARITY_RESPONSE)

    renderPage('42')

    await screen.findByRole('heading', { name: 'Exam Similarity Analysis' })
    expect(analysisApi.getExamSimilarity).toHaveBeenCalledWith(42)
  })
})

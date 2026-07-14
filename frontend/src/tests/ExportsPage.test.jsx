import React from 'react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import ExportsPage from '../pages/ExportsPage'
import * as api from '../api/client'

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  fetchVariants: vi.fn(),
  downloadExport: vi.fn(),
}))

const FINALIZED_EXAM = {
  exam_id: 10,
  exam_title: 'Midterm',
  status: 'finalized',
}

const DRAFT_EXAM = {
  exam_id: 11,
  exam_title: 'Draft Quiz',
  status: 'draft',
}

const ARCHIVED_EXAM = {
  exam_id: 12,
  exam_title: 'Old Final',
  status: 'archived',
}

const PUBLISHED_EXAM = {
  exam_id: 13,
  exam_title: 'Published Final',
  status: 'published',
}

const VARIANT_A = { variant_id: 1, variant_label: '1', status: 'generated' }
const VARIANT_B = { variant_id: 2, variant_label: '2', status: 'generated' }

function renderPage() {
  return render(
    <MemoryRouter>
      <ExportsPage />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.fetchExams.mockResolvedValue({ data: [FINALIZED_EXAM, DRAFT_EXAM, ARCHIVED_EXAM, PUBLISHED_EXAM] })
  api.fetchVariants.mockResolvedValue({ data: [VARIANT_A, VARIANT_B] })
  api.downloadExport.mockResolvedValue(undefined)
})

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

describe('ExportsPage — rendering', () => {
  it('renders the page heading', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: /export exam/i })).toBeInTheDocument()
  })

  it('renders the description text', async () => {
    renderPage()
    expect(await screen.findByText(/answer key included at the end of the file/i)).toBeInTheDocument()
  })

  it('renders the how-exporting-works explainer sidebar', async () => {
    renderPage()
    const heading = await screen.findByText('How exporting works')
    const sidebar = heading.closest('aside')
    expect(within(sidebar).getByText('Status')).toBeInTheDocument()
    expect(within(sidebar).getByText('Variant')).toBeInTheDocument()
  })

  it('renders the exam selector label', async () => {
    renderPage()
    expect(await screen.findByLabelText(/exam/i)).toBeInTheDocument()
  })

  it('renders the variant selector label', async () => {
    renderPage()
    expect(await screen.findByLabelText(/variant/i)).toBeInTheDocument()
  })

  it('renders the Download PDF button', async () => {
    renderPage()
    expect(await screen.findByRole('button', { name: /download instructor pdf with answer key/i })).toBeInTheDocument()
  })

  it('renders the Download DOCX button', async () => {
    renderPage()
    expect(await screen.findByRole('button', { name: /download instructor docx with answer key/i })).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Filter pills
// ---------------------------------------------------------------------------

describe('ExportsPage — filter pills', () => {
  it('renders all five filter pills', async () => {
    renderPage()
    expect(await screen.findByRole('button', { name: 'All' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalized' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Draft' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exported' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archived' })).toBeInTheDocument()
  })

  it('shows all exams when "All" filter active', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'All' })
    const select = screen.getByLabelText(/exam/i)
    expect(select).toHaveTextContent('Midterm')
    expect(select).toHaveTextContent('Draft Quiz')
    expect(select).toHaveTextContent('Old Final')
    expect(select).toHaveTextContent('Published Final')
  })

  it('filters to published exams when "Exported" is clicked', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Exported' }))
    const select = screen.getByLabelText(/exam/i)
    expect(select).toHaveTextContent('Published Final')
    expect(select).not.toHaveTextContent('Midterm')
    expect(select).not.toHaveTextContent('Old Final')
  })

  it('filters to finalized exams when "Finalized" is clicked', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Finalized' }))
    const select = screen.getByLabelText(/exam/i)
    expect(select).toHaveTextContent('Midterm')
    expect(select).not.toHaveTextContent('Draft Quiz')
    expect(select).not.toHaveTextContent('Old Final')
  })

  it('filters to draft exams when "Draft" is clicked', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Draft' }))
    const select = screen.getByLabelText(/exam/i)
    expect(select).toHaveTextContent('Draft Quiz')
    expect(select).not.toHaveTextContent('Midterm')
  })

  it('filters to archived exams when "Archived" is clicked', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Archived' }))
    const select = screen.getByLabelText(/exam/i)
    expect(select).toHaveTextContent('Old Final')
    expect(select).not.toHaveTextContent('Midterm')
    expect(select).not.toHaveTextContent('Draft Quiz')
  })

  it('resets exam and variant selection when filter hides the selected exam', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)

    // Select the draft exam
    fireEvent.change(examSelect, { target: { value: '11' } })
    await screen.findByLabelText(/variant/i)

    // Switch to Finalized filter — draft exam is no longer visible
    fireEvent.click(screen.getByRole('button', { name: 'Finalized' }))

    // Exam selection should be reset
    expect(examSelect.value).toBe('')
  })

  it('keeps selection when filter still includes the selected exam', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)

    // Select a finalized exam
    fireEvent.change(examSelect, { target: { value: '10' } })

    // Switch to Finalized filter — selected exam is still visible
    fireEvent.click(screen.getByRole('button', { name: 'Finalized' }))

    expect(examSelect.value).toBe('10')
  })
})

// ---------------------------------------------------------------------------
// Status notes
// ---------------------------------------------------------------------------

describe('ExportsPage — status notes', () => {
  it('shows an archived note for archived exams', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '12' } })

    expect(await screen.findByText(/this exam is archived/i)).toBeInTheDocument()
  })

  it('shows a published note, not the archived note, for published exams', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '13' } })

    expect(await screen.findByText(/this exam has already been exported/i)).toBeInTheDocument()
    expect(screen.queryByText(/this exam is archived/i)).not.toBeInTheDocument()
  })

  it('shows no status note for finalized exams', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    await screen.findByLabelText(/variant/i)

    expect(screen.queryByText(/this exam is archived/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/this exam is still a draft/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/this exam has already been exported/i)).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Exam loading
// ---------------------------------------------------------------------------

describe('ExportsPage — exam loading', () => {
  it('populates exam dropdown after successful fetch', async () => {
    renderPage()
    const select = await screen.findByLabelText(/exam/i)
    expect(select).toHaveTextContent('Midterm')
    expect(select).toHaveTextContent('Draft Quiz')
  })

  it('shows error when exam fetch fails', async () => {
    api.fetchExams.mockRejectedValueOnce(new Error('Network error'))
    renderPage()
    expect(await screen.findByText(/failed to load exams/i)).toBeInTheDocument()
  })

  it('calls fetchExams once on mount', async () => {
    renderPage()
    await screen.findByLabelText(/exam/i)
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------------------
// Variant loading
// ---------------------------------------------------------------------------

describe('ExportsPage — variant loading', () => {
  it('calls fetchVariants when an exam is selected', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    await waitFor(() => expect(api.fetchVariants).toHaveBeenCalledWith('10'))
  })

  it('populates variant dropdown after exam selection', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    expect(variantSelect).toHaveTextContent('Variant 1')
    expect(variantSelect).toHaveTextContent('Variant 2')
  })

  it('shows error when exam has no variants', async () => {
    api.fetchVariants.mockResolvedValueOnce({ data: [] })
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    expect(await screen.findByText(/no generated variants/i)).toBeInTheDocument()
  })

  it('shows error when variant fetch fails', async () => {
    api.fetchVariants.mockRejectedValueOnce(new Error('oops'))
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    expect(await screen.findByText(/failed to load variants/i)).toBeInTheDocument()
  })

  it('resets variant selection when a different exam is chosen', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)

    // Select first exam and pick a variant
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    // Select a different exam — variants returns empty, select resets
    api.fetchVariants.mockResolvedValueOnce({ data: [] })
    fireEvent.change(examSelect, { target: { value: '11' } })

    // The variant select becomes disabled and shows no variant options
    await waitFor(() =>
      expect(screen.getByLabelText(/variant/i)).toBeDisabled()
    )
    expect(screen.queryByRole('option', { name: /Variant 1/i })).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Download buttons
// ---------------------------------------------------------------------------

describe('ExportsPage — download buttons', () => {
  it('PDF button is disabled before a variant is selected', async () => {
    renderPage()
    const btn = await screen.findByRole('button', { name: /download instructor pdf with answer key/i })
    expect(btn).toBeDisabled()
  })

  it('DOCX button is disabled before a variant is selected', async () => {
    renderPage()
    const btn = await screen.findByRole('button', { name: /download instructor docx with answer key/i })
    expect(btn).toBeDisabled()
  })

  it('both buttons are enabled after exam and variant are selected', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    expect(screen.getByRole('button', { name: /download instructor pdf with answer key/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /download instructor docx with answer key/i })).toBeEnabled()
  })

  it('clicking Download PDF calls downloadExport with pdf format', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    fireEvent.click(screen.getByRole('button', { name: /download instructor pdf with answer key/i }))
    await waitFor(() =>
      expect(api.downloadExport).toHaveBeenCalledWith('10', '1', 'pdf')
    )
  })

  it('clicking Download DOCX calls downloadExport with docx format', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    fireEvent.click(screen.getByRole('button', { name: /download instructor docx with answer key/i }))
    await waitFor(() =>
      expect(api.downloadExport).toHaveBeenCalledWith('10', '1', 'docx')
    )
  })

  it('shows "Generating PDF…" while PDF download is in progress', async () => {
    let resolvePdf
    api.downloadExport.mockImplementationOnce(
      () => new Promise(resolve => { resolvePdf = resolve })
    )

    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    fireEvent.click(screen.getByRole('button', { name: /download instructor pdf with answer key/i }))
    expect(await screen.findByRole('button', { name: /generating pdf/i })).toBeInTheDocument()

    resolvePdf()
    expect(await screen.findByRole('button', { name: /download instructor pdf with answer key/i })).toBeInTheDocument()
  })

  it('shows "Generating DOCX…" while DOCX download is in progress', async () => {
    let resolveDocx
    api.downloadExport.mockImplementationOnce(
      () => new Promise(resolve => { resolveDocx = resolve })
    )

    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    fireEvent.click(screen.getByRole('button', { name: /download instructor docx with answer key/i }))
    expect(await screen.findByRole('button', { name: /generating docx/i })).toBeInTheDocument()

    resolveDocx()
    expect(await screen.findByRole('button', { name: /download instructor docx with answer key/i })).toBeInTheDocument()
  })

  it('shows error when PDF download fails', async () => {
    api.downloadExport.mockRejectedValueOnce({
      response: { data: { detail: 'Variant has no questions to export' } },
    })

    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    fireEvent.click(screen.getByRole('button', { name: /download instructor pdf with answer key/i }))
    expect(await screen.findByText('Variant has no questions to export')).toBeInTheDocument()
  })

  it('shows generic error when download error has no detail string', async () => {
    api.downloadExport.mockRejectedValueOnce(new Error('Network failure'))

    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    fireEvent.click(screen.getByRole('button', { name: /download instructor pdf with answer key/i }))
    expect(await screen.findByText(/failed to download pdf/i)).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Variant metadata badge
// ---------------------------------------------------------------------------

describe('ExportsPage — variant badge', () => {
  it('shows variant label badge after selecting a variant', async () => {
    renderPage()
    const examSelect = await screen.findByLabelText(/exam/i)
    fireEvent.change(examSelect, { target: { value: '10' } })
    const variantSelect = await screen.findByLabelText(/variant/i)
    fireEvent.change(variantSelect, { target: { value: '1' } })

    expect(await screen.findByText('Variant 1', { selector: 'span' })).toBeInTheDocument()
  })

  it('does not show the variant badge before a variant is selected', async () => {
    renderPage()
    await screen.findByLabelText(/exam/i)
    expect(screen.queryByText(/^Variant [A-Z]$/)).not.toBeInTheDocument()
  })
})

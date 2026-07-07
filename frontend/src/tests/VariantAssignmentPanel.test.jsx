import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import VariantAssignmentPanel from '../components/exams/VariantAssignmentPanel'
import { fetchRoster } from '../api/roster'
import { fetchVariants } from '../api/variants'
import {
  fetchVariantAssignments,
  upsertVariantAssignment,
  deleteVariantAssignment,
} from '../api/variantAssignments'

vi.mock('../api/roster', () => ({
  fetchRoster: vi.fn(),
}))

vi.mock('../api/variants', () => ({
  fetchVariants: vi.fn(),
}))

vi.mock('../api/variantAssignments', () => ({
  fetchVariantAssignments: vi.fn(),
  upsertVariantAssignment: vi.fn(),
  deleteVariantAssignment: vi.fn(),
}))

const MOCK_STUDENTS = [
  {
    student_id: 101,
    student_number: 'S001',
    first_name: 'Alice',
    last_name: 'Smith',
    email: 'alice@example.com',
  },
  {
    student_id: 102,
    student_number: 'S002',
    first_name: 'Bob',
    last_name: 'Johnson',
    email: 'bob@example.com',
  },
  {
    student_id: 103,
    student_number: 'S003',
    first_name: 'Charlie',
    last_name: 'Brown',
    email: 'charlie@example.com',
  },
]

const MOCK_VARIANTS = [
  {
    variant_id: 1,
    variant_label: '1',
    status: 'generated',
    generated_at: '2026-07-01T10:00:00Z',
  },
  {
    variant_id: 2,
    variant_label: '2',
    status: 'generated',
    generated_at: '2026-07-01T10:00:00Z',
  },
]

const MOCK_ASSIGNMENTS = [
  {
    assignment_id: 1,
    exam_id: 10,
    student_id: 101,
    student_number: 'S001',
    first_name: 'Alice',
    last_name: 'Smith',
    variant_id: 1,
    variant_label: '1',
    assigned_at: '2026-07-01T10:00:00Z',
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  fetchRoster.mockResolvedValue(MOCK_STUDENTS)
  fetchVariants.mockResolvedValue(MOCK_VARIANTS)
  fetchVariantAssignments.mockResolvedValue(MOCK_ASSIGNMENTS)
})

describe('VariantAssignmentPanel', () => {
  it('shows hint when exam is not finalized', () => {
    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="draft" />)
    
    expect(
      screen.getByText(/Finalize this exam and generate variants before assigning them to students/i)
    ).toBeInTheDocument()
  })

  it('shows hint when exam has no offering', () => {
    render(<VariantAssignmentPanel examId={10} offeringId={null} examStatus="finalized" />)
    
    expect(
      screen.getByText(/This exam is not associated with a course offering/i)
    ).toBeInTheDocument()
  })

  it('loads and displays student roster with variants', async () => {
    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    await waitFor(() => {
      expect(fetchRoster).toHaveBeenCalledWith(1)
      expect(fetchVariants).toHaveBeenCalledWith(10)
      expect(fetchVariantAssignments).toHaveBeenCalledWith(10)
    })

    expect(await screen.findByText('S001')).toBeInTheDocument()
    expect(screen.getByText('Alice Smith')).toBeInTheDocument()
    const variantOneBadge = screen.getAllByText('Variant 1')[0]
    expect(variantOneBadge).toBeInTheDocument()

    expect(screen.getByText('S002')).toBeInTheDocument()
    expect(screen.getByText('Bob Johnson')).toBeInTheDocument()
    const notAssignedElements = screen.getAllByText('Not assigned')
    expect(notAssignedElements.length).toBeGreaterThanOrEqual(1)

    expect(screen.getByText('S003')).toBeInTheDocument()
    expect(screen.getByText('Charlie Brown')).toBeInTheDocument()
  })

  it('shows summary of assignments', async () => {
    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    expect(await screen.findByText(/1 of 3 students assigned/i)).toBeInTheDocument()
    expect(screen.getByText(/2 variant\(s\) available/i)).toBeInTheDocument()
  })

  it('shows empty state when no students on roster', async () => {
    fetchRoster.mockResolvedValue([])
    
    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    expect(await screen.findByText(/No students on roster yet/i)).toBeInTheDocument()
  })

  it('shows message when no variants generated', async () => {
    fetchVariants.mockResolvedValue([])
    
    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    expect(
      await screen.findByText(/No variants generated yet.*Generate variants first/i)
    ).toBeInTheDocument()
  })

  it('assigns a variant to a student', async () => {
    const user = userEvent.setup()
    upsertVariantAssignment.mockResolvedValue({
      assignment_id: 2,
      exam_id: 10,
      student_id: 102,
      student_number: 'S002',
      first_name: 'Bob',
      last_name: 'Johnson',
      variant_id: 2,
      variant_label: '2',
      assigned_at: '2026-07-01T11:00:00Z',
    })

    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    await waitFor(() => {
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument()
    })

    const selects = screen.getAllByRole('combobox')
    const bobSelect = selects.find(
      (select) => select.getAttribute('aria-label') === 'Assign variant to Bob Johnson'
    )

    await user.selectOptions(bobSelect, '2')

    await waitFor(() => {
      expect(upsertVariantAssignment).toHaveBeenCalledWith(10, 102, { variant_id: 2 })
    })

    expect(await screen.findByText('Variant assigned successfully.')).toBeInTheDocument()
    expect(fetchVariantAssignments).toHaveBeenCalledTimes(1)
  })

  it('auto-assigns all students without reloading assignments', async () => {
    const user = userEvent.setup()
    upsertVariantAssignment
      .mockResolvedValueOnce({
        assignment_id: 1,
        exam_id: 10,
        student_id: 101,
        student_number: 'S001',
        first_name: 'Alice',
        last_name: 'Smith',
        variant_id: 1,
        variant_label: '1',
        assigned_at: '2026-07-01T11:00:00Z',
      })
      .mockResolvedValueOnce({
        assignment_id: 2,
        exam_id: 10,
        student_id: 102,
        student_number: 'S002',
        first_name: 'Bob',
        last_name: 'Johnson',
        variant_id: 2,
        variant_label: '2',
        assigned_at: '2026-07-01T11:00:00Z',
      })
      .mockResolvedValueOnce({
        assignment_id: 3,
        exam_id: 10,
        student_id: 103,
        student_number: 'S003',
        first_name: 'Charlie',
        last_name: 'Brown',
        variant_id: 1,
        variant_label: '1',
        assigned_at: '2026-07-01T11:00:00Z',
      })

    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    await waitFor(() => {
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Auto-assign all' }))

    await waitFor(() => {
      expect(upsertVariantAssignment).toHaveBeenCalledTimes(3)
      expect(fetchVariantAssignments).toHaveBeenCalledTimes(1)
    })

    expect(await screen.findByText('All students auto-assigned to variants.')).toBeInTheDocument()
    expect(await screen.findByText(/3 of 3 students assigned/i)).toBeInTheDocument()
  })

  it('removes a variant assignment without reloading assignments', async () => {
    const user = userEvent.setup()
    deleteVariantAssignment.mockResolvedValue({ status: 204 })

    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    await waitFor(() => {
      expect(screen.getByText('Alice Smith')).toBeInTheDocument()
    })

    const removeButtons = screen.getAllByRole('button', { name: /Remove assignment/i })
    await user.click(removeButtons[0])

    await waitFor(() => {
      expect(deleteVariantAssignment).toHaveBeenCalledWith(10, 101)
    })

    expect(await screen.findByText('Variant assignment removed.')).toBeInTheDocument()
    expect(fetchVariantAssignments).toHaveBeenCalledTimes(1)
  })

  it('shows error when assignment fails', async () => {
    const user = userEvent.setup()
    upsertVariantAssignment.mockRejectedValue({
      response: {
        status: 404,
        data: { detail: 'Student not found on offering roster' },
      },
    })

    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    await waitFor(() => {
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument()
    })

    const selects = screen.getAllByRole('combobox')
    const bobSelect = selects.find(
      (select) => select.getAttribute('aria-label') === 'Assign variant to Bob Johnson'
    )

    await user.selectOptions(bobSelect, '2')

    await waitFor(() => {
      expect(
        screen.getByText(/Student not found on offering roster or variant does not belong to this exam/i)
      ).toBeInTheDocument()
    })
  })

  it('shows error when unauthorized', async () => {
    const user = userEvent.setup()
    upsertVariantAssignment.mockRejectedValue({
      response: {
        status: 403,
        data: { detail: 'Not authorized to manage this exam' },
      },
    })

    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    await waitFor(() => {
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument()
    })

    const selects = screen.getAllByRole('combobox')
    const bobSelect = selects.find(
      (select) => select.getAttribute('aria-label') === 'Assign variant to Bob Johnson'
    )

    await user.selectOptions(bobSelect, '2')

    await waitFor(() => {
      expect(
        screen.getByText(/You do not have permission to manage variant assignments for this exam/i)
      ).toBeInTheDocument()
    })
  })

  it('shows error when loading data fails', async () => {
    fetchRoster.mockRejectedValue({
      response: {
        data: { detail: 'Failed to fetch roster' },
      },
    })

    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    expect(await screen.findByText(/Failed to fetch roster|Failed to load data/i)).toBeInTheDocument()
  })

  it('disables controls while submitting', async () => {
    const user = userEvent.setup()
    let resolveAssignment
    upsertVariantAssignment.mockReturnValue(
      new Promise((resolve) => {
        resolveAssignment = resolve
      })
    )

    render(<VariantAssignmentPanel examId={10} offeringId={1} examStatus="finalized" />)

    await waitFor(() => {
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument()
    })

    const selects = screen.getAllByRole('combobox')
    const bobSelect = selects.find(
      (select) => select.getAttribute('aria-label') === 'Assign variant to Bob Johnson'
    )

    await user.selectOptions(bobSelect, '2')

    await waitFor(() => {
      expect(bobSelect).toBeDisabled()
    })

    resolveAssignment({
      assignment_id: 2,
      exam_id: 10,
      student_id: 102,
      variant_id: 2,
    })

    await waitFor(() => {
      expect(bobSelect).not.toBeDisabled()
    })
  })
})

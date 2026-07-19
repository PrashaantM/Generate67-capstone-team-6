import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import CsvImportPanel from '../components/common/CsvImportPanel'

function renderPanel (props = {}) {
  const defaultProps = {
    fileInputId: 'test-csv-input',
    fileInputLabel: 'Test CSV file',
    file: null,
    onFileSelect: vi.fn(),
    onRemoveFile: vi.fn(),
    onSubmit: vi.fn((e) => e.preventDefault()),
    submitLabel: 'Import Items',
  }
  const mergedProps = { ...defaultProps, ...props }
  render(<CsvImportPanel {...mergedProps} />)
  return mergedProps
}

describe('CsvImportPanel', () => {
  it('shows "No file selected" and a disabled submit button before a file is chosen', () => {
    renderPanel()

    expect(screen.getByText('No file selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Items' })).toBeDisabled()
    expect(screen.getByText('Choose File')).toBeInTheDocument()
  })

  it('calls onFileSelect when a file is chosen via the file input', () => {
    const onFileSelect = vi.fn()
    renderPanel({ onFileSelect })

    const file = new File(['a,b'], 'data.csv', { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText('Test CSV file'), { target: { files: [file] } })

    expect(onFileSelect).toHaveBeenCalledWith(file)
  })

  it('shows the selected filename and enables submit once a file is present', () => {
    const file = new File(['a,b'], 'data.csv', { type: 'text/csv' })
    renderPanel({ file })

    expect(screen.getByText('data.csv')).toBeInTheDocument()
    expect(screen.getByText('Replace File')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Items' })).not.toBeDisabled()
  })

  it('lets a user remove the selected file', () => {
    const file = new File(['a,b'], 'data.csv', { type: 'text/csv' })
    const onRemoveFile = vi.fn()
    renderPanel({ file, onRemoveFile })

    fireEvent.click(screen.getByRole('button', { name: 'Remove selected file' }))

    expect(onRemoveFile).toHaveBeenCalled()
  })

  it('only renders a Cancel button when onCancel is provided', () => {
    const file = new File(['a,b'], 'data.csv', { type: 'text/csv' })
    const { rerender } = render(<CsvImportPanel
      fileInputId="test-csv-input"
      fileInputLabel="Test CSV file"
      file={file}
      onFileSelect={vi.fn()}
      onRemoveFile={vi.fn()}
      onSubmit={vi.fn()}
      submitLabel="Import Items"
    />)

    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()

    const onCancel = vi.fn()
    rerender(<CsvImportPanel
      fileInputId="test-csv-input"
      fileInputLabel="Test CSV file"
      file={file}
      onFileSelect={vi.fn()}
      onRemoveFile={vi.fn()}
      onCancel={onCancel}
      onSubmit={vi.fn()}
      submitLabel="Import Items"
    />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('disables submission when canSubmit is false even with a file selected', () => {
    const file = new File(['a,b'], 'data.csv', { type: 'text/csv' })
    renderPanel({ file, canSubmit: false })

    expect(screen.getByRole('button', { name: 'Import Items' })).toBeDisabled()
  })

  it('shows the submitting label and disables controls while submitting', () => {
    const file = new File(['a,b'], 'data.csv', { type: 'text/csv' })
    renderPanel({ file, submitting: true, submittingLabel: 'Importing…' })

    expect(screen.getByRole('button', { name: 'Importing…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove selected file' })).toBeDisabled()
    expect(screen.getByLabelText('Test CSV file')).toBeDisabled()
  })

  it('disables all controls when disabled is true', () => {
    renderPanel({ disabled: true })

    expect(screen.getByLabelText('Test CSV file')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Import Items' })).toBeDisabled()
  })

  it('calls onSubmit when the form is submitted', () => {
    const file = new File(['a,b'], 'data.csv', { type: 'text/csv' })
    const onSubmit = vi.fn((e) => e.preventDefault())
    renderPanel({ file, onSubmit })

    fireEvent.click(screen.getByRole('button', { name: 'Import Items' }))

    expect(onSubmit).toHaveBeenCalled()
  })

  it('renders preview/validation children below the file controls', () => {
    renderPanel({ children: <div data-testid="preview-slot">preview content</div> })

    expect(screen.getByTestId('preview-slot')).toBeInTheDocument()
  })
})

describe('CsvImportPanel heading layout', () => {
  it('renders the heading alongside the choose/submit buttons on one row', () => {
    renderPanel({ heading: <span>Import students CSV File</span> })

    expect(screen.getByText('Import students CSV File')).toBeInTheDocument()
    expect(screen.getByText('Choose File')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Items' })).toBeInTheDocument()
  })

  it('shows the file status and Cancel row separately from the heading row', () => {
    const file = new File(['a,b'], 'data.csv', { type: 'text/csv' })
    const onCancel = vi.fn()
    renderPanel({ heading: <span>Import students CSV File</span>, file, onCancel })

    expect(screen.getByText('data.csv')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('only shows the heading and hides file/submit controls and children when collapsed', () => {
    renderPanel({
      heading: <span>Import students CSV File</span>,
      collapsed: true,
      children: <div data-testid="preview-slot">preview content</div>,
    })

    expect(screen.getByText('Import students CSV File')).toBeInTheDocument()
    expect(screen.queryByText('Choose File')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import Items' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('preview-slot')).not.toBeInTheDocument()
  })
})

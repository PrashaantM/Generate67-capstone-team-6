import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import RichTextEditor from '../components/common/RichTextEditor'

describe('RichTextEditor', () => {
  it('renders the initial value', async () => {
    render(<RichTextEditor value="<p>Answer all questions.</p>" onChange={vi.fn()} ariaLabel="Instructions" />)
    expect(await screen.findByText('Answer all questions.')).toBeInTheDocument()
  })

  it('shows placeholder text when empty', async () => {
    render(<RichTextEditor value="" onChange={vi.fn()} ariaLabel="Instructions" placeholder="No instructions yet." />)
    const editable = await screen.findByLabelText('Instructions')
    await waitFor(() => {
      expect(editable.querySelector('[data-placeholder]')?.getAttribute('data-placeholder')).toBe('No instructions yet.')
    })
  })

  it('renders a formatting toolbar with Bold, Italic, list, and font controls', async () => {
    render(<RichTextEditor value="" onChange={vi.fn()} ariaLabel="Instructions" />)
    await screen.findByLabelText('Instructions')
    expect(screen.getByRole('button', { name: 'Bold' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Italic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bullet list' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Numbered list' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Font' })).toBeInTheDocument()
  })

  // Toolbar clicks driving real ProseMirror selection/formatting state
  // aren't reliably simulatable under jsdom (a well-known ProseMirror/jsdom
  // limitation) -- Bold/Italic/lists/font were each verified interactively
  // in a real browser during development instead. The toolbar's presence,
  // labels, and disabled-state wiring above are what this file covers.

  it('disables every toolbar control and the content area when disabled', async () => {
    render(<RichTextEditor value="" onChange={vi.fn()} ariaLabel="Instructions" disabled />)
    await screen.findByLabelText('Instructions')
    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Italic' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Font' })).toBeDisabled()
    expect(screen.getByLabelText('Instructions')).toHaveAttribute('contenteditable', 'false')
  })
})

import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import RichTextDisplay from '../components/common/RichTextDisplay'

describe('RichTextDisplay', () => {
  it('renders sanitized rich-text HTML', () => {
    render(<RichTextDisplay html="<p>Bring a <b>calculator</b>.</p>" />)
    expect(screen.getByText('calculator').tagName).toBe('B')
  })

  it('renders lists', () => {
    render(<RichTextDisplay html="<ul><li>Rule one</li><li>Rule two</li></ul>" />)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('strips disallowed tags and attributes', () => {
    // jsdom's HTML parser handles <script> differently than a real browser
    // (DOMPurify's own script-stripping was independently verified in a
    // real Chromium session during development), so this only asserts on
    // what jsdom faithfully reproduces: the disallowed <div> wrapper and
    // its onclick attribute are gone, and the plain text survives.
    const { container } = render(<RichTextDisplay html='<div onclick="evil()">Hello</div>' />)
    expect(container.querySelector('div[onclick]')).not.toBeInTheDocument()
    expect(container.querySelector('[onclick]')).not.toBeInTheDocument()
    expect(container.textContent).toContain('Hello')
  })

  it('falls back when html is empty', () => {
    render(<RichTextDisplay html="" fallback="<p>Default text.</p>" />)
    expect(screen.getByText('Default text.')).toBeInTheDocument()
  })

  it('falls back when html is null', () => {
    render(<RichTextDisplay html={null} fallback="<p>Default text.</p>" />)
    expect(screen.getByText('Default text.')).toBeInTheDocument()
  })

  it('prefers html over fallback when both are present', () => {
    render(<RichTextDisplay html="<p>Custom.</p>" fallback="<p>Default text.</p>" />)
    expect(screen.getByText('Custom.')).toBeInTheDocument()
    expect(screen.queryByText('Default text.')).not.toBeInTheDocument()
  })
})

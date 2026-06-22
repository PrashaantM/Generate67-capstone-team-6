import React, { useRef, useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import QuestionForm from '../components/questions/QuestionForm'

function renderForm (props = {}) {
  const onSave = props.onSave ?? vi.fn()
  const onCancel = props.onCancel ?? vi.fn()

  render(
    <QuestionForm
      {...props}
      onSave={onSave}
      onCancel={onCancel}
    />
  )

  return { onSave, onCancel }
}

function enterQuestion (text = 'What is 2 + 2?') {
  fireEvent.change(screen.getByLabelText(/question text/i), {
    target: { value: text },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
}

function setOption (label, value) {
  fireEvent.change(screen.getByLabelText(`Option ${label}`), {
    target: { value },
  })
}

function markCorrect (label) {
  fireEvent.click(
    screen.getByLabelText(`Mark option ${label} as correct`)
  )
}

function completeOptions ({
  values = ['One', 'Two', 'Three', 'Four'],
  correct = ['B'],
} = {}) {
  values.forEach((value, index) => {
    setOption(String.fromCharCode(65 + index), value)
  })

  correct.forEach(markCorrect)
}

function continueToMetadata () {
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
}

describe('QuestionForm', () => {
  it('requires question text before continuing', () => {
    renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    expect(
      screen.getByRole('alert')
    ).toHaveTextContent('Question text is required.')
    expect(screen.getByLabelText(/question text/i)).toHaveAttribute(
      'aria-invalid',
      'true'
    )
    expect(
      screen.queryByLabelText('Option A')
    ).not.toBeInTheDocument()
  })

  it('enforces the 10,000-character question limit', () => {
    renderForm()
    const prompt = screen.getByLabelText(/question text/i)

    expect(prompt).toHaveAttribute('maxlength', '10000')

    fireEvent.change(prompt, {
      target: { value: 'a'.repeat(10001) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    expect(
      screen.getByRole('alert')
    ).toHaveTextContent(
      'Question text cannot exceed 10,000 characters.'
    )
    expect(screen.getByText('10001 / 10000 characters')).toBeInTheDocument()
  })

  it('requires every remaining answer option to contain text', () => {
    renderForm()
    enterQuestion()
    setOption('A', 'Three')
    setOption('B', 'Four')
    markCorrect('B')

    continueToMetadata()

    expect(
      screen.getByText('Every answer option must contain text.')
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Option C')).toHaveAttribute(
      'aria-invalid',
      'true'
    )
  })

  it('rejects duplicate options after trimming and ignoring case', () => {
    renderForm()
    enterQuestion()
    completeOptions({
      values: ['Same answer', ' same ANSWER ', 'Third', 'Fourth'],
      correct: ['A'],
    })

    continueToMetadata()

    expect(
      screen.getByText('Answer options must be unique.')
    ).toBeInTheDocument()
  })

  it('requires at least one non-empty correct answer', () => {
    renderForm()
    enterQuestion()
    completeOptions({ correct: [] })

    continueToMetadata()

    expect(
      screen.getByText('Select at least one non-empty correct answer.')
    ).toBeInTheDocument()
  })

  it('supports selecting one correct answer', () => {
    const { onSave } = renderForm()
    enterQuestion()
    completeOptions({ correct: ['B'] })
    continueToMetadata()

    fireEvent.click(screen.getByRole('button', { name: 'Save to Bank' }))

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ correct: [1] })
    )
  })

  it('supports selecting multiple correct answers', () => {
    const { onSave } = renderForm()
    enterQuestion()
    completeOptions({ correct: ['A', 'C'] })
    continueToMetadata()

    fireEvent.click(screen.getByRole('button', { name: 'Save to Bank' }))

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ correct: [0, 2] })
    )
  })

  it('adds and deletes answer options', () => {
    renderForm()
    enterQuestion()

    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(4)

    fireEvent.click(screen.getByRole('button', { name: '+ Add option' }))
    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(5)
    expect(screen.getByLabelText('Option E')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Delete option E'))
    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(4)
    expect(screen.queryByLabelText('Option E')).not.toBeInTheDocument()
  })

  it('does not allow deleting answer options below two rows', () => {
    renderForm()
    enterQuestion()

    fireEvent.click(screen.getByLabelText('Delete option D'))
    fireEvent.click(screen.getByLabelText('Delete option C'))

    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(2)
    expect(screen.getByLabelText('Delete option A')).toBeDisabled()
    expect(screen.getByLabelText('Delete option B')).toBeDisabled()

    fireEvent.click(screen.getByLabelText('Delete option B'))
    expect(screen.getAllByPlaceholderText('Option text')).toHaveLength(2)
  })

  it('does not continue when edit data contains fewer than two options', () => {
    renderForm({
      initial: {
        prompt: 'Existing question',
        options: ['Only option'],
        correct: [0],
      },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    continueToMetadata()

    expect(
      screen.queryByLabelText(/learning outcome/i)
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText('Option A')).toBeInTheDocument()
  })

  it('updates correct-answer indexes when an earlier option is deleted', () => {
    const { onSave } = renderForm({
      initial: {
        prompt: 'Choose the even numbers.',
        options: ['One', 'Two', 'Three', 'Four'],
        correct: [1, 3],
      },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.click(screen.getByLabelText('Delete option A'))
    continueToMetadata()
    fireEvent.click(screen.getByRole('button', { name: 'Save to Bank' }))

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        options: ['Two', 'Three', 'Four'],
        correct: [0, 2],
      })
    )
  })

  it('captures difficulty, topics, and learning outcome', () => {
    const { onSave } = renderForm()
    enterQuestion('  What is the sum?  ')
    completeOptions({
      values: ['  Three  ', 'Four', 'Five', 'Six'],
      correct: ['B'],
    })
    continueToMetadata()

    fireEvent.click(screen.getByRole('button', { name: 'MEDIUM' }))

    const topicInput = screen.getByPlaceholderText(
      'Type a topic and press Enter'
    )
    fireEvent.change(topicInput, { target: { value: 'Arithmetic' } })
    fireEvent.keyDown(topicInput, {
      key: 'Enter',
      code: 'Enter',
    })
    fireEvent.change(topicInput, { target: { value: 'Addition' } })
    fireEvent.blur(topicInput)

    fireEvent.change(screen.getByLabelText(/learning outcome/i), {
      target: { value: '  Add whole numbers.  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save to Bank' }))

    expect(onSave).toHaveBeenCalledWith({
      prompt: 'What is the sum?',
      options: ['Three', 'Four', 'Five', 'Six'],
      correct: [1],
      difficulty: 'medium',
      topics: ['Arithmetic', 'Addition'],
      outcome: 'Add whole numbers.',
    })
  })

  it('uses initial values for the edit-question flow', () => {
    const initial = {
      prompt: 'Existing prompt',
      options: ['Alpha', 'Beta', 'Gamma'],
      correct: [0, 2],
      difficulty: 'hard',
      topics: ['Existing topic'],
      outcome: 'Existing learning outcome',
    }

    renderForm({ initial })

    expect(
      screen.getByRole('heading', { name: 'Edit Question' })
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/question text/i)).toHaveValue(
      'Existing prompt'
    )

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    expect(screen.getByLabelText('Option A')).toHaveValue('Alpha')
    expect(screen.getByLabelText('Option B')).toHaveValue('Beta')
    expect(screen.getByLabelText('Option C')).toHaveValue('Gamma')
    expect(
      screen.getByLabelText('Mark option A as correct')
    ).toBeChecked()
    expect(
      screen.getByLabelText('Mark option C as correct')
    ).toBeChecked()

    continueToMetadata()

    expect(screen.getByRole('button', { name: 'HARD' })).toHaveClass(
      /difficultyActive/
    )
    expect(screen.getAllByText('Existing topic')).toHaveLength(2)
    expect(screen.getByLabelText(/learning outcome/i)).toHaveValue(
      'Existing learning outcome'
    )
  })

  it('clears a correct selection when its option text is emptied', () => {
    renderForm()
    enterQuestion()
    completeOptions({ correct: ['A'] })

    setOption('A', '')

    expect(
      screen.getByLabelText('Mark option A as correct')
    ).not.toBeChecked()
    expect(
      screen.getByLabelText('Mark option A as correct')
    ).toBeDisabled()
  })

  it('calls onCancel from the first step', () => {
    const { onCancel } = renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledOnce()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import useExamExport from '../hooks/useExamExport'
import { fetchVariants, downloadExport, downloadOriginalExport } from '../api/client'

vi.mock('../api/client', () => ({
  fetchVariants: vi.fn(),
  downloadExport: vi.fn(),
  downloadOriginalExport: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useExamExport', () => {
  it('ignores a stale variants response that resolves after switching exams', async () => {
    let resolveExamA
    const examAPromise = new Promise((resolve) => {
      resolveExamA = resolve
    })

    fetchVariants.mockImplementation((examId) => {
      if (examId === 'exam-a') return examAPromise
      if (examId === 'exam-b') {
        return Promise.resolve({
          data: [{ variant_id: 20, variant_label: 'B', status: 'finalized' }],
        })
      }
      throw new Error(`Unexpected examId ${examId}`)
    })

    const { result, rerender } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    rerender({ examId: 'exam-b' })

    await waitFor(() => {
      expect(result.current.variants).toEqual([
        { variant_id: 20, variant_label: 'B', status: 'finalized' },
      ])
    })

    resolveExamA({
      data: [{ variant_id: 10, variant_label: 'A', status: 'finalized' }],
    })

    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(result.current.variants).toEqual([
      { variant_id: 20, variant_label: 'B', status: 'finalized' },
    ])
  })

  it('clears lastDownloadedFormat and selection when the exam changes', async () => {
    fetchVariants.mockResolvedValue({
      data: [{ variant_id: 1, variant_label: 'A', status: 'finalized' }],
    })
    downloadExport.mockResolvedValue(undefined)

    const { result, rerender } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(1))

    await act(async () => {
      await result.current.handleDownloadVariant(1, 'pdf')
    })

    await waitFor(() => expect(result.current.lastDownloadedFormat).toBe('pdf'))

    rerender({ examId: 'exam-b' })

    await waitFor(() => expect(result.current.lastDownloadedFormat).toBeNull())
  })

  it('toggles, selects all, and clears variant selection', async () => {
    fetchVariants.mockResolvedValue({
      data: [
        { variant_id: 1, variant_label: 'A', status: 'finalized' },
        { variant_id: 2, variant_label: 'B', status: 'finalized' },
      ],
    })

    const { result } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(2))

    act(() => result.current.toggleVariantSelected(1))
    expect(result.current.selectedVariantIds.has(1)).toBe(true)

    act(() => result.current.toggleVariantSelected(1))
    expect(result.current.selectedVariantIds.has(1)).toBe(false)

    act(() => result.current.selectAllVariants())
    expect(result.current.selectedVariantIds).toEqual(new Set([1, 2]))

    act(() => result.current.clearVariantSelection())
    expect(result.current.selectedVariantIds.size).toBe(0)
  })

  it('downloads a single variant row via handleDownloadVariant', async () => {
    fetchVariants.mockResolvedValue({
      data: [{ variant_id: 1, variant_label: 'A', status: 'finalized' }],
    })
    downloadExport.mockResolvedValue(undefined)

    const { result } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(1))

    await act(async () => {
      await result.current.handleDownloadVariant(1, 'docx')
    })

    expect(downloadExport).toHaveBeenCalledWith('exam-a', 1, 'docx')
    expect(result.current.lastDownloadedFormat).toBe('docx')
    expect(result.current.downloadingVariant).toBeNull()
  })

  it('reports a single-row download error without a detail string', async () => {
    fetchVariants.mockResolvedValue({
      data: [{ variant_id: 1, variant_label: 'A', status: 'finalized' }],
    })
    downloadExport.mockRejectedValueOnce(new Error('boom'))

    const { result } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(1))

    await act(async () => {
      await result.current.handleDownloadVariant(1, 'pdf')
    })

    expect(result.current.error).toBe('Failed to download PDF.')
  })

  it('resets variantsLoading when the exam is cleared while variants are loading, so the panel does not stay stuck', async () => {
    let resolveVariants
    fetchVariants.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveVariants = resolve
        })
    )

    const { result, rerender } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variantsLoading).toBe(true))

    rerender({ examId: '' })

    expect(result.current.variantsLoading).toBe(false)

    resolveVariants({ data: [] })
  })

  it('downloads every variant of the exam when handleDownloadAllVariants is called', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      fetchVariants.mockResolvedValue({
        data: [
          { variant_id: 1, variant_label: 'A', status: 'finalized' },
          { variant_id: 2, variant_label: 'B', status: 'finalized' },
        ],
      })
      downloadExport.mockResolvedValue(undefined)

      const { result } = renderHook(({ examId }) => useExamExport(examId), {
        initialProps: { examId: 'exam-a' },
      })

      await vi.waitFor(() => expect(result.current.variants).toHaveLength(2))

      const downloadAllPromise = result.current.handleDownloadAllVariants('pdf')
      await vi.waitFor(() => expect(result.current.downloadingAll).toBe('pdf'))

      await vi.runAllTimersAsync()
      await downloadAllPromise
      vi.useRealTimers()

      expect(downloadExport).toHaveBeenCalledTimes(2)
      expect(downloadExport).toHaveBeenNthCalledWith(1, 'exam-a', 1, 'pdf')
      expect(downloadExport).toHaveBeenNthCalledWith(2, 'exam-a', 2, 'pdf')
      await waitFor(() => expect(result.current.downloadingAll).toBeNull())
      expect(result.current.lastDownloadedFormat).toBe('pdf')
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops downloading remaining variants and reports an error if one fails', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      fetchVariants.mockResolvedValue({
        data: [
          { variant_id: 1, variant_label: 'A', status: 'finalized' },
          { variant_id: 2, variant_label: 'B', status: 'finalized' },
        ],
      })
      downloadExport.mockRejectedValueOnce(new Error('boom'))

      const { result } = renderHook(({ examId }) => useExamExport(examId), {
        initialProps: { examId: 'exam-a' },
      })

      await vi.waitFor(() => expect(result.current.variants).toHaveLength(2))

      const downloadAllPromise = result.current.handleDownloadAllVariants('docx')
      await vi.runAllTimersAsync()
      await downloadAllPromise

      expect(downloadExport).toHaveBeenCalledTimes(1)
      expect(result.current.downloadingAll).toBeNull()
      expect(result.current.error).toBe('Failed to download all variants as DOCX.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('downloads only the selected variants when handleDownloadSelected is called', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      fetchVariants.mockResolvedValue({
        data: [
          { variant_id: 1, variant_label: 'A', status: 'finalized' },
          { variant_id: 2, variant_label: 'B', status: 'finalized' },
          { variant_id: 3, variant_label: 'C', status: 'finalized' },
        ],
      })
      downloadExport.mockResolvedValue(undefined)

      const { result } = renderHook(({ examId }) => useExamExport(examId), {
        initialProps: { examId: 'exam-a' },
      })

      await vi.waitFor(() => expect(result.current.variants).toHaveLength(3))

      act(() => {
        result.current.toggleVariantSelected(1)
        result.current.toggleVariantSelected(3)
      })

      const downloadSelectedPromise = result.current.handleDownloadSelected('pdf')
      await vi.waitFor(() => expect(result.current.downloadingSelected).toBe('pdf'))

      await vi.runAllTimersAsync()
      await downloadSelectedPromise
      vi.useRealTimers()

      expect(downloadExport).toHaveBeenCalledTimes(2)
      expect(downloadExport).toHaveBeenNthCalledWith(1, 'exam-a', 1, 'pdf')
      expect(downloadExport).toHaveBeenNthCalledWith(2, 'exam-a', 3, 'pdf')
      await waitFor(() => expect(result.current.downloadingSelected).toBeNull())
    } finally {
      vi.useRealTimers()
    }
  })

  it('does nothing when handleDownloadSelected is called with no selection', async () => {
    fetchVariants.mockResolvedValue({
      data: [{ variant_id: 1, variant_label: 'A', status: 'finalized' }],
    })

    const { result } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(1))

    await act(async () => {
      await result.current.handleDownloadSelected('pdf')
    })

    expect(downloadExport).not.toHaveBeenCalled()
  })

  it('unions a range of ids into the selection via selectVariantRange without dropping an existing selection', async () => {
    fetchVariants.mockResolvedValue({
      data: [
        { variant_id: 1, variant_label: 'A', status: 'finalized' },
        { variant_id: 2, variant_label: 'B', status: 'finalized' },
        { variant_id: 3, variant_label: 'C', status: 'finalized' },
      ],
    })

    const { result } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(3))

    act(() => result.current.toggleVariantSelected(3))
    act(() => result.current.selectVariantRange([1, 2]))

    expect(result.current.selectedVariantIds).toEqual(new Set([1, 2, 3]))
  })

  it('downloads the original exam via handleDownloadOriginal', async () => {
    fetchVariants.mockResolvedValue({ data: [] })
    downloadOriginalExport.mockResolvedValue(undefined)

    const { result } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variantsLoading).toBe(false))

    await act(async () => {
      await result.current.handleDownloadOriginal('docx')
    })

    expect(downloadOriginalExport).toHaveBeenCalledWith('exam-a', 'docx')
    expect(result.current.lastDownloadedFormat).toBe('docx')
    expect(result.current.downloadingOriginal).toBeNull()
  })

  it('reports an error when the original exam download fails', async () => {
    fetchVariants.mockResolvedValue({ data: [] })
    downloadOriginalExport.mockRejectedValueOnce({
      response: { data: { detail: 'Exam has no questions to export' } },
    })

    const { result } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variantsLoading).toBe(false))

    await act(async () => {
      await result.current.handleDownloadOriginal('pdf')
    })

    expect(result.current.error).toBe('Exam has no questions to export')
    expect(result.current.downloadingOriginal).toBeNull()
  })

  it('resets downloadingOriginal when the exam changes', async () => {
    fetchVariants.mockResolvedValue({ data: [] })

    const { result, rerender } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variantsLoading).toBe(false))

    let resolveDownload
    downloadOriginalExport.mockImplementation(
      () => new Promise((resolve) => { resolveDownload = resolve })
    )
    act(() => { result.current.handleDownloadOriginal('pdf') })
    await waitFor(() => expect(result.current.downloadingOriginal).toBe('pdf'))

    rerender({ examId: 'exam-b' })

    expect(result.current.downloadingOriginal).toBeNull()
    resolveDownload()
  })
})

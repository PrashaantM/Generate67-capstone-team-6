import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import useExamExport from '../hooks/useExamExport'
import { fetchVariants, downloadExport } from '../api/client'

vi.mock('../api/client', () => ({
  fetchVariants: vi.fn(),
  downloadExport: vi.fn(),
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

  it('clears lastDownloadedFormat when the exam changes', async () => {
    fetchVariants.mockResolvedValue({
      data: [{ variant_id: 1, variant_label: 'A', status: 'finalized' }],
    })
    downloadExport.mockResolvedValue(undefined)

    const { result, rerender } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(1))

    result.current.setSelectedVariantId(1)
    await waitFor(() => expect(result.current.selectedVariantId).toBe(1))
    await result.current.handleDownload('pdf')

    await waitFor(() => expect(result.current.lastDownloadedFormat).toBe('pdf'))

    rerender({ examId: 'exam-b' })

    await waitFor(() => expect(result.current.lastDownloadedFormat).toBeNull())
  })

  it('ignores a download that resolves after the exam has changed', async () => {
    let resolveDownload
    downloadExport.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDownload = resolve
        })
    )
    fetchVariants.mockResolvedValue({
      data: [{ variant_id: 1, variant_label: 'A', status: 'finalized' }],
    })

    const { result, rerender } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(1))

    result.current.setSelectedVariantId(1)
    await waitFor(() => expect(result.current.selectedVariantId).toBe(1))
    const downloadPromise = result.current.handleDownload('pdf')

    rerender({ examId: 'exam-b' })

    resolveDownload()
    await downloadPromise

    expect(result.current.lastDownloadedFormat).toBeNull()
  })

  it('resets downloading immediately when the exam changes during a pending download, so the new panel stays interactive', async () => {
    let resolveDownload
    downloadExport.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDownload = resolve
        })
    )
    fetchVariants.mockResolvedValue({
      data: [{ variant_id: 1, variant_label: 'A', status: 'finalized' }],
    })

    const { result, rerender } = renderHook(({ examId }) => useExamExport(examId), {
      initialProps: { examId: 'exam-a' },
    })

    await waitFor(() => expect(result.current.variants).toHaveLength(1))

    result.current.setSelectedVariantId(1)
    await waitFor(() => expect(result.current.selectedVariantId).toBe(1))
    result.current.handleDownload('pdf')

    await waitFor(() => expect(result.current.downloading).toBe('pdf'))

    rerender({ examId: 'exam-b' })

    expect(result.current.downloading).toBeNull()

    resolveDownload()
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
})

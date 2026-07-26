import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import useQuestionBankExport from '../hooks/useQuestionBankExport'
import { downloadQuestionBankExport } from '../api/client'

vi.mock('../api/client', () => ({
  downloadQuestionBankExport: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useQuestionBankExport', () => {
  it('defaults to AIKEN, active status, and txt extension', () => {
    const { result } = renderHook(() => useQuestionBankExport([471]))

    expect(result.current.format).toBe('aiken')
    expect(result.current.statusFilter).toBe('active')
    expect(result.current.extension).toBe('txt')
  })

  it('resets extension to txt when switching format away from Respondus', () => {
    const { result } = renderHook(() => useQuestionBankExport([471]))

    act(() => result.current.setFormat('respondus'))
    act(() => result.current.setExtension('docx'))
    expect(result.current.extension).toBe('docx')

    act(() => result.current.setFormat('aiken'))
    expect(result.current.extension).toBe('txt')
  })

  it('forces extension to txt for AIKEN/Blackboard even if extension state lingers', async () => {
    downloadQuestionBankExport.mockResolvedValueOnce()
    const { result } = renderHook(() => useQuestionBankExport([471]))

    await act(async () => result.current.handleExport())

    expect(downloadQuestionBankExport).toHaveBeenCalledWith(471, {
      format: 'aiken',
      status: 'active',
      extension: 'txt',
    })
  })

  it('passes the selected extension through for Respondus exports', async () => {
    downloadQuestionBankExport.mockResolvedValueOnce()
    const { result } = renderHook(() => useQuestionBankExport([471]))

    act(() => result.current.setFormat('respondus'))
    act(() => result.current.setExtension('csv'))
    act(() => result.current.setStatusFilter('all'))

    await act(async () => result.current.handleExport())

    expect(downloadQuestionBankExport).toHaveBeenCalledWith(471, {
      format: 'respondus',
      status: 'all',
      extension: 'csv',
    })
    expect(result.current.lastExported).toBe(true)
  })

  it('surfaces a backend error message on failure', async () => {
    downloadQuestionBankExport.mockRejectedValueOnce({
      response: { data: { detail: 'Question bank not found' } },
    })
    const { result } = renderHook(() => useQuestionBankExport([471]))

    await act(async () => result.current.handleExport())

    expect(result.current.error).toBe('Question bank not found')
    expect(result.current.lastExported).toBe(false)
  })

  it('downloads one file per bank, in order, for multiple bank IDs', async () => {
    downloadQuestionBankExport.mockResolvedValue()
    const { result } = renderHook(() => useQuestionBankExport([471, 472, 473]))

    const exportPromise = act(async () => {
      const promise = result.current.handleExport()
      await vi.runAllTimersAsync()
      await promise
    })
    await exportPromise

    expect(downloadQuestionBankExport).toHaveBeenCalledTimes(3)
    expect(downloadQuestionBankExport).toHaveBeenNthCalledWith(1, 471, expect.any(Object))
    expect(downloadQuestionBankExport).toHaveBeenNthCalledWith(2, 472, expect.any(Object))
    expect(downloadQuestionBankExport).toHaveBeenNthCalledWith(3, 473, expect.any(Object))
    expect(result.current.lastExported).toBe(true)
  })

  it('does nothing when there are no bank IDs to export', async () => {
    const { result } = renderHook(() => useQuestionBankExport([]))

    await act(async () => result.current.handleExport())

    expect(downloadQuestionBankExport).not.toHaveBeenCalled()
  })
})

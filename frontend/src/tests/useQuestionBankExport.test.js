import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import useQuestionBankExport from '../hooks/useQuestionBankExport'
import { downloadQuestionBankExport, downloadQuestionBankExportBulk } from '../api/client'

vi.mock('../api/client', () => ({
  downloadQuestionBankExport: vi.fn(),
  downloadQuestionBankExportBulk: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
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

  it('defaults extension to pdf when switching to Printable', () => {
    const { result } = renderHook(() => useQuestionBankExport([471]))

    act(() => result.current.setFormat('printable'))

    expect(result.current.extension).toBe('pdf')
  })

  it('passes the selected extension through for Printable exports', async () => {
    downloadQuestionBankExport.mockResolvedValueOnce()
    const { result } = renderHook(() => useQuestionBankExport([471]))

    act(() => result.current.setFormat('printable'))
    act(() => result.current.setExtension('docx'))

    await act(async () => result.current.handleExport())

    expect(downloadQuestionBankExport).toHaveBeenCalledWith(471, {
      format: 'printable',
      status: 'active',
      extension: 'docx',
    })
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

  it('uses the single-bank download for exactly one bank ID', async () => {
    downloadQuestionBankExport.mockResolvedValueOnce()
    const { result } = renderHook(() => useQuestionBankExport([471]))

    await act(async () => result.current.handleExport())

    expect(downloadQuestionBankExport).toHaveBeenCalledTimes(1)
    expect(downloadQuestionBankExportBulk).not.toHaveBeenCalled()
  })

  it('uses the bulk zip download for multiple bank IDs', async () => {
    downloadQuestionBankExportBulk.mockResolvedValueOnce()
    const { result } = renderHook(() => useQuestionBankExport([471, 472, 473], 9))

    await act(async () => result.current.handleExport())

    expect(downloadQuestionBankExportBulk).toHaveBeenCalledTimes(1)
    expect(downloadQuestionBankExportBulk).toHaveBeenCalledWith(9, [471, 472, 473], {
      format: 'aiken',
      status: 'active',
      extension: 'txt',
    })
    expect(downloadQuestionBankExport).not.toHaveBeenCalled()
    expect(result.current.lastExported).toBe(true)
  })

  it('surfaces a backend error message when the bulk download fails', async () => {
    downloadQuestionBankExportBulk.mockRejectedValueOnce({
      response: { data: { detail: 'Question bank not found: 472' } },
    })
    const { result } = renderHook(() => useQuestionBankExport([471, 472], 9))

    await act(async () => result.current.handleExport())

    expect(result.current.error).toBe('Question bank not found: 472')
    expect(result.current.lastExported).toBe(false)
  })

  it('does nothing when there are no bank IDs to export', async () => {
    const { result } = renderHook(() => useQuestionBankExport([]))

    await act(async () => result.current.handleExport())

    expect(downloadQuestionBankExport).not.toHaveBeenCalled()
    expect(downloadQuestionBankExportBulk).not.toHaveBeenCalled()
  })
})

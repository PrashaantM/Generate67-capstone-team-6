import { useEffect, useRef, useState } from 'react'
import { downloadQuestionBankExport, downloadQuestionBankExportBulk } from '../api/client'

const SUCCESS_MESSAGE_TIMEOUT_MS = 5000

export default function useQuestionBankExport (bankIds, courseId) {
  const [format, setFormat] = useState('aiken')
  const [statusFilter, setStatusFilter] = useState('active')
  const [extension, setExtension] = useState('txt')
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [lastExported, setLastExported] = useState(false)
  const successTimeoutRef = useRef(null)

  useEffect(() => () => clearTimeout(successTimeoutRef.current), [])

  function setFormatAndResetExtension (nextFormat) {
    setFormat(nextFormat)
    setExtension('txt')
  }

  async function handleExport () {
    if (bankIds.length === 0) return

    setDownloading(true)
    setError('')
    setLastExported(false)
    clearTimeout(successTimeoutRef.current)

    const options = {
      format,
      status: statusFilter,
      extension: format === 'respondus' ? extension : 'txt',
    }

    try {
      if (bankIds.length === 1) {
        await downloadQuestionBankExport(bankIds[0], options)
      } else {
        await downloadQuestionBankExportBulk(courseId, bankIds, options)
      }
      setLastExported(true)
      successTimeoutRef.current = setTimeout(() => setLastExported(false), SUCCESS_MESSAGE_TIMEOUT_MS)
    } catch (requestError) {
      const detail = requestError.response?.data?.detail
      setError(typeof detail === 'string' ? detail : 'Failed to export question bank.')
    } finally {
      setDownloading(false)
    }
  }

  return {
    format,
    setFormat: setFormatAndResetExtension,
    statusFilter,
    setStatusFilter,
    extension,
    setExtension,
    downloading,
    error,
    lastExported,
    handleExport,
  }
}

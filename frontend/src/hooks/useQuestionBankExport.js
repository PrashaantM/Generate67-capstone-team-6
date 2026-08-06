import { useEffect, useRef, useState } from 'react'
import { downloadQuestionBankExport, downloadQuestionBankExportBulk } from '../api/client'

const SUCCESS_MESSAGE_TIMEOUT_MS = 5000

// Formats with more than one extension choice -- everything else is always
// sent as 'txt' regardless of what `extension` state currently holds.
const EXTENSION_AWARE_FORMATS = new Set(['respondus', 'printable'])
const DEFAULT_EXTENSION_BY_FORMAT = { respondus: 'txt', printable: 'pdf' }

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
    setExtension(DEFAULT_EXTENSION_BY_FORMAT[nextFormat] || 'txt')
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
      extension: EXTENSION_AWARE_FORMATS.has(format) ? extension : 'txt',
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

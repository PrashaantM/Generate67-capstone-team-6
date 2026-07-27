import { useState } from 'react'
import { downloadQuestionBankExport, downloadQuestionBankExportBulk } from '../api/client'

export default function useQuestionBankExport (bankIds, courseId) {
  const [format, setFormat] = useState('aiken')
  const [statusFilter, setStatusFilter] = useState('active')
  const [extension, setExtension] = useState('txt')
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [lastExported, setLastExported] = useState(false)

  function setFormatAndResetExtension (nextFormat) {
    setFormat(nextFormat)
    setExtension('txt')
  }

  async function handleExport () {
    if (bankIds.length === 0) return

    setDownloading(true)
    setError('')
    setLastExported(false)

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

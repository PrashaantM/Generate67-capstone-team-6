import { useState } from 'react'
import { downloadQuestionBankExport } from '../api/client'

export default function useQuestionBankExport (bankId) {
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
    setDownloading(true)
    setError('')
    setLastExported(false)

    try {
      await downloadQuestionBankExport(bankId, {
        format,
        status: statusFilter,
        extension: format === 'respondus' ? extension : 'txt',
      })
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

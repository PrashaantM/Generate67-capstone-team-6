import { useState } from 'react'
import { downloadQuestionBankExport } from '../api/client'

function wait (ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export default function useQuestionBankExport (bankIds) {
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
      for (const [index, bankId] of bankIds.entries()) {
        if (index > 0) {
          // lets the browser register each download as its own user-triggered request
          // eslint-disable-next-line no-await-in-loop
          await wait(400)
        }
        // eslint-disable-next-line no-await-in-loop
        await downloadQuestionBankExport(bankId, options)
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

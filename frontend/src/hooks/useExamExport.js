import { useCallback, useEffect, useState } from 'react'
import { downloadExport, fetchVariants } from '../api/client'

export default function useExamExport (examId) {
  const [variants, setVariants] = useState([])
  const [variantsLoading, setVariantsLoading] = useState(false)
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [downloading, setDownloading] = useState(null)
  const [error, setError] = useState('')
  const [lastDownloadedFormat, setLastDownloadedFormat] = useState(null)

  const loadVariants = useCallback(() => {
    if (!examId) return

    setVariantsLoading(true)
    setError('')

    fetchVariants(examId)
      .then(response => {
        if (response.data.length === 0) {
          setError('This exam has no generated variants yet. Generate variants first.')
        }
        setVariants(response.data)
      })
      .catch(() => setError('Failed to load variants for this exam.'))
      .finally(() => setVariantsLoading(false))
  }, [examId])

  useEffect(() => {
    setSelectedVariantId('')
    setVariants([])
    setError('')
    loadVariants()
  }, [loadVariants])

  async function handleDownload (format) {
    if (!selectedVariantId) return

    setDownloading(format)
    setError('')
    setLastDownloadedFormat(null)

    try {
      await downloadExport(examId, selectedVariantId, format)
      setLastDownloadedFormat(format)
    } catch (requestError) {
      const detail = requestError.response?.data?.detail
      setError(typeof detail === 'string' ? detail : `Failed to download ${format.toUpperCase()}.`)
    } finally {
      setDownloading(null)
    }
  }

  return {
    variants,
    variantsLoading,
    selectedVariantId,
    setSelectedVariantId,
    downloading,
    error,
    lastDownloadedFormat,
    handleDownload,
    reloadVariants: loadVariants,
  }
}

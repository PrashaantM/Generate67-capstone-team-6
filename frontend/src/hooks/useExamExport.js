import { useCallback, useEffect, useRef, useState } from 'react'
import { downloadExport, fetchVariants } from '../api/client'

export default function useExamExport (examId) {
  const [variants, setVariants] = useState([])
  const [variantsLoading, setVariantsLoading] = useState(false)
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [downloading, setDownloading] = useState(null)
  const [error, setError] = useState('')
  const [lastDownloadedFormat, setLastDownloadedFormat] = useState(null)

  const requestIdRef = useRef(0)

  const loadVariants = useCallback(() => {
    if (!examId) return

    const requestId = requestIdRef.current

    setVariantsLoading(true)
    setError('')

    fetchVariants(examId)
      .then(response => {
        if (requestId !== requestIdRef.current) return
        if (response.data.length === 0) {
          setError('This exam has no generated variants yet. Generate variants first.')
        }
        setVariants(response.data)
      })
      .catch(() => {
        if (requestId !== requestIdRef.current) return
        setError('Failed to load variants for this exam.')
      })
      .finally(() => {
        if (requestId !== requestIdRef.current) return
        setVariantsLoading(false)
      })
  }, [examId])

  useEffect(() => {
    requestIdRef.current += 1
    setSelectedVariantId('')
    setVariants([])
    setError('')
    setLastDownloadedFormat(null)
    setVariantsLoading(false)
    setDownloading(null)
    loadVariants()
  }, [loadVariants])

  async function handleDownload (format) {
    if (!selectedVariantId) return

    const requestId = requestIdRef.current

    setDownloading(format)
    setError('')
    setLastDownloadedFormat(null)

    try {
      await downloadExport(examId, selectedVariantId, format)
      if (requestId !== requestIdRef.current) return
      setLastDownloadedFormat(format)
    } catch (requestError) {
      if (requestId !== requestIdRef.current) return
      const detail = requestError.response?.data?.detail
      setError(typeof detail === 'string' ? detail : `Failed to download ${format.toUpperCase()}.`)
    } finally {
      if (requestId === requestIdRef.current) {
        setDownloading(null)
      }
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

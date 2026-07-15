import { useCallback, useEffect, useRef, useState } from 'react'
import { downloadExport, fetchVariants } from '../api/client'

function wait (ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export default function useExamExport (examId) {
  const [variants, setVariants] = useState([])
  const [variantsLoading, setVariantsLoading] = useState(false)
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [downloading, setDownloading] = useState(null)
  const [downloadingAll, setDownloadingAll] = useState(null)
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
    setDownloadingAll(null)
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

  async function handleDownloadAllVariants (format) {
    if (variants.length === 0 || downloadingAll) return

    const requestId = requestIdRef.current

    setDownloadingAll(format)
    setError('')
    setLastDownloadedFormat(null)

    try {
      for (const variant of variants) {
        if (requestId !== requestIdRef.current) return
        // eslint-disable-next-line no-await-in-loop
        await downloadExport(examId, variant.variant_id, format)
        // eslint-disable-next-line no-await-in-loop
        await wait(400) // lets the browser register each download as its own user-triggered request
      }
      if (requestId !== requestIdRef.current) return
      setLastDownloadedFormat(format)
    } catch (requestError) {
      if (requestId !== requestIdRef.current) return
      const detail = requestError.response?.data?.detail
      setError(typeof detail === 'string' ? detail : `Failed to download all variants as ${format.toUpperCase()}.`)
    } finally {
      if (requestId === requestIdRef.current) {
        setDownloadingAll(null)
      }
    }
  }

  return {
    variants,
    variantsLoading,
    selectedVariantId,
    setSelectedVariantId,
    downloading,
    downloadingAll,
    handleDownloadAllVariants,
    error,
    lastDownloadedFormat,
    handleDownload,
    reloadVariants: loadVariants,
  }
}

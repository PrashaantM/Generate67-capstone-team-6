import { useCallback, useEffect, useRef, useState } from 'react'
import { downloadExport, downloadOriginalExport, fetchVariants } from '../api/client'

function wait (ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// Drives the Exports page's per-exam variant list: loading the variants,
// tracking which rows are checked, and the three ways to download them
// (a single row's own Export button, "Export selected", "Export All").
export default function useExamExport (examId) {
  const [variants, setVariants] = useState([])
  const [variantsLoading, setVariantsLoading] = useState(false)
  const [selectedVariantIds, setSelectedVariantIds] = useState(() => new Set())
  // Single-row export in progress, e.g. { variantId: 3, format: 'pdf' } --
  // an object (not two separate pieces of state) so a row can tell whether
  // it specifically is the one downloading versus some other row.
  const [downloadingVariant, setDownloadingVariant] = useState(null)
  const [downloadingSelected, setDownloadingSelected] = useState(null)
  const [downloadingAll, setDownloadingAll] = useState(null)
  // Format string ('pdf' | 'docx') while an Export Original download is in
  // flight, null otherwise -- the original exam isn't a row in `variants`,
  // so it needs its own busy flag rather than reusing downloadingVariant.
  const [downloadingOriginal, setDownloadingOriginal] = useState(null)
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
    setSelectedVariantIds(new Set())
    setVariants([])
    setError('')
    setLastDownloadedFormat(null)
    setVariantsLoading(false)
    setDownloadingVariant(null)
    setDownloadingSelected(null)
    setDownloadingAll(null)
    setDownloadingOriginal(null)
    loadVariants()
  }, [loadVariants])

  function toggleVariantSelected (variantId) {
    setSelectedVariantIds(current => {
      const next = new Set(current)
      if (next.has(variantId)) next.delete(variantId)
      else next.add(variantId)
      return next
    })
  }

  function selectAllVariants () {
    setSelectedVariantIds(new Set(variants.map(variant => variant.variant_id)))
  }

  // Adds every id in `variantIds` to the selection (union, not toggle) --
  // backs shift-click range-select on the variant table, where every row
  // between the last click and this one should end up selected regardless
  // of whether it already was.
  function selectVariantRange (variantIds) {
    setSelectedVariantIds(current => new Set([...current, ...variantIds]))
  }

  function clearVariantSelection () {
    setSelectedVariantIds(new Set())
  }

  async function handleDownloadOriginal (format) {
    const requestId = requestIdRef.current

    setDownloadingOriginal(format)
    setError('')
    setLastDownloadedFormat(null)

    try {
      await downloadOriginalExport(examId, format)
      if (requestId !== requestIdRef.current) return
      setLastDownloadedFormat(format)
    } catch (requestError) {
      if (requestId !== requestIdRef.current) return
      const detail = requestError.response?.data?.detail
      setError(typeof detail === 'string' ? detail : `Failed to download the original exam as ${format.toUpperCase()}.`)
    } finally {
      if (requestId === requestIdRef.current) {
        setDownloadingOriginal(null)
      }
    }
  }

  async function handleDownloadVariant (variantId, format) {
    const requestId = requestIdRef.current

    setDownloadingVariant({ variantId, format })
    setError('')
    setLastDownloadedFormat(null)

    try {
      await downloadExport(examId, variantId, format)
      if (requestId !== requestIdRef.current) return
      setLastDownloadedFormat(format)
    } catch (requestError) {
      if (requestId !== requestIdRef.current) return
      const detail = requestError.response?.data?.detail
      setError(typeof detail === 'string' ? detail : `Failed to download ${format.toUpperCase()}.`)
    } finally {
      if (requestId === requestIdRef.current) {
        setDownloadingVariant(null)
      }
    }
  }

  async function downloadVariantBatch (variantList, format, setBusy, describeFailure) {
    if (variantList.length === 0) return

    const requestId = requestIdRef.current

    setBusy(format)
    setError('')
    setLastDownloadedFormat(null)

    try {
      for (const variant of variantList) {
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
      setError(typeof detail === 'string' ? detail : describeFailure(format))
    } finally {
      if (requestId === requestIdRef.current) {
        setBusy(null)
      }
    }
  }

  function handleDownloadSelected (format) {
    const selected = variants.filter(variant => selectedVariantIds.has(variant.variant_id))
    return downloadVariantBatch(
      selected,
      format,
      setDownloadingSelected,
      (fmt) => `Failed to download the selected variants as ${fmt.toUpperCase()}.`
    )
  }

  function handleDownloadAllVariants (format) {
    return downloadVariantBatch(
      variants,
      format,
      setDownloadingAll,
      (fmt) => `Failed to download all variants as ${fmt.toUpperCase()}.`
    )
  }

  return {
    variants,
    variantsLoading,
    selectedVariantIds,
    toggleVariantSelected,
    selectAllVariants,
    selectVariantRange,
    clearVariantSelection,
    downloadingVariant,
    downloadingSelected,
    downloadingAll,
    downloadingOriginal,
    handleDownloadVariant,
    handleDownloadSelected,
    handleDownloadAllVariants,
    handleDownloadOriginal,
    error,
    lastDownloadedFormat,
    reloadVariants: loadVariants,
  }
}

import { useEffect } from 'react'

function elementOf (item) {
  if (!item) return null
  return 'current' in item ? item.current : item
}

// Shared close-on-click-outside / close-on-Escape behavior for popovers.
// `containers` is a list of refs (or raw elements) whose descendants should
// NOT trigger a close — e.g. the popover card itself plus whatever anchor
// toggled it open.
export default function usePopoverDismiss (open, onClose, containers) {
  useEffect(() => {
    if (!open) return undefined

    function handlePointerDown (event) {
      const isInside = containers.some((item) => elementOf(item)?.contains(event.target))
      if (isInside) return
      onClose()
    }

    function handleKeyDown (event) {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
    // containers is expected to be a fresh array each render; only identity
    // of open/onClose should re-attach the listeners.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose])
}

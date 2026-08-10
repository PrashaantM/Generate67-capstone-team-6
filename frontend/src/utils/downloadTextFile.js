// Hands a string to the browser as a file download. Shared by every "download
// a starter file" button so the object-URL lifetime is handled in one place.
export function downloadTextFile (content, filename, mimeType) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

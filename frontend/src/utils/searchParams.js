/**
 * Merge a single query-string key into the current search params.
 * Matches the CourseDetail offering pattern so updates do not wipe sibling params.
 */
export function updateSearchParam(
  searchParams,
  setSearchParams,
  key,
  value,
  options = { replace: true },
) {
  const next = new URLSearchParams(searchParams)

  if (value == null || value === '') {
    next.delete(key)
  } else {
    next.set(key, String(value))
  }

  setSearchParams(next, options)
}

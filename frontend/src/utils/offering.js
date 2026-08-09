// Shared label formatting for course offerings (term + year + section).
export function formatOfferingLabel (offering) {
  return `${offering.term} ${offering.year} · Section ${offering.section}`
}

// The academic year an offering runs through, derived from its start/end
// dates when available (e.g. a Winter term spanning Sep 2024 - Apr 2025
// reads "2024-2025"). Falls back to the single `year` field when dates
// aren't set, since offerings created without a term template may not have
// them.
export function formatOfferingYearRange (offering) {
  const startYear = offering.start_date ? new Date(offering.start_date).getFullYear() : null
  const endYear = offering.end_date ? new Date(offering.end_date).getFullYear() : null
  if (startYear && endYear && startYear !== endYear) return `${startYear}-${endYear}`
  return String(startYear || endYear || offering.year)
}

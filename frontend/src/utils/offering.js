// Shared label formatting for course offerings (term + year + section).
export function formatOfferingLabel (offering) {
  return `${offering.term} ${offering.year} · Section ${offering.section}`
}

// Offering dates come off a DATE column as plain 'YYYY-MM-DD' strings, and
// `new Date('2025-01-01')` parses those as UTC midnight. getFullYear() then
// reads them back in local time, so anywhere behind UTC (Vancouver included)
// a Jan 1 date reports the *previous* year. Take the year off the string
// instead, and only fall back to Date parsing for anything else.
function offeringYear (value) {
  if (!value) return null
  const isoMatch = /^(\d{4})-\d{2}-\d{2}/.exec(String(value))
  if (isoMatch) return Number(isoMatch[1])
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.getFullYear()
}

// The academic year an offering runs through, derived from its start/end
// dates when available (e.g. a Winter term spanning Sep 2024 - Apr 2025
// reads "2024-2025"). Falls back to the single `year` field when dates
// aren't set, since offerings created without a term template may not have
// them.
export function formatOfferingYearRange (offering) {
  const startYear = offeringYear(offering.start_date)
  const endYear = offeringYear(offering.end_date)
  if (startYear && endYear && startYear !== endYear) return `${startYear}-${endYear}`
  return String(startYear || endYear || offering.year)
}

// Shared label formatting for course offerings (term + year + section).
export function formatOfferingLabel (offering) {
  return `${offering.term} ${offering.year} · Section ${offering.section}`
}

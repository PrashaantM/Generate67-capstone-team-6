// "Remember me" persists the session in localStorage instead of the default
// sessionStorage, so both have to be checked. Lives here rather than in the
// api client so components can read it without importing that module (tests
// routinely replace the client wholesale).
export function getStoredToken () {
  return localStorage.getItem('token') ?? sessionStorage.getItem('token')
}

export function storedTokenRole () {
  return decodeJwtPayload(getStoredToken() ?? '')?.role ?? null
}

export function decodeJwtPayload (token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = part.padEnd(Math.ceil(part.length / 4) * 4, '=')
    return JSON.parse(atob(padded))
  } catch {
    return null
  }
}

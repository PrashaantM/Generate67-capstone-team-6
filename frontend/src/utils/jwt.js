// "Remember me" persists the session in localStorage instead of the default
// sessionStorage, so both have to be checked. Lives here rather than in the
// api client so components can read it without importing that module (tests
// routinely replace the client wholesale).
//
// Order must match AuthContext's readStored: sessionStorage first, because
// localStorage is shared across tabs. Reading localStorage first meant a tab
// logged in as B (sessionStorage) sent every request as the remembered account
// A from another tab -- the UI showing one user while the API answered as
// another, up to and including recording A's legal notice acceptance.
export function getStoredToken () {
  return sessionStorage.getItem('token') ?? localStorage.getItem('token')
}

export function storedTokenRole () {
  return decodeJwtPayload(getStoredToken() ?? '')?.role ?? null
}

// The signed-in user's own id, for telling their own work apart from a
// colleague's. A number, because the claim is a string in the token and the
// ids it is compared against come back from the API as numbers.
export function storedTokenUserId () {
  const sub = decodeJwtPayload(getStoredToken() ?? '')?.sub
  return sub == null ? null : Number(sub)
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

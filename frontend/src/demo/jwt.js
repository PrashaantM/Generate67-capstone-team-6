// Fake JWT for the GitHub Pages demo build. There is no server to sign
// anything, so this only needs to satisfy the frontend's own decoder
// (src/utils/jwt.js just base64url-decodes the payload segment -- it never
// verifies a signature), not any real JWT library.

function base64UrlEncode(obj) {
  const json = JSON.stringify(obj)
  const b64 = btoa(unescape(encodeURIComponent(json)))
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function issueDemoToken(user) {
  const header = base64UrlEncode({ alg: 'none', typ: 'JWT' })
  const payload = base64UrlEncode({
    sub: String(user.user_id),
    role: user.role,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
  })
  return `${header}.${payload}.demo-signature`
}

export function decodeDemoToken(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = part.padEnd(Math.ceil(part.length / 4) * 4, '=')
    return JSON.parse(decodeURIComponent(escape(atob(padded))))
  } catch {
    return null
  }
}

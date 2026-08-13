// Tiny path-matching router for the demo's fake axios adapter. Not a general
// library -- just enough to match this app's REST-ish `/foo/:id/bar` URLs.

const routes = []

function compile(path) {
  const paramNames = []
  const pattern = path
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:(\w+)/g, (_, name) => {
      paramNames.push(name)
      return '([^/]+)'
    })
  return { regex: new RegExp(`^${pattern}/?$`), paramNames }
}

export function on(method, path, handler) {
  const { regex, paramNames } = compile(path)
  routes.push({ method: method.toLowerCase(), regex, paramNames, handler })
}

export function match(method, pathname) {
  const m = method.toLowerCase()
  for (const route of routes) {
    if (route.method !== m) continue
    const result = route.regex.exec(pathname)
    if (!result) continue
    const params = {}
    route.paramNames.forEach((name, i) => {
      params[name] = decodeURIComponent(result[i + 1])
    })
    return { handler: route.handler, params }
  }
  return null
}

// Not axios-shaped on purpose (no `.response`) -- the adapter always catches
// this and rewraps it into a real axios-shaped rejection, so client code
// (which checks `error.response.status` / `error.response.data.detail`)
// never sees this class directly.
export class MockApiError extends Error {
  constructor(status, data, message) {
    super(message || (typeof data?.detail === 'string' ? data.detail : `Demo API error ${status}`))
    this.status = status
    this.data = data
  }
}

export function fail(status, detailOrData) {
  const data = typeof detailOrData === 'string' ? { detail: detailOrData } : detailOrData
  throw new MockApiError(status, data)
}

import client from '../api/client'
import { match } from './router'
import { decodeDemoToken } from './jwt'
import { getState } from './store'
import { registerAuthRoutes } from './handlers/auth'
import { registerCourseRoutes } from './handlers/courses'
import { registerLabelRoutes } from './handlers/labels'
import { registerBankRoutes } from './handlers/banks'
import { registerExamRoutes } from './handlers/exams'
import { registerVariantRoutes } from './handlers/variants'
import { registerGradingRoutes } from './handlers/grading'
import { registerResultsRoutes } from './handlers/results'
import { registerReportRoutes } from './handlers/reports'
import { registerAdminRoutes } from './handlers/admin'

let installed = false

function registerAllRoutes() {
  registerAuthRoutes()
  registerCourseRoutes()
  registerLabelRoutes()
  registerBankRoutes()
  registerExamRoutes()
  registerVariantRoutes()
  registerGradingRoutes()
  registerResultsRoutes()
  registerReportRoutes()
  registerAdminRoutes()
}

function parseUrl(config) {
  const raw = config.url || ''
  const [pathname, rawQuery] = raw.split('?')
  const query = {}
  if (rawQuery) {
    new URLSearchParams(rawQuery).forEach((value, key) => {
      query[key] = value
    })
  }
  if (config.params) {
    Object.entries(config.params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) query[key] = String(value)
    })
  }
  return { pathname, query }
}

function parseBody(data) {
  if (data == null) return {}
  if (typeof FormData !== 'undefined' && data instanceof FormData) return data
  if (typeof data === 'string') {
    try {
      return JSON.parse(data)
    } catch {
      return {}
    }
  }
  return data
}

function getAuth(config) {
  const headers = config.headers
  const raw = typeof headers?.get === 'function' ? headers.get('Authorization') : headers?.Authorization
  if (!raw) return null
  const token = String(raw).replace(/^Bearer\s+/i, '')
  const payload = decodeDemoToken(token)
  if (!payload) return null
  const user = getState().users.find((u) => u.user_id === Number(payload.sub))
  if (!user) return null
  return { user_id: user.user_id, role: user.role, email: user.email }
}

class DemoApiError extends Error {
  constructor(config, status, data) {
    const message = typeof data?.detail === 'string' ? data.detail : `Demo API request failed (${status})`
    super(message)
    this.isAxiosError = true
    this.config = config
    this.request = {}
    this.response = { data, status, statusText: message, headers: {}, config }
  }
  toJSON() {
    return { message: this.message }
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function demoAdapter(config) {
  await delay(120 + Math.random() * 180)

  const method = (config.method || 'get').toLowerCase()
  const { pathname, query } = parseUrl(config)
  const found = match(method, pathname)

  if (!found) {
    throw new DemoApiError(config, 404, { detail: `This endpoint isn't wired up in the GitHub Pages demo (${method.toUpperCase()} ${pathname}).` })
  }

  const body = parseBody(config.data)
  const auth = getAuth(config)

  try {
    const result = await found.handler({ params: found.params, query, body, auth, config })
    return {
      data: result.data,
      status: result.status ?? 200,
      statusText: 'OK',
      headers: result.headers ?? {},
      config,
      request: {},
    }
  } catch (err) {
    if (err && err.isAxiosError) throw err
    if (err && typeof err.status === 'number') {
      throw new DemoApiError(config, err.status, err.data)
    }
    throw new DemoApiError(config, 500, { detail: `Demo mode error: ${err?.message ?? 'unknown error'}` })
  }
}

export function installDemoApi() {
  if (installed) return
  installed = true
  registerAllRoutes()
  client.defaults.adapter = demoAdapter
}

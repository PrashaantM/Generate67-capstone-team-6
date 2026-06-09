import { it, expect, beforeEach, vi } from 'vitest'
import client, { setUnauthorizedHandler } from '../api/client'

// Access the interceptor handlers registered when client.js was first imported
const reqHandler  = client.interceptors.request.handlers[0].fulfilled
const resSuccess  = client.interceptors.response.handlers[0].fulfilled
const resError    = client.interceptors.response.handlers[0].rejected

beforeEach(() => {
  localStorage.clear()
  setUnauthorizedHandler(null)
})

// --- request interceptor ---

it('authorization header attached when token exists', () => {
  localStorage.setItem('token', 'my-token')
  const result = reqHandler({ headers: {} })
  expect(result.headers.Authorization).toBe('Bearer my-token')
})

it('authorization header not attached when token absent', () => {
  const result = reqHandler({ headers: {} })
  expect(result.headers.Authorization).toBeUndefined()
})

// --- response interceptor: success ---

it('200 responses handled correctly', async () => {
  const response = { status: 200, data: { ok: true } }
  expect(await resSuccess(response)).toEqual(response)
})

// --- response interceptor: 401 ---

it('401 responses trigger logout', async () => {
  const handler = vi.fn()
  setUnauthorizedHandler(handler)
  await expect(resError({ response: { status: 401 } })).rejects.toBeDefined()
  expect(handler).toHaveBeenCalledOnce()
})

it('logout redirects correctly', async () => {
  let redirectTo = null
  setUnauthorizedHandler(() => { redirectTo = '/login' })
  await expect(resError({ response: { status: 401 } })).rejects.toBeDefined()
  expect(redirectTo).toBe('/login')
})

it('401 responses redirect to login', async () => {
  let redirectTo = null
  setUnauthorizedHandler(() => { redirectTo = '/login' })
  await expect(resError({ response: { status: 401 } })).rejects.toBeDefined()
  expect(redirectTo).toBe('/login')
})

// --- response interceptor: errors ---

it('network errors handled gracefully', async () => {
  await expect(resError(new Error('Network Error'))).rejects.toThrow('Network Error')
})

it('server errors propagated correctly', async () => {
  const err = { response: { status: 500, data: 'Internal Server Error' } }
  await expect(resError(err)).rejects.toEqual(err)
})

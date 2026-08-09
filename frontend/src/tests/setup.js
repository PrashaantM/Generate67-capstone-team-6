import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { configure } from '@testing-library/dom'
import { afterEach } from 'vitest'

// Routes are React.lazy-loaded (see App.jsx); the first test in a full run
// to touch a given route's chunk pays a real dynamic-import/compile cost
// that can occasionally exceed the default 1000ms findBy/waitFor timeout
// under full-suite CPU contention, causing flaky (not actually broken)
// failures. Give async queries more headroom.
configure({ asyncUtilTimeout: 5000 })

class StorageMock {
  constructor() {
    this.store = {}
  }

  clear() {
    this.store = {}
  }

  getItem(key) {
    return this.store[key] ?? null
  }

  setItem(key, value) {
    this.store[key] = String(value)
  }

  removeItem(key) {
    delete this.store[key]
  }
}

global.sessionStorage = new StorageMock()

afterEach(() => {
  cleanup()
  sessionStorage.clear()
})
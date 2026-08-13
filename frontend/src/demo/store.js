import { buildSeed } from './seed'

const STORAGE_KEY = 'mcq_demo_state_v1'

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return buildSeed()
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.version !== buildSeed().version) return buildSeed()
    return parsed
  } catch {
    return buildSeed()
  }
}

let state = load()

export function getState() {
  return state
}

export function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // localStorage unavailable (private browsing quota, etc.) -- the demo
    // still works for the current page load, it just won't survive reload.
  }
}

export function resetDemoState() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  state = buildSeed()
  persist()
}

export function nextId(kind) {
  const id = state.nextIds[kind] ?? 1
  state.nextIds[kind] = id + 1
  return id
}

export function logAudit({ actor_email, action, details, target_label, target_type, success = true }) {
  state.auditLogs.unshift({
    audit_id: nextId('auditLog'),
    actor_email,
    action,
    created_at: new Date().toISOString(),
    details,
    target_label: target_label ?? null,
    target_type: target_type ?? null,
    success,
  })
  persist()
}

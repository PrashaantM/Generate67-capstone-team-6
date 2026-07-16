const STORAGE_PREFIX = 'qbank-order:'

export function loadOrder(key) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveOrder(key, ids) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(ids))
  } catch {
    // ignore storage errors (e.g. private browsing quota)
  }
}

export function applyOrder(items, order, idKey = 'bank_id') {
  if (!order || order.length === 0) return items
  const byId = new Map(items.map((item) => [item[idKey], item]))
  const ordered = order.filter((id) => byId.has(id)).map((id) => byId.get(id))
  const remaining = items.filter((item) => !order.includes(item[idKey]))
  return [...ordered, ...remaining]
}

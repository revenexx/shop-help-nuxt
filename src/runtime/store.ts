/**
 * JSON in the browser's storage with a lifetime. Storage may be missing, full
 * or forbidden (it throws then): the value is kept for this page only.
 */
export interface HelpStore {
  get: <T>(key: string, maxAgeMs?: number) => T | null
  set: (key: string, value: unknown) => void
  remove: (key: string) => void
}

export function createStore(storage: () => Storage | undefined, now: () => number = Date.now): HelpStore {
  const memory = new Map<string, string>()
  const attempt = <T>(run: (store: Storage) => T): T | undefined => {
    try {
      const store = storage()
      return store ? run(store) : undefined
    }
    catch {
      return undefined
    }
  }
  const remove = (key: string) => {
    memory.delete(key)
    attempt(store => store.removeItem(key))
  }
  return {
    remove,
    get<T>(key: string, maxAgeMs = Number.POSITIVE_INFINITY) {
      const text = memory.get(key) ?? attempt(store => store.getItem(key))
      let entry: { at?: number, value?: T } | null = null
      try {
        entry = JSON.parse(text ?? 'null')
      }
      catch { /* not ours */ }
      if (typeof entry?.at !== 'number') return null
      if (now() - entry.at > maxAgeMs) {
        remove(key)
        return null
      }
      return entry.value ?? null
    },
    set(key, value) {
      const text = JSON.stringify({ at: now(), value })
      memory.delete(key)
      const kept = attempt((store) => {
        store.setItem(key, text)
        return true
      })
      if (!kept) memory.set(key, text)
    },
  }
}

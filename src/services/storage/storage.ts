// Low-level LocalStorage driver. ONLY this file touches window.localStorage.
// Replace this layer (and repository.ts) with HTTP/Supabase calls for production.

export const STORAGE_VERSION = 1
const PREFIX = 'gpsm:'
const META_KEY = `${PREFIX}meta`

export type CollectionName =
  | 'users'
  | 'gps_brands'
  | 'gps_models'
  | 'gps_devices'
  | 'command_templates'
  | 'sms_queue'
  | 'sms_logs'
  | 'conversations'
  | 'gateway'
  | 'activity_logs'
  | 'app_settings'
  | 'sim_jobs'
  | 'dropdown_items'

export const ALL_COLLECTIONS: CollectionName[] = [
  'users', 'gps_brands', 'gps_models', 'gps_devices', 'command_templates', 'sms_queue',
  'sms_logs', 'conversations', 'gateway', 'activity_logs', 'app_settings', 'sim_jobs', 'dropdown_items',
]

export class StorageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StorageError'
  }
}

export interface StorageMeta {
  version: number
  seededAt: string
  counters: Record<string, number>
}

type Listener = () => void
const listeners = new Map<string, Set<Listener>>()
const cache = new Map<string, unknown[]>()

function ls(): Storage {
  try {
    const s = window.localStorage
    s.getItem('__probe__')
    return s
  } catch {
    throw new StorageError('LocalStorage is unavailable (private mode or blocked by browser settings).')
  }
}

function emit(name: string) {
  listeners.get(name)?.forEach((l) => l())
}

export function subscribeCollection(name: CollectionName, cb: Listener): () => void {
  let set = listeners.get(name)
  if (!set) listeners.set(name, (set = new Set()))
  set.add(cb)
  return () => set!.delete(cb)
}

export function readCollection<T>(name: CollectionName): readonly T[] {
  const hit = cache.get(name)
  if (hit) return hit as T[]
  let parsed: T[] = []
  try {
    const raw = ls().getItem(PREFIX + name)
    if (raw) {
      const v = JSON.parse(raw)
      if (Array.isArray(v)) parsed = v as T[]
    }
  } catch (e) {
    console.error(`[storage] corrupted collection "${name}", resetting to empty`, e)
  }
  cache.set(name, parsed)
  return parsed
}

export function writeCollection<T>(name: CollectionName, items: T[]): void {
  try {
    ls().setItem(PREFIX + name, JSON.stringify(items))
  } catch (e) {
    if (e instanceof StorageError) throw e
    throw new StorageError('Could not save data — browser storage is full. Export a backup and reset demo data.')
  }
  cache.set(name, items)
  emit(name)
}

export function readMeta(): StorageMeta | null {
  try {
    const raw = ls().getItem(META_KEY)
    return raw ? (JSON.parse(raw) as StorageMeta) : null
  } catch {
    return null
  }
}
export function writeMeta(meta: StorageMeta): void {
  ls().setItem(META_KEY, JSON.stringify(meta))
}

/** Atomic-ish sequence counter (used for SMS-000123 style ids). */
export function nextSequence(key: string): number {
  const meta = readMeta()
  if (!meta) throw new StorageError('Storage is not initialised')
  const n = (meta.counters[key] ?? 0) + 1
  meta.counters[key] = n
  writeMeta(meta)
  return n
}

export function clearAll(): void {
  const s = ls()
  const keys: string[] = []
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i)
    if (k && k.startsWith(PREFIX) && !k.startsWith(`${PREFIX}backup:`) && !k.startsWith(`${PREFIX}kv:`)) keys.push(k)
  }
  keys.forEach((k) => s.removeItem(k))
  cache.clear()
}

export function backupRawData(label: string): void {
  try {
    const s = ls()
    const dump: Record<string, string | null> = {}
    for (const c of ALL_COLLECTIONS) dump[c] = s.getItem(PREFIX + c)
    dump.meta = s.getItem(META_KEY)
    s.setItem(`${PREFIX}backup:${label}`, JSON.stringify(dump))
  } catch {
    /* best effort */
  }
}

export function exportAll(): Record<string, unknown> {
  const out: Record<string, unknown> = { meta: readMeta() }
  for (const c of ALL_COLLECTIONS) out[c] = readCollection(c)
  return out
}

export function notifyAll(): void {
  cache.clear()
  ALL_COLLECTIONS.forEach(emit)
}

// Cross-tab sync
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || !e.key.startsWith(PREFIX)) return
    const name = e.key.slice(PREFIX.length)
    cache.delete(name)
    emit(name)
  })
}

// Small raw key/value area for non-collection state (session, leader lock).
export const kv = {
  get(key: string): string | null {
    try {
      return ls().getItem(`${PREFIX}kv:${key}`)
    } catch {
      return null
    }
  },
  set(key: string, value: string): void {
    try {
      ls().setItem(`${PREFIX}kv:${key}`, value)
    } catch {
      /* ignore */
    }
  },
  remove(key: string): void {
    try {
      ls().removeItem(`${PREFIX}kv:${key}`)
    } catch {
      /* ignore */
    }
  },
}

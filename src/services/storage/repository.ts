import { readCollection, subscribeCollection, writeCollection, type CollectionName } from './storage'

export interface Repo<T extends { id: string }> {
  readonly name: CollectionName
  list(): readonly T[]
  get(id: string): T | undefined
  find(pred: (item: T) => boolean): T | undefined
  filter(pred: (item: T) => boolean): T[]
  create(item: T): T
  update(id: string, patch: Partial<T>): T
  remove(id: string): void
  replaceAll(items: T[]): void
  subscribe(cb: () => void): () => void
}

export function createRepo<T extends { id: string }>(name: CollectionName): Repo<T> {
  return {
    name,
    list: () => readCollection<T>(name),
    get: (id) => readCollection<T>(name).find((x) => x.id === id),
    find: (pred) => readCollection<T>(name).find(pred),
    filter: (pred) => readCollection<T>(name).filter(pred),
    create(item) {
      const all = readCollection<T>(name)
      if (all.some((x) => x.id === item.id)) throw new Error(`Duplicate id ${item.id} in ${name}`)
      writeCollection(name, [...all, item])
      return item
    },
    update(id, patch) {
      const all = readCollection<T>(name)
      const idx = all.findIndex((x) => x.id === id)
      if (idx < 0) throw new Error(`Record ${id} not found in ${name}`)
      const next = { ...all[idx], ...patch, id } as T
      const copy = all.slice()
      copy[idx] = next
      writeCollection(name, copy)
      return next
    },
    remove(id) {
      writeCollection(name, readCollection<T>(name).filter((x) => x.id !== id))
    },
    replaceAll: (items) => writeCollection(name, items),
    subscribe: (cb) => subscribeCollection(name, cb),
  }
}

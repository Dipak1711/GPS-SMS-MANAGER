import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Repo } from '../services/storage/repository'

/** Subscribe a component to a repository; re-renders whenever the collection changes. */
export function useRepo<T extends { id: string }>(repo: Repo<T>): readonly T[] {
  return useSyncExternalStore(repo.subscribe, repo.list, repo.list)
}

/** Re-render every `ms` (for relative timestamps / countdowns). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

export function usePaged<T>(items: T[], pageSize: number): { page: number; setPage: (p: number) => void; pages: number; slice: T[] } {
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  const safe = Math.min(page, pages)
  return { page: safe, setPage, pages, slice: items.slice((safe - 1) * pageSize, safe * pageSize) }
}

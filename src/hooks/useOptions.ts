import { useMemo } from 'react'
import { useRepo } from './useData'
import { db } from '../services/storage/db'
import { sortItems } from '../services/dropdowns'
import type { DropdownKey } from '../types'

/** Names from an admin-managed list, for text dropdowns. */
export function useTextOptions(key: DropdownKey): string[] {
  const all = useRepo(db.dropdowns)
  return useMemo(() => sortItems(all.filter((i) => i.list === key)).map((i) => i.label), [all, key])
}

/** [value, display name] pairs from an admin-managed numeric list. */
export function useNumberOptions(key: DropdownKey): [number, string][] {
  const all = useRepo(db.dropdowns)
  return useMemo(() => sortItems(all.filter((i) => i.list === key && i.value !== null)).map((i) => [i.value as number, i.label]), [all, key])
}

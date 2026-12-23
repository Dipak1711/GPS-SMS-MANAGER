// Admin-managed drop-down lists (countries, designations, timeouts …).
import type { DropdownItem, DropdownKey } from '../types'
import { db } from './storage/db'
import { nowIso, randomId } from '../lib/utils'
import { UNIT_FIELD, UNIT_RANGE, dropdownMeta, formatChoice } from '../lib/options'
import { ServiceError } from './errors'
import { logActivity } from './activity'
import { requireAdmin } from './guards'

export interface OptionInput { label?: string; value?: number | null }

export function sortItems(list: readonly DropdownItem[]): DropdownItem[] {
  return [...list].sort((a, b) => {
    if (a.value !== null && b.value !== null) return a.value - b.value
    if (a.label === 'Other') return 1
    if (b.label === 'Other') return -1
    return a.label.localeCompare(b.label)
  })
}

export function itemsOf(key: DropdownKey): DropdownItem[] {
  return sortItems(db.dropdowns.filter((i) => i.list === key))
}

export function saveOption(key: DropdownKey, input: OptionInput, id?: string): DropdownItem {
  requireAdmin()
  const meta = dropdownMeta(key)
  const siblings = db.dropdowns.filter((i) => i.list === key && i.id !== id)
  let label: string
  let value: number | null = null
  if (meta.kind === 'number') {
    const n = Number(input.value)
    const [min, max] = UNIT_RANGE[meta.unit!]
    if (input.value === null || input.value === undefined || String(input.value).trim() === '' || !Number.isInteger(n)) throw new ServiceError('Please correct the highlighted fields', { value: 'Enter a whole number' })
    if (n < min || n > max) throw new ServiceError('Please correct the highlighted fields', { value: `${UNIT_FIELD[meta.unit!]} must be between ${min} and ${max}` })
    if (siblings.some((s) => s.value === n)) throw new ServiceError('Please correct the highlighted fields', { value: 'This value is already in the list' })
    value = n
    label = formatChoice(meta.unit!, n)
  } else {
    label = (input.label ?? '').trim().replace(/\s+/g, ' ')
    if (!label) throw new ServiceError('Please correct the highlighted fields', { label: `${meta.singular} name is required` })
    if (label.length > 200) throw new ServiceError('Please correct the highlighted fields', { label: 'Keep it under 200 characters' })
    if (siblings.some((s) => s.label.toLowerCase() === label.toLowerCase())) throw new ServiceError('Please correct the highlighted fields', { label: 'This name is already in the list' })
  }
  if (id) {
    const old = db.dropdowns.get(id)
    if (!old || old.list !== key) throw new ServiceError('This entry no longer exists')
    const r = db.dropdowns.update(id, { label, value, updatedAt: nowIso() })
    logActivity('settings', 'dropdown_update', 'dropdown', id, `${meta.title}: changed "${old.label}" to "${label}"`)
    return r
  }
  const r = db.dropdowns.create({ id: randomId('dd'), list: key, label, value, createdAt: nowIso(), updatedAt: nowIso() })
  logActivity('settings', 'dropdown_create', 'dropdown', r.id, `${meta.title}: added "${label}"`)
  return r
}

export function deleteOption(id: string): void {
  requireAdmin()
  const it = db.dropdowns.get(id)
  if (!it) return
  const meta = dropdownMeta(it.list)
  if (meta.kind === 'number' && db.dropdowns.filter((i) => i.list === it.list).length <= 1) {
    throw new ServiceError(`${meta.title} needs at least one value, because it feeds a required field. Add another value first.`)
  }
  db.dropdowns.remove(id)
  logActivity('settings', 'dropdown_delete', 'dropdown', id, `${meta.title}: removed "${it.label}"`)
}

/** Adds a name typed into a form (new customer / manufacturer) to its list, if it is not there yet. */
export function ensureOption(key: DropdownKey, label: string): void {
  const name = label.trim().replace(/\s+/g, ' ')
  if (!name || dropdownMeta(key).kind !== 'text') return
  if (db.dropdowns.find((i) => i.list === key && i.label.toLowerCase() === name.toLowerCase())) return
  db.dropdowns.create({ id: randomId('dd'), list: key, label: name, value: null, createdAt: nowIso(), updatedAt: nowIso() })
}

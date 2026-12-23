import { db } from './db'
import { nowIso } from '../../lib/utils'
import { DROPDOWN_LISTS, formatChoice } from '../../lib/options'
import type { DropdownItem } from '../../types'

/**
 * Fills the drop-down lists with their starting values the first time only
 * (also for data created before this feature existed). Manufacturers and customers
 * start from whatever the existing brands and devices already use.
 */
export function seedDropdowns(): void {
  if (db.dropdowns.list().length > 0) return
  const at = nowIso()
  const items: DropdownItem[] = []
  const add = (list: DropdownItem['list'], label: string, value: number | null) =>
    items.push({ id: `dd_${list}_${items.length}`, list, label, value, createdAt: at, updatedAt: at })
  for (const l of DROPDOWN_LISTS) {
    if (l.kind === 'number') for (const n of l.defaults as number[]) add(l.key, formatChoice(l.unit!, n), n)
    else for (const t of l.defaults as string[]) add(l.key, t, null)
  }
  const uniq = (xs: string[]) => [...new Map(xs.map((x) => x.trim()).filter(Boolean).map((x) => [x.toLowerCase(), x])).values()]
  for (const m of uniq(db.brands.list().map((b) => b.manufacturer))) add('manufacturers', m, null)
  for (const c of uniq(db.devices.list().map((d) => d.customerName))) add('customers', c, null)
  // Values already in use by existing brands / users stay selectable.
  const have = (k: DropdownItem['list']) => new Set(items.filter((i) => i.list === k).map((i) => i.label.toLowerCase()))
  const countries = have('countries')
  for (const c of uniq(db.brands.list().map((b) => b.country))) if (!countries.has(c.toLowerCase())) add('countries', c, null)
  const designations = have('designations')
  for (const d of uniq(db.users.list().filter((u) => u.role === 'staff').map((u) => u.designation))) if (!designations.has(d.toLowerCase())) add('designations', d, null)
  db.dropdowns.replaceAll(items)
}

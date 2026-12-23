import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../services/storage/db'
import { kv, notifyAll } from '../services/storage/storage'
import { seedDemoData } from '../services/storage/seed'
import { initStorage } from '../services/bootstrap'
import { login, logout } from '../services/session'
import { deleteOption, itemsOf, saveOption } from '../services/dropdowns'
import { saveBrand } from '../services/catalog'
import { ServiceError } from '../services/errors'
import { formatChoice } from '../lib/options'

/** The message the form shows next to the field. */
const fieldError = (fn: () => unknown): string => {
  try { fn() } catch (e) { if (e instanceof ServiceError) return Object.values(e.fields)[0] ?? e.message; throw e }
  return ''
}
const labels = (k: Parameters<typeof itemsOf>[0]) => itemsOf(k).map((i) => i.label)

beforeEach(async () => {
  kv.remove('session')
  await seedDemoData()
  notifyAll()
  await login('admin', 'Admin@123')
})

describe('customisable drop-down lists', () => {
  it('are seeded with defaults plus what existing records already use', () => {
    expect(labels('countries')).toContain('India')
    expect(labels('countries').at(-1)).toBe('Other')
    expect(itemsOf('reply_timeouts').map((i) => i.value)).toContain(120)
    expect(itemsOf('reply_timeouts').find((i) => i.value === 120)!.label).toBe('2 minutes')
    const manufacturers = [...new Set(db.brands.list().map((b) => b.manufacturer))]
    for (const m of manufacturers) expect(labels('manufacturers')).toContain(m)
    for (const d of db.users.list().filter((u) => u.role === 'staff')) expect(labels('designations')).toContain(d.designation)
  })

  it('formats numeric choices readably', () => {
    expect(formatChoice('seconds', 30)).toBe('30 seconds')
    expect(formatChoice('seconds', 60)).toBe('1 minute')
    expect(formatChoice('seconds', 3600)).toBe('1 hour')
    expect(formatChoice('hours', 24)).toBe('1 day')
    expect(formatChoice('hours', 6)).toBe('6 hours')
    expect(formatChoice('retries', 0)).toBe('No retries')
    expect(formatChoice('retries', 1)).toBe('1 retry')
    expect(formatChoice('retries', 3)).toBe('3 retries')
  })

  it('lets the admin add, rename and delete text entries', () => {
    const a = saveOption('countries', { label: '  Nepal ' })
    expect(a.label).toBe('Nepal')
    expect(labels('countries')).toContain('Nepal')
    saveOption('countries', { label: 'Bhutan' }, a.id)
    expect(labels('countries')).toContain('Bhutan')
    expect(labels('countries')).not.toContain('Nepal')
    deleteOption(a.id)
    expect(labels('countries')).not.toContain('Bhutan')
    expect(db.activity.filter((l) => l.action.startsWith('dropdown_')).length).toBe(3)
  })

  it('rejects blank and duplicate names (case-insensitive) but allows the same name in another list', () => {
    expect(fieldError(() => saveOption('countries', { label: '   ' }))).toMatch(/required/)
    expect(fieldError(() => saveOption('countries', { label: 'india' }))).toMatch(/already/)
    expect(() => saveOption('designations', { label: 'India' })).not.toThrow()
  })

  it('validates numeric entries and keeps at least one', () => {
    const n = saveOption('reply_timeouts', { value: 45 })
    expect(n.label).toBe('45 seconds')
    expect(fieldError(() => saveOption('reply_timeouts', { value: 45 }))).toMatch(/already/)
    expect(fieldError(() => saveOption('reply_timeouts', { value: 2 }))).toMatch(/between/)
    expect(fieldError(() => saveOption('reply_timeouts', { value: 1.5 }))).toMatch(/whole number/)
    expect(fieldError(() => saveOption('reply_timeouts', { value: null }))).toMatch(/whole number/)
    for (const i of itemsOf('retry_limits').slice(1)) deleteOption(i.id)
    expect(() => deleteOption(itemsOf('retry_limits')[0].id)).toThrow(/at least one/)
  })

  it('is admin-only', async () => {
    logout()
    await login('priya', 'Staff@123')
    expect(() => saveOption('countries', { label: 'Nepal' })).toThrow(/Super Admin/)
    expect(() => deleteOption(itemsOf('countries')[0].id)).toThrow(/Super Admin/)
  })

  it('adds a newly typed manufacturer to its list when a brand is saved', () => {
    saveBrand({ name: 'Zeta Track', manufacturer: 'Zeta Devices Ltd', country: 'India', description: '', status: 'active' })
    expect(labels('manufacturers')).toContain('Zeta Devices Ltd')
    saveBrand({ name: 'Zeta Track 2', manufacturer: 'zeta devices ltd', country: 'India', description: '', status: 'active' })
    expect(labels('manufacturers').filter((m) => m.toLowerCase() === 'zeta devices ltd')).toHaveLength(1)
  })

  it('fills the lists for data saved before this feature existed, without touching other data', async () => {
    const brands = db.brands.list().length
    db.dropdowns.replaceAll([])
    expect(itemsOf('countries')).toHaveLength(0)
    await initStorage()
    expect(labels('countries')).toContain('India')
    expect(db.brands.list().length).toBe(brands)
    const count = db.dropdowns.list().length
    await initStorage()
    expect(db.dropdowns.list().length).toBe(count) // idempotent
  })
})

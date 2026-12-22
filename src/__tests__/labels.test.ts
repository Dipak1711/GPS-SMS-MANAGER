import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../services/storage/db'
import { seedDemoData } from '../services/storage/seed'
import { initStorage } from '../services/bootstrap'

describe('no "demo" wording in stored data', () => {
  beforeAll(async () => { await seedDemoData() })
  it('fresh seed has no demo labels', () => {
    const text = JSON.stringify([db.brands.list(), db.devices.list(), db.settings.list(), db.gateways.list()])
    expect(text).not.toMatch(/\(demo\)|fictional|\(virtual|Demo Telecom|Demo GPS/i)
  })
  it('older saved data is cleaned on start-up', async () => {
    const b = db.brands.list()[0]
    db.brands.update(b.id, { manufacturer: `${b.manufacturer} (demo)` })
    const d = db.devices.list()[0]
    db.devices.update(d.id, { customerName: `${d.customerName} (demo)`, notes: 'Fictional demo record — not a real device.' })
    await initStorage()
    expect(db.brands.get(b.id)!.manufacturer).not.toMatch(/demo/i)
    expect(db.devices.get(d.id)!.customerName).not.toMatch(/demo/i)
    expect(db.devices.get(d.id)!.notes).toBe('')
  })
})

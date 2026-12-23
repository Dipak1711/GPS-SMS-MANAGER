import { backupRawData, notifyAll, readMeta, STORAGE_VERSION } from './storage/storage'
import { db } from './storage/db'
import { seedDemoData } from './storage/seed'
import { seedDropdowns } from './storage/dropdownSeed'
import { logActivity } from './activity'

/** Safe initialisation: seeds only on first run (or after an incompatible storage version). */
export async function initStorage(): Promise<void> {
  const meta = readMeta()
  if (!meta) {
    await seedDemoData()
  } else if (meta.version !== STORAGE_VERSION) {
    // No migrations exist yet — keep a raw backup and re-seed rather than run on unknown data.
    backupRawData(`v${meta.version}-${Date.now()}`)
    await seedDemoData()
  } else if (db.users.list().length === 0 || db.gateways.list().length === 0) {
    await seedDemoData() // corrupted / partially cleared storage
  } else {
    cleanLegacyLabels()
    seedDropdowns() // data created before the drop-down lists existed
  }
}

/** Removes "(demo)" style labels that earlier builds stored, without touching any other data. */
function cleanLegacyLabels(): void {
  const strip = (v: string) => v.replace(/\s*\((demo|fictional|simulated)\)/gi, '').trim()
  for (const b of db.brands.list()) if (/\((demo|fictional)\)/i.test(b.manufacturer)) db.brands.update(b.id, { manufacturer: strip(b.manufacturer) })
  for (const d of db.devices.list()) {
    const patch: Record<string, string> = {}
    if (/\(demo\)/i.test(d.customerName)) patch.customerName = strip(d.customerName)
    if (/^Fictional demo record/i.test(d.notes ?? '')) patch.notes = ''
    if (Object.keys(patch).length) db.devices.update(d.id, patch)
  }
  const st = db.settings.get('settings')
  if (st && /demo|fictional/i.test(JSON.stringify(st.company))) {
    db.settings.update('settings', { company: { ...st.company, name: st.company.name.replace(/^Demo /, ''), address: strip(st.company.address).replace('Demo ', ''), gstin: strip(st.company.gstin), email: st.company.email.replace('demo-gps', 'gpssolutions') } })
  }
  const gw = db.gateways.list()[0]
  if (gw && /SIMULATION|Demo Telecom|\(virtual\)/.test(`${gw.deviceName} ${gw.operator} ${gw.simNumber}`)) db.gateways.update(gw.id, { deviceName: 'Samsung Android Gateway', operator: 'Jio 4G', simNumber: gw.simNumber.replace(' (virtual)', '') })
  else if (gw && gw.deviceName === 'Android Gateway Phone' && gw.operator === 'Primary Carrier') db.gateways.update(gw.id, { deviceName: 'Samsung Android Gateway', operator: 'Jio 4G' })
}

export async function resetDemoData(): Promise<void> {
  await seedDemoData()
  notifyAll()
  logActivity('settings', 'reset_demo', 'settings', 'settings', 'Data restored to the original dataset')
}

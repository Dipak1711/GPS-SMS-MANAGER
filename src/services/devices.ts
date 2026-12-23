import type { DeviceStatus, GpsDevice } from '../types'
import { db } from './storage/db'
import { nowIso, normalizePhone, randomId } from '../lib/utils'
import { ServiceError } from './errors'
import { ensureOption } from './dropdowns'
import { logActivity } from './activity'
import { can, canSeeDevice } from './access'
import { requirePermission } from './guards'
import { activeSessionFor } from './sms'

export interface DeviceInput {
  name: string; imei: string; brandId: string; modelId: string; mobile: string; vehicleNumber: string
  customerName: string; installationDate: string; status: DeviceStatus; assignedStaffId: string | null; notes: string
}

export function validateDevice(input: DeviceInput, id?: string): Record<string, string> {
  const e: Record<string, string> = {}
  if (!input.name.trim()) e.name = 'Device name is required'
  if (!/^\d{15}$/.test(input.imei.trim())) e.imei = 'IMEI must be exactly 15 digits'
  else if (db.devices.find((d) => !d.deletedAt && d.id !== id && d.imei === input.imei.trim())) e.imei = 'A device with this IMEI already exists'
  const model = db.models.get(input.modelId)
  if (!db.brands.get(input.brandId)) e.brandId = 'Select a GPS brand'
  if (!model) e.modelId = 'Select a GPS model'
  else if (model.brandId !== input.brandId) e.modelId = 'Model does not belong to the selected brand'
  const phone = normalizePhone(input.mobile)
  if (!phone) e.mobile = 'Enter a valid 10-digit Indian mobile number (e.g. 9000100010 or +91 90001 00010)'
  else if (db.devices.find((d) => !d.deletedAt && d.id !== id && d.mobile === phone)) e.mobile = 'Another device already uses this mobile number'
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{3,14}$/.test(input.vehicleNumber.trim())) e.vehicleNumber = 'Enter a valid vehicle number (e.g. MH12AB1234)'
  if (!input.customerName.trim()) e.customerName = 'Customer name is required'
  if (!input.installationDate) e.installationDate = 'Installation date is required'
  else if (new Date(input.installationDate).getTime() > Date.now() + 86_400_000) e.installationDate = 'Installation date cannot be in the future'
  if (input.assignedStaffId && !db.users.find((u) => u.id === input.assignedStaffId && u.active && !u.deletedAt)) e.assignedStaffId = 'Selected staff is not active'
  return e
}

export function saveDevice(input: DeviceInput, id?: string): GpsDevice {
  const user = requirePermission('devices.manage')
  const existing = id ? db.devices.get(id) : undefined
  if (id && (!existing || existing.deletedAt)) throw new ServiceError('Device not found')
  if (existing && !canSeeDevice(user, existing)) throw new ServiceError('You are not authorised to edit this device')
  const e = validateDevice(input, id)
  if (Object.keys(e).length) throw new ServiceError('Please correct the highlighted fields', e)
  if (existing && (existing.modelId !== input.modelId || existing.mobile !== normalizePhone(input.mobile)) && activeSessionFor(existing.id)) {
    throw new ServiceError('Cannot change model or mobile number while a configuration session is active for this device')
  }
  let assigned = input.assignedStaffId
  if (user.role !== 'super_admin' && !can(user, 'devices.view_all')) assigned = user.id // staff can only own their devices
  const data = {
    name: input.name.trim(), imei: input.imei.trim(), brandId: input.brandId, modelId: input.modelId,
    mobile: normalizePhone(input.mobile)!, vehicleNumber: input.vehicleNumber.trim().toUpperCase(),
    customerName: input.customerName.trim(), installationDate: input.installationDate, status: input.status,
    assignedStaffId: assigned, notes: input.notes.trim(),
  }
  if (existing) {
    ensureOption('customers', data.customerName)
    const r = db.devices.update(existing.id, { ...data, updatedAt: nowIso() })
    logActivity('device', 'update', 'device', r.id, `Updated device ${r.name}`)
    return r
  }
  ensureOption('customers', data.customerName)
  const r = db.devices.create({ id: randomId('dev'), ...data, lastSeenAt: null, createdBy: user.id, createdAt: nowIso(), updatedAt: nowIso(), deletedAt: null })
  logActivity('device', 'create', 'device', r.id, `Created device ${r.name} (${r.vehicleNumber})`)
  return r
}

/** Devices are archived (soft delete) so that SMS history keeps its references. */
export function deleteDevice(id: string): void {
  const user = requirePermission('devices.manage')
  const d = db.devices.get(id)
  if (!d || d.deletedAt) return
  if (!canSeeDevice(user, d)) throw new ServiceError('You are not authorised to delete this device')
  if (activeSessionFor(id)) throw new ServiceError('Cannot delete a device that has an active configuration session')
  db.devices.update(id, { deletedAt: nowIso(), updatedAt: nowIso() })
  logActivity('device', 'delete', 'device', id, `Archived device ${d.name} — SMS history retained`)
}

export function isDeviceOnline(d: GpsDevice, windowHours: number, now = Date.now()): boolean {
  return d.status === 'active' && !!d.lastSeenAt && now - new Date(d.lastSeenAt).getTime() <= windowHours * 3_600_000
}

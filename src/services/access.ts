import type { ConversationMessage, GpsDevice, Permission, SmsTransaction, User } from '../types'
import { db } from './storage/db'

export const isAdmin = (u: User | null | undefined): boolean => u?.role === 'super_admin'

export function can(u: User | null | undefined, perm: Permission): boolean {
  if (!u || !u.active) return false
  return u.role === 'super_admin' || u.permissions.includes(perm)
}

export function canSeeDevice(u: User, d: GpsDevice): boolean {
  return can(u, 'devices.view_all') || d.assignedStaffId === u.id
}

export function visibleDevices(u: User, includeDeleted = false): GpsDevice[] {
  return db.devices.list().filter((d) => (includeDeleted || !d.deletedAt) && canSeeDevice(u, d))
}

export function canSeeTransaction(u: User, t: SmsTransaction): boolean {
  if (can(u, 'conversations.view_all')) return true
  if (t.staffId === u.id) return true
  const d = db.devices.get(t.deviceId)
  return !!d && d.assignedStaffId === u.id
}

export function visibleTransactions(u: User): SmsTransaction[] {
  return db.sms.list().filter((t) => canSeeTransaction(u, t))
}

export function canSeeMessage(u: User, m: ConversationMessage): boolean {
  if (can(u, 'conversations.view_all')) return true
  if (!m.deviceId) return false // unmatched replies are admin / view_all only
  const d = db.devices.get(m.deviceId)
  if (d && d.assignedStaffId === u.id) return true
  if (m.smsId) {
    const t = db.sms.get(m.smsId)
    if (t && t.staffId === u.id) return true
  }
  return false
}

export function canManageTransaction(u: User, t: SmsTransaction): boolean {
  return can(u, 'queue.manage_all') || t.staffId === u.id
}

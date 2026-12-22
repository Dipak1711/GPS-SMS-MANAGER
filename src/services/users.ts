import type { Permission, User } from '../types'
import { db } from './storage/db'
import { nowIso, randomId, sha256 } from '../lib/utils'
import { ServiceError } from './errors'
import { logActivity } from './activity'
import { requireAdmin, requireUser } from './guards'

export interface UserInput {
  name: string; username: string; email: string; phone: string; designation: string
  password?: string; permissions: Permission[]; active: boolean
}

export function passwordError(pw: string): string | null {
  if (pw.length < 8) return 'Password must be at least 8 characters'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain letters and digits'
  return null
}

function validate(input: UserInput, id?: string): Record<string, string> {
  const e: Record<string, string> = {}
  if (!input.name.trim()) e.name = 'Name is required'
  const uname = input.username.trim().toLowerCase()
  if (!/^[a-z0-9._-]{3,30}$/.test(uname)) e.username = 'Username: 3–30 chars (letters, digits, . _ -)'
  else if (db.users.find((u) => !u.deletedAt && u.id !== id && u.username.toLowerCase() === uname)) e.username = 'Username already taken'
  if (!/^\S+@\S+\.\S+$/.test(input.email.trim())) e.email = 'Enter a valid email address'
  else if (db.users.find((u) => !u.deletedAt && u.id !== id && u.email.toLowerCase() === input.email.trim().toLowerCase())) e.email = 'Email already in use'
  if (input.phone.trim() && !/^[+\d][\d\s-]{6,16}$/.test(input.phone.trim())) e.phone = 'Enter a valid phone number'
  if (!id || input.password) {
    const pe = passwordError(input.password ?? '')
    if (pe) e.password = pe
  }
  return e
}

export async function saveStaff(input: UserInput, id?: string): Promise<User> {
  const admin = requireAdmin()
  const e = validate(input, id)
  if (Object.keys(e).length) throw new ServiceError('Please correct the highlighted fields', e)
  const data = {
    name: input.name.trim(), username: input.username.trim().toLowerCase(), email: input.email.trim(), phone: input.phone.trim(),
    designation: input.designation.trim(), permissions: input.permissions, active: input.active,
  }
  if (id) {
    const u = db.users.get(id)
    if (!u || u.deletedAt) throw new ServiceError('User not found')
    if (u.id === admin.id && !input.active) throw new ServiceError('You cannot deactivate your own account')
    const patch: Partial<User> = u.role === 'super_admin' ? { ...data, permissions: u.permissions } : data
    if (input.password) patch.passwordHash = await sha256(input.password)
    const r = db.users.update(id, patch)
    logActivity('user', 'update', 'user', id, `Updated user ${r.name}`)
    return r
  }
  const r = db.users.create({
    id: randomId('usr'), ...data, role: 'staff', passwordHash: await sha256(input.password!), createdAt: nowIso(), lastLoginAt: null, deletedAt: null,
  })
  logActivity('user', 'create', 'user', r.id, `Created staff account ${r.name} (${r.username})`)
  return r
}

export function setUserActive(id: string, active: boolean): void {
  const admin = requireAdmin()
  const u = db.users.get(id)
  if (!u || u.deletedAt) throw new ServiceError('User not found')
  if (u.id === admin.id) throw new ServiceError('You cannot deactivate your own account')
  db.users.update(id, { active })
  logActivity('user', active ? 'activate' : 'deactivate', 'user', id, `${active ? 'Activated' : 'Deactivated'} account of ${u.name}`)
}

export async function resetPassword(id: string, newPassword: string): Promise<void> {
  requireAdmin()
  const pe = passwordError(newPassword)
  if (pe) throw new ServiceError(pe, { password: pe })
  const u = db.users.get(id)
  if (!u || u.deletedAt) throw new ServiceError('User not found')
  db.users.update(id, { passwordHash: await sha256(newPassword) })
  logActivity('user', 'reset_password', 'user', id, `Reset password for ${u.name}`)
}

/** Staff accounts are archived so that SMS history keeps the staff name. */
export function deleteStaff(id: string): void {
  const admin = requireAdmin()
  const u = db.users.get(id)
  if (!u || u.deletedAt) return
  if (u.id === admin.id) throw new ServiceError('You cannot delete your own account')
  if (u.role === 'super_admin') throw new ServiceError('The Super Admin account cannot be deleted')
  const busy = db.sms.find((t) => t.staffId === id && ['awaiting_approval', 'pending', 'processing', 'sent', 'waiting_reply'].includes(t.queueStatus))
  if (busy) throw new ServiceError(`${u.name} still has an active request (${busy.id}). Wait for it to finish or cancel it first.`)
  db.users.update(id, { deletedAt: nowIso(), active: false })
  const unassigned = db.devices.filter((d) => d.assignedStaffId === id)
  unassigned.forEach((d) => db.devices.update(d.id, { assignedStaffId: null }))
  logActivity('user', 'delete', 'user', id, `Archived account of ${u.name}; ${unassigned.length} device(s) unassigned. History retained.`)
}

export async function changeOwnPassword(current: string, next: string): Promise<void> {
  const me = requireUser()
  if ((await sha256(current)) !== me.passwordHash) throw new ServiceError('Current password is incorrect', { current: 'Current password is incorrect' })
  const pe = passwordError(next)
  if (pe) throw new ServiceError(pe, { next: pe })
  if (current === next) throw new ServiceError('New password must be different', { next: 'New password must be different' })
  db.users.update(me.id, { passwordHash: await sha256(next) })
  logActivity('user', 'change_password', 'user', me.id, `${me.name} changed their password`)
}

export function updateProfile(input: { name: string; email: string; phone: string; designation: string }): User {
  const me = requireUser()
  const e: Record<string, string> = {}
  if (!input.name.trim()) e.name = 'Name is required'
  if (!/^\S+@\S+\.\S+$/.test(input.email.trim())) e.email = 'Enter a valid email address'
  else if (db.users.find((u) => !u.deletedAt && u.id !== me.id && u.email.toLowerCase() === input.email.trim().toLowerCase())) e.email = 'Email already in use'
  if (Object.keys(e).length) throw new ServiceError('Please correct the highlighted fields', e)
  const r = db.users.update(me.id, { name: input.name.trim(), email: input.email.trim(), phone: input.phone.trim(), designation: input.designation.trim() })
  logActivity('user', 'update_profile', 'user', me.id, `${r.name} updated their profile`)
  return r
}

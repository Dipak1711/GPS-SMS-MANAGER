import type { User } from '../types'
import { db } from './storage/db'
import { kv } from './storage/storage'
import { nowIso, sha256 } from '../lib/utils'
import { ServiceError } from './errors'
import { logActivity } from './activity'

const SESSION_KEY = 'session'

export function currentUserId(): string | null {
  return kv.get(SESSION_KEY)
}

export function getCurrentUser(): User | null {
  const id = currentUserId()
  if (!id) return null
  const u = db.users.get(id)
  return u && u.active && !u.deletedAt ? u : null
}

export async function login(username: string, password: string): Promise<User> {
  const uname = username.trim().toLowerCase()
  if (!uname || !password) throw new ServiceError('Enter username and password')
  const user = db.users.find((u) => !u.deletedAt && (u.username.toLowerCase() === uname || u.email.toLowerCase() === uname))
  const hash = await sha256(password)
  if (!user || user.passwordHash !== hash) {
    logActivity('auth', 'login_failed', 'user', user?.id ?? '-', `Failed login for "${uname}"`, { userName: uname, userId: null })
    throw new ServiceError('Invalid username or password')
  }
  if (!user.active) throw new ServiceError('This account is deactivated. Contact your administrator.')
  db.users.update(user.id, { lastLoginAt: nowIso() })
  kv.set(SESSION_KEY, user.id)
  logActivity('auth', 'login', 'user', user.id, `${user.name} logged in`, { userId: user.id, userName: user.name })
  return db.users.get(user.id)!
}

export function logout(): void {
  const u = getCurrentUser()
  if (u) logActivity('auth', 'logout', 'user', u.id, `${u.name} logged out`)
  kv.remove(SESSION_KEY)
}

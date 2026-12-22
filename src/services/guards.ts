import type { Permission, User } from '../types'
import { ServiceError } from './errors'
import { can, isAdmin } from './access'
import { getCurrentUser } from './session'

export function requireUser(): User {
  const u = getCurrentUser()
  if (!u) throw new ServiceError('You are not logged in')
  return u
}

export function requireAdmin(): User {
  const u = requireUser()
  if (!isAdmin(u)) throw new ServiceError('Only a Super Admin can perform this action')
  return u
}

export function requirePermission(p: Permission): User {
  const u = requireUser()
  if (!can(u, p)) throw new ServiceError('You do not have permission to perform this action')
  return u
}

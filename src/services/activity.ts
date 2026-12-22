import type { ActivityCategory, ActivityLog } from '../types'
import { db } from './storage/db'
import { nowIso, randomId } from '../lib/utils'
import { currentUserId } from './session'

const MAX_LOGS = 4000

export function logActivity(
  category: ActivityCategory,
  action: string,
  entityType: string,
  entityId: string,
  details: string,
  opts?: { userId?: string | null; userName?: string },
): void {
  let userId: string | null
  let userName: string
  if (opts && 'userId' in opts) {
    userId = opts.userId ?? null
    userName = opts.userName ?? 'System'
  } else {
    userId = currentUserId()
    userName = (userId && db.users.get(userId)?.name) || 'System'
  }
  const entry: ActivityLog = { id: randomId('act'), at: nowIso(), userId, userName, category, action, entityType, entityId, details }
  const all = db.activity.list()
  if (all.length >= MAX_LOGS) {
    // Only operational logs are trimmed (oldest first). SMS transactions are never trimmed.
    db.activity.replaceAll([...all.slice(all.length - MAX_LOGS + 200), entry])
  } else {
    db.activity.create(entry)
  }
}

/** Gateway-originated events (no human actor). */
export function logGateway(action: string, details: string, entityId = 'gw_virtual'): void {
  logActivity('gateway', action, 'gateway', entityId, details, { userId: null, userName: 'Virtual Gateway' })
}

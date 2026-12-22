import type { Gateway } from '../types'
import { db } from './storage/db'
import { nowIso } from '../lib/utils'
import { ServiceError } from './errors'
import { getCurrentUser } from './session'
import { isAdmin } from './access'
import { failProcessing } from './sms'
import { logActivity, logGateway } from './activity'

export function getGateway(): Gateway {
  const gw = db.gateways.list()[0]
  if (!gw) throw new ServiceError('Gateway not initialised')
  return gw
}

export const isGatewayOnline = (gw: Gateway): boolean => gw.enabled && gw.status === 'online' && gw.network === 'connected'

export type Health = 'healthy' | 'stale' | 'down'
export function connectionHealth(gw: Gateway, now = Date.now()): Health {
  if (!isGatewayOnline(gw)) return 'down'
  const age = gw.lastHeartbeat ? now - new Date(gw.lastHeartbeat).getTime() : Infinity
  return age < 15_000 ? 'healthy' : 'stale'
}

function requireAdmin(): string {
  const u = getCurrentUser()
  if (!u || !isAdmin(u)) throw new ServiceError('Only a Super Admin can change gateway settings')
  return u.name
}

function wentOffline(reason: string) {
  failProcessing(`Gateway went offline while sending (${reason})`)
  for (const j of db.simJobs.filter((x) => x.kind === 'send_finish')) db.simJobs.remove(j.id)
}

function wentOnline() {
  const pendingReplies = db.simJobs.filter((j) => j.kind === 'reply').length
  const queued = db.sms.filter((t) => t.queueStatus === 'pending').length
  logGateway('synchronised', `Gateway online — delivering ${pendingReplies} buffered incoming SMS, ${queued} request(s) waiting in queue`)
  db.gateways.update(getGateway().id, { lastHeartbeat: nowIso() })
}

function change(patch: Partial<Gateway>, action: string, details: string, offlineReason?: string) {
  const before = isGatewayOnline(getGateway())
  db.gateways.update(getGateway().id, patch)
  const after = isGatewayOnline(getGateway())
  logActivity('gateway', action, 'gateway', getGateway().id, details)
  if (before && !after) wentOffline(offlineReason ?? details)
  if (!before && after) wentOnline()
}

export function setEnabled(enabled: boolean): void {
  requireAdmin()
  change({ enabled }, enabled ? 'enable' : 'disable', enabled ? 'Gateway enabled' : 'Gateway disabled', 'gateway disabled')
}
export function setStatus(status: 'online' | 'offline'): void {
  requireAdmin()
  change({ status }, 'status', `Gateway status set to ${status}`, 'manually set offline')
}
export function simulateNetwork(network: 'connected' | 'disconnected'): void {
  requireAdmin()
  change(
    { network },
    network === 'connected' ? 'reconnect' : 'disconnect',
    network === 'connected' ? 'Simulated network reconnection' : 'Simulated network disconnection',
    'network disconnected',
  )
}

export function heartbeat(): void {
  const gw = getGateway()
  if (isGatewayOnline(gw)) db.gateways.update(gw.id, { lastHeartbeat: nowIso() })
}

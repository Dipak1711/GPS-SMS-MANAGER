// SMS request lifecycle. Everything here is "production-shaped": the same functions
// would sit behind POST /api/sms/send, GET /api/gateway/jobs, POST /api/gateway/result
// and POST /api/gateway/incoming. The simulation engine merely plays the Android app.

import type {
  CommandTemplate, ConfigResult, ConversationMessage, GpsDevice, Priority, QueueStatus, SmsEvent, SmsTransaction, User,
} from '../types'
import { db } from './storage/db'
import { nextSequence } from './storage/storage'
import { nowIso, randomId, safeRegex, normalizePhone, formatPhone } from '../lib/utils'
import { buildCommand } from '../lib/template'
import { ServiceError } from './errors'
import { getCurrentUser } from './session'
import { logActivity, logGateway } from './activity'
import { getSettings } from './settings'
import { can, canManageTransaction, canSeeDevice, isAdmin } from './access'

export const ACTIVE_STATUSES: QueueStatus[] = ['awaiting_approval', 'pending', 'processing', 'sent', 'waiting_reply']
export const FINAL_STATUSES: QueueStatus[] = ['completed', 'failed', 'timed_out', 'cancelled']

export function activeSessionFor(deviceId: string, exceptId?: string): SmsTransaction | undefined {
  return db.sms.find((t) => t.deviceId === deviceId && t.id !== exceptId && ACTIVE_STATUSES.includes(t.queueStatus))
}

export function compatibleTemplates(device: GpsDevice, includeInactive = false): CommandTemplate[] {
  const brand = db.brands.get(device.brandId)
  if (!includeInactive && brand?.status === 'inactive') return []
  return db.templates
    .filter((t) => t.modelIds.includes(device.modelId) && (includeInactive || t.status === 'active'))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function eventsFor(smsId: string): SmsEvent[] {
  return db.smsLogs.filter((e) => e.smsId === smsId).sort((a, b) => a.at.localeCompare(b.at))
}

function addEvent(smsId: string, type: string, message: string, actor?: string): void {
  db.smsLogs.create({ id: randomId('evt'), smsId, at: nowIso(), type, message, actor: actor ?? 'System' })
}

function patchTx(id: string, patch: Partial<SmsTransaction>): SmsTransaction {
  return db.sms.update(id, { ...patch, updatedAt: nowIso() })
}

function bumpGateway(field: 'smsSent' | 'smsReceived'): void {
  const gw = db.gateways.list()[0]
  if (gw) db.gateways.update(gw.id, { [field]: gw[field] + 1 })
}

// ---------------------------------------------------------------- creation

export interface CreateRequestInput {
  deviceId: string
  templateId: string
  params: Record<string, string>
  priority: Priority
  requestId: string
}

export function createRequest(input: CreateRequestInput): SmsTransaction {
  const user = getCurrentUser()
  if (!user) throw new ServiceError('You are not logged in')
  if (!can(user, 'sms.send')) throw new ServiceError('You do not have permission to send SMS commands')

  const device = db.devices.get(input.deviceId)
  if (!device || device.deletedAt) throw new ServiceError('Device not found')
  if (!canSeeDevice(user, device)) throw new ServiceError('You are not authorised to configure this device')
  if (device.status !== 'active') throw new ServiceError(`Device is ${device.status}; only active devices can be configured`)
  if (!normalizePhone(device.mobile)) throw new ServiceError('The device mobile number is invalid. Fix it before sending.')

  const template = db.templates.get(input.templateId)
  if (!template) throw new ServiceError('Command template not found')
  if (template.status !== 'active') throw new ServiceError('This command is inactive')
  if (!template.modelIds.includes(device.modelId)) {
    throw new ServiceError('This command is not supported by the selected device model')
  }

  const dup = db.sms.find((t) => t.requestId === input.requestId)
  if (dup) throw new ServiceError(`Duplicate request ignored — already submitted as ${dup.id}`)

  const active = activeSessionFor(device.id)
  if (active) {
    throw new ServiceError(
      `${device.name} already has an active configuration session (${active.id} · ${active.commandName} · ${active.queueStatus.replace('_', ' ')}). Wait for it to finish or cancel it.`,
    )
  }

  const { content, errors } = buildCommand(template, input.params)
  if (Object.keys(errors).length) throw new ServiceError('Please correct the highlighted fields', errors)

  const needsApproval = template.requiresApproval && !isAdmin(user)
  const now = nowIso()
  const tx: SmsTransaction = {
    id: `SMS-${String(nextSequence('sms')).padStart(6, '0')}`,
    requestId: input.requestId,
    deviceId: device.id,
    deviceName: device.name,
    deviceNumber: device.mobile,
    staffId: user.id,
    staffName: user.name,
    templateId: template.id,
    commandName: template.name,
    params: input.params,
    content,
    priority: input.priority,
    queueStatus: needsApproval ? 'awaiting_approval' : 'pending',
    sendStatus: 'not_sent',
    replyStatus: 'none',
    configResult: 'pending',
    gpsReply: null,
    error: null,
    retryCount: 0,
    gatewayId: null,
    approval: {
      required: template.requiresApproval,
      status: !template.requiresApproval ? 'not_required' : needsApproval ? 'pending' : 'approved',
      by: !needsApproval && template.requiresApproval ? user.id : null,
      at: !needsApproval && template.requiresApproval ? now : null,
    },
    createdAt: now,
    updatedAt: now,
    processingStartedAt: null,
    sentAt: null,
    replyDeadline: null,
    repliedAt: null,
    completedAt: null,
    simulated: true,
  }
  db.sms.create(tx)
  addEvent(tx.id, 'created', `Request created by ${user.name}: "${template.name}"`, user.name)
  addEvent(
    tx.id,
    needsApproval ? 'approval' : 'queued',
    needsApproval ? 'Command requires admin approval — waiting' : `Added to SMS queue${tx.priority === 'high' ? ' (high priority)' : ''}`,
    user.name,
  )
  db.messages.create({
    id: randomId('msg'), deviceId: device.id, direction: 'out', body: content, at: now, smsId: tx.id,
    from: db.gateways.list()[0]?.simNumber ?? '', matched: true, note: null, simulated: true,
  })
  logActivity('sms', 'request', 'sms', tx.id, `${template.name} → ${device.name} (${formatPhone(device.mobile)})`)
  return tx
}

// ---------------------------------------------------------------- user actions

function mustGet(id: string): SmsTransaction {
  const t = db.sms.get(id)
  if (!t) throw new ServiceError('Transaction not found')
  return t
}

export function cancelRequest(id: string): SmsTransaction {
  const user = getCurrentUser()
  const t = mustGet(id)
  if (!user || !canManageTransaction(user, t)) throw new ServiceError('You cannot cancel this request')
  if (t.queueStatus !== 'pending' && t.queueStatus !== 'awaiting_approval') {
    throw new ServiceError('Only pending requests can be cancelled — this one is already being processed')
  }
  const r = patchTx(id, { queueStatus: 'cancelled', configResult: 'not_applicable', completedAt: nowIso(), error: 'Cancelled by user' })
  addEvent(id, 'cancel', `Cancelled by ${user.name}`, user.name)
  logActivity('sms', 'cancel', 'sms', id, `Cancelled ${t.commandName} for ${t.deviceName}`)
  return r
}

export function approveRequest(id: string): SmsTransaction {
  const user = getCurrentUser()
  const t = mustGet(id)
  if (!user || !can(user, 'queue.manage_all')) throw new ServiceError('Only an administrator can approve commands')
  if (t.queueStatus !== 'awaiting_approval') throw new ServiceError('This request is not awaiting approval')
  const r = patchTx(id, { queueStatus: 'pending', approval: { ...t.approval, status: 'approved', by: user.id, at: nowIso() } })
  addEvent(id, 'approval', `Approved by ${user.name} — queued`, user.name)
  logActivity('sms', 'approve', 'sms', id, `Approved ${t.commandName} for ${t.deviceName}`)
  return r
}

export function rejectRequest(id: string, reason = 'Rejected'): SmsTransaction {
  const user = getCurrentUser()
  const t = mustGet(id)
  if (!user || !can(user, 'queue.manage_all')) throw new ServiceError('Only an administrator can reject commands')
  if (t.queueStatus !== 'awaiting_approval') throw new ServiceError('This request is not awaiting approval')
  const r = patchTx(id, {
    queueStatus: 'cancelled', configResult: 'not_applicable', completedAt: nowIso(), error: `${reason} by ${user.name}`,
    approval: { ...t.approval, status: 'rejected', by: user.id, at: nowIso() },
  })
  addEvent(id, 'approval', `Rejected by ${user.name}`, user.name)
  logActivity('sms', 'reject', 'sms', id, `Rejected ${t.commandName} for ${t.deviceName}`)
  return r
}

export function retryRequest(id: string, opts: { auto?: boolean } = {}): SmsTransaction {
  const user = getCurrentUser()
  const t = mustGet(id)
  if (!opts.auto && (!user || !canManageTransaction(user, t))) throw new ServiceError('You cannot retry this request')
  if (t.queueStatus !== 'failed' && t.queueStatus !== 'timed_out') throw new ServiceError('Only failed or timed-out requests can be retried')
  const max = getSettings().sim.maxRetries
  if (t.retryCount >= max) throw new ServiceError(`Retry limit reached (${max}). Create a fresh request instead.`)
  const active = activeSessionFor(t.deviceId, t.id)
  if (active) throw new ServiceError(`${t.deviceName} already has an active session (${active.id}). Wait for it to finish.`)
  const device = db.devices.get(t.deviceId)
  if (!device || device.deletedAt || device.status !== 'active') throw new ServiceError('The device is no longer active')

  const actor = opts.auto ? 'Auto-retry' : user!.name
  const r = patchTx(id, {
    queueStatus: 'pending', sendStatus: 'not_sent', replyStatus: 'none', configResult: 'pending',
    gpsReply: null, error: null, retryCount: t.retryCount + 1, gatewayId: null, processingStartedAt: null,
    sentAt: null, replyDeadline: null, repliedAt: null, completedAt: null,
  })
  addEvent(id, 'retry', `Retry #${r.retryCount} queued by ${actor}`, actor)
  db.messages.create({
    id: randomId('msg'), deviceId: t.deviceId, direction: 'out', body: t.content, at: nowIso(), smsId: id,
    from: db.gateways.list()[0]?.simNumber ?? '', matched: true, note: `Retry #${r.retryCount}`, simulated: true,
  })
  logActivity('sms', 'retry', 'sms', id, `Retry #${r.retryCount}: ${t.commandName} → ${t.deviceName}`, opts.auto ? { userId: null, userName: 'Auto-retry' } : undefined)
  return r
}

// ---------------------------------------------------------------- gateway-facing API

/** GET /api/gateway/jobs — hands the next job to the gateway (one at a time). */
export function claimNextJob(gatewayId: string): SmsTransaction | null {
  if (db.sms.find((t) => t.queueStatus === 'processing')) return null
  const pending = db.sms
    .filter((t) => t.queueStatus === 'pending')
    .sort((a, b) => (a.priority === b.priority ? a.createdAt.localeCompare(b.createdAt) : a.priority === 'high' ? -1 : 1))
  const next = pending[0]
  if (!next) return null
  const r = patchTx(next.id, { queueStatus: 'processing', sendStatus: 'sending', processingStartedAt: nowIso(), gatewayId })
  addEvent(r.id, 'processing', 'Gateway picked up the request and is submitting the SMS')
  logGateway('job_claimed', `Processing ${r.id} → ${formatPhone(r.deviceNumber)}`, gatewayId)
  return r
}

/** POST /api/gateway/result */
export function reportResult(id: string, result: { ok: boolean; error?: string }): SmsTransaction | null {
  const t = db.sms.get(id)
  if (!t || t.queueStatus !== 'processing') return null
  if (result.ok) {
    const r = patchTx(id, { queueStatus: 'sent', sendStatus: 'submitted', sentAt: nowIso(), error: null })
    addEvent(id, 'sent', 'SMS submitted to the network by the gateway (this is NOT a configuration confirmation)')
    bumpGateway('smsSent')
    logGateway('sms_sent', `${id} submitted to ${formatPhone(t.deviceNumber)}`, t.gatewayId ?? 'gw_virtual')
    return r
  }
  const r = patchTx(id, {
    queueStatus: 'failed', sendStatus: 'failed', configResult: 'not_applicable', error: result.error ?? 'SMS sending failed', completedAt: nowIso(),
  })
  addEvent(id, 'failed', `SMS sending failed: ${r.error}`)
  logGateway('sms_failed', `${id} failed: ${r.error}`, t.gatewayId ?? 'gw_virtual')
  const s = getSettings().sim
  if (s.autoRetry && r.retryCount < s.maxRetries) {
    db.simJobs.create({ id: randomId('job'), kind: 'retry', smsId: id, dueAt: Date.now() + s.retryDelayMs })
    addEvent(id, 'retry', `Auto-retry scheduled in ${Math.round(s.retryDelayMs / 1000)}s`)
  }
  return r
}

/** After a successful submit, start waiting for the GPS device to answer. */
export function markAwaitingReply(id: string): SmsTransaction | null {
  const t = db.sms.get(id)
  if (!t || t.queueStatus !== 'sent') return null
  const tpl = db.templates.get(t.templateId)
  if (tpl && !tpl.expectsReply) {
    addEvent(id, 'completed', 'Command does not expect a reply — marked complete (result cannot be verified)')
    return patchTx(id, { queueStatus: 'completed', configResult: 'not_applicable', completedAt: nowIso() })
  }
  const timeout = (tpl?.timeoutSec ?? getSettings().sim.defaultTimeoutSec) * 1000
  const r = patchTx(id, { queueStatus: 'waiting_reply', replyStatus: 'awaiting', replyDeadline: new Date(Date.now() + timeout).toISOString() })
  addEvent(id, 'waiting', `Waiting for GPS reply (timeout ${Math.round(timeout / 1000)}s)`)
  return r
}

export function expireTimeouts(now = Date.now()): void {
  for (const t of db.sms.filter((x) => x.queueStatus === 'waiting_reply' && !!x.replyDeadline && new Date(x.replyDeadline).getTime() <= now)) {
    patchTx(t.id, {
      queueStatus: 'timed_out', replyStatus: 'timed_out', configResult: 'unknown', completedAt: nowIso(),
      error: 'No reply received from the GPS device before the timeout',
    })
    addEvent(t.id, 'timeout', 'No GPS reply before timeout — configuration state is unknown')
    logGateway('reply_timeout', `${t.id} timed out waiting for ${formatPhone(t.deviceNumber)}`)
  }
}

export function failProcessing(reason: string): void {
  for (const t of db.sms.filter((x) => x.queueStatus === 'processing')) {
    patchTx(t.id, { queueStatus: 'failed', sendStatus: 'failed', configResult: 'not_applicable', error: reason, completedAt: nowIso() })
    addEvent(t.id, 'failed', reason)
    logGateway('sms_failed', `${t.id} failed: ${reason}`)
  }
}

export function classifyReply(template: CommandTemplate | undefined, body: string): ConfigResult {
  if (!template) return 'unknown'
  const ok = safeRegex(template.successPattern)
  const bad = safeRegex(template.failurePattern)
  const isBad = !!bad && bad.test(body)
  const isOk = !!ok && ok.test(body)
  if (isBad) return 'failure'
  if (isOk) return 'success'
  return 'unknown'
}

/** POST /api/gateway/incoming — verifies the sender and correlates the reply. */
export function ingestIncomingSms(input: { from: string; body: string; receivedAt?: string; simulated?: boolean }): ConversationMessage {
  const at = input.receivedAt ?? nowIso()
  const from = normalizePhone(input.from) ?? input.from.trim()
  const device = db.devices.find((d) => !d.deletedAt && normalizePhone(d.mobile) === from)
  bumpGateway('smsReceived')

  const base = { id: randomId('msg'), direction: 'in' as const, body: input.body, at, from, simulated: true as const }

  if (!device) {
    const m = db.messages.create({ ...base, deviceId: null, smsId: null, matched: false, note: 'Unknown sender — not a registered GPS device' })
    logGateway('incoming_unmatched', `SMS from unregistered number ${formatPhone(from)}`)
    return m
  }

  const candidates = db.sms.filter((t) => t.deviceId === device.id && (t.queueStatus === 'waiting_reply' || t.queueStatus === 'sent'))
  if (candidates.length !== 1) {
    const note = candidates.length === 0
      ? 'No active configuration session for this device — not assigned to any staff member'
      : 'Ambiguous: several sessions are waiting — not assigned'
    const m = db.messages.create({ ...base, deviceId: device.id, smsId: null, matched: false, note })
    db.devices.update(device.id, { lastSeenAt: at })
    logGateway('incoming_unmatched', `Unmatched reply from ${device.name}: ${note}`)
    return m
  }

  const tx = candidates[0]
  const tpl = db.templates.get(tx.templateId)
  const result = classifyReply(tpl, input.body)
  patchTx(tx.id, {
    queueStatus: 'completed', replyStatus: 'received', gpsReply: input.body, repliedAt: at, completedAt: at, configResult: result,
    error: result === 'failure' ? 'GPS device rejected the command' : null,
  })
  addEvent(
    tx.id, 'reply',
    `GPS reply received: "${input.body}" → configuration ${result === 'success' ? 'SUCCESSFUL' : result === 'failure' ? 'FAILED' : 'UNKNOWN (reply did not match any pattern)'}`,
  )
  const m = db.messages.create({ ...base, deviceId: device.id, smsId: tx.id, matched: true, note: null })
  db.devices.update(device.id, { lastSeenAt: at })
  logGateway('incoming_matched', `Reply from ${device.name} matched to ${tx.id} (${result})`)
  logActivity('sms', 'reply', 'sms', tx.id, `${device.name}: ${result}`, { userId: null, userName: 'Virtual Gateway' })
  return m
}

export function getTransaction(id: string): SmsTransaction | undefined {
  return db.sms.get(id)
}

export function staffForTx(t: SmsTransaction): User | undefined {
  return db.users.get(t.staffId)
}

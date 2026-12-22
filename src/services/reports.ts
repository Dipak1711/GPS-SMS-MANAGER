import type { ActivityLog, SmsTransaction, User } from '../types'
import { db } from './storage/db'
import { dayKey, fmtDateTime, formatPhone, monthKey } from '../lib/utils'
import { visibleDevices, visibleTransactions, isAdmin } from './access'
import { isDeviceOnline } from './devices'
import { getSettings } from './settings'
import { ACTIVE_STATUSES } from './sms'

export type ReportKind = 'daily' | 'monthly' | 'staff' | 'device' | 'status' | 'config' | 'gateway'

export const REPORT_TYPES: { kind: ReportKind; label: string; adminOnly?: boolean }[] = [
  { kind: 'daily', label: 'Daily SMS' },
  { kind: 'monthly', label: 'Monthly SMS' },
  { kind: 'staff', label: 'Staff-wise SMS' },
  { kind: 'device', label: 'Device-wise SMS' },
  { kind: 'status', label: 'Successful / Failed SMS' },
  { kind: 'config', label: 'GPS Configuration' },
  { kind: 'gateway', label: 'Gateway Activity', adminOnly: true },
]

export interface ReportColumn { key: string; label: string; align?: 'right' | 'left' }
export type ReportRow = Record<string, string | number>
export interface ReportResult { columns: ReportColumn[]; rows: ReportRow[] }

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')

interface Counts { total: number; submitted: number; failed: number; success: number; cfgFail: number; unknown: number; timedOut: number }
function count(list: SmsTransaction[]): Counts {
  return {
    total: list.length,
    submitted: list.filter((t) => t.sendStatus === 'submitted').length,
    failed: list.filter((t) => t.sendStatus === 'failed').length,
    success: list.filter((t) => t.configResult === 'success').length,
    cfgFail: list.filter((t) => t.configResult === 'failure').length,
    unknown: list.filter((t) => t.configResult === 'unknown').length,
    timedOut: list.filter((t) => t.queueStatus === 'timed_out').length,
  }
}
const countCols: ReportColumn[] = [
  { key: 'total', label: 'Requests', align: 'right' },
  { key: 'submitted', label: 'SMS Sent', align: 'right' },
  { key: 'failed', label: 'SMS Failed', align: 'right' },
  { key: 'success', label: 'Config Success', align: 'right' },
  { key: 'cfgFail', label: 'Config Failed', align: 'right' },
  { key: 'timedOut', label: 'Timed Out', align: 'right' },
  { key: 'rate', label: 'Success Rate', align: 'right' },
]
const countRow = (c: Counts): ReportRow => ({ ...c, rate: pct(c.success, c.total) })

function group(list: SmsTransaction[], keyOf: (t: SmsTransaction) => string): Map<string, SmsTransaction[]> {
  const m = new Map<string, SmsTransaction[]>()
  for (const t of list) {
    const k = keyOf(t)
    const arr = m.get(k)
    if (arr) arr.push(t)
    else m.set(k, [t])
  }
  return m
}

export function inRange(iso: string, from: string, to: string): boolean {
  const k = dayKey(iso)
  return (!from || k >= from) && (!to || k <= to)
}

export function runReport(kind: ReportKind, user: User, from: string, to: string): ReportResult {
  const txs = visibleTransactions(user).filter((t) => inRange(t.createdAt, from, to))
  switch (kind) {
    case 'daily':
    case 'monthly': {
      const g = group(txs, (t) => (kind === 'daily' ? dayKey(t.createdAt) : monthKey(t.createdAt)))
      const rows = [...g.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, l]) => ({ period: k, ...countRow(count(l)) }))
      return { columns: [{ key: 'period', label: kind === 'daily' ? 'Date' : 'Month' }, ...countCols], rows }
    }
    case 'staff': {
      const g = group(txs, (t) => t.staffName)
      const rows = [...g.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => ({ staff: k, ...countRow(count(l)) }))
      return { columns: [{ key: 'staff', label: 'Staff' }, ...countCols], rows }
    }
    case 'device': {
      const g = group(txs, (t) => t.deviceId)
      const rows = [...g.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => {
        const d = db.devices.get(k)
        return { device: d?.name ?? l[0].deviceName, mobile: formatPhone(l[0].deviceNumber), vehicle: d?.vehicleNumber ?? '—', ...countRow(count(l)) }
      })
      return { columns: [{ key: 'device', label: 'Device' }, { key: 'mobile', label: 'Mobile' }, { key: 'vehicle', label: 'Vehicle' }, ...countCols], rows }
    }
    case 'status': {
      const rows = txs.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((t) => ({
        id: t.id, time: fmtDateTime(t.createdAt), device: t.deviceName, staff: t.staffName, command: t.commandName,
        sendStatus: t.sendStatus.replace('_', ' '), queueStatus: t.queueStatus.replace('_', ' '), retries: t.retryCount, error: t.error ?? '',
      }))
      return {
        columns: [
          { key: 'id', label: 'SMS ID' }, { key: 'time', label: 'Created' }, { key: 'device', label: 'Device' }, { key: 'staff', label: 'Staff' },
          { key: 'command', label: 'Command' }, { key: 'sendStatus', label: 'SMS Status' }, { key: 'queueStatus', label: 'Queue Status' },
          { key: 'retries', label: 'Retries', align: 'right' }, { key: 'error', label: 'Error' },
        ],
        rows,
      }
    }
    case 'config': {
      const rows = txs.filter((t) => t.sendStatus === 'submitted').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((t) => ({
        id: t.id, time: fmtDateTime(t.createdAt), device: t.deviceName, command: t.commandName, content: t.content,
        reply: t.gpsReply ?? '', result: t.configResult.replace('_', ' '), staff: t.staffName,
      }))
      return {
        columns: [
          { key: 'id', label: 'SMS ID' }, { key: 'time', label: 'Created' }, { key: 'device', label: 'Device' }, { key: 'command', label: 'Command' },
          { key: 'content', label: 'SMS Sent' }, { key: 'reply', label: 'GPS Reply' }, { key: 'result', label: 'Config Result' }, { key: 'staff', label: 'Staff' },
        ],
        rows,
      }
    }
    case 'gateway': {
      if (!isAdmin(user)) return { columns: [], rows: [] }
      const logs: ActivityLog[] = db.activity.filter((a) => a.category === 'gateway' && inRange(a.at, from, to))
      const rows = logs.slice().sort((a, b) => b.at.localeCompare(a.at)).map((a) => ({ time: fmtDateTime(a.at), action: a.action.replace(/_/g, ' '), details: a.details, actor: a.userName }))
      return { columns: [{ key: 'time', label: 'Time' }, { key: 'action', label: 'Event' }, { key: 'details', label: 'Details' }, { key: 'actor', label: 'Actor' }], rows }
    }
  }
}

// ------------------------------------------------------------------ dashboard
export function dashboardStats(user: User, now = Date.now()) {
  const settings = getSettings()
  const devices = visibleDevices(user)
  const txs = visibleTransactions(user)
  const online = devices.filter((d) => isDeviceOnline(d, settings.prefs.onlineWindowHours, now)).length
  const sent = txs.filter((t) => t.sendStatus === 'submitted').length
  const failed = txs.filter((t) => t.sendStatus === 'failed').length
  const pending = txs.filter((t) => ['awaiting_approval', 'pending', 'processing'].includes(t.queueStatus)).length
  const todayKey = dayKey(new Date(now).toISOString())

  // last 14 days
  const days: { key: string; label: string; sent: number; failed: number; success: number }[] = []
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now - i * 86_400_000)
    const key = dayKey(d.toISOString())
    days.push({ key, label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }), sent: 0, failed: 0, success: 0 })
  }
  for (const t of txs) {
    const row = days.find((d) => d.key === dayKey(t.createdAt))
    if (!row) continue
    if (t.sendStatus === 'submitted') row.sent++
    if (t.sendStatus === 'failed') row.failed++
    if (t.configResult === 'success') row.success++
  }

  const staffMap = group(txs, (t) => t.staffId)
  const staffPerf = [...staffMap.entries()].map(([id, l]) => {
    const c = count(l)
    return { id, name: db.users.get(id)?.name ?? l[0].staffName, total: c.total, success: c.success, failed: c.failed + c.cfgFail, rate: c.total ? Math.round((c.success / c.total) * 100) : 0 }
  }).sort((a, b) => b.total - a.total)

  const cfg = count(txs)
  const activeSessions = txs.filter((t) => ACTIVE_STATUSES.includes(t.queueStatus)).length
  return {
    devices: devices.length,
    online,
    offline: devices.length - online,
    sent, failed, pending, total: txs.length,
    today: txs.filter((t) => dayKey(t.createdAt) === todayKey).length,
    activeStaff: db.users.filter((u) => u.role === 'staff' && u.active && !u.deletedAt).length,
    configSuccess: cfg.success, configFailed: cfg.cfgFail, configUnknown: cfg.unknown, timedOut: cfg.timedOut,
    days, staffPerf, activeSessions,
    deviceStatus: [
      { name: 'Active', value: devices.filter((d) => d.status === 'active').length },
      { name: 'Maintenance', value: devices.filter((d) => d.status === 'maintenance').length },
      { name: 'Inactive', value: devices.filter((d) => d.status === 'inactive').length },
    ],
  }
}

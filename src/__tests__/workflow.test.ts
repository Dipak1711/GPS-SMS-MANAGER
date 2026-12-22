import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../services/storage/db'
import { kv, notifyAll } from '../services/storage/storage'
import { seedDemoData } from '../services/storage/seed'
import { resetDemoData } from '../services/bootstrap'
import { login, logout, getCurrentUser } from '../services/session'
import { can, visibleDevices, visibleTransactions } from '../services/access'
import { approveRequest, cancelRequest, createRequest, ingestIncomingSms, retryRequest } from '../services/sms'
import { saveBrand, deleteBrand, deleteTemplate, saveTemplate, supportedCommandsFor } from '../services/catalog'
import { deleteDevice, saveDevice } from '../services/devices'
import { deleteStaff, saveStaff } from '../services/users'
import { setEnabled, setStatus, simulateNetwork, getGateway, isGatewayOnline } from '../services/gateway'
import { getSettings, saveSettings } from '../services/settings'
import { dashboardStats, runReport } from '../services/reports'
import { tick } from '../simulation/engine'
import { toCsv, normalizePhone, randomId } from '../lib/utils'
import { buildCommand } from '../lib/template'
import { ServiceError } from '../services/errors'
import type { SimScenario, SmsTransaction } from '../types'

let reqN = 0
const rid = () => `test-${++reqN}`

/** Advance the (faked) clock and run the simulation engine until pred() is true. */
function runUntil(pred: () => boolean, maxMs = 150_000, step = 400): boolean {
  for (let t = 0; t < maxMs; t += step) {
    if (pred()) return true
    vi.setSystemTime(Date.now() + step)
    tick()
  }
  return pred()
}
const tx = (id: string) => db.sms.get(id)!
const send = (deviceId: string, templateId: string, params: Record<string, string> = {}) => {
  const t = db.templates.get(templateId)!
  const values = { ...Object.fromEntries(t.params.map((p) => [p.key, p.defaultValue])), ...params }
  return createRequest({ deviceId, templateId, params: values, priority: 'normal', requestId: rid() })
}
const setScenario = (scenario: SimScenario) => { const s = getSettings(); saveSettings({ ...s, sim: { ...s.sim, scenario } }, 'test') }

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date())
  kv.remove('session')
  await seedDemoData()
  notifyAll()
  await login('admin', 'Admin@123')
})
afterEach(() => vi.useRealTimers())

describe('seed data & storage', () => {
  it('creates a realistic dataset', () => {
    expect(db.users.list().filter((u) => u.role === 'staff').length).toBeGreaterThanOrEqual(8)
    expect(db.devices.list().length).toBeGreaterThanOrEqual(20)
    expect(db.brands.list().length).toBeGreaterThanOrEqual(4)
    expect(db.models.list().length).toBeGreaterThanOrEqual(6)
    expect(db.templates.list().length).toBeGreaterThanOrEqual(15)
    expect(db.sms.list().length).toBeGreaterThan(100)
    expect(db.messages.list().length).toBeGreaterThan(100)
    expect(db.activity.list().length).toBeGreaterThan(100)
    expect(db.gateways.list()).toHaveLength(1)
  })
  it('seeds the exact client-supplied command format', () => {
    const t = db.templates.get('cmd_rp_server')!
    const { content, errors } = buildCommand(t, Object.fromEntries(t.params.map((p) => [p.key, p.defaultValue])))
    expect(errors).toEqual({})
    expect(content).toBe('rpointais,SET PIP:commonlayer.parivahan.gov.in,PPT:9031,EIP:commonlayer.parivahan.gov.in,EPT:9032,MOD:1,URH:10')
  })
  it('persists to LocalStorage and survives a "refresh" (cache cleared)', () => {
    const t = send('dev_01', 'cmd_rp_apn')
    const raw = JSON.parse(localStorage.getItem('gpsm:sms_queue')!)
    expect(raw.some((x: SmsTransaction) => x.id === t.id)).toBe(true)
    notifyAll() // drops in-memory cache => forces re-read from LocalStorage
    expect(db.sms.get(t.id)?.content).toBe(t.content)
  })
  it('reset restores the original dataset and removes new data', async () => {
    const before = db.sms.list().length
    send('dev_01', 'cmd_rp_apn')
    saveBrand({ name: 'ZZ Test', manufacturer: 'x', country: '', description: '', status: 'active' })
    expect(db.sms.list().length).toBe(before + 1)
    await resetDemoData()
    expect(db.sms.list().length).toBe(before)
    expect(db.brands.find((b) => b.name === 'ZZ Test')).toBeUndefined()
  })
  it('generates unique sequential SMS IDs', () => {
    const a = send('dev_01', 'cmd_rp_apn')
    const b = send('dev_02', 'cmd_rp_apn')
    expect(a.id).not.toBe(b.id)
    expect(Number(b.id.slice(4))).toBe(Number(a.id.slice(4)) + 1)
  })
})

describe('authentication & permissions', () => {
  it('rejects wrong password, deactivated accounts and logs failed attempts', async () => {
    logout()
    await expect(login('admin', 'nope')).rejects.toThrow(/Invalid/)
    await expect(login('anjali', 'Staff@123')).rejects.toThrow(/deactivated/)
    expect(db.activity.list().some((l) => l.action === 'login_failed')).toBe(true)
    await login('priya', 'Staff@123')
    expect(getCurrentUser()?.username).toBe('priya')
  })
  it('staff cannot perform admin actions', async () => {
    logout(); await login('kavita', 'Staff@123')
    expect(() => saveBrand({ name: 'Hack', manufacturer: 'x', country: '', description: '', status: 'active' })).toThrow(/Super Admin/)
    expect(() => deleteBrand('brand_rpoint')).toThrow()
    await expect(saveStaff({ name: 'x', username: 'xxx', email: 'x@y.z', phone: '', designation: '', password: 'Abcdef12', permissions: [], active: true })).rejects.toThrow()
  })
  it('device visibility is limited by permission & assignment', async () => {
    logout(); await login('kavita', 'Staff@123')
    const me = getCurrentUser()!
    const mine = visibleDevices(me)
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.length).toBeLessThan(db.devices.list().length)
    expect(mine.every((d) => d.assignedStaffId === me.id)).toBe(true)
    expect(can(me, 'devices.manage')).toBe(false)
    const other = db.devices.list().find((d) => d.assignedStaffId !== me.id && d.status === 'active')!
    expect(() => send(other.id, 'cmd_rp_apn')).toThrow(/not authorised|permission|not found|not supported/i)
    expect(() => saveDevice({ name: 'n', imei: '123456789012345', brandId: 'brand_rpoint', modelId: 'model_rp_pro', mobile: '9876543210', vehicleNumber: 'MH12AB1234', customerName: 'c', installationDate: '2026-01-01', status: 'active', assignedStaffId: null, notes: '' })).toThrow(/permission/i)
  })
  it('staff only see transactions they are allowed to', async () => {
    logout(); await login('kavita', 'Staff@123')
    const me = getCurrentUser()!
    const vis = visibleTransactions(me)
    expect(vis.length).toBeLessThan(db.sms.list().length)
  })
})

describe('SMS validation & business rules', () => {
  it('validates command parameters', () => {
    expect(() => send('dev_01', 'cmd_rp_server', { ppt: '99999' })).toThrow(ServiceError)
    try { send('dev_01', 'cmd_rp_server', { ppt: '99999', pip: 'not a host' }) } catch (e) {
      expect((e as ServiceError).fields.ppt).toMatch(/at most 65535/)
      expect((e as ServiceError).fields.pip).toMatch(/valid domain/)
    }
    expect(() => send('dev_01', 'cmd_rp_apn', { apn: '' })).toThrow(ServiceError)
    expect(() => send('dev_01', 'cmd_rp_interval', { interval: 'abc' })).toThrow(ServiceError)
  })
  it('rejects commands that do not belong to the device model', () => {
    expect(() => send('dev_01', 'cmd_gs_apn')).toThrow(/not supported/)
    expect(() => send('dev_01', 'cmd_rp_overspeed')).not.toThrow() // pro supports overspeed
    expect(() => send('dev_09', 'cmd_rp_overspeed')).toThrow(/not supported/) // lite does not
  })
  it('rejects inactive commands, inactive devices and invalid numbers', () => {
    expect(() => send('dev_20', 'cmd_gs_legacy')).toThrow(/inactive|not supported/i)
    const inactive = db.devices.list().find((d) => d.status !== 'active')!
    expect(() => send(inactive.id, 'cmd_rp_apn')).toThrow()
    db.devices.update('dev_02', { mobile: '12345' })
    expect(() => send('dev_02', 'cmd_rp_apn')).toThrow(/mobile number is invalid/)
  })
  it('blocks duplicate requests and overlapping sessions on the same device', () => {
    const fixed = 'dup-key'
    createRequest({ deviceId: 'dev_01', templateId: 'cmd_rp_apn', params: { apn: 'internet' }, priority: 'normal', requestId: fixed })
    expect(() => createRequest({ deviceId: 'dev_02', templateId: 'cmd_rp_apn', params: { apn: 'internet' }, priority: 'normal', requestId: fixed })).toThrow(/Duplicate/)
    expect(() => send('dev_01', 'cmd_rp_interval')).toThrow(/active configuration session/)
  })
  it('normalises Indian mobile numbers', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('+919876543210')
    expect(normalizePhone('09876543210')).toBe('+919876543210')
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('5876543210')).toBeNull()
  })
})

describe('queue processing through the virtual gateway', () => {
  it('runs a realistic multi-stage flow ending in confirmed configuration', () => {
    const t = send('dev_01', 'cmd_rp_apn')
    expect(tx(t.id).queueStatus).toBe('pending')
    expect(tx(t.id).sendStatus).toBe('not_sent')
    const seen = new Set<string>()
    runUntil(() => { seen.add(tx(t.id).queueStatus); return tx(t.id).queueStatus === 'completed' })
    expect([...seen]).toEqual(expect.arrayContaining(['pending', 'processing', 'sent', 'waiting_reply', 'completed']))
    const done = tx(t.id)
    expect(done.sendStatus).toBe('submitted')
    expect(done.replyStatus).toBe('received')
    expect(done.configResult).toBe('success')
    expect(done.gpsReply).toMatch(/APN OK/)
    expect(db.smsLogs.filter((e) => e.smsId === t.id).length).toBeGreaterThanOrEqual(5)
    expect(db.messages.filter((m) => m.smsId === t.id).map((m) => m.direction).sort()).toEqual(['in', 'out'])
    expect(db.devices.get('dev_01')!.lastSeenAt).not.toBeNull()
  })
  it('never fakes instant success: nothing is sent immediately after clicking send', () => {
    const t = send('dev_01', 'cmd_rp_apn')
    tick()
    expect(tx(t.id).queueStatus).toBe('processing')
    expect(tx(t.id).sendStatus).toBe('sending')
    expect(tx(t.id).configResult).toBe('pending')
  })
  it('processes strictly one request at a time, in order (high priority first)', () => {
    const a = send('dev_01', 'cmd_rp_apn')
    const b = send('dev_02', 'cmd_rp_apn')
    const c = createRequest({ deviceId: 'dev_04', templateId: 'cmd_rp_apn', params: { apn: 'internet' }, priority: 'high', requestId: rid() })
    let maxProcessing = 0
    const order: string[] = []
    runUntil(() => {
      const processing = db.sms.list().filter((x) => x.queueStatus === 'processing')
      maxProcessing = Math.max(maxProcessing, processing.length)
      processing.forEach((p) => !order.includes(p.id) && order.push(p.id))
      return [a, b, c].every((x) => tx(x.id).queueStatus === 'completed')
    })
    expect(maxProcessing).toBe(1)
    expect(order).toEqual([c.id, a.id, b.id])
  })
  it('applies deterministic outcomes per device number (digit rules)', () => {
    const cases = [
      ['dev_13', 'timed_out', 'unknown'], // ends in 3: no reply
      ['dev_14', 'completed', 'failure'], // ends in 5: device error
      ['dev_16', 'completed', 'unknown'], // ends in 9: unrecognised reply
    ] as const
    for (const [dev, status, cfg] of cases) {
      const t = send(dev, 'cmd_tn_apn')
      expect(runUntil(() => ['completed', 'timed_out', 'failed'].includes(tx(t.id).queueStatus), 200_000)).toBe(true)
      expect(tx(t.id).queueStatus).toBe(status)
      expect(tx(t.id).configResult).toBe(cfg)
      // SMS submission and configuration success are separate:
      expect(tx(t.id).sendStatus).toBe('submitted')
      expect(tx(t.id).configResult).not.toBe('success')
    }
  })
  it('SMS failure then manual retry succeeds (number ending in 7)', () => {
    const t = send('dev_15', 'cmd_tn_apn')
    runUntil(() => tx(t.id).queueStatus === 'failed')
    expect(tx(t.id).sendStatus).toBe('failed')
    expect(tx(t.id).error).toMatch(/rejected/i)
    retryRequest(t.id)
    expect(tx(t.id).retryCount).toBe(1)
    expect(tx(t.id).queueStatus).toBe('pending')
    runUntil(() => tx(t.id).queueStatus === 'completed')
    expect(tx(t.id).configResult).toBe('success')
    expect(db.smsLogs.filter((e) => e.smsId === t.id && e.type === 'retry').length).toBe(1)
  })
  it('auto-retry setting retries failed submissions automatically', () => {
    const s = getSettings(); saveSettings({ ...s, sim: { ...s.sim, autoRetry: true, retryDelayMs: 1000 } }, 'test')
    const t = send('dev_15', 'cmd_tn_apn')
    runUntil(() => tx(t.id).queueStatus === 'completed')
    expect(tx(t.id).retryCount).toBe(1)
    expect(tx(t.id).configResult).toBe('success')
  })
  it('retry limit is enforced', () => {
    setScenario('sms_fail')
    const t = send('dev_01', 'cmd_rp_apn')
    for (let i = 0; i < getSettings().sim.maxRetries; i++) {
      runUntil(() => tx(t.id).queueStatus === 'failed')
      retryRequest(t.id)
    }
    runUntil(() => tx(t.id).queueStatus === 'failed')
    expect(() => retryRequest(t.id)).toThrow(/Retry limit/)
  })
  it('scenario overrides work (all_success / config_fail / no_reply / sms_fail)', () => {
    const expected: Record<string, [string, string]> = { all_success: ['completed', 'success'], config_fail: ['completed', 'failure'], no_reply: ['timed_out', 'unknown'], sms_fail: ['failed', 'not_applicable'] }
    let n = 0
    for (const [sc, [qs, cfg]] of Object.entries(expected)) {
      setScenario(sc as SimScenario)
      const t = send(`dev_0${4 + ++n}`, 'cmd_rp_apn')
      runUntil(() => ['completed', 'timed_out', 'failed'].includes(tx(t.id).queueStatus), 200_000)
      expect([sc, tx(t.id).queueStatus, tx(t.id).configResult]).toEqual([sc, qs, cfg])
    }
  })
  it('cancel works on pending requests only', () => {
    const a = send('dev_01', 'cmd_rp_apn')
    const b = send('dev_02', 'cmd_rp_apn')
    tick() // a -> processing
    expect(() => cancelRequest(a.id)).toThrow(/already being processed/)
    cancelRequest(b.id)
    expect(tx(b.id).queueStatus).toBe('cancelled')
    expect(db.sms.get(b.id)).toBeDefined() // history is kept
    runUntil(() => tx(a.id).queueStatus === 'completed')
    expect(tx(b.id).queueStatus).toBe('cancelled')
    send('dev_02', 'cmd_rp_apn') // device is free again
  })
})

describe('approval workflow', () => {
  it('staff request needs admin approval; admin approval releases it into the queue', async () => {
    logout(); await login('priya', 'Staff@123')
    const me = getCurrentUser()!
    const dev = db.devices.list().find((d) => d.status === 'active' && d.modelId === 'model_rp_pro' && !db.sms.list().some((t) => t.deviceId === d.id && ['awaiting_approval'].includes(t.queueStatus)))!
    const t = send(dev.id, 'cmd_rp_restart')
    expect(tx(t.id).queueStatus).toBe('awaiting_approval')
    runUntil(() => false, 10_000)
    expect(tx(t.id).queueStatus).toBe('awaiting_approval') // engine must not touch it
    logout(); await login('kavita', 'Staff@123')
    expect(() => approveRequest(t.id)).toThrow(/administrator/)
    logout(); await login('admin', 'Admin@123')
    approveRequest(t.id)
    expect(tx(t.id).approval.status).toBe('approved')
    runUntil(() => tx(t.id).queueStatus === 'completed')
    expect(tx(t.id).configResult).toBe('success')
    expect(me.id).toBe(tx(t.id).staffId)
  })
  it('admin requests skip approval', () => {
    const t = send('dev_01', 'cmd_rp_restart')
    expect(tx(t.id).queueStatus).toBe('pending')
  })
})

describe('gateway offline / recovery', () => {
  it('keeps pending requests while offline and processes them after reconnection', () => {
    simulateNetwork('disconnected')
    expect(isGatewayOnline(getGateway())).toBe(false)
    const t = send('dev_01', 'cmd_rp_apn')
    runUntil(() => false, 20_000)
    expect(tx(t.id).queueStatus).toBe('pending')
    simulateNetwork('connected')
    runUntil(() => tx(t.id).queueStatus === 'completed')
    expect(tx(t.id).configResult).toBe('success')
    expect(db.activity.list().some((l) => l.action === 'reconnect')).toBe(true)
  })
  it('fails the in-flight request when the gateway drops, and buffers replies', () => {
    const t = send('dev_01', 'cmd_rp_apn')
    tick()
    expect(tx(t.id).queueStatus).toBe('processing')
    setStatus('offline')
    expect(tx(t.id).queueStatus).toBe('failed')
    expect(tx(t.id).error).toMatch(/offline/i)
    setStatus('online')
    retryRequest(t.id)
    runUntil(() => tx(t.id).queueStatus === 'waiting_reply')
    simulateNetwork('disconnected')
    runUntil(() => false, 15_000)
    expect(tx(t.id).queueStatus).toBe('waiting_reply') // reply buffered while offline
    simulateNetwork('connected')
    runUntil(() => tx(t.id).queueStatus === 'completed')
    expect(tx(t.id).configResult).toBe('success')
  })
  it('disable/enable changes status and only admin can control it', async () => {
    setEnabled(false)
    expect(isGatewayOnline(getGateway())).toBe(false)
    setEnabled(true)
    expect(isGatewayOnline(getGateway())).toBe(true)
    logout(); await login('priya', 'Staff@123')
    expect(() => setEnabled(false)).toThrow(/Super Admin/)
  })
})

describe('incoming SMS correlation', () => {
  it('shows replies from unknown senders as unmatched', () => {
    const m = ingestIncomingSms({ from: '9876500001', body: 'hello' })
    expect(m.matched).toBe(false)
    expect(m.deviceId).toBeNull()
    expect(m.smsId).toBeNull()
  })
  it('does not assign a reply from a known device to anyone when no session is active', () => {
    const dev = db.devices.get('dev_01')!
    const m = ingestIncomingSms({ from: dev.mobile, body: 'SET OK' })
    expect(m.matched).toBe(false)
    expect(m.deviceId).toBe(dev.id)
    expect(m.smsId).toBeNull()
    expect(m.note).toMatch(/No active configuration session/)
  })
  it('matches a manual reply to the single waiting session and classifies it by pattern', () => {
    setScenario('no_reply')
    const t = send('dev_01', 'cmd_rp_apn')
    runUntil(() => tx(t.id).queueStatus === 'waiting_reply')
    // reply from a different number must NOT match
    const wrong = ingestIncomingSms({ from: db.devices.get('dev_02')!.mobile, body: 'APN OK:internet' })
    expect(wrong.matched).toBe(false)
    expect(tx(t.id).queueStatus).toBe('waiting_reply')
    const ok = ingestIncomingSms({ from: db.devices.get('dev_01')!.mobile, body: 'ERR APN REJECTED' })
    expect(ok.matched).toBe(true)
    expect(tx(t.id).queueStatus).toBe('completed')
    expect(tx(t.id).configResult).toBe('failure')
  })
  it('late reply after a timeout is unmatched (not forced onto the old request)', () => {
    setScenario('no_reply')
    const t = send('dev_01', 'cmd_rp_apn')
    runUntil(() => tx(t.id).queueStatus === 'timed_out')
    const m = ingestIncomingSms({ from: db.devices.get('dev_01')!.mobile, body: 'APN OK:internet' })
    expect(m.matched).toBe(false)
    expect(tx(t.id).queueStatus).toBe('timed_out')
  })
})

describe('CRUD, history protection & reporting', () => {
  it('brand/model/command CRUD with referential protection', () => {
    const b = saveBrand({ name: 'NewBrand', manufacturer: 'M', country: 'IN', description: '', status: 'active' })
    expect(() => saveBrand({ name: 'newbrand', manufacturer: 'M', country: '', description: '', status: 'active' })).toThrow(ServiceError)
    saveBrand({ name: 'NewBrand2', manufacturer: 'M', country: 'IN', description: 'x', status: 'inactive' }, b.id)
    expect(db.brands.get(b.id)!.status).toBe('inactive')
    deleteBrand(b.id)
    expect(db.brands.get(b.id)).toBeUndefined()
    expect(() => deleteBrand('brand_rpoint')).toThrow(/models/)
  })
  it('creates a brand-new command at runtime and it becomes selectable only for its model', () => {
    const t = saveTemplate({
      name: 'Set Heartbeat', brandId: 'brand_geosentry', modelIds: ['model_gs_x1'], code: 'GS+HB={{sec}}', description: '', params: [{ key: 'sec', label: 'Seconds', type: 'number', required: true, defaultValue: '60', min: 10, max: 600 }],
      expectsReply: true, expectedResponse: '+GS:HB,OK', failureResponse: '+GS:HB,ERR', successPattern: 'HB,OK', failurePattern: 'ERR', timeoutSec: 30, requiresApproval: false, status: 'active',
    })
    expect(supportedCommandsFor('model_gs_x1').some((c) => c.id === t.id)).toBe(true)
    expect(supportedCommandsFor('model_gs_mini').some((c) => c.id === t.id)).toBe(false)
    const dev = db.devices.list().find((d) => d.modelId === 'model_gs_x1' && d.status === 'active' && !db.sms.list().some((x) => x.deviceId === d.id && x.queueStatus === 'awaiting_approval'))!
    const r = createRequest({ deviceId: dev.id, templateId: t.id, params: { sec: '90' }, priority: 'normal', requestId: rid() })
    expect(r.content).toBe('GS+HB=90')
    expect(() => saveTemplate({ ...t, code: 'GS+HB={{missing}}', brandId: t.brandId } as never, t.id)).toThrow(ServiceError)
    expect(() => deleteTemplate(t.id)).toThrow(/used by/)
  })
  it('device CRUD validates IMEI / duplicates and archives instead of destroying history', () => {
    const base = { name: 'New Dev', imei: '861234567890123', brandId: 'brand_rpoint', modelId: 'model_rp_pro', mobile: '9876543210', vehicleNumber: 'MH12ZZ9999', customerName: 'Cust', installationDate: '2026-01-01', status: 'active' as const, assignedStaffId: null, notes: '' }
    expect(() => saveDevice({ ...base, imei: '123' })).toThrow(ServiceError)
    expect(() => saveDevice({ ...base, modelId: 'model_tn_200' })).toThrow(ServiceError) // model/brand mismatch
    const d = saveDevice(base)
    expect(() => saveDevice({ ...base, imei: '861234567890124' })).toThrow(ServiceError) // duplicate mobile
    const upd = saveDevice({ ...base, name: 'Renamed' }, d.id)
    expect(upd.name).toBe('Renamed')
    const t = send(d.id, 'cmd_rp_apn')
    expect(() => deleteDevice(d.id)).toThrow(/active configuration session/)
    runUntil(() => tx(t.id).queueStatus === 'completed')
    deleteDevice(d.id)
    expect(db.devices.get(d.id)!.deletedAt).not.toBeNull()
    expect(db.sms.get(t.id)).toBeDefined() // transaction retained
  })
  it('staff deletion archives the account and keeps their transactions', async () => {
    const before = db.sms.list().filter((t) => t.staffId === 'usr_sanjay').length
    expect(before).toBeGreaterThan(0)
    deleteStaff('usr_sanjay')
    expect(db.users.get('usr_sanjay')!.deletedAt).not.toBeNull()
    expect(db.sms.list().filter((t) => t.staffId === 'usr_sanjay').length).toBe(before)
    logout()
    await expect(login('sanjay', 'Staff@123')).rejects.toThrow()
    await login('admin', 'Admin@123')
    expect(() => deleteStaff('usr_admin')).toThrow()
  })
  it('creates a staff account that can log in, and deactivation blocks login', async () => {
    await saveStaff({ name: 'Test User', username: 'testuser', email: 'test@x.example', phone: '', designation: 'QA', password: 'Passw0rd1', permissions: ['sms.send'], active: true })
    logout(); await login('testuser', 'Passw0rd1')
    logout(); await login('admin', 'Admin@123')
    const u = db.users.find((x) => x.username === 'testuser')!
    const { setUserActive } = await import('../services/users')
    setUserActive(u.id, false)
    logout()
    await expect(login('testuser', 'Passw0rd1')).rejects.toThrow(/deactivated/)
  })
  it('important actions create activity logs', () => {
    const t = send('dev_01', 'cmd_rp_apn')
    saveBrand({ name: 'LogBrand', manufacturer: 'm', country: '', description: '', status: 'active' })
    const actions = db.activity.list().map((l) => `${l.category}:${l.action}`)
    expect(actions).toEqual(expect.arrayContaining(['auth:login', 'sms:request', 'brand:create']))
    expect(db.activity.list().some((l) => l.entityId === t.id)).toBe(true)
  })
  it('dashboard statistics are calculated from stored records', () => {
    const s = dashboardStats(getCurrentUser()!)
    const all = db.sms.list()
    expect(s.total).toBe(all.length)
    expect(s.sent).toBe(all.filter((t) => t.sendStatus === 'submitted').length)
    expect(s.failed).toBe(all.filter((t) => t.sendStatus === 'failed').length)
    expect(s.devices).toBe(db.devices.list().filter((d) => !d.deletedAt).length)
    expect(s.online + s.offline).toBe(s.devices)
    expect(s.days).toHaveLength(14)
    expect(s.staffPerf.length).toBeGreaterThan(3)
  })
  it('reports produce rows and valid CSV for every report type', () => {
    const user = getCurrentUser()!
    for (const k of ['daily', 'monthly', 'staff', 'device', 'status', 'config', 'gateway'] as const) {
      const r = runReport(k, user, '', '')
      expect(r.rows.length, k).toBeGreaterThan(0)
      const csv = toCsv(r.columns.map((c) => c.label), r.rows.map((row) => r.columns.map((c) => row[c.key])))
      expect(csv.split('\r\n')).toHaveLength(r.rows.length + 1)
    }
    const narrow = runReport('daily', user, '2000-01-01', '2000-01-02')
    expect(narrow.rows).toHaveLength(0)
  })
  it('CSV escaping handles commas, quotes and newlines', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"'], ['l1\nl2', null]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n"l1\nl2",')
  })
  it('random ids are unique', () => {
    expect(new Set(Array.from({ length: 200 }, () => randomId('x'))).size).toBe(200)
  })
})

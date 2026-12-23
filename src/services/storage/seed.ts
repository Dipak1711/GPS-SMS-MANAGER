// Demo seed data. Fully FICTIONAL. Deterministic (seeded PRNG) so "Reset demo data"
// restores the same dataset every time, with dates relative to the moment of reset.

import type {
  ActivityLog, CommandParam, CommandTemplate, ConversationMessage, Gateway, GpsBrand, GpsDevice, GpsModel,
  Permission, SmsEvent, SmsTransaction, User,
} from '../../types'
import { db } from './db'
import { seedDropdowns } from './dropdownSeed'
import { STORAGE_VERSION, writeMeta, clearAll } from './storage'
import { DEFAULT_SETTINGS } from '../settings'
import { sha256 } from '../../lib/utils'
import { buildCommand, defaultValues } from '../../lib/template'
import { buildSimulatedReply, planOutcome } from '../../simulation/scenario'
import { classifyReply } from '../sms'

export const DEMO_ADMIN = { username: 'admin', password: 'Admin@123' }
export const DEMO_STAFF_PASSWORD = 'Staff@123'

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function luhn(body: string): string {
  let sum = 0
  for (let i = 0; i < body.length; i++) {
    let d = Number(body[body.length - 1 - i])
    if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9 }
    sum += d
  }
  return String((10 - (sum % 10)) % 10)
}

const P = {
  host: (key: string, label: string, def: string): CommandParam => ({ key, label, type: 'host', required: true, defaultValue: def }),
  port: (key: string, label: string, def: string): CommandParam => ({ key, label, type: 'number', required: true, defaultValue: def, min: 1, max: 65535 }),
  apn: { key: 'apn', label: 'APN', type: 'apn', required: true, defaultValue: 'internet', help: 'SIM operator APN, e.g. internet' } as CommandParam,
  interval: (def: string, min = 5, max = 3600): CommandParam => ({ key: 'interval', label: 'Reporting interval (seconds)', type: 'number', required: true, defaultValue: def, min, max }),
}

export async function seedDemoData(): Promise<void> {
  clearAll()
  const rnd = mulberry32(20261222)
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)]
  const NOW = Date.now()
  const iso = (ms: number) => new Date(ms).toISOString()
  const DAY = 86_400_000

  // ------------------------------------------------------------ users
  const adminHash = await sha256(DEMO_ADMIN.password)
  const staffHash = await sha256(DEMO_STAFF_PASSWORD)
  const P_ALL: Permission[] = ['sms.send', 'devices.manage', 'devices.view_all', 'conversations.view_all', 'queue.manage_all', 'reports.view']
  const staffDefs: [string, string, string, string, Permission[], boolean][] = [
    ['priya', 'Priya Sharma', 'Senior Support Lead', '9000090001', P_ALL, true],
    ['amit', 'Amit Patil', 'Configuration Engineer', '9000090002', ['sms.send', 'devices.manage', 'devices.view_all', 'reports.view'], true],
    ['sneha', 'Sneha Kulkarni', 'Installation Coordinator', '9000090003', ['sms.send', 'devices.manage', 'devices.view_all'], true],
    ['rohan', 'Rohan Mehta', 'Field Support Executive', '9000090004', ['sms.send', 'devices.manage'], true],
    ['kavita', 'Kavita Joshi', 'Support Executive', '9000090005', ['sms.send'], true],
    ['vikram', 'Vikram Singh', 'Technical Executive', '9000090006', ['sms.send', 'devices.manage', 'reports.view'], true],
    ['neha', 'Neha Gupta', 'Customer Success Associate', '9000090007', ['sms.send', 'devices.view_all'], true],
    ['sanjay', 'Sanjay More', 'Support Executive', '9000090008', ['sms.send'], true],
    ['anjali', 'Anjali Desai', 'Trainee (on leave)', '9000090009', ['sms.send'], false],
  ]
  const users: User[] = [
    {
      id: 'usr_admin', name: 'Rahul Deshmukh', username: DEMO_ADMIN.username, email: 'admin@gpssolutions.example', phone: '9000090000',
      designation: 'Super Admin', role: 'super_admin', active: true, passwordHash: adminHash, permissions: P_ALL,
      createdAt: iso(NOW - 120 * DAY), lastLoginAt: iso(NOW - 3_600_000), deletedAt: null,
    },
    ...staffDefs.map(([username, name, designation, phone, permissions, active], i): User => ({
      id: `usr_${username}`, name, username, email: `${username}@gpssolutions.example`, phone, designation, role: 'staff', active,
      passwordHash: staffHash, permissions, createdAt: iso(NOW - (100 - i * 7) * DAY), lastLoginAt: active ? iso(NOW - (i + 1) * 5_400_000) : null, deletedAt: null,
    })),
  ]
  const smsStaff = users.filter((u) => u.role === 'staff' && u.active)

  // ------------------------------------------------------------ brands & models
  const mkBrand = (id: string, name: string, manufacturer: string, country: string, description: string, status: 'active' | 'inactive' = 'active'): GpsBrand =>
    ({ id, name, manufacturer, country, description, status, createdAt: iso(NOW - 90 * DAY), updatedAt: iso(NOW - 30 * DAY) })
  const brands: GpsBrand[] = [
    mkBrand('brand_rpoint', 'RPoint', 'RPoint Telematics Pvt. Ltd.', 'India', 'AIS-140 certified vehicle location trackers with emergency button support.'),
    mkBrand('brand_tracknova', 'TrackNova', 'TrackNova Electronics Co.', 'China', 'Budget 2G/4G trackers for fleets and logistics.'),
    mkBrand('brand_geosentry', 'GeoSentry', 'GeoSentry Technologies', 'Taiwan', 'Compact trackers for cars, bikes and assets.'),
    mkBrand('brand_vector', 'VectorGPS', 'Vector Navigation Ltd.', 'India', 'Heavy-vehicle telematics with CAN-bus support.'),
    mkBrand('brand_legacy', 'LegacyTrack', 'LegacyTrack Inc.', 'USA', 'Discontinued 2G devices — kept for historical reference.', 'inactive'),
  ]
  const mkModel = (id: string, brandId: string, name: string, modelNumber: string, responseFormat: string, defaultConfig: string, status: 'active' | 'inactive' = 'active'): GpsModel =>
    ({ id, brandId, name, modelNumber, responseFormat, defaultConfig, status, createdAt: iso(NOW - 88 * DAY), updatedAt: iso(NOW - 20 * DAY) })
  const models: GpsModel[] = [
    mkModel('model_rp_pro', 'brand_rpoint', 'RP-AIS140 Pro', 'RP-A140P', 'Plain text, e.g. "SET OK PIP:host PPT:port"', 'MOD:1, URH:10, APN:internet'),
    mkModel('model_rp_lite', 'brand_rpoint', 'RP-AIS140 Lite', 'RP-A140L', 'Plain text, e.g. "SET OK ..."', 'MOD:1, URH:30, APN:internet'),
    mkModel('model_tn_200', 'brand_tracknova', 'TN-200', 'TN-200-2G', 'Text ending with "OK!" or "ERROR!"', 'TIMER:30, PROTOCOL:TCP'),
    mkModel('model_tn_400', 'brand_tracknova', 'TN-400 4G', 'TN-400-4G', 'Text ending with "OK!" or "ERROR!"', 'TIMER:20, PROTOCOL:TCP'),
    mkModel('model_gs_x1', 'brand_geosentry', 'GS-Vehicle X1', 'GS-X1', '"+GS:<CMD>,OK" / "+GS:<CMD>,ERR"', 'INTERVAL:30'),
    mkModel('model_gs_mini', 'brand_geosentry', 'GS-Bike Mini', 'GS-MINI', '"+GS:<CMD>,OK" / "+GS:<CMD>,ERR"', 'INTERVAL:60'),
    mkModel('model_vx_100', 'brand_vector', 'VX-100 Fleet', 'VX-100', 'JSON-like ack: {"cmd":"..","res":"OK"}', 'interval 15s'),
    mkModel('model_lt_100', 'brand_legacy', 'LT-100', 'LT-100', 'Legacy format', '—', 'inactive'),
  ]

  // ------------------------------------------------------------ command templates
  const now = iso(NOW - 60 * DAY)
  const tpl = (
    id: string, name: string, brandId: string, modelIds: string[], code: string, description: string, params: CommandParam[],
    expectedResponse: string, failureResponse: string, successPattern: string, failurePattern: string,
    opts: Partial<Pick<CommandTemplate, 'timeoutSec' | 'requiresApproval' | 'expectsReply' | 'status'>> = {},
  ): CommandTemplate => ({
    id, name, brandId, modelIds, code, description, params, expectsReply: opts.expectsReply ?? true, expectedResponse, failureResponse,
    successPattern, failurePattern, timeoutSec: opts.timeoutSec ?? 60, requiresApproval: opts.requiresApproval ?? false,
    status: opts.status ?? 'active', createdAt: now, updatedAt: now,
  })
  const RP = ['model_rp_pro', 'model_rp_lite']
  const TN = ['model_tn_200', 'model_tn_400']
  const GS = ['model_gs_x1', 'model_gs_mini']
  const templates: CommandTemplate[] = [
    // RPoint (AIS-140) — the first one is the exact client-supplied sample command.
    tpl('cmd_rp_server', 'Server Configuration', 'brand_rpoint', RP,
      'rpointais,SET PIP:{{pip}},PPT:{{ppt}},EIP:{{eip}},EPT:{{ept}},MOD:{{mod}},URH:{{urh}}',
      'Parivahan Server Configuration', [
        P.host('pip', 'Primary IP / domain', 'commonlayer.parivahan.gov.in'), P.port('ppt', 'Primary port', '9031'),
        P.host('eip', 'Emergency IP / domain', 'commonlayer.parivahan.gov.in'), P.port('ept', 'Emergency port', '9032'),
        { key: 'mod', label: 'Mode', type: 'number', required: true, defaultValue: '1', min: 0, max: 9 },
        { key: 'urh', label: 'Update rate (seconds)', type: 'number', required: true, defaultValue: '10', min: 1, max: 3600 },
      ],
      'SET OK PIP:{{pip}} PPT:{{ppt}} EIP:{{eip}} EPT:{{ept}}', 'ERR INVALID PARAM', 'SET\\s*OK', 'ERR|FAIL|INVALID', { timeoutSec: 90 }),
    tpl('cmd_rp_apn', 'Set APN', 'brand_rpoint', RP, 'rpointais,SET APN:{{apn}}', 'Configure the data APN of the SIM', [P.apn],
      'APN OK:{{apn}}', 'ERR APN REJECTED', 'APN\\s*OK', 'ERR|FAIL'),
    tpl('cmd_rp_interval', 'Set Reporting Interval', 'brand_rpoint', RP, 'rpointais,SET URH:{{interval}}', 'Change the location reporting interval', [P.interval('10', 1, 3600)],
      'URH OK:{{interval}}', 'ERR RANGE', 'URH\\s*OK', 'ERR|FAIL'),
    tpl('cmd_rp_overspeed', 'Set Overspeed Limit', 'brand_rpoint', ['model_rp_pro'], 'rpointais,SET OS:{{speed}}', 'Overspeed alert threshold (km/h)',
      [{ key: 'speed', label: 'Speed limit (km/h)', type: 'number', required: true, defaultValue: '80', min: 20, max: 200 }],
      'OS OK:{{speed}}', 'ERR RANGE', 'OS\\s*OK', 'ERR|FAIL'),
    tpl('cmd_rp_restart', 'Restart GPS Device', 'brand_rpoint', RP, 'rpointais,RESET', 'Reboots the tracker. Requires admin approval.', [],
      'RESET OK REBOOTING', 'ERR BUSY', 'RESET\\s*OK', 'ERR|FAIL', { requiresApproval: true, timeoutSec: 120 }),
    tpl('cmd_rp_info', 'Get Device Information', 'brand_rpoint', RP, 'rpointais,GET INFO', 'Returns IMEI, firmware and battery level', [],
      'INFO IMEI:{{imei}} FW:2.4.1 BAT:{{battery}}% GPS:FIX', 'ERR UNSUPPORTED', 'INFO\\s+IMEI', 'ERR|FAIL'),
    tpl('cmd_rp_loc', 'Get Device Location', 'brand_rpoint', RP, 'rpointais,GET LOC', 'Requests the current GPS position', [],
      'LOC Lat:{{lat}} Lon:{{lon}} T:{{time}}', 'ERR NO FIX', 'LOC\\s+Lat', 'ERR|NO FIX'),
    // TrackNova
    tpl('cmd_tn_server', 'Change Server IP & Port', 'brand_tracknova', TN, 'SERVER,0,{{host}},{{port}},0#', 'Point the tracker to a new tracking server',
      [P.host('host', 'Server IP / domain', 'track.gpssolutions.example'), P.port('port', 'Server port', '5023')],
      'SERVER OK!', 'SERVER ERROR!', 'OK!', 'ERROR!'),
    tpl('cmd_tn_apn', 'Set APN', 'brand_tracknova', TN, 'APN,{{apn}}#', 'Configure the data APN', [P.apn], 'APN OK!', 'APN ERROR!', 'OK!', 'ERROR!'),
    tpl('cmd_tn_timer', 'Set Reporting Interval', 'brand_tracknova', TN, 'TIMER,{{interval}}#', 'Location upload interval', [P.interval('30', 5, 600)],
      'TIMER OK!', 'TIMER ERROR!', 'OK!', 'ERROR!'),
    tpl('cmd_tn_proto', 'Set Data Protocol', 'brand_tracknova', TN, 'PROTOCOL,{{proto}}#', 'Switch between TCP and UDP',
      [{ key: 'proto', label: 'Protocol', type: 'select', required: true, defaultValue: 'TCP', options: ['TCP', 'UDP'] }],
      'PROTOCOL {{proto}} OK!', 'PROTOCOL ERROR!', 'OK!', 'ERROR!'),
    tpl('cmd_tn_reset', 'Restart GPS Device', 'brand_tracknova', TN, 'RESET#', 'Reboot the tracker. Requires admin approval.', [],
      'RESET OK!', 'RESET ERROR!', 'OK!', 'ERROR!', { requiresApproval: true }),
    tpl('cmd_tn_where', 'Get Device Location', 'brand_tracknova', TN, 'WHERE#', 'Current position with Google-maps link', [],
      'Lat:{{lat}},Lon:{{lon}},Speed:0,T:{{time}} OK!', 'NO FIX ERROR!', 'Lat:', 'ERROR!'),
    // GeoSentry
    tpl('cmd_gs_server', 'Change Server IP & Port', 'brand_geosentry', GS, 'GS+SERVER={{host}},{{port}}', 'Set tracking server',
      [P.host('host', 'Server IP / domain', 'track.gpssolutions.example'), P.port('port', 'Server port', '6001')],
      '+GS:SERVER,OK', '+GS:SERVER,ERR', 'SERVER,OK', ',ERR'),
    tpl('cmd_gs_apn', 'Set APN', 'brand_geosentry', GS, 'GS+APN={{apn}}', 'Configure APN', [P.apn], '+GS:APN,OK', '+GS:APN,ERR', 'APN,OK', ',ERR'),
    tpl('cmd_gs_interval', 'Set Reporting Interval', 'brand_geosentry', GS, 'GS+INTERVAL={{interval}}', 'Reporting interval', [P.interval('30', 5, 600)],
      '+GS:INTERVAL,OK', '+GS:INTERVAL,ERR', 'INTERVAL,OK', ',ERR'),
    tpl('cmd_gs_info', 'Get Device Information', 'brand_geosentry', ['model_gs_x1'], 'GS+INFO?', 'Firmware and status', [],
      '+GS:INFO,IMEI={{imei}},FW=1.9,BAT={{battery}}', '+GS:INFO,ERR', 'INFO,IMEI', ',ERR'),
    tpl('cmd_gs_loc', 'Get Device Location', 'brand_geosentry', GS, 'GS+LOC?', 'Current position', [],
      '+GS:LOC,{{lat}},{{lon}},{{time}}', '+GS:LOC,NOFIX', 'LOC,\\d', 'NOFIX|ERR'),
    tpl('cmd_gs_reboot', 'Restart GPS Device', 'brand_geosentry', GS, 'GS+REBOOT', 'Reboot (approval required)', [],
      '+GS:REBOOT,OK', '+GS:REBOOT,ERR', 'REBOOT,OK', ',ERR', { requiresApproval: true }),
    // Retired command (inactive) to demonstrate deactivation
    tpl('cmd_gs_legacy', 'Legacy Sleep Mode', 'brand_geosentry', GS, 'GS+SLEEP={{mode}}', 'Deprecated — replaced by interval commands',
      [{ key: 'mode', label: 'Mode', type: 'number', required: true, defaultValue: '0', min: 0, max: 2 }], '+GS:SLEEP,OK', '+GS:SLEEP,ERR', 'SLEEP,OK', ',ERR', { status: 'inactive' }),
  ]

  // ------------------------------------------------------------ devices
  const modelKeys = [
    'model_rp_pro', 'model_rp_pro', 'model_rp_pro', 'model_rp_pro', 'model_rp_pro', 'model_rp_pro', 'model_rp_pro', 'model_rp_pro',
    'model_rp_lite', 'model_rp_lite', 'model_rp_lite', 'model_rp_lite',
    'model_tn_200', 'model_tn_200', 'model_tn_200', 'model_tn_200',
    'model_tn_400', 'model_tn_400', 'model_tn_400',
    'model_gs_x1', 'model_gs_x1', 'model_gs_x1',
    'model_gs_mini', 'model_gs_mini',
  ]
  const lastDigits = [1, 2, 4, 6, 8, 0, 1, 2, 4, 6, 8, 0, 3, 5, 7, 9, 1, 2, 4, 6, 8, 0, 1, 2]
  const customers = ['Sahyadri Logistics', 'Konkan Travels', 'Deccan Cold Chain', 'Pune Metro Cabs', 'Godavari Transport', 'Nashik Agro Movers',
    'Mumbai School Buses', 'Vidarbha Cement Carriers', 'Ratnagiri Fisheries', 'Satara Dairy Co-op', 'Kolhapur Sugar Haulage', 'Aurangabad Auto Parts']
  const vehicleCodes = ['MH12AB', 'MH14CD', 'MH15EF', 'MH09GH', 'MH20JK', 'MH04LM', 'MH43NP', 'MH31QR']
  const staffIds = [...smsStaff.map((s) => s.id), null]
  const statuses: GpsDevice['status'][] = ['active', 'active', 'active', 'active', 'active', 'active', 'active', 'active', 'active', 'active', 'active', 'active',
    'active', 'active', 'active', 'active', 'active', 'active', 'maintenance', 'active', 'active', 'inactive', 'active', 'maintenance']
  const devices: GpsDevice[] = modelKeys.map((mk, i) => {
    const model = models.find((m) => m.id === mk)!
    const imeiBody = '86' + String(Math.floor(rnd() * 1e12)).padStart(12, '0')
    const status = statuses[i]
    const assigned = staffIds[i % staffIds.length]
    const lastSeenHoursAgo = status !== 'active' ? 24 * (6 + i) : i % 6 === 5 ? 30 + i : 0.5 + rnd() * 20
    return {
      id: `dev_${String(i + 1).padStart(2, '0')}`,
      name: `${customers[i % customers.length].split(' ')[0]} ${['Truck', 'Bus', 'Cab', 'Van', 'Tanker'][i % 5]} ${String(i + 1).padStart(2, '0')}`,
      imei: imeiBody + luhn(imeiBody),
      brandId: model.brandId,
      modelId: mk,
      mobile: `+91${'90001' + String(i + 1).padStart(4, '0') + lastDigits[i]}`,
      vehicleNumber: `${vehicleCodes[i % vehicleCodes.length]}${String(1000 + i * 37).slice(0, 4)}`,
      customerName: `${customers[i % customers.length]}`,
      installationDate: new Date(NOW - (20 + i * 11) * DAY).toISOString().slice(0, 10),
      status,
      assignedStaffId: assigned,
      notes: '',
      lastSeenAt: iso(NOW - lastSeenHoursAgo * 3_600_000),
      createdBy: 'usr_admin',
      createdAt: iso(NOW - (20 + i * 11) * DAY),
      updatedAt: iso(NOW - (5 + i) * DAY),
      deletedAt: null,
    }
  })

  // ------------------------------------------------------------ historical transactions
  const txs: SmsTransaction[] = []
  const events: SmsEvent[] = []
  const messages: ConversationMessage[] = []
  const activity: ActivityLog[] = []
  const GW_SIM = '+91 90000 00001'
  let evtN = 0
  let msgN = 0
  let actN = 0
  const ev = (smsId: string, at: number, type: string, message: string, actor: string) =>
    events.push({ id: `evt_seed_${++evtN}`, smsId, at: iso(at), type, message, actor })
  const act = (at: number, user: User | null, category: ActivityLog['category'], action: string, entityType: string, entityId: string, details: string) =>
    activity.push({ id: `act_seed_${++actN}`, at: iso(at), userId: user?.id ?? null, userName: user?.name ?? 'Virtual Gateway', category, action, entityType, entityId, details })

  const activeDevices = devices.filter((d) => d.status === 'active')
  const TOTAL = 165
  const times: number[] = []
  for (let i = 0; i < TOTAL; i++) {
    const daysAgo = Math.pow(rnd(), 1.25) * 29.5 // more recent traffic
    const base = NOW - daysAgo * DAY
    const dt = new Date(base)
    dt.setHours(9 + Math.floor(rnd() * 10), Math.floor(rnd() * 60), Math.floor(rnd() * 60))
    times.push(Math.min(dt.getTime(), NOW - 20 * 60_000))
  }
  times.sort((a, b) => a - b)

  const lastByDevice = new Map<string, number>()
  for (let i = 0; i < TOTAL; i++) {
    const device = pick(activeDevices)
    const t0 = Math.max(times[i], (lastByDevice.get(device.id) ?? 0) + 15 * 60_000)
    if (t0 > NOW - 15 * 60_000) continue
    lastByDevice.set(device.id, t0)
    const compat = templates.filter((t) => t.modelIds.includes(device.modelId) && t.status === 'active')
    const template = pick(compat)
    const owner = users.find((u) => u.id === device.assignedStaffId && u.active) ?? pick(smsStaff)
    const params = defaultValues(template)
    if (params.interval) params.interval = pick(['10', '15', '30', '60'])
    const { content } = buildCommand(template, params)
    const id = `SMS-${String(txs.length + 1).padStart(6, '0')}`
    const plan = planOutcome({ deviceNumber: device.mobile, retryCount: 0 }, 'auto')
    const needsApproval = template.requiresApproval && owner.role !== 'super_admin'

    let t = t0
    let queueStatus: SmsTransaction['queueStatus'] = 'completed'
    let sendStatus: SmsTransaction['sendStatus'] = 'submitted'
    let replyStatus: SmsTransaction['replyStatus'] = 'received'
    let configResult: SmsTransaction['configResult'] = 'pending'
    let gpsReply: string | null = null
    let error: string | null = null
    let retryCount = 0
    let processingStartedAt: number | null = null
    let sentAt: number | null = null
    let repliedAt: number | null = null
    let completedAt: number | null = null
    let replyDeadline: number | null = null

    ev(id, t, 'created', `Request created by ${owner.name}: "${template.name}"`, owner.name)
    let approver: User | null = null
    if (needsApproval) {
      approver = users[0]
      ev(id, t, 'approval', 'Command requires admin approval — waiting', owner.name)
      t += (2 + rnd() * 20) * 60_000
      ev(id, t, 'approval', `Approved by ${approver.name} — queued`, approver.name)
    } else ev(id, t, 'queued', 'Added to SMS queue', owner.name)

    t += (5 + rnd() * 40) * 1000
    processingStartedAt = t
    ev(id, t, 'processing', 'Gateway picked up the request and is submitting the SMS', 'System')

    const tmpTx = { deviceNumber: device.mobile, retryCount: 0 }
    let outcome = plan
    if (!plan.smsOk) {
      t += 2500
      sendStatus = 'failed'; queueStatus = 'failed'; configResult = 'not_applicable'; error = plan.smsError ?? 'failed'; completedAt = t
      ev(id, t, 'failed', `SMS sending failed: ${error}`, 'System')
      if (rnd() < 0.7) {
        // staff retried and it worked
        t += (1 + rnd() * 6) * 60_000
        retryCount = 1
        ev(id, t, 'retry', 'Retry #1 queued by ' + owner.name, owner.name)
        messages.push({ id: `msg_seed_${++msgN}`, deviceId: device.id, direction: 'out', body: content, at: iso(t), smsId: id, from: GW_SIM, matched: true, note: 'Retry #1', simulated: true })
        t += 8000
        processingStartedAt = t
        ev(id, t, 'processing', 'Gateway picked up the request and is submitting the SMS', 'System')
        outcome = planOutcome({ ...tmpTx, retryCount: 1 }, 'auto')
        error = null; completedAt = null; sendStatus = 'submitted'; queueStatus = 'completed'; configResult = 'pending'
      }
    }
    if (outcome.smsOk && sendStatus !== 'failed') {
      t += 2500
      sentAt = t
      ev(id, t, 'sent', 'SMS submitted to the network by the gateway (this is NOT a configuration confirmation)', 'System')
      t += 1200
      ev(id, t, 'waiting', `Waiting for GPS reply (timeout ${template.timeoutSec}s)`, 'System')
      replyDeadline = t + template.timeoutSec * 1000
      if (outcome.reply === 'none') {
        queueStatus = 'timed_out'; replyStatus = 'timed_out'; configResult = 'unknown'; completedAt = replyDeadline
        error = 'No reply received from the GPS device before the timeout'
        ev(id, replyDeadline, 'timeout', 'No GPS reply before timeout — configuration state is unknown', 'System')
      } else {
        const stub = { params, sentAt: iso(sentAt), createdAt: iso(t0) } as SmsTransaction
        gpsReply = buildSimulatedReply(outcome.reply, template, device, stub)
        repliedAt = t + 3000 + rnd() * 9000
        completedAt = repliedAt
        configResult = classifyReply(template, gpsReply)
        if (configResult === 'failure') error = 'GPS device rejected the command'
        ev(id, repliedAt, 'reply', `GPS reply received: "${gpsReply}" → configuration ${configResult === 'success' ? 'SUCCESSFUL' : configResult === 'failure' ? 'FAILED' : 'UNKNOWN (reply did not match any pattern)'}`, 'System')
        messages.push({ id: `msg_seed_${++msgN}`, deviceId: device.id, direction: 'in', body: gpsReply, at: iso(repliedAt), smsId: id, from: device.mobile, matched: true, note: null, simulated: true })
      }
    }

    messages.push({ id: `msg_seed_${++msgN}`, deviceId: device.id, direction: 'out', body: content, at: iso(t0), smsId: id, from: GW_SIM, matched: true, note: null, simulated: true })
    txs.push({
      id, requestId: `seed-${id}`, deviceId: device.id, deviceName: device.name, deviceNumber: device.mobile,
      staffId: owner.id, staffName: owner.name, templateId: template.id, commandName: template.name, params, content,
      priority: rnd() < 0.08 ? 'high' : 'normal', queueStatus, sendStatus, replyStatus, configResult, gpsReply, error, retryCount, gatewayId: 'gw_virtual',
      approval: { required: template.requiresApproval, status: !template.requiresApproval ? 'not_required' : 'approved', by: template.requiresApproval ? (approver?.id ?? owner.id) : null, at: template.requiresApproval ? iso(t0 + 60_000) : null },
      createdAt: iso(t0), updatedAt: iso(completedAt ?? t), processingStartedAt: processingStartedAt ? iso(processingStartedAt) : null,
      sentAt: sentAt ? iso(sentAt) : null, replyDeadline: replyDeadline ? iso(replyDeadline) : null, repliedAt: repliedAt ? iso(repliedAt) : null,
      completedAt: completedAt ? iso(completedAt) : null, simulated: true,
    })
    act(t0, owner, 'sms', 'request', 'sms', id, `${template.name} → ${device.name}`)
    if (retryCount) act(t0 + 5 * 60_000, owner, 'sms', 'retry', 'sms', id, `Retry #1: ${template.name} → ${device.name}`)
  }

  // two requests currently waiting for admin approval (so the approval flow can be tried immediately)
  const pendingDefs: [string, string][] = [['dev_03', 'cmd_rp_restart'], ['dev_20', 'cmd_gs_reboot']]
  pendingDefs.forEach(([devId, cmdId], k) => {
    const device = devices.find((d) => d.id === devId)!
    const template = templates.find((t) => t.id === cmdId)!
    const owner = users.find((u) => u.id === device.assignedStaffId && u.active) ?? smsStaff[k + 3]
    const at = NOW - (4 + k * 3) * 60_000
    const id = `SMS-${String(txs.length + 1).padStart(6, '0')}`
    const { content } = buildCommand(template, defaultValues(template))
    txs.push({
      id, requestId: `seed-${id}`, deviceId: device.id, deviceName: device.name, deviceNumber: device.mobile, staffId: owner.id, staffName: owner.name,
      templateId: template.id, commandName: template.name, params: {}, content, priority: 'normal', queueStatus: 'awaiting_approval', sendStatus: 'not_sent',
      replyStatus: 'none', configResult: 'pending', gpsReply: null, error: null, retryCount: 0, gatewayId: null,
      approval: { required: true, status: 'pending', by: null, at: null }, createdAt: iso(at), updatedAt: iso(at), processingStartedAt: null, sentAt: null,
      replyDeadline: null, repliedAt: null, completedAt: null, simulated: true,
    })
    ev(id, at, 'created', `Request created by ${owner.name}: "${template.name}"`, owner.name)
    ev(id, at, 'approval', 'Command requires admin approval — waiting', owner.name)
    messages.push({ id: `msg_seed_${++msgN}`, deviceId: device.id, direction: 'out', body: content, at: iso(at), smsId: id, from: GW_SIM, matched: true, note: null, simulated: true })
    act(at, owner, 'sms', 'request', 'sms', id, `${template.name} → ${device.name} (awaiting approval)`)
  })

  // unmatched incoming SMS examples
  const unmatchedDefs: [number, string, string, string | null, string][] = [
    [2.2, '+919876500001', 'Hi, is this the tracking helpline?', null, 'Unknown sender — not a registered GPS device'],
    [1.1, devices[4].mobile, 'LOC Lat:19.0760 Lon:72.8777 T:11:42AM', devices[4].id, 'No active configuration session for this device — not assigned to any staff member'],
    [0.4, devices[7].mobile, 'ACK 0x1F', devices[7].id, 'No active configuration session for this device — not assigned to any staff member'],
  ]
  unmatchedDefs.forEach(([daysAgo, from, body, deviceId, note]) => {
    const at = NOW - daysAgo * DAY
    messages.push({ id: `msg_seed_${++msgN}`, deviceId, direction: 'in', body, at: iso(at), smsId: null, from, matched: false, note, simulated: true })
    act(at, null, 'gateway', 'incoming_unmatched', 'gateway', 'gw_virtual', `Unmatched SMS from ${from}`)
  })

  // ------------------------------------------------------------ activity (other categories)
  for (let d = 29; d >= 0; d--) {
    smsStaff.forEach((u, i) => {
      if ((d + i) % 3 !== 0) return
      const at = NOW - d * DAY + (8 + (i % 3)) * 3_600_000 - (NOW % DAY)
      if (at < NOW) act(at, u, 'auth', 'login', 'user', u.id, `${u.name} logged in`)
    })
  }
  devices.forEach((dv) => act(new Date(dv.createdAt).getTime(), users[0], 'device', 'create', 'device', dv.id, `Created device ${dv.name} (${dv.vehicleNumber})`))
  templates.forEach((tp) => act(NOW - 60 * DAY, users[0], 'command', 'create', 'command', tp.id, `Created command "${tp.name}"`))
  brands.forEach((b) => act(NOW - 90 * DAY, users[0], 'brand', 'create', 'brand', b.id, `Created brand ${b.name}`))
  models.forEach((m) => act(NOW - 88 * DAY, users[0], 'model', 'create', 'model', m.id, `Created model ${m.name}`))
  users.slice(1).forEach((u) => act(new Date(u.createdAt).getTime(), users[0], 'user', 'create', 'user', u.id, `Created staff account ${u.name} (${u.username})`))
  act(NOW - 12 * DAY, users[0], 'command', 'update', 'command', 'cmd_rp_server', 'Updated command "Server Configuration"')
  act(NOW - 9 * DAY, users[0], 'command', 'deactivate', 'command', 'cmd_gs_legacy', 'Deactivated command "Legacy Sleep Mode"')
  act(NOW - 6 * DAY, users[0], 'user', 'deactivate', 'user', 'usr_anjali', 'Deactivated account of Anjali Desai')
  ;[26, 19, 11, 5].forEach((d, i) => {
    act(NOW - d * DAY + 3_600_000, null, 'gateway', 'disconnect', 'gateway', 'gw_virtual', 'Network disconnected (simulated)')
    act(NOW - d * DAY + 3_600_000 + (4 + i * 3) * 60_000, null, 'gateway', 'reconnect', 'gateway', 'gw_virtual', 'Network reconnected — synchronised buffered events (simulated)')
  })
  act(NOW - 29 * DAY, users[0], 'gateway', 'enable', 'gateway', 'gw_virtual', 'Virtual gateway enabled')
  activity.sort((a, b) => a.at.localeCompare(b.at))

  // ------------------------------------------------------------ gateway
  const submitted = txs.filter((t) => t.sendStatus === 'submitted').length
  const gateway: Gateway = {
    id: 'gw_virtual', name: 'Virtual Android Gateway', deviceName: 'Samsung Android Gateway', simNumber: GW_SIM, operator: 'Jio 4G',
    simSlot: 1, appVersion: 'sim-1.0.0', enabled: true, status: 'online', network: 'connected', lastHeartbeat: iso(NOW),
    smsSent: submitted, smsReceived: messages.filter((m) => m.direction === 'in').length, simulation: true, createdAt: iso(NOW - 30 * DAY),
  }

  // ------------------------------------------------------------ persist
  db.users.replaceAll(users)
  db.brands.replaceAll(brands)
  db.models.replaceAll(models)
  db.templates.replaceAll(templates)
  db.devices.replaceAll(devices)
  db.sms.replaceAll(txs)
  db.smsLogs.replaceAll(events)
  db.messages.replaceAll(messages.sort((a, b) => a.at.localeCompare(b.at)))
  db.activity.replaceAll(activity)
  db.gateways.replaceAll([gateway])
  db.settings.replaceAll([DEFAULT_SETTINGS])
  db.simJobs.replaceAll([])
  seedDropdowns()
  writeMeta({ version: STORAGE_VERSION, seededAt: iso(NOW), counters: { sms: txs.length } })
}

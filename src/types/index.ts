// Central data model. These shapes map 1:1 to the future PostgreSQL/Supabase tables.

export type Role = 'super_admin' | 'staff'

export type Permission =
  | 'devices.view_all'
  | 'devices.manage'
  | 'sms.send'
  | 'conversations.view_all'
  | 'queue.manage_all'
  | 'reports.view'

export const ALL_PERMISSIONS: { key: Permission; label: string; help: string }[] = [
  { key: 'sms.send', label: 'Send SMS commands', help: 'Create configuration requests for devices they can access' },
  { key: 'devices.manage', label: 'Register / edit devices', help: 'Add and edit GPS devices' },
  { key: 'devices.view_all', label: 'View all devices', help: 'Otherwise only devices assigned to them' },
  { key: 'conversations.view_all', label: 'View all conversations', help: 'Otherwise only their own requests and assigned devices' },
  { key: 'queue.manage_all', label: 'Manage whole queue', help: 'Cancel / retry / approve requests created by others' },
  { key: 'reports.view', label: 'View reports', help: 'Reports are scoped to the data they can see' },
]

export interface User {
  id: string
  name: string
  username: string
  email: string
  phone: string
  designation: string
  role: Role
  active: boolean
  passwordHash: string
  permissions: Permission[]
  createdAt: string
  lastLoginAt: string | null
  deletedAt: string | null
}

export type Status = 'active' | 'inactive'

export interface GpsBrand {
  id: string
  name: string
  manufacturer: string
  country: string
  description: string
  status: Status
  createdAt: string
  updatedAt: string
}

export interface GpsModel {
  id: string
  brandId: string
  name: string
  modelNumber: string
  responseFormat: string
  defaultConfig: string
  status: Status
  createdAt: string
  updatedAt: string
}

export type DeviceStatus = 'active' | 'inactive' | 'maintenance'

export interface GpsDevice {
  id: string
  name: string
  imei: string
  brandId: string
  modelId: string
  mobile: string // canonical +91XXXXXXXXXX
  vehicleNumber: string
  customerName: string
  installationDate: string // yyyy-mm-dd
  status: DeviceStatus
  assignedStaffId: string | null
  notes: string
  lastSeenAt: string | null
  createdBy: string
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export type ParamType = 'text' | 'number' | 'host' | 'ip' | 'apn' | 'select'

export interface CommandParam {
  key: string
  label: string
  type: ParamType
  required: boolean
  defaultValue: string
  options?: string[]
  min?: number
  max?: number
  help?: string
}

export interface CommandTemplate {
  id: string
  name: string
  brandId: string
  modelIds: string[]
  code: string // e.g. "rpointais,SET PIP:{{host}},PPT:{{port}}"
  description: string
  params: CommandParam[]
  expectsReply: boolean
  expectedResponse: string // sample success reply (used by the simulator)
  failureResponse: string // sample failure reply (used by the simulator)
  successPattern: string // regex
  failurePattern: string // regex
  timeoutSec: number
  requiresApproval: boolean
  status: Status
  createdAt: string
  updatedAt: string
}

export type QueueStatus =
  | 'awaiting_approval'
  | 'pending'
  | 'processing'
  | 'sent'
  | 'waiting_reply'
  | 'completed'
  | 'failed'
  | 'timed_out'
  | 'cancelled'

export type SendStatus = 'not_sent' | 'sending' | 'submitted' | 'failed'
export type ReplyStatus = 'none' | 'awaiting' | 'received' | 'timed_out'
export type ConfigResult = 'pending' | 'success' | 'failure' | 'unknown' | 'not_applicable'
export type Priority = 'normal' | 'high'

export interface SmsTransaction {
  id: string // SMS-000123
  requestId: string // client generated idempotency key
  deviceId: string
  deviceName: string
  deviceNumber: string
  staffId: string
  staffName: string
  templateId: string
  commandName: string
  params: Record<string, string>
  content: string
  priority: Priority
  queueStatus: QueueStatus
  sendStatus: SendStatus
  replyStatus: ReplyStatus
  configResult: ConfigResult
  gpsReply: string | null
  error: string | null
  retryCount: number
  gatewayId: string | null
  approval: { required: boolean; status: 'not_required' | 'pending' | 'approved' | 'rejected'; by: string | null; at: string | null }
  createdAt: string
  updatedAt: string
  processingStartedAt: string | null
  sentAt: string | null
  replyDeadline: string | null
  repliedAt: string | null
  completedAt: string | null
  simulated: true
}

export interface SmsEvent {
  id: string
  smsId: string
  at: string
  type: string
  message: string
  actor: string
}

export interface ConversationMessage {
  id: string
  deviceId: string | null // null => sender unknown
  direction: 'out' | 'in'
  body: string
  at: string
  smsId: string | null // linked transaction (out always, in when matched)
  from: string // sender number for incoming, gateway SIM for outgoing
  matched: boolean // incoming only
  note: string | null
  simulated: true
}

export interface Gateway {
  id: string
  name: string
  deviceName: string
  simNumber: string
  operator: string
  simSlot: number
  appVersion: string
  enabled: boolean
  status: 'online' | 'offline'
  network: 'connected' | 'disconnected'
  lastHeartbeat: string | null
  smsSent: number
  smsReceived: number
  simulation: true
  createdAt: string
}

export type ActivityCategory =
  | 'auth' | 'user' | 'brand' | 'model' | 'device' | 'command' | 'sms' | 'gateway' | 'settings'

export interface ActivityLog {
  id: string
  at: string
  userId: string | null // null => system / gateway
  userName: string
  category: ActivityCategory
  action: string
  entityType: string
  entityId: string
  details: string
}

export type SimScenario = 'auto' | 'all_success' | 'sms_fail' | 'no_reply' | 'config_fail'

export interface AppSettings {
  id: 'settings'
  company: { name: string; address: string; email: string; phone: string; gstin: string }
  prefs: { pageSize: number; onlineWindowHours: number; showDemoBanner: boolean }
  sim: {
    scenario: SimScenario
    sendDelayMs: number
    sentDwellMs: number
    replyDelayMs: number
    defaultTimeoutSec: number
    autoRetry: boolean
    maxRetries: number
    retryDelayMs: number
  }
}

export interface SimJob {
  id: string
  kind: 'send_finish' | 'dwell' | 'reply' | 'retry'
  smsId: string
  dueAt: number
  payload?: { from?: string; body?: string }
}

// ------------------------------------------------------------------ customisable drop-down lists
export type DropdownKey =
  | 'countries' | 'manufacturers' | 'customers' | 'designations' | 'response_formats'
  | 'reply_timeouts' | 'online_windows' | 'retry_limits'

export interface DropdownItem {
  id: string
  list: DropdownKey
  label: string
  /** Only for numeric lists (seconds / hours / retries). */
  value: number | null
  createdAt: string
  updatedAt: string
}

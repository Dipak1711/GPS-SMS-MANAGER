// Drop-down lists used across the app. The defaults below are only the starting values:
// the Super Admin can add, rename and remove entries on the "Drop-down Lists" page.
import type { DropdownKey } from '../types'

export interface DropdownMeta {
  key: DropdownKey
  title: string
  singular: string
  /** "text" lists hold names; "number" lists hold one number and the display name is generated. */
  kind: 'text' | 'number'
  unit?: 'seconds' | 'hours' | 'retries'
  usedIn: string
  defaults: (string | number)[]
}

export const DROPDOWN_LISTS: DropdownMeta[] = [
  { key: 'countries', title: 'Countries', singular: 'Country', kind: 'text', usedIn: 'GPS Brands → Country', defaults: ['India', 'China', 'Taiwan', 'Hong Kong', 'Singapore', 'Japan', 'South Korea', 'United Arab Emirates', 'United Kingdom', 'Germany', 'Italy', 'United States', 'Other'] },
  { key: 'manufacturers', title: 'Manufacturers', singular: 'Manufacturer', kind: 'text', usedIn: 'GPS Brands → Manufacturer', defaults: [] },
  { key: 'customers', title: 'Customers', singular: 'Customer', kind: 'text', usedIn: 'GPS Devices → Customer name', defaults: [] },
  { key: 'designations', title: 'Staff Designations', singular: 'Designation', kind: 'text', usedIn: 'Staff & Users, My Profile → Designation', defaults: ['Operations Executive', 'Support Executive', 'Installation Technician', 'Field Engineer', 'Technical Support', 'Team Lead', 'Operations Manager', 'Fleet Coordinator', 'Customer Care', 'Trainee'] },
  {
    key: 'response_formats', title: 'Device Response Formats', singular: 'Response format', kind: 'text', usedIn: 'GPS Models → Response format',
    defaults: ['Plain text acknowledgement (e.g. "OK" or "ERROR")', 'Key:value pairs (e.g. PIP:host;PPT:port)', 'Status report (multi-line text)', 'Numeric status code', 'Acknowledgement with device ID'],
  },
  { key: 'reply_timeouts', title: 'Reply Timeouts', singular: 'Reply timeout', kind: 'number', unit: 'seconds', usedIn: 'Command Templates → Reply timeout, Settings → Default reply timeout', defaults: [30, 60, 90, 120, 180, 300, 600, 900] },
  { key: 'online_windows', title: 'Device Online Windows', singular: 'Online window', kind: 'number', unit: 'hours', usedIn: 'Settings → Device “online” window', defaults: [1, 6, 12, 24, 48, 72, 168] },
  { key: 'retry_limits', title: 'Retry Limits', singular: 'Retry limit', kind: 'number', unit: 'retries', usedIn: 'Settings → Max retries per request', defaults: [0, 1, 2, 3, 4, 5, 10] },
]

export const dropdownMeta = (key: DropdownKey): DropdownMeta => DROPDOWN_LISTS.find((l) => l.key === key)!

export const UNIT_RANGE = { seconds: [5, 86_400], hours: [1, 720], retries: [0, 20] } as const
export const UNIT_FIELD = { seconds: 'Seconds', hours: 'Hours', retries: 'Number of retries' } as const

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Human display name for a numeric choice, e.g. 120 seconds → "2 minutes". */
export function formatChoice(unit: 'seconds' | 'hours' | 'retries', n: number): string {
  if (unit === 'seconds') {
    if (n >= 3600 && n % 3600 === 0) return plural(n / 3600, 'hour')
    if (n >= 60 && n % 60 === 0) return plural(n / 60, 'minute')
    return plural(n, 'second')
  }
  if (unit === 'hours') return n >= 24 && n % 24 === 0 ? plural(n / 24, 'day') : plural(n, 'hour')
  return n === 0 ? 'No retries' : plural(n, 'retry', 'retries')
}

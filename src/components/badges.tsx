import type { ConfigResult, DeviceStatus, QueueStatus, ReplyStatus, SendStatus, Status } from '../types'
import { Badge, type Tone } from './ui'

export const QUEUE_META: Record<QueueStatus, { label: string; tone: Tone; pulse?: boolean }> = {
  awaiting_approval: { label: 'Awaiting approval', tone: 'violet' },
  pending: { label: 'Pending', tone: 'sky' },
  processing: { label: 'Processing', tone: 'blue', pulse: true },
  sent: { label: 'Sent', tone: 'teal' },
  waiting_reply: { label: 'Waiting for GPS reply', tone: 'amber', pulse: true },
  completed: { label: 'Completed', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
  timed_out: { label: 'Timed out', tone: 'orange' },
  cancelled: { label: 'Cancelled', tone: 'slate' },
}

export function QueueBadge({ status }: { status: QueueStatus }) {
  const m = QUEUE_META[status]
  return <Badge tone={m.tone} dot pulse={m.pulse}>{m.label}</Badge>
}

export function SendBadge({ status }: { status: SendStatus }) {
  const map: Record<SendStatus, [string, Tone]> = {
    not_sent: ['Not sent', 'slate'], sending: ['Sending…', 'blue'], submitted: ['SMS submitted', 'teal'], failed: ['SMS failed', 'red'],
  }
  return <Badge tone={map[status][1]}>{map[status][0]}</Badge>
}

export function ReplyBadge({ status }: { status: ReplyStatus }) {
  const map: Record<ReplyStatus, [string, Tone]> = {
    none: ['No reply yet', 'slate'], awaiting: ['Awaiting reply', 'amber'], received: ['Reply received', 'green'], timed_out: ['No reply', 'orange'],
  }
  return <Badge tone={map[status][1]}>{map[status][0]}</Badge>
}

export function ConfigBadge({ result }: { result: ConfigResult }) {
  const map: Record<ConfigResult, [string, Tone]> = {
    pending: ['Pending', 'amber'], success: ['Configured', 'green'], failure: ['Config failed', 'red'], unknown: ['Unknown', 'orange'], not_applicable: ['Not applied', 'slate'],
  }
  return <Badge tone={map[result][1]}>{map[result][0]}</Badge>
}

export function DeviceStatusBadge({ status }: { status: DeviceStatus }) {
  const map: Record<DeviceStatus, Tone> = { active: 'green', inactive: 'slate', maintenance: 'amber' }
  return <Badge tone={map[status]} dot>{status[0].toUpperCase() + status.slice(1)}</Badge>
}

export function ActiveBadge({ status }: { status: Status }) {
  return <Badge tone={status === 'active' ? 'green' : 'slate'} dot>{status === 'active' ? 'Active' : 'Inactive'}</Badge>
}

export function OnlineBadge({ online }: { online: boolean }) {
  return <Badge tone={online ? 'green' : 'slate'} dot>{online ? 'Online' : 'Offline'}</Badge>
}

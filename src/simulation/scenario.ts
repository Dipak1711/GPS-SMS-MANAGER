// Deterministic outcome planning for the SIMULATED gateway/devices.
// No Math.random(): the same device + scenario always behaves the same way,
// so QA/demo flows are repeatable.

import type { CommandTemplate, GpsDevice, SimScenario, SmsTransaction } from '../types'
import { fillTemplate } from '../lib/template'
import { fmtTime } from '../lib/utils'
import { hashString } from '../lib/utils'

export interface PlannedOutcome {
  smsOk: boolean
  smsError?: string
  reply: 'success' | 'failure' | 'garbled' | 'none'
}

export const AUTO_RULES: { digit: string; title: string; effect: string }[] = [
  { digit: '7', title: 'Device number ends in 7', effect: 'SMS submission FAILS on the first attempt (carrier rejection); a manual/auto retry succeeds.' },
  { digit: '3', title: 'Device number ends in 3', effect: 'SMS is sent but the GPS device NEVER replies → request times out.' },
  { digit: '5', title: 'Device number ends in 5', effect: 'SMS is sent and the device replies with an ERROR → configuration FAILED.' },
  { digit: '9', title: 'Device number ends in 9', effect: 'SMS is sent; the reply is unrecognisable → configuration result UNKNOWN (needs review).' },
  { digit: 'other', title: 'All other numbers', effect: 'SMS is sent and the device confirms the configuration → SUCCESS.' },
]

export function planOutcome(tx: Pick<SmsTransaction, 'deviceNumber' | 'retryCount'>, scenario: SimScenario): PlannedOutcome {
  const digit = tx.deviceNumber.slice(-1)
  const failSms: PlannedOutcome = { smsOk: false, smsError: 'Carrier rejected the message (simulated: insufficient SIM balance)', reply: 'none' }
  switch (scenario) {
    case 'all_success':
      return { smsOk: true, reply: 'success' }
    case 'sms_fail':
      return failSms
    case 'no_reply':
      return { smsOk: true, reply: 'none' }
    case 'config_fail':
      return { smsOk: true, reply: 'failure' }
    default:
      if (digit === '7') return tx.retryCount === 0 ? failSms : { smsOk: true, reply: 'success' }
      if (digit === '3') return { smsOk: true, reply: 'none' }
      if (digit === '5') return { smsOk: true, reply: 'failure' }
      if (digit === '9') return { smsOk: true, reply: 'garbled' }
      return { smsOk: true, reply: 'success' }
  }
}

function pseudoLatLon(imei: string): { lat: string; lon: string } {
  const h = hashString(imei)
  const lat = 8 + (h % 2400) / 100 // India-ish bounds
  const lon = 69 + ((h >>> 8) % 2800) / 100
  return { lat: lat.toFixed(4), lon: lon.toFixed(4) }
}

export function buildSimulatedReply(
  kind: PlannedOutcome['reply'],
  template: CommandTemplate,
  device: GpsDevice,
  tx: SmsTransaction,
): string {
  if (kind === 'garbled') return 'ACK 0x1F'
  const { lat, lon } = pseudoLatLon(device.imei)
  const vars: Record<string, string> = {
    ...tx.params,
    imei: device.imei,
    lat,
    lon,
    time: fmtTime(tx.sentAt ?? tx.createdAt).replace(/\s/g, ''),
    battery: String(60 + (hashString(device.imei) % 40)),
    device: device.name,
  }
  const text = kind === 'success' ? template.expectedResponse : template.failureResponse
  return fillTemplate(text || (kind === 'success' ? 'OK' : 'ERROR'), vars)
}

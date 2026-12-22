// Virtual Android Gateway — SIMULATION ONLY.
// Plays the role the real Kotlin app will play: poll jobs, "send" SMS through the SIM,
// report results and forward incoming replies. Talks to the backend exclusively through
// the production-shaped functions in services/sms.ts and services/gateway.ts, so the whole
// folder can be deleted when the real gateway is connected.

import { db } from '../services/storage/db'
import { kv } from '../services/storage/storage'
import { getSettings } from '../services/settings'
import { getGateway, heartbeat, isGatewayOnline } from '../services/gateway'
import {
  claimNextJob, expireTimeouts, ingestIncomingSms, markAwaitingReply, reportResult, retryRequest,
} from '../services/sms'
import { buildSimulatedReply, planOutcome } from './scenario'
import { randomId } from '../lib/utils'
import { ServiceError } from '../services/errors'

const TICK_MS = 400
const LOCK_KEY = 'engine_lock'
const TAB_ID = randomId('tab')
let timer: number | undefined

/** Only one browser tab drives the simulation, otherwise queue items could be processed twice. */
function isLeader(): boolean {
  const now = Date.now()
  try {
    const raw = kv.get(LOCK_KEY)
    const lock = raw ? (JSON.parse(raw) as { id: string; ts: number }) : null
    if (!lock || lock.id === TAB_ID || now - lock.ts > 3000) {
      kv.set(LOCK_KEY, JSON.stringify({ id: TAB_ID, ts: now }))
      return true
    }
  } catch {
    kv.set(LOCK_KEY, JSON.stringify({ id: TAB_ID, ts: now }))
    return true
  }
  return false
}

function schedule(kind: 'send_finish' | 'dwell' | 'reply', smsId: string, delay: number, payload?: { from?: string; body?: string }) {
  db.simJobs.create({ id: randomId('job'), kind, smsId, dueAt: Date.now() + delay, payload })
}

export function tick(now = Date.now()): void {
  const gw = getGateway()
  const online = isGatewayOnline(gw)
  const settings = getSettings()

  if (online && (!gw.lastHeartbeat || now - new Date(gw.lastHeartbeat).getTime() >= 5000)) heartbeat()

  // Timeouts always run (the device simply never answered).
  expireTimeouts(now)

  if (online) {
    const due = db.simJobs.filter((j) => j.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt)
    for (const job of due) {
      db.simJobs.remove(job.id)
      const tx = db.sms.get(job.smsId)
      if (!tx) continue
      try {
        if (job.kind === 'send_finish') {
          if (tx.queueStatus !== 'processing') continue
          const plan = planOutcome(tx, settings.sim.scenario)
          if (!plan.smsOk) reportResult(tx.id, { ok: false, error: plan.smsError })
          else if (reportResult(tx.id, { ok: true })) schedule('dwell', tx.id, settings.sim.sentDwellMs)
        } else if (job.kind === 'dwell') {
          const updated = markAwaitingReply(tx.id)
          if (!updated || updated.queueStatus !== 'waiting_reply') continue
          const plan = planOutcome(tx, settings.sim.scenario)
          const device = db.devices.get(tx.deviceId)
          const tpl = db.templates.get(tx.templateId)
          if (plan.reply !== 'none' && device && tpl) {
            schedule('reply', tx.id, settings.sim.replyDelayMs, { from: device.mobile, body: buildSimulatedReply(plan.reply, tpl, device, updated) })
          }
        } else if (job.kind === 'reply') {
          if (job.payload?.from && job.payload.body) ingestIncomingSms({ from: job.payload.from, body: job.payload.body })
        } else if (job.kind === 'retry') {
          retryRequest(tx.id, { auto: true })
        }
      } catch (e) {
        if (!(e instanceof ServiceError)) console.error('[sim] job failed', job, e)
      }
    }

    // Single virtual SIM → strictly one request at a time.
    const sending = db.simJobs.list().some((j) => j.kind === 'send_finish')
    if (!sending) {
      const job = claimNextJob(gw.id)
      if (job) schedule('send_finish', job.id, settings.sim.sendDelayMs)
    }
  }
}

export function startEngine(): () => void {
  if (timer) return () => undefined
  const loop = () => {
    try {
      if (isLeader()) tick()
    } catch (e) {
      console.error('[sim] tick error', e)
    }
  }
  timer = window.setInterval(loop, TICK_MS)
  loop()
  return () => {
    window.clearInterval(timer)
    timer = undefined
  }
}

/** Test helper used by the "Incoming Reply Simulator" UI. */
export function simulateIncoming(from: string, body: string) {
  return ingestIncomingSms({ from, body })
}

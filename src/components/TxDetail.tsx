import { Link } from 'react-router-dom'
import { Ban, Check, CheckCircle2, Circle, RotateCcw, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { approveRequest, cancelRequest, rejectRequest, retryRequest } from '../services/sms'
import { canManageTransaction, can } from '../services/access'
import { fmtDateTime, formatPhone } from '../lib/utils'
import { Button, KeyValue, Modal, SimTag } from './ui'
import { ConfigBadge, QueueBadge, ReplyBadge, SendBadge } from './badges'

export function TxDetail({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { user, attempt, confirm } = useApp()
  const all = useRepo(db.sms)
  const logs = useRepo(db.smsLogs)
  const tx = id ? all.find((t) => t.id === id) : undefined
  if (!id || !tx || !user) return null
  const events = logs.filter((e) => e.smsId === id).sort((a, b) => a.at.localeCompare(b.at))
  const device = db.devices.get(tx.deviceId)
  const manage = canManageTransaction(user, tx)
  const canApprove = can(user, 'queue.manage_all') && tx.queueStatus === 'awaiting_approval'
  const canCancel = manage && (tx.queueStatus === 'pending' || tx.queueStatus === 'awaiting_approval')
  const canRetry = manage && (tx.queueStatus === 'failed' || tx.queueStatus === 'timed_out')

  return (
    <Modal open size="lg" title={`Transaction ${tx.id}`} onClose={onClose}
      footer={
        <>
          {canApprove && (
            <>
              <Button variant="danger" onClick={() => attempt(() => rejectRequest(tx.id), 'Request rejected')}><X className="h-3.5 w-3.5" /> Reject</Button>
              <Button variant="success" onClick={() => attempt(() => approveRequest(tx.id), 'Request approved and queued')}><Check className="h-3.5 w-3.5" /> Approve</Button>
            </>
          )}
          {canCancel && (
            <Button variant="secondary" onClick={async () => { if (await confirm({ title: 'Cancel request?', message: `Cancel ${tx.commandName} for ${tx.deviceName}? The record stays in history as Cancelled.`, confirmLabel: 'Cancel request', danger: true })) attempt(() => cancelRequest(tx.id), 'Request cancelled') }}><Ban className="h-3.5 w-3.5" /> Cancel request</Button>
          )}
          {canRetry && <Button onClick={() => attempt(() => retryRequest(tx.id), 'Retry queued')}><RotateCcw className="h-3.5 w-3.5" /> Retry</Button>}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </>
      }>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <QueueBadge status={tx.queueStatus} />
        <SimTag />
        {tx.priority === 'high' && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700">High priority</span>}
        {tx.approval.required && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-700">Approval: {tx.approval.status}</span>}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ['1 · SMS sending', <SendBadge key="s" status={tx.sendStatus} />],
          ['2 · GPS response', <ReplyBadge key="r" status={tx.replyStatus} />],
          ['3 · Configuration result', <ConfigBadge key="c" result={tx.configResult} />],
        ].map(([t, b]) => (
          <div key={String(t)} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t}</p>
            {b}
          </div>
        ))}
      </div>
      <p className="mb-4 text-[12px] text-slate-500">These are tracked separately: an SMS being submitted does not mean the GPS device accepted the configuration.</p>

      <KeyValue items={[
        ['Device', device ? <Link className="text-brand-700 hover:underline" to={`/devices/${device.id}`} onClick={onClose}>{tx.deviceName}</Link> : tx.deviceName],
        ['Device mobile', formatPhone(tx.deviceNumber)],
        ['Command', tx.commandName],
        ['Staff', tx.staffName],
        ['Created', fmtDateTime(tx.createdAt)],
        ['SMS sent at', fmtDateTime(tx.sentAt)],
        ['GPS replied at', fmtDateTime(tx.repliedAt)],
        ['Retry count', String(tx.retryCount)],
      ]} />

      <div className="mt-4 space-y-3">
        <div>
          <p className="mb-1 text-[11.5px] font-medium uppercase tracking-wide text-slate-400">SMS content</p>
          <code className="block break-all rounded-lg bg-slate-900 px-3 py-2 text-[12.5px] text-emerald-300">{tx.content}</code>
        </div>
        <div>
          <p className="mb-1 text-[11.5px] font-medium uppercase tracking-wide text-slate-400">GPS reply</p>
          <code className="block break-all rounded-lg bg-slate-100 px-3 py-2 text-[12.5px] text-slate-800">{tx.gpsReply ?? 'No reply received'}</code>
        </div>
        {tx.error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700"><strong>Error:</strong> {tx.error}</p>}
      </div>

      <h4 className="mb-2 mt-5 text-[13px] font-semibold text-slate-900">Timeline</h4>
      <ol className="space-y-2.5 border-l border-slate-200 pl-4">
        {events.map((e, i) => (
          <li key={e.id} className="relative">
            <span className="absolute -left-[22px] top-0.5 bg-white text-slate-400">
              {i === events.length - 1 ? <CheckCircle2 className="h-3.5 w-3.5 text-brand-600" /> : <Circle className="h-3.5 w-3.5" />}
            </span>
            <p className="text-[12.5px] text-slate-800">{e.message}</p>
            <p className="text-[11px] text-slate-400">{fmtDateTime(e.at)} · {e.actor}</p>
          </li>
        ))}
      </ol>
    </Modal>
  )
}

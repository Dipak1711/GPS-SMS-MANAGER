import { useEffect, useMemo, useRef } from 'react'
import { AlertTriangle, Check, CheckCheck, Clock, MessageSquareDashed, RotateCcw, XCircle } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { retryRequest } from '../services/sms'
import { canManageTransaction, canSeeMessage } from '../services/access'
import { cn, dayKey, fmtDate, fmtTime } from '../lib/utils'
import type { ConversationMessage, SmsTransaction } from '../types'
import { Button, EmptyState } from './ui'

function OutStatus({ tx }: { tx?: SmsTransaction }) {
  if (!tx) return null
  const s = tx.queueStatus
  if (s === 'failed') return <span className="inline-flex items-center gap-1 text-rose-200"><XCircle className="h-3 w-3" /> SMS failed</span>
  if (s === 'timed_out') return <span className="inline-flex items-center gap-1 text-orange-200"><AlertTriangle className="h-3 w-3" /> No reply</span>
  if (s === 'cancelled') return <span className="inline-flex items-center gap-1 text-slate-300"><XCircle className="h-3 w-3" /> Cancelled</span>
  if (s === 'awaiting_approval') return <span className="inline-flex items-center gap-1 text-violet-200"><Clock className="h-3 w-3" /> Awaiting approval</span>
  if (s === 'pending' || s === 'processing') return <span className="inline-flex items-center gap-1 text-blue-200"><Clock className="h-3 w-3" /> {s === 'pending' ? 'Queued' : 'Sending…'}</span>
  if (s === 'sent' || s === 'waiting_reply') return <span className="inline-flex items-center gap-1 text-blue-200"><Check className="h-3 w-3" /> Sent</span>
  return <span className="inline-flex items-center gap-1 text-emerald-200"><CheckCheck className="h-3 w-3" /> Replied</span>
}

export function ChatThread({ deviceId, query = '', onOpenTx, className }: { deviceId: string | 'unmatched'; query?: string; onOpenTx?: (id: string) => void; className?: string }) {
  const { user, attempt } = useApp()
  const msgs = useRepo(db.messages)
  const sms = useRepo(db.sms)
  const bottom = useRef<HTMLDivElement>(null)

  const list = useMemo(() => {
    if (!user) return []
    const q = query.trim().toLowerCase()
    return msgs
      .filter((m) => (deviceId === 'unmatched' ? !m.matched : m.deviceId === deviceId) && canSeeMessage(user, m))
      .filter((m) => !q || m.body.toLowerCase().includes(q) || (m.smsId ?? '').toLowerCase().includes(q))
      .sort((a, b) => a.at.localeCompare(b.at))
  }, [msgs, deviceId, query, user])

  const last = list[list.length - 1]?.id
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [last, deviceId])

  if (!user) return null
  if (!list.length) {
    return <EmptyState icon={<MessageSquareDashed />} title={query ? 'No messages match your search' : 'No messages yet'} message={query ? undefined : 'Sent commands and GPS replies for this device will appear here.'} />
  }

  let lastDay = ''
  return (
    <div className={cn('space-y-2 overflow-y-auto bg-[#f4f6fb] p-4', className)}>
      {list.map((m: ConversationMessage) => {
        const day = dayKey(m.at)
        const header = day !== lastDay ? (lastDay = day, <div key={`d-${day}`} className="my-3 text-center"><span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-slate-500 shadow-sm">{fmtDate(m.at)}</span></div>) : null
        const tx = m.smsId ? sms.find((t) => t.id === m.smsId) : undefined
        if (m.direction === 'out') {
          const canRetry = tx && (tx.queueStatus === 'failed' || tx.queueStatus === 'timed_out') && canManageTransaction(user, tx)
          return (
            <div key={m.id}>
              {header}
              <div className="flex justify-end">
                <div className="max-w-[78%]">
                  <div className="rounded-2xl rounded-br-sm bg-brand-700 px-3.5 py-2 text-white shadow-sm">
                    <p className="mb-0.5 text-[10.5px] font-medium uppercase tracking-wide text-brand-200">
                      {tx?.commandName ?? 'Command'} · {tx?.staffName ?? ''}{m.note ? ` · ${m.note}` : ''}
                    </p>
                    <p className="break-all font-mono text-[12.5px] leading-snug">{m.body}</p>
                    <div className="mt-1 flex items-center justify-between gap-3 text-[10.5px] text-brand-200">
                      <OutStatus tx={tx} />
                      <span>{fmtTime(m.at)}</span>
                    </div>
                  </div>
                  <div className="mt-1 flex justify-end gap-1.5 text-[11px]">
                    {m.smsId && <button className="text-slate-400 hover:text-brand-700 hover:underline" onClick={() => onOpenTx?.(m.smsId!)}>{m.smsId}</button>}
                    {canRetry && m.id === [...list].reverse().find((x) => x.smsId === m.smsId && x.direction === 'out')?.id && (
                      <Button size="sm" variant="secondary" className="h-6 px-2 text-[11px]" onClick={() => attempt(() => retryRequest(tx!.id), 'Retry queued')}><RotateCcw className="h-3 w-3" /> Retry</Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        }
        return (
          <div key={m.id}>
            {header}
            <div className="flex justify-start">
              <div className="max-w-[78%]">
                <div className={cn('rounded-2xl rounded-bl-sm px-3.5 py-2 shadow-sm', m.matched ? 'bg-white text-slate-800' : 'border border-amber-300 bg-amber-50 text-amber-950')}>
                  <p className="mb-0.5 text-[10.5px] font-medium uppercase tracking-wide text-slate-400">
                    {m.matched ? 'GPS reply' : 'Unmatched reply'} · {m.from}
                  </p>
                  <p className="break-all font-mono text-[12.5px] leading-snug">{m.body}</p>
                  <p className="mt-1 text-right text-[10.5px] text-slate-400">{fmtTime(m.at)}</p>
                </div>
                {m.note && <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700"><AlertTriangle className="h-3 w-3" /> {m.note}</p>}
                {m.smsId && <button className="mt-1 text-[11px] text-slate-400 hover:text-brand-700 hover:underline" onClick={() => onOpenTx?.(m.smsId!)}>→ {m.smsId}</button>}
              </div>
            </div>
          </div>
        )
      })}
      <div ref={bottom} />
    </div>
  )
}

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Check, Eye, RotateCcw, Radio } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useNow, usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { can, canManageTransaction, visibleTransactions } from '../services/access'
import { approveRequest, cancelRequest, retryRequest } from '../services/sms'
import { isGatewayOnline } from '../services/gateway'
import { getSettings } from '../services/settings'
import { cn, fmtDateTime, timeAgo } from '../lib/utils'
import type { QueueStatus } from '../types'
import { Card, EmptyState, IconButton, PageHeader, Pagination, SearchInput, Select, Table, Td, Th } from '../components/ui'
import { ConfigBadge, QUEUE_META, QueueBadge, SendBadge } from '../components/badges'
import { TxDetail } from '../components/TxDetail'

const ORDER: QueueStatus[] = ['awaiting_approval', 'pending', 'processing', 'sent', 'waiting_reply', 'completed', 'failed', 'timed_out', 'cancelled']

const CHIP: Record<string, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-300', blue: 'bg-brand-50 text-brand-700 ring-brand-300', green: 'bg-emerald-50 text-emerald-700 ring-emerald-300',
  red: 'bg-rose-50 text-rose-700 ring-rose-300', amber: 'bg-amber-50 text-amber-700 ring-amber-300', violet: 'bg-violet-50 text-violet-700 ring-violet-300', orange: 'bg-orange-50 text-orange-700 ring-orange-300', sky: 'bg-sky-50 text-sky-700 ring-sky-300', teal: 'bg-teal-50 text-teal-700 ring-teal-300',
}
const DOT: Record<string, string> = {
  slate: 'bg-slate-400', blue: 'bg-brand-500', green: 'bg-emerald-500', red: 'bg-rose-500', amber: 'bg-amber-500', violet: 'bg-violet-500', orange: 'bg-orange-500', sky: 'bg-sky-500', teal: 'bg-teal-500',
}

export default function Queue() {
  const { user, attempt, confirm } = useApp()
  const now = useNow(1000)
  const all = useRepo(db.sms)
  const gws = useRepo(db.gateways)
  useRepo(db.devices); useRepo(db.settings); useRepo(db.users)
  const [status, setStatus] = useState<QueueStatus | 'all' | 'active'>('all')
  const [deviceId, setDeviceId] = useState('')
  const [staffId, setStaffId] = useState('')
  const [q, setQ] = useState('')
  const [openTx, setOpenTx] = useState<string | null>(null)

  const mine = useMemo(() => (user ? visibleTransactions(user) : []), [user, all])
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return mine
      .filter((t) => (status === 'all' ? true : status === 'active' ? ['awaiting_approval', 'pending', 'processing', 'sent', 'waiting_reply'].includes(t.queueStatus) : t.queueStatus === status))
      .filter((t) => !deviceId || t.deviceId === deviceId)
      .filter((t) => !staffId || t.staffId === staffId)
      .filter((t) => !s || [t.id, t.deviceName, t.commandName, t.content, t.staffName, t.deviceNumber].some((v) => v.toLowerCase().includes(s)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [mine, status, deviceId, staffId, q])
  const pageSize = getSettings().prefs.pageSize
  const { page, setPage, pages, slice } = usePaged(filtered, pageSize)
  if (!user) return null

  const counts = Object.fromEntries(ORDER.map((s) => [s, mine.filter((t) => t.queueStatus === s).length])) as Record<QueueStatus, number>
  const gw = gws[0]
  const online = gw ? isGatewayOnline(gw) : false
  const processing = mine.find((t) => t.queueStatus === 'processing')
  const deviceOptions = [...new Map(mine.map((t) => [t.deviceId, t.deviceName])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  const staffOptions = [...new Map(mine.map((t) => [t.staffId, t.staffName])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  const pendingAhead = (id: string) => mine.filter((t) => t.queueStatus === 'pending' && t.createdAt < (all.find((x) => x.id === id)?.createdAt ?? '')).length

  return (
    <>
      <PageHeader title="SMS queue" subtitle="Requests are processed one at a time through the single virtual gateway SIM." />

      <Card className="mb-4 flex flex-wrap items-center gap-4 px-5 py-3.5">
        <span className={cn('flex h-9 w-9 items-center justify-center rounded-full', online ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600')}><Radio className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-slate-900">Gateway {online ? 'online' : 'offline'}</p>
          <p className="text-[12px] text-slate-500">
            {processing ? <>Processing <strong>{processing.id}</strong> → {processing.deviceName}… </> : online ? 'Idle — waiting for requests. ' : 'Requests stay queued until the gateway reconnects. '}
            {counts.pending} pending · {counts.waiting_reply + counts.sent} waiting for GPS reply
            {counts.awaiting_approval > 0 && ` · ${counts.awaiting_approval} awaiting approval`}
          </p>
        </div>
        <span className="text-[12px] text-slate-400">Live — updates automatically</span>
      </Card>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => { setStatus('all'); setPage(1) }}
          className={cn('flex h-9 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition', status === 'all' ? 'border-navy-900 bg-navy-900 text-white shadow-sm' : 'border-line bg-white text-slate-600 hover:border-slate-300')}>
          All <span className={cn('rounded-full px-1.5 text-[11px] tabular-nums', status === 'all' ? 'bg-white/20' : 'bg-slate-100 text-slate-500')}>{mine.length}</span>
        </button>
        {ORDER.map((s) => {
          const on = status === s
          const t = CHIP[QUEUE_META[s].tone]
          return (
            <button key={s} onClick={() => { setStatus(on ? 'all' : s); setPage(1) }}
              className={cn('flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold ring-1 ring-inset transition', on ? `${t} shadow-sm` : 'bg-white text-slate-600 ring-line hover:ring-slate-300')}>
              <span className={cn('size-2 rounded-full', on ? 'bg-current' : DOT[QUEUE_META[s].tone])} />
              {QUEUE_META[s].label}
              <span className={cn('rounded-full px-1.5 text-[11px] tabular-nums', on ? 'bg-white/60' : 'bg-slate-100 text-slate-500')}>{counts[s]}</span>
            </button>
          )
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search SMS ID, device, command…" className="w-full sm:w-64" />
          <Select value={status} onChange={(e) => { setStatus(e.target.value as QueueStatus | 'all'); setPage(1) }} className="w-44" aria-label="Status filter">
            <option value="active">Active requests</option><option value="all">All statuses</option>
            {ORDER.map((s) => <option key={s} value={s}>{QUEUE_META[s].label}</option>)}
          </Select>
          <Select value={deviceId} onChange={(e) => { setDeviceId(e.target.value); setPage(1) }} className="w-44" aria-label="Device filter">
            <option value="">All devices</option>{deviceOptions.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </Select>
          {(can(user, 'conversations.view_all') || staffOptions.length > 1) && (
            <Select value={staffId} onChange={(e) => { setStaffId(e.target.value); setPage(1) }} className="w-40" aria-label="Staff filter">
              <option value="">All staff</option>{staffOptions.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </Select>
          )}
        </div>
        {filtered.length === 0 ? (
          <EmptyState title="No requests match" message={status === 'active' ? 'There are no active requests. Completed history is under "All statuses".' : 'Try changing the filters.'} action={<Link to="/sms/send" className="text-[13px] font-medium text-brand-700 hover:underline">Send an SMS →</Link>} />
        ) : (
          <>
            <Table>
              <thead><tr><Th>SMS</Th><Th>Device</Th><Th>Command</Th><Th>Staff</Th><Th>Queue status</Th><Th>SMS</Th><Th>Config</Th><Th align="right">Retries</Th><Th align="right">Actions</Th></tr></thead>
              <tbody>
                {slice.map((t) => {
                  const manage = canManageTransaction(user, t)
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <Td><button className="whitespace-nowrap font-mono text-[12px] font-medium text-brand-700 hover:underline" onClick={() => setOpenTx(t.id)}>{t.id}</button>
                        <div className="text-[11px] text-slate-400" title={fmtDateTime(t.createdAt)}>{timeAgo(t.createdAt, now)}{t.priority === 'high' && <span className="ml-1 font-semibold text-rose-600">· HIGH</span>}</div></Td>
                      <Td className="font-medium">{t.deviceName}</Td>
                      <Td>{t.commandName}</Td>
                      <Td>{t.staffName}</Td>
                      <Td><QueueBadge status={t.queueStatus} />{t.queueStatus === 'pending' && <div className="mt-0.5 text-[11px] text-slate-400">#{pendingAhead(t.id) + 1} in line</div>}
                        {t.queueStatus === 'waiting_reply' && t.replyDeadline && <div className="mt-0.5 text-[11px] text-slate-400">timeout in {Math.max(0, Math.round((new Date(t.replyDeadline).getTime() - now) / 1000))}s</div>}</Td>
                      <Td><SendBadge status={t.sendStatus} /></Td>
                      <Td><ConfigBadge result={t.configResult} /></Td>
                      <Td align="right">{t.retryCount}</Td>
                      <Td align="right">
                        <div className="flex justify-end">
                          <IconButton label="View details" onClick={() => setOpenTx(t.id)}><Eye className="h-4 w-4" /></IconButton>
                          {t.queueStatus === 'awaiting_approval' && can(user, 'queue.manage_all') && <IconButton label="Approve" className="text-emerald-600" onClick={() => attempt(() => approveRequest(t.id), 'Approved and queued')}><Check className="h-4 w-4" /></IconButton>}
                          {(t.queueStatus === 'failed' || t.queueStatus === 'timed_out') && manage && <IconButton label="Retry" className="text-brand-600" onClick={() => attempt(() => retryRequest(t.id), 'Retry queued')}><RotateCcw className="h-4 w-4" /></IconButton>}
                          {(t.queueStatus === 'pending' || t.queueStatus === 'awaiting_approval') && manage && (
                            <IconButton label="Cancel" className="text-rose-600" onClick={async () => { if (await confirm({ title: 'Cancel request?', message: `Cancel ${t.commandName} for ${t.deviceName}? It stays in history as Cancelled.`, confirmLabel: 'Cancel request', danger: true })) attempt(() => cancelRequest(t.id), 'Request cancelled') }}><Ban className="h-4 w-4" /></IconButton>
                          )}
                        </div>
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
            <Pagination page={page} pages={pages} total={filtered.length} onPage={setPage} pageSize={pageSize} />
          </>
        )}
      </Card>
      <TxDetail id={openTx} onClose={() => setOpenTx(null)} />
    </>
  )
}

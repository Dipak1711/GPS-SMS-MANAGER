import { useMemo, useState, type ReactNode } from 'react'
import { Activity, Power, Radio, Wifi, WifiOff } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useNow, usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { connectionHealth, isGatewayOnline, setEnabled, setStatus, simulateNetwork } from '../services/gateway'
import { getSettings } from '../services/settings'
import { fmtDateTime, timeAgo } from '../lib/utils'
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Pagination, SearchInput, Switch, Table, Td, Th } from '../components/ui'

export default function Gateway() {
  const { attempt } = useApp()
  const now = useNow(1000)
  const gws = useRepo(db.gateways)
  const sms = useRepo(db.sms)
  const logs = useRepo(db.activity)
  const jobs = useRepo(db.simJobs)
  const [q, setQ] = useState('')
  const gw = gws[0]
  const rows = useMemo(() => logs.filter((l) => l.category === 'gateway' && (!q.trim() || `${l.action} ${l.details} ${l.userName}`.toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => b.at.localeCompare(a.at)), [logs, q])
  const size = getSettings().prefs.pageSize
  const { page, setPage, pages, slice } = usePaged(rows, size)
  if (!gw) return <EmptyState title="Gateway not initialised" />
  const online = isGatewayOnline(gw)
  const health = connectionHealth(gw, now)
  const pending = sms.filter((t) => t.queueStatus === 'pending' || t.queueStatus === 'processing').length
  const buffered = jobs.filter((j) => j.kind === 'reply').length
  const reason = !gw.enabled ? 'Disabled by admin' : gw.status === 'offline' ? 'Set offline by admin' : gw.network === 'disconnected' ? 'Network disconnected' : 'All systems normal'

  const healthTone = health === 'healthy' ? 'green' : health === 'stale' ? 'amber' : 'red'
  const details: [string, ReactNode][] = [
    ['SIM slot', String(gw.simSlot)],
    ['App version', gw.appVersion.replace(/^sim-/, 'v')],
    ['Last heartbeat', `${fmtDateTime(gw.lastHeartbeat)} (${timeAgo(gw.lastHeartbeat, now)})`],
    ['Connection health', <Badge key="h" tone={healthTone} dot>{health === 'healthy' ? 'Healthy' : health === 'stale' ? 'Stale heartbeat' : 'Down'}</Badge>],
    ['Pending requests', String(pending)],
    ['Buffered incoming events', `${buffered}${buffered && !online ? ' (delivered on reconnect)' : ''}`],
    ['Status', reason],
  ]
  const tiles: [string, string, string][] = [
    ['SIM number', gw.simNumber, 'bg-brand-50 text-brand-700'],
    ['Network operator', gw.operator, 'bg-violet-50 text-violet-700'],
    ['SMS sent', String(gw.smsSent), 'bg-emerald-50 text-emerald-700'],
    ['SMS received', String(gw.smsReceived), 'bg-amber-50 text-amber-700'],
  ]

  return (
    <>
      <PageHeader title="Android gateway" subtitle="The phone that holds the company SIM and exchanges SMS with the GPS devices." />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div className="flex items-center gap-3">
              <span className={`grid size-12 place-items-center rounded-2xl ${online ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}><Radio className="size-6" /></span>
              <div><p className="font-display text-[17px] font-bold text-navy-900">{gw.deviceName}</p><p className="text-[12.5px] text-slate-500">SIM slot {gw.simSlot} · {gw.operator}</p></div>
            </div>
            <Badge tone={online ? 'green' : 'red'} dot pulse={online}>{online ? 'Online' : 'Offline'}</Badge>
          </div>
          <div className="grid grid-cols-2 gap-3 p-5 pb-3 lg:grid-cols-4">
            {tiles.map(([k, v, c]) => (
              <div key={k} className={`rounded-xl px-3.5 py-3 ${c}`}><p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">{k}</p><p className="mt-1 text-[16px] font-bold tabular-nums">{v}</p></div>
            ))}
          </div>
          <dl className="divide-y divide-slate-100 px-5 pb-3">
            {details.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 py-2.5 text-[13.5px]"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium text-slate-800">{v}</dd></div>
            ))}
          </dl>
        </Card>

        <Card>
          <CardHeader title="Gateway controls" subtitle="Switch the gateway on or off and test connection recovery." />
          <div className="space-y-4 p-5">
            <div className="flex items-center justify-between gap-3"><div><p className="text-[13.5px] font-semibold text-slate-800">Gateway enabled</p><p className="text-[12px] text-slate-500">Master on/off switch</p></div>
              <Switch checked={gw.enabled} label="Gateway enabled" onChange={(v) => attempt(() => setEnabled(v), v ? 'Gateway enabled' : 'Gateway disabled')} /></div>
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4"><div><p className="text-[13.5px] font-semibold text-slate-800">Online status</p><p className="text-[12px] text-slate-500">Mark the gateway online or offline</p></div>
              <Button size="sm" variant="secondary" onClick={() => attempt(() => setStatus(gw.status === 'online' ? 'offline' : 'online'), gw.status === 'online' ? 'Gateway set offline' : 'Gateway set online')}><Power className="h-3.5 w-3.5" /> Set {gw.status === 'online' ? 'offline' : 'online'}</Button></div>
            <div className="border-t border-slate-100 pt-4">
              <p className="mb-2 text-[13.5px] font-semibold text-slate-800">Network</p>
              <div className="flex gap-2">
                <Button size="sm" variant="danger" disabled={gw.network === 'disconnected'} onClick={() => attempt(() => simulateNetwork('disconnected'), 'Network disconnected')}><WifiOff className="h-3.5 w-3.5" /> Disconnect</Button>
                <Button size="sm" variant="success" disabled={gw.network === 'connected'} onClick={() => attempt(() => simulateNetwork('connected'), 'Network reconnected — buffered events synchronised')}><Wifi className="h-3.5 w-3.5" /> Reconnect</Button>
              </div>
              <p className="mt-2.5 text-[12px] leading-relaxed text-slate-500">While disconnected, the request being sent fails, pending requests wait in the queue and incoming replies are held until the gateway reconnects.</p>
            </div>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title={<span className="flex items-center gap-2"><Activity className="h-4 w-4 text-slate-400" /> Gateway activity log</span>} subtitle="Connection changes, jobs processed and incoming SMS." action={<SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Filter log…" className="w-56" />} />
        {rows.length === 0 ? <EmptyState icon={<Radio />} title="No gateway activity" /> : (
          <>
            <Table>
              <thead><tr><Th>Time</Th><Th>Event</Th><Th>Details</Th><Th>Actor</Th></tr></thead>
              <tbody>{slice.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70"><Td className="whitespace-nowrap">{fmtDateTime(l.at)}</Td><Td><Badge tone={/disconnect|failed|timeout|unmatched|disable/.test(l.action) ? 'amber' : 'blue'}>{l.action.replace(/_/g, ' ')}</Badge></Td><Td>{l.details.replace('+91', '+91 ')}</Td><Td>{l.userName}</Td></tr>
              ))}</tbody>
            </Table>
            <Pagination page={page} pages={pages} total={rows.length} onPage={setPage} pageSize={size} />
          </>
        )}
      </Card>
    </>
  )
}

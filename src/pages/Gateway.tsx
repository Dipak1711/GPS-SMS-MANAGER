import { useMemo, useState } from 'react'
import { Activity, Power, Radio, Wifi, WifiOff } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useNow, usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { connectionHealth, isGatewayOnline, setEnabled, setStatus, simulateNetwork } from '../services/gateway'
import { getSettings } from '../services/settings'
import { fmtDateTime, timeAgo } from '../lib/utils'
import { Badge, Button, Card, CardHeader, EmptyState, KeyValue, PageHeader, Pagination, SearchInput, SimTag, Switch, Table, Td, Th } from '../components/ui'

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
  const reason = !gw.enabled ? 'Disabled by admin' : gw.status === 'offline' ? 'Set offline by admin' : gw.network === 'disconnected' ? 'Network disconnected (simulated)' : 'All systems normal'

  return (
    <>
      <PageHeader title="Android gateway" subtitle="The device that owns the central SIM and talks to GPS trackers." actions={<SimTag className="px-2.5 py-1 text-[11px]" />} />
      <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-[13px] text-amber-900">
        <strong>SIMULATION MODE.</strong> This is a <em>virtual</em> Android gateway running inside your browser. No real Android phone, SIM card or SMS network is connected, and no real SMS is sent.
        In production, the Kotlin gateway app replaces this simulator and talks to the same backend endpoints.
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={gw.name} subtitle={gw.deviceName} action={<Badge tone={online ? 'green' : 'red'} dot pulse={online}>{online ? 'Online' : 'Offline'}</Badge>} />
          <div className="p-5">
            <KeyValue items={[
              ['SIM number', <span key="s">{gw.simNumber} <SimTag className="ml-1" /></span>], ['Network operator', gw.operator],
              ['SIM slot', String(gw.simSlot)], ['App version', gw.appVersion],
              ['Last heartbeat', `${fmtDateTime(gw.lastHeartbeat)} (${timeAgo(gw.lastHeartbeat, now)})`],
              ['Connection health', <Badge key="h" tone={health === 'healthy' ? 'green' : health === 'stale' ? 'amber' : 'red'} dot>{health === 'healthy' ? 'Healthy' : health === 'stale' ? 'Stale heartbeat' : 'Down'}</Badge>],
              ['SMS sent', String(gw.smsSent)], ['SMS received', String(gw.smsReceived)],
              ['Pending requests', String(pending)], ['Buffered incoming events', `${buffered}${buffered && !online ? ' (delivered on reconnect)' : ''}`],
              ['Status reason', reason],
            ]} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Simulation controls" subtitle="Test offline and recovery scenarios." />
          <div className="space-y-4 p-5">
            <div className="flex items-center justify-between"><div><p className="text-[13px] font-medium text-slate-800">Gateway enabled</p><p className="text-[11.5px] text-slate-500">Master on/off switch</p></div>
              <Switch checked={gw.enabled} label="Gateway enabled" onChange={(v) => attempt(() => setEnabled(v), v ? 'Gateway enabled' : 'Gateway disabled')} /></div>
            <div className="flex items-center justify-between"><div><p className="text-[13px] font-medium text-slate-800">Online status</p><p className="text-[11.5px] text-slate-500">Manually mark online / offline</p></div>
              <Button size="sm" variant="secondary" onClick={() => attempt(() => setStatus(gw.status === 'online' ? 'offline' : 'online'), gw.status === 'online' ? 'Gateway set offline' : 'Gateway set online')}><Power className="h-3.5 w-3.5" /> Set {gw.status === 'online' ? 'offline' : 'online'}</Button></div>
            <div className="border-t border-slate-100 pt-4">
              <p className="mb-2 text-[13px] font-medium text-slate-800">Network</p>
              <div className="flex gap-2">
                <Button size="sm" variant="danger" disabled={gw.network === 'disconnected'} onClick={() => attempt(() => simulateNetwork('disconnected'), 'Network disconnection simulated')}><WifiOff className="h-3.5 w-3.5" /> Disconnect</Button>
                <Button size="sm" variant="success" disabled={gw.network === 'connected'} onClick={() => attempt(() => simulateNetwork('connected'), 'Network reconnected — buffered events synchronised')}><Wifi className="h-3.5 w-3.5" /> Reconnect</Button>
              </div>
              <p className="mt-2 text-[11.5px] text-slate-500">Going offline fails any request currently being sent; pending requests wait in the queue and incoming replies are buffered until reconnection.</p>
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

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CheckCircle2, Clock, Cpu, MessageSquare, Radio, Send, UserCheck, Wifi, WifiOff, XCircle } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useNow, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { dashboardStats } from '../services/reports'
import { canSeeMessage, visibleTransactions } from '../services/access'
import { connectionHealth, isGatewayOnline } from '../services/gateway'
import { fmtTime, formatPhone, timeAgo } from '../lib/utils'
import { Badge, Card, CardHeader, EmptyState, PageHeader, SimTag, StatCard, Table, Td, Th } from '../components/ui'
import { ConfigBadge, QueueBadge } from '../components/badges'
import { TxDetail } from '../components/TxDetail'

const C = { brand: '#254fc4', brandLight: '#93b0fa', green: '#059669', red: '#e11d48', amber: '#d97706', slate: '#94a3b8' }

export default function Dashboard() {
  const { user } = useApp()
  const now = useNow(1000)
  useRepo(db.sms); useRepo(db.devices); useRepo(db.users); useRepo(db.settings)
  const gateways = useRepo(db.gateways)
  const messages = useRepo(db.messages)
  const [openTx, setOpenTx] = useState<string | null>(null)
  if (!user) return null
  const s = dashboardStats(user, now)
  const gw = gateways[0]
  const health = gw ? connectionHealth(gw, now) : 'down'
  const recent = visibleTransactions(user).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 7)
  const replies = messages.filter((m) => m.direction === 'in' && canSeeMessage(user, m)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6)
  const deviceColors = [C.green, C.amber, C.slate]

  return (
    <>
      <PageHeader title={`Welcome back, ${user.name.split(' ')[0]}`} subtitle={user.role === 'super_admin' ? 'Company-wide overview of GPS configuration activity.' : 'Overview of the devices and requests you can access.'} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total GPS Devices" value={s.devices} icon={<Cpu />} hint={`${s.activeStaff} active staff accounts`} />
        <StatCard label="Online Devices" value={s.online} tone="green" icon={<Wifi />} hint="Replied within the online window" />
        <StatCard label="Offline Devices" value={s.offline} tone="slate" icon={<WifiOff />} hint="No recent contact / not active" />
        <StatCard label="Active Staff" value={s.activeStaff} tone="violet" icon={<UserCheck />} hint={`${s.today} requests today`} />
        <StatCard label="Total SMS Requests" value={s.total} icon={<MessageSquare />} hint="All-time (visible to you)" />
        <StatCard label="Successful SMS" value={s.sent} tone="green" icon={<CheckCircle2 />} hint={`${s.configSuccess} confirmed by GPS reply`} />
        <StatCard label="Failed SMS" value={s.failed} tone="red" icon={<XCircle />} hint={`${s.configFailed} rejected by device · ${s.timedOut} timed out`} />
        <StatCard label="Pending SMS" value={s.pending} tone="amber" icon={<Clock />} hint={`${s.activeSessions} active session(s)`} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="SMS usage — last 14 days" subtitle="Submitted vs failed requests per day" />
          <div className="h-64 px-2 pb-3 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={s.days} margin={{ left: -18, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} interval={1} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="sent" name="SMS submitted" stackId="a" fill={C.brand} radius={[0, 0, 0, 0]} />
                <Bar dataKey="failed" name="SMS failed" stackId="a" fill={C.red} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Gateway connection" action={<SimTag />} />
          <div className="space-y-3 p-5">
            <div className="flex items-center gap-3">
              <span className={`flex h-10 w-10 items-center justify-center rounded-full ${gw && isGatewayOnline(gw) ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}><Radio className="h-5 w-5" /></span>
              <div>
                <p className="text-[15px] font-semibold text-slate-900">{gw && isGatewayOnline(gw) ? 'Online' : 'Offline'}</p>
                <p className="text-[12px] text-slate-500">{gw?.name}</p>
              </div>
              <Badge tone={health === 'healthy' ? 'green' : health === 'stale' ? 'amber' : 'red'} dot>{health === 'healthy' ? 'Healthy' : health === 'stale' ? 'Stale heartbeat' : 'Down'}</Badge>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-[12.5px]">
              <div><dt className="text-slate-400">Last heartbeat</dt><dd className="font-medium text-slate-800">{timeAgo(gw?.lastHeartbeat, now)}</dd></div>
              <div><dt className="text-slate-400">Gateway SIM</dt><dd className="font-medium text-slate-800">{gw?.simNumber.replace(' (virtual)', '')}</dd></div>
              <div><dt className="text-slate-400">SMS sent</dt><dd className="font-medium text-slate-800">{gw?.smsSent}</dd></div>
              <div><dt className="text-slate-400">SMS received</dt><dd className="font-medium text-slate-800">{gw?.smsReceived}</dd></div>
            </dl>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Device status" subtitle="By registration status" />
          <div className="h-56">
            {s.devices === 0 ? <EmptyState title="No devices" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={s.deviceStatus} dataKey="value" nameKey="name" innerRadius={50} outerRadius={78} paddingAngle={2}>
                    {s.deviceStatus.map((_, i) => <Cell key={i} fill={deviceColors[i]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Staff performance" subtitle="Requests by outcome (configuration confirmed vs not)" />
          <div className="h-56 px-2 pb-2 pt-3">
            {s.staffPerf.length === 0 ? <EmptyState title="No activity yet" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.staffPerf.slice(0, 8).map((p) => ({ ...p, other: Math.max(0, p.total - p.success), name: p.name.split(' ')[0] }))} margin={{ left: -18, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="success" name="Configured" stackId="a" fill={C.green} />
                  <Bar dataKey="other" name="Other outcomes" stackId="a" fill={C.brandLight} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="Recent SMS activity" action={<Link to="/queue" className="text-[12.5px] font-medium text-brand-700 hover:underline">View queue →</Link>} />
          {recent.length === 0 ? <EmptyState title="No SMS activity yet" message="Send your first command from Send SMS." /> : (
            <Table>
              <thead><tr><Th>SMS</Th><Th>Device</Th><Th>Command</Th><Th>Status</Th><Th>Result</Th></tr></thead>
              <tbody>
                {recent.map((t) => (
                  <tr key={t.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenTx(t.id)}>
                    <Td><span className="font-mono text-[12px] text-slate-500">{t.id}</span><div className="text-[11px] text-slate-400">{fmtTime(t.createdAt)} · {t.staffName.split(' ')[0]}</div></Td>
                    <Td className="font-medium">{t.deviceName}</Td>
                    <Td>{t.commandName}</Td>
                    <Td><QueueBadge status={t.queueStatus} /></Td>
                    <Td><ConfigBadge result={t.configResult} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Recent GPS replies" action={<Link to="/conversations" className="text-[12.5px] font-medium text-brand-700 hover:underline">Conversations →</Link>} />
          {replies.length === 0 ? <EmptyState title="No replies yet" /> : (
            <ul className="divide-y divide-slate-100">
              {replies.map((m) => (
                <li key={m.id} className="px-5 py-3">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-slate-700">{(m.deviceId && db.devices.get(m.deviceId)?.name) || formatPhone(m.from)}</span>
                    <span className="text-slate-400">{timeAgo(m.at, now)}</span>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[12px] text-slate-500">{m.body}</p>
                  {!m.matched && <Badge tone="amber">Unmatched</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <TxDetail id={openTx} onClose={() => setOpenTx(null)} />
      <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-slate-400"><Send className="h-3 w-3" /> All figures are calculated live from stored records.</p>
    </>
  )
}

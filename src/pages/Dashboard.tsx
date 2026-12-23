import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowRight, ArrowUp, BarChart3, CheckCircle2, CircleAlert, MessageSquareText, Radio, Satellite, Trophy } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useNow, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { dashboardStats } from '../services/reports'
import { can, isAdmin, visibleDevices, visibleTransactions } from '../services/access'
import { isGatewayOnline } from '../services/gateway'
import { cn, dayKey, timeAgo } from '../lib/utils'
import { EmptyState } from '../components/ui'
import { TxDetail } from '../components/TxDetail'
import type { SmsTransaction } from '../types'

const DAY = 86_400_000
const RANGES = [{ id: '7', label: '7D', days: 7 }, { id: '30', label: '30D', days: 30 }, { id: '90', label: '90D', days: 90 }] as const
type RangeId = (typeof RANGES)[number]['id'] | 'custom'

const AVATAR = ['bg-indigo-500', 'bg-violet-500', 'bg-rose-500', 'bg-sky-500', 'bg-emerald-500', 'bg-amber-500']
const initials = (n: string) => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
const avatarBg = (n: string) => AVATAR[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length]
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase()

type Outcome = 'success' | 'failed' | 'pending' | 'cancelled'
function outcome(t: SmsTransaction): Outcome {
  if (t.queueStatus === 'failed' || t.queueStatus === 'timed_out' || t.configResult === 'failure') return 'failed'
  if (t.queueStatus === 'cancelled') return 'cancelled'
  if (t.queueStatus === 'completed') return 'success'
  return 'pending'
}
const PILL: Record<Outcome, { label: string; cls: string }> = {
  success: { label: 'Success', cls: 'bg-emerald-100 text-emerald-700' },
  failed: { label: 'Failed', cls: 'bg-rose-100 text-rose-600' },
  pending: { label: 'Pending', cls: 'bg-amber-100 text-amber-700' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600' },
}

function Tile({ tone, icon, value, label, foot }: { tone: 'blue' | 'green' | 'violet' | 'mint' | 'red'; icon: ReactNode; value: ReactNode; label: string; foot: ReactNode }) {
  const t = {
    blue: ['from-sky-50 to-blue-100/70 border-blue-100', 'text-blue-600'],
    green: ['from-emerald-50 to-emerald-100/70 border-emerald-100', 'text-emerald-500'],
    violet: ['from-violet-50 to-purple-100/70 border-purple-100', 'text-violet-600'],
    mint: ['from-emerald-50 to-teal-100/70 border-teal-100', 'text-emerald-500'],
    red: ['from-rose-50 to-red-100/70 border-red-100', 'text-rose-500'],
  }[tone]
  return (
    <div className={cn('flex items-center gap-3 rounded-2xl border bg-gradient-to-br px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift', t[0])}>
      <span className={cn('shrink-0 [&>svg]:size-10 2xl:[&>svg]:size-11', t[1])}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-[26px] font-extrabold leading-none tabular-nums text-navy-900">{value}</p>
        <p className="mt-1 whitespace-nowrap text-[13px] font-medium text-slate-700">{label}</p>
        <p className="mt-0.5 whitespace-nowrap text-[12px] font-medium text-slate-500">{foot}</p>
      </div>
    </div>
  )
}

function Panel({ title, icon, action, className, children }: { title: string; icon: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn('flex min-h-0 min-w-0 flex-col rounded-2xl border border-line bg-white p-4 shadow-soft', className)}>
      <div className="mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 font-display text-[17px] font-bold text-navy-900"><span className="text-brand-600 [&>svg]:size-5">{icon}</span>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

const ViewLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="flex items-center gap-1 text-[13px] font-semibold text-brand-600 hover:underline">{children} <ArrowRight className="size-3.5" /></Link>
)

export default function Dashboard() {
  const { user } = useApp()
  const now = useNow(1000)
  const sms = useRepo(db.sms); useRepo(db.devices); useRepo(db.users); useRepo(db.settings)
  const gateways = useRepo(db.gateways)
  const [openTx, setOpenTx] = useState<string | null>(null)
  const [range, setRange] = useState<RangeId>('7')
  const [from, setFrom] = useState(() => dayKey(new Date(Date.now() - 13 * DAY).toISOString()))
  const [to, setTo] = useState(() => dayKey(new Date().toISOString()))

  const s = user ? dashboardStats(user, now) : null
  const txs = user ? visibleTransactions(user) : []

  const series = useMemo(() => {
    let start: number, end: number
    if (range === 'custom') {
      start = new Date(`${from}T00:00:00`).getTime(); end = new Date(`${to}T00:00:00`).getTime()
      if (!(start <= end)) return []
      if (end - start > 180 * DAY) start = end - 180 * DAY
    } else {
      end = new Date(dayKey(new Date(now).toISOString()) + 'T00:00:00').getTime()
      start = end - ((RANGES.find((r) => r.id === range)?.days ?? 7) - 1) * DAY
    }
    const rows: { key: string; label: string; sent: number; success: number; failed: number }[] = []
    for (let t = start; t <= end; t += DAY) {
      const d = new Date(t)
      rows.push({ key: dayKey(d.toISOString()), label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }), sent: 0, success: 0, failed: 0 })
    }
    const byKey = new Map(rows.map((r) => [r.key, r]))
    for (const t of txs) {
      const r = byKey.get(dayKey(t.createdAt))
      if (!r) continue
      r.sent++
      const o = outcome(t)
      if (o === 'success') r.success++
      if (o === 'failed') r.failed++
    }
    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, from, to, sms, Math.floor(now / 60_000)])

  if (!user || !s) return null
  const admin = isAdmin(user)
  const gw = gateways[0]
  const gwOnline = gw ? isGatewayOnline(gw) : false

  const outcomes = txs.map(outcome)
  const total = txs.length
  const okCount = outcomes.filter((o) => o === 'success').length
  const failCount = outcomes.filter((o) => o === 'failed').length
  const settled = okCount + failCount
  const pct = (n: number, d: number) => (d ? ((n / d) * 100).toFixed(1) : '0.0')
  const newDevices = visibleDevices(user).filter((d) => now - new Date(d.createdAt).getTime() < 7 * DAY).length
  const onlinePct = s.devices ? Math.round((s.online / s.devices) * 100) : 0

  const recent = [...txs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5)
  const top = s.staffPerf.slice(0, 5)
  const todayKey = dayKey(new Date(now).toISOString())
  const gwToday = db.sms.filter((t) => t.sendStatus === 'submitted' && dayKey(t.updatedAt) === todayKey).length
  const donut = [{ name: 'Online', value: s.online, color: '#22c55e' }, { name: 'Offline', value: s.offline, color: '#ef4444' }]

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Tile tone="blue" icon={<Satellite strokeWidth={1.6} />} value={s.devices} label="Total Devices" foot={<span className="inline-flex items-center gap-1 text-emerald-600"><ArrowUp className="size-3.5" />{newDevices} new</span>} />
        <Tile tone="green" icon={<CheckCircle2 strokeWidth={1.6} className="fill-emerald-500 text-white" />} value={s.online} label="Online Devices" foot={`${onlinePct}% online`} />
        <Tile tone="violet" icon={<MessageSquareText strokeWidth={1.6} className="fill-violet-500 text-white" />} value={total} label="SMS Sent" foot={<span className="inline-flex items-center gap-1 text-emerald-600"><ArrowUp className="size-3.5" />{s.today} today</span>} />
        <Tile tone="mint" icon={<CheckCircle2 strokeWidth={1.6} className="fill-emerald-500 text-white" />} value={okCount} label="Successful" foot={`${pct(okCount, settled)}% success`} />
        <Tile tone="red" icon={<CircleAlert strokeWidth={1.6} className="fill-rose-500 text-white" />} value={failCount} label="Failed" foot={<span className="text-rose-500">{pct(failCount, settled)}% failed</span>} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:min-h-[290px] xl:flex-[1.12] xl:grid-cols-3">
        <Panel title="SMS Activity Overview" icon={<BarChart3 />} className="xl:col-span-2"
          action={
            <div className="flex flex-wrap items-center gap-1.5">
              {RANGES.map((r) => (
                <button key={r.id} onClick={() => setRange(r.id)} className={cn('rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition', range === r.id ? 'bg-brand-600 text-white shadow-md shadow-brand-600/30' : 'bg-slate-50 text-slate-600 hover:bg-slate-100')}>{r.label}</button>
              ))}
              <button onClick={() => setRange('custom')} className={cn('rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition', range === 'custom' ? 'bg-brand-600 text-white shadow-md shadow-brand-600/30' : 'bg-slate-50 text-slate-600 hover:bg-slate-100')}>Custom</button>
            </div>
          }>
          {range === 'custom' && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[12.5px] text-slate-500">
              <input type="date" className="input h-9 w-auto" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
              <span>to</span>
              <input type="date" className="input h-9 w-auto" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
            </div>
          )}
          <div className="relative min-h-[230px] flex-1"><div className="absolute inset-0">
            {series.length === 0 ? <EmptyState title="Pick a valid date range" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ left: -14, right: 12, top: 6 }}>
                  <defs>
                    <linearGradient id="gSent" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2563eb" stopOpacity={0.16} /><stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} /></linearGradient>
                    <linearGradient id="gOk" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.28} /><stop offset="100%" stopColor="#10b981" stopOpacity={0.03} /></linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e8edf5" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} tickLine={false} axisLine={false} minTickGap={18} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }} />
                  <Legend verticalAlign="top" content={() => (
                    <div className="flex justify-center gap-6 pb-2 text-[13px] text-slate-600">
                      {[['Sent', '#2563eb'], ['Successful', '#10b981'], ['Failed', '#ef4444']].map(([n, c]) => <span key={n} className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: c }} />{n}</span>)}
                    </div>
                  )} />
                  <Area type="monotone" dataKey="sent" name="Sent" stroke="#2563eb" strokeWidth={2.5} fill="url(#gSent)" dot={series.length <= 31 ? { r: 4, fill: '#2563eb', stroke: '#fff', strokeWidth: 2 } : false} activeDot={{ r: 6 }} />
                  <Area type="monotone" dataKey="success" name="Successful" stroke="#10b981" strokeWidth={2.5} fill="url(#gOk)" dot={series.length <= 31 ? { r: 4, fill: '#10b981', stroke: '#fff', strokeWidth: 2 } : false} activeDot={{ r: 6 }} />
                  <Area type="monotone" dataKey="failed" name="Failed" stroke="#ef4444" strokeWidth={2.5} fill="none" dot={series.length <= 31 ? { r: 4, fill: '#ef4444', stroke: '#fff', strokeWidth: 2 } : false} activeDot={{ r: 6 }} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div></div>
        </Panel>

        <Panel title="Device Status" icon={<Radio />}>
          {s.devices === 0 ? <EmptyState title="No devices" /> : (
            <div className="flex min-h-0 flex-1 flex-col justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center justify-center gap-x-8 gap-y-3">
                <div className="relative size-[150px] 2xl:size-[170px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={donut} dataKey="value" innerRadius="68%" outerRadius="100%" startAngle={90} endAngle={-270} paddingAngle={s.offline && s.online ? 2 : 0} stroke="none">
                        {donut.map((d) => <Cell key={d.name} fill={d.color} />)}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                    <p className="font-display text-[26px] font-extrabold leading-none text-navy-900">{onlinePct}%</p>
                    <p className="mt-1 text-[13px] font-medium text-slate-600">Online</p>
                  </div>
                </div>
                <ul className="space-y-2.5 text-[14.5px]">
                  {donut.map((d) => (
                    <li key={d.name} className="flex items-center gap-3"><span className="size-3 rounded-full" style={{ background: d.color }} /><span className="w-14 text-slate-700">{d.name}</span><span className="font-semibold text-navy-900">{d.value}</span></li>
                  ))}
                </ul>
              </div>
              <div className={cn('flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-[13px] font-medium', onlinePct >= 80 ? 'bg-emerald-50 text-slate-700' : 'bg-amber-50 text-amber-800')}>
                {onlinePct >= 80 ? <CheckCircle2 className="size-5 shrink-0 fill-emerald-500 text-white" /> : <CircleAlert className="size-5 shrink-0 fill-amber-500 text-white" />}
                {onlinePct >= 80 ? 'Excellent! Most devices are online and active.' : 'Several devices are offline. Check their SIM and power.'}
              </div>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:min-h-[255px] xl:flex-1 xl:grid-cols-[1.2fr_1fr_0.95fr]">
        <Panel className="lg:col-span-2 xl:col-span-1" title="Recent SMS Activity" icon={<MessageSquareText />} action={<ViewLink to="/queue">View All</ViewLink>}>
          {recent.length === 0 ? <EmptyState title="No SMS activity yet" message="Send your first command from Send SMS." /> : (
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full table-fixed text-left text-[12.5px]">
                <colgroup><col className="w-[84px]" /><col /><col /><col className="w-[72px]" /></colgroup>
                <thead><tr className="bg-slate-50 text-[13px] font-semibold text-slate-600">{['Status', 'Device', 'Command', 'Time'].map((h) => <th key={h} className="px-1.5 py-2 font-semibold first:rounded-l-lg first:pl-3 last:rounded-r-lg">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {recent.map((t) => {
                    const p = PILL[outcome(t)]
                    return (
                      <tr key={t.id} className="cursor-pointer transition hover:bg-slate-50" onClick={() => setOpenTx(t.id)}>
                        <td className="py-1.5 pl-3 pr-2"><span className={cn('inline-block rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', p.cls)}>{p.label}</span></td>
                        <td className="truncate px-1.5 py-1.5 text-slate-700" title={t.deviceName}>{t.deviceName}</td>
                        <td className="truncate px-1.5 py-1.5 text-slate-800" title={t.commandName}>{t.commandName}</td>
                        <td className="whitespace-nowrap px-1.5 py-1.5 text-slate-600">{clock(t.updatedAt)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Top Performing Staff" icon={<Trophy className="text-amber-500" />} action={can(user, 'reports.view') ? <ViewLink to="/reports">View Report</ViewLink> : undefined}>
          {top.length === 0 ? <EmptyState title="No activity yet" /> : (
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full text-left text-[13px]">
                <thead><tr className="bg-slate-50 text-[13px] font-semibold text-slate-600"><th className="py-2 pl-3 pr-2 font-semibold first:rounded-l-lg">Staff Member</th><th className="whitespace-nowrap px-2 py-2 font-semibold">SMS Sent</th><th className="whitespace-nowrap px-2 py-2 font-semibold last:rounded-r-lg">Success Rate</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {top.map((p) => (
                    <tr key={p.id}>
                      <td className="max-w-[140px] py-1 pl-3 pr-2"><span className="flex items-center gap-2"><span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white', avatarBg(p.name))}>{initials(p.name)}</span><span className="truncate text-slate-800" title={p.name}>{p.name}</span></span></td>
                      <td className="px-2 py-1 text-slate-700">{p.total}</td>
                      <td className="px-2 py-1">
                        <span className="flex items-center gap-2">
                          <span className="h-2 w-10 2xl:w-16 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${p.rate}%` }} /></span>
                          <span className="w-10 text-emerald-600">{p.rate}%</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Gateway Status" icon={<Radio />} action={<span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1 text-[13px] font-semibold', gwOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600')}><span className="size-2 rounded-full bg-current" />{gwOnline ? 'Online' : 'Offline'}</span>}>
          <div className="flex min-h-0 flex-1 gap-4">
            <div className="grid w-[108px] shrink-0 place-items-center self-stretch p-2 2xl:w-[132px] rounded-2xl bg-slate-50 py-3 max-sm:hidden"><PhoneArt /></div>
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="font-display text-[15px] font-bold leading-tight text-navy-900 2xl:text-[16px]">{gw?.deviceName ?? gw?.name ?? 'Android Gateway'}</p>
              <ul className="mt-2.5 space-y-2 text-[13px] text-slate-700">
                <Check ok={!!gw?.enabled && gwOnline}>{gwOnline ? 'SIM Connected' : 'SIM not reachable'}</Check>
                <Check ok={gw?.network === 'connected'}>Network: {gw?.operator ?? '—'}</Check>
                <Check ok={gwOnline}>Last Activity: {timeAgo(gw?.lastHeartbeat, now)}</Check>
                <Check ok>SMS Sent Today: {gwToday}</Check>
              </ul>
              {admin && <Link to="/gateway" className="mt-auto flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-[14px] font-semibold text-white shadow-md shadow-brand-600/30 transition hover:bg-brand-700 max-sm:mt-4">View Details <ArrowRight className="size-4" /></Link>}
            </div>
          </div>
        </Panel>
      </div>
      <TxDetail id={openTx} onClose={() => setOpenTx(null)} />
    </div>
  )
}

function Check({ ok, children }: { ok: boolean; children: ReactNode }) {
  return <li className="flex items-center gap-2.5 whitespace-nowrap"><CheckCircle2 className={cn('size-[18px] shrink-0', ok ? 'fill-emerald-500 text-white' : 'fill-slate-300 text-white')} />{children}</li>
}

function PhoneArt() {
  return (
    <svg width="104" height="206" viewBox="0 0 104 206" aria-hidden="true" className="h-full max-h-[240px] min-h-[150px] w-auto drop-shadow-[0_10px_14px_rgba(30,42,82,.25)]">
      <defs>
        <linearGradient id="phScreen" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#4f7cff" /><stop offset=".45" stopColor="#7a6cf5" /><stop offset=".75" stopColor="#c27be6" /><stop offset="1" stopColor="#ffa57a" />
        </linearGradient>
        <radialGradient id="phGlow" cx=".3" cy=".8" r=".7"><stop offset="0" stopColor="#ff9d7a" stopOpacity=".95" /><stop offset="1" stopColor="#ff9d7a" stopOpacity="0" /></radialGradient>
        <radialGradient id="phBlue" cx=".75" cy=".2" r=".6"><stop offset="0" stopColor="#7fd0ff" stopOpacity=".7" /><stop offset="1" stopColor="#7fd0ff" stopOpacity="0" /></radialGradient>
        <linearGradient id="phFrame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3a4a8a" /><stop offset="1" stopColor="#141c3d" /></linearGradient>
        <clipPath id="phClip"><rect x="7" y="7" width="90" height="192" rx="17" /></clipPath>
      </defs>
      <rect x="2" y="2" width="100" height="202" rx="24" fill="url(#phFrame)" />
      <rect x="4" y="4" width="96" height="198" rx="22" fill="none" stroke="#8ea0e6" strokeOpacity=".45" />
      <g clipPath="url(#phClip)">
        <rect x="7" y="7" width="90" height="192" fill="url(#phScreen)" />
        <rect x="7" y="7" width="90" height="192" fill="url(#phGlow)" />
        <rect x="7" y="7" width="90" height="192" fill="url(#phBlue)" />
        <path d="M-10 150 C 25 105, 60 190, 120 120 L120 210 L-10 210 Z" fill="#fff" fillOpacity=".16" />
        <path d="M7 7 L60 7 L7 120 Z" fill="#fff" fillOpacity=".08" />
      </g>
      <rect x="36" y="12" width="32" height="8" rx="4" fill="#0f1534" />
      <circle cx="61" cy="16" r="2" fill="#2c3a78" />
      <rect x="14" y="14" width="14" height="3" rx="1.5" fill="#fff" fillOpacity=".8" />
      <rect x="76" y="14" width="10" height="3" rx="1.5" fill="#fff" fillOpacity=".8" />
      <rect x="38" y="190" width="28" height="3" rx="1.5" fill="#fff" fillOpacity=".75" />
    </svg>
  )
}

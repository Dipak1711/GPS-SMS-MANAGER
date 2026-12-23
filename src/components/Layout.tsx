import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, BarChart3, Boxes, Cpu, LayoutDashboard, ListOrdered, LogOut, MapPin, Menu, MessageSquare, Radio, Send, Settings, 
  Bell, ChevronDown, ListFilter, Search, Tags, Terminal, Users, X,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { can, isAdmin } from '../services/access'
import { isGatewayOnline } from '../services/gateway'
import { cn } from '../lib/utils'
import { visibleTransactions } from '../services/access'
import { Modal } from './ui'

interface NavItem { to: string; label: string; icon: typeof Send; show: boolean; badge?: number }

const GRADS = ['from-sky-500 to-indigo-700', 'from-emerald-500 to-teal-700', 'from-amber-500 to-orange-700', 'from-fuchsia-500 to-rose-700', 'from-cyan-500 to-blue-700']
function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const g = GRADS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % GRADS.length]
  return <span className={cn('grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white', g)} style={{ width: size, height: size, fontSize: size * 0.38 }}>{name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
}

function QuickNav({ open, onClose, items }: { open: boolean; onClose: () => void; items: { to: string; label: string; group: string }[] }) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  useEffect(() => { if (open) { setQ(''); setSel(0) } }, [open])
  const res = items.filter((i) => `${i.label} ${i.group}`.toLowerCase().includes(q.toLowerCase())).slice(0, 9)
  const go = (to: string) => { nav(to); onClose() }
  return (
    <Modal open={open} onClose={onClose} title="Quick navigation" size="sm">
      <input autoFocus className="input mb-3 h-10" placeholder="Jump to any page… (e.g. queue, devices, reports)" value={q}
        onChange={(e) => { setQ(e.target.value); setSel(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(res.length - 1, x + 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(0, x - 1)) }
          if (e.key === 'Enter' && res[sel]) go(res[sel].to)
        }} />
      <div className="space-y-1">
        {res.map((r, i) => (
          <button key={r.to} onMouseEnter={() => setSel(i)} onClick={() => go(r.to)}
            className={cn('flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm', i === sel ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50')}>
            <span className="font-semibold">{r.label}</span><span className="text-xs text-muted">{r.group}</span>
          </button>
        ))}
        {!res.length && <p className="py-6 text-center text-sm text-muted">No matching page.</p>}
      </div>
    </Modal>
  )
}

/** Bottom emblem: pin = the GPS device, waves = the SMS link, tick = the confirmed reply. */
function SidebarEmblem({ online }: { online: boolean }) {
  return (
    <div className="relative shrink-0 p-3 pt-1">
      <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-3 backdrop-blur" title="GPS pin = your device · signal waves = the SMS link · tick = reply confirmed">
        <div className="flex items-center gap-3">
          <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true" className="shrink-0">
            <defs>
              <linearGradient id="emb-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4f7cff" /><stop offset="1" stopColor="#8b5cf6" /></linearGradient>
            </defs>
            <rect width="52" height="52" rx="15" fill="url(#emb-bg)" />
            <g fill="none" stroke="#fff" strokeLinecap="round" strokeWidth="2">
              <path className="emb-arc" style={{ animationDelay: '0s' }} d="M12 20a15 15 0 0 1 21-8" />
              <path className="emb-arc" style={{ animationDelay: '.35s' }} d="M16 22a10 10 0 0 1 14-5.5" />
            </g>
            <path d="M26 13.5c-4.1 0-7.3 3.1-7.3 7 0 5 7.3 12.5 7.3 12.5s7.3-7.5 7.3-12.5c0-3.9-3.2-7-7.3-7Z" fill="#fff" />
            <circle cx="26" cy="20.5" r="2.6" fill="#6d5df6" />
            <g transform="translate(29 29)">
              <path d="M2 1h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3.5V13H2a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2Z" fill="#10b981" stroke="#fff" strokeWidth="1.500" strokeLinejoin="round" />
              <path d="m5 7 2.500 2.500L13 4.500" fill="none" stroke="#fff" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </svg>
          <p className="text-[12px] font-semibold leading-snug text-white">Every device.<br />Every command.<br /><span className="text-gold-400">Confirmed.</span></p>
        </div>
        <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2 text-[11px]">
          <span className={cn('flex items-center gap-1.5 font-medium', online ? 'text-emerald-300' : 'text-rose-300')}><span className={cn('size-1.5 rounded-full bg-current', online && 'pulse-dot')} />{online ? 'Gateway online' : 'Gateway offline'}</span>
          <span className="text-indigo-200/50">v1.0</span>
        </div>
      </div>
    </div>
  )
}

export function Layout() {
  const { user, logout } = useApp()
  const nav = useNavigate()
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  const [cmd, setCmd] = useState(false)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmd((c) => !c) } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
  const gateways = useRepo(db.gateways)
  useRepo(db.sms)
  useRepo(db.settings)
  const messages = useRepo(db.messages)
  const gw = gateways[0]
  if (!user) return null
  const admin = isAdmin(user)
  const online = gw ? isGatewayOnline(gw) : false
  const mine = visibleTransactions(user)
  const queueCount = mine.filter((t) => ['pending', 'processing', 'waiting_reply', 'sent'].includes(t.queueStatus)).length
  const approvals = can(user, 'queue.manage_all') ? db.sms.filter((t) => t.queueStatus === 'awaiting_approval').length : 0

  const unmatched = admin ? messages.filter((m) => m.direction === 'in' && !m.matched).length : 0
  const alerts = approvals + unmatched
  const home = loc.pathname === '/'

  const groups: { title: string; items: NavItem[] }[] = [
    {
      title: 'Operations',
      items: [
        { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true },
        { to: '/sms/send', label: 'Send SMS', icon: Send, show: can(user, 'sms.send') },
        { to: '/queue', label: 'SMS Queue', icon: ListOrdered, show: true, badge: queueCount + approvals },
        { to: '/conversations', label: 'Conversations', icon: MessageSquare, show: true },
        { to: '/devices', label: 'GPS Devices', icon: Cpu, show: true },
      ],
    },
    {
      title: 'Configuration',
      items: [
        { to: '/brands', label: 'GPS Brands', icon: Tags, show: admin },
        { to: '/models', label: 'GPS Models', icon: Boxes, show: admin },
        { to: '/commands', label: 'Command Templates', icon: Terminal, show: admin },
        { to: '/gateway', label: 'Android Gateway', icon: Radio, show: admin },
      ],
    },
    {
      title: 'Insights & Admin',
      items: [
        { to: '/reports', label: 'Reports', icon: BarChart3, show: can(user, 'reports.view') },
        { to: '/users', label: 'Staff & Users', icon: Users, show: admin },
        { to: '/activity', label: 'Activity Logs', icon: Activity, show: admin },
        { to: '/dropdowns', label: 'Drop-down Lists', icon: ListFilter, show: admin },
        { to: '/settings', label: 'Settings', icon: Settings, show: admin },
      ],
    },
  ]

  const quickItems = groups.flatMap((g) => g.items.filter((i) => i.show).map((i) => ({ to: i.to, label: i.label, group: g.title })))
  const sidebar = (
    <div className="relative flex h-full flex-col overflow-hidden bg-[linear-gradient(180deg,#100f33_0%,#171350_52%,#0d0b2c_100%)] text-slate-300">
      <div className="pointer-events-none absolute -left-24 -top-24 size-64 rounded-full bg-violet-500/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -right-24 size-64 rounded-full bg-brand-500/20 blur-3xl" />
      <div className="relative flex h-[68px] shrink-0 items-center gap-3 border-b border-white/10 px-5">
        <div className="relative grid size-10 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-violet-500 shadow-lg shadow-violet-500/40">
          <MapPin className="h-[18px] w-[18px] text-white" />
          <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-gold-400 ring-2 ring-[#171350]" />
        </div>
        <div className="leading-tight">
          <p className="font-display text-[15px] font-extrabold tracking-tight text-white">GPS SMS <span className="text-gold-400">MANAGER</span></p>
          <p className="text-[10px] uppercase tracking-[0.14em] text-indigo-200/60">Gateway Console</p>
        </div>
      </div>
      <nav className="nav-scroll relative flex-1 overflow-y-auto px-3 py-2">
        {groups.map((g) => {
          const items = g.items.filter((i) => i.show)
          if (!items.length) return null
          return (
            <div key={g.title} className="mb-1.5">
              <p className="px-3 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-200/45">{g.title}</p>
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.to === '/'} onClick={() => setOpen(false)}
                  className={({ isActive }) => cn('group relative mb-0.5 flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-[13px] outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-violet-300/70',
                    isActive ? 'bg-gradient-to-r from-brand-500 to-violet-500 font-semibold text-white shadow-[0_10px_24px_-10px_rgba(124,92,255,.95)]' : 'font-medium text-indigo-100/75 hover:bg-white/[0.07] hover:text-white')}>
                  {({ isActive }) => (<>
                    {isActive && <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-gold-400" />}
                    <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg transition', isActive ? 'bg-white/20' : 'bg-white/[0.07] group-hover:bg-white/[0.12]')}><i.icon className="h-4 w-4" /></span>
                    <span className="flex-1 truncate">{i.label}</span>
                    {!!i.badge && <span className={cn('grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10.5px] font-bold', isActive ? 'bg-white/25 text-white' : 'bg-gold-500 text-[#171350]')}>{i.badge}</span>}
                  </>)}
                </NavLink>
              ))}
            </div>
          )
        })}
      </nav>
      <SidebarEmblem online={online} />
    </div>
  )

  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/55 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 shadow-2xl">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-[68px] shrink-0 items-center gap-3 border-b border-line bg-white/90 px-4 backdrop-blur lg:px-6">
          <button className="grid size-10 place-items-center rounded-xl text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(!open)} aria-label="Toggle navigation">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          {home ? (
            <div className="min-w-0 leading-tight">
              <h1 className="flex items-center gap-2 truncate font-display text-[18px] font-extrabold text-navy-900 sm:text-[22px]"><span className="wave">👋</span> Welcome back, {user.name.split(' ')[0]}!</h1>
              <p className="hidden truncate text-[13px] text-slate-500 sm:block">Here’s what’s happening with your GPS SMS Manager today.</p>
            </div>
          ) : (
            <button onClick={() => setCmd(true)} className="flex h-10 w-full max-w-md items-center gap-2.5 rounded-xl bg-slate-100/80 px-3.5 text-left text-[13px] text-slate-400 transition hover:bg-slate-100">
              <Search className="h-4 w-4" /> <span className="flex-1 truncate">Search pages…</span>
              <kbd className="hidden rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500 sm:block">⌘K</kbd>
            </button>
          )}
          <div className="flex-1" />
          {home && <button onClick={() => setCmd(true)} className="grid size-10 place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100" aria-label="Search pages" title="Search pages (⌘K)"><Search className="h-[18px] w-[18px]" /></button>}
          <button onClick={() => admin && nav('/gateway')} title="Gateway status"
            className={cn('hidden h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition sm:flex', online ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700', admin ? 'cursor-pointer hover:shadow-soft' : 'cursor-default')}>
            <span className={cn('size-2.5 rounded-full bg-current', online && 'pulse-dot')} />
            Gateway {online ? 'Online' : 'Offline'}
          </button>
          <button onClick={() => nav(approvals ? '/queue' : unmatched ? '/conversations' : '/queue')} className="relative grid size-11 place-items-center rounded-full border border-line bg-white text-slate-600 shadow-soft transition hover:border-brand-300" aria-label={`Notifications (${alerts})`} title={alerts ? `${approvals} awaiting approval · ${unmatched} unmatched replies` : 'No new alerts'}>
            <Bell className="h-5 w-5" />
            {alerts > 0 && <span className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-rose-500 text-[10.5px] font-bold text-white ring-2 ring-white">{alerts}</span>}
          </button>
          <button onClick={() => nav('/profile')} className="flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-2 text-left transition hover:bg-slate-50">
            <Avatar name={user.name} size={42} />
            <span className="hidden leading-tight sm:block"><span className="block text-[14px] font-bold text-navy-900">{user.name}</span><span className="block text-[12px] text-slate-500">{admin ? 'Administrator' : user.designation || 'Staff'}</span></span>
            <ChevronDown className="hidden size-4 text-slate-500 sm:block" />
          </button>
          <button onClick={() => { logout(); nav('/login') }} className="grid size-10 place-items-center rounded-xl border border-line bg-white text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600" aria-label="Log out" title="Log out">
            <LogOut className="h-[17px] w-[17px]" />
          </button>
        </header>
        <main key={loc.pathname} className={cn('fade-in flex-1 overflow-y-auto p-4', home ? 'lg:p-5' : 'lg:p-7')}>
          <div className={cn('mx-auto max-w-[1400px]', home && 'h-full')}><Outlet /></div>
        </main>
      </div>
      <QuickNav open={cmd} onClose={() => setCmd(false)} items={quickItems} />
    </div>
  )
}

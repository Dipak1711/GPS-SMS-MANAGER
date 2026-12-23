import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, BarChart3, Boxes, Cpu, LayoutDashboard, ListOrdered, LogOut, MapPin, Menu, MessageSquare, Radio, Send, Settings, 
  Bell, ChevronDown, Headset, Search, Tags, Terminal, Users, X,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { can, isAdmin } from '../services/access'
import { isGatewayOnline } from '../services/gateway'
import { cn } from '../lib/utils'
import { visibleTransactions } from '../services/access'
import { getSettings } from '../services/settings'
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
  const supportMail = getSettings().company.email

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
        { to: '/settings', label: 'Settings', icon: Settings, show: admin },
      ],
    },
  ]

  const quickItems = groups.flatMap((g) => g.items.filter((i) => i.show).map((i) => ({ to: i.to, label: i.label, group: g.title })))
  const sidebar = (
    <div className="flex h-full flex-col bg-gradient-to-b from-navy-950 via-navy-900 to-navy-950 text-slate-300">
      <div className="flex h-[68px] items-center gap-3 border-b border-white/10 px-5">
        <div className="relative grid size-10 place-items-center rounded-xl bg-brand-500 shadow-lg shadow-brand-500/40">
          <MapPin className="h-[18px] w-[18px] text-white" />
          <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-gold-400 ring-2 ring-navy-900" />
        </div>
        <div className="leading-tight">
          <p className="font-display text-[15px] font-extrabold tracking-tight text-white">GPS SMS <span className="text-gold-400">MANAGER</span></p>
          <p className="text-[10px] uppercase tracking-[0.14em] text-slate-400">Gateway Console</p>
        </div>
      </div>
      <nav className="nav-scroll flex-1 overflow-y-auto px-3 py-3">
        {groups.map((g) => {
          const items = g.items.filter((i) => i.show)
          if (!items.length) return null
          return (
            <div key={g.title} className="mb-2 border-b border-white/[0.07] pb-2 last:mb-0 last:border-0 last:pb-0">
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.to === '/'} onClick={() => setOpen(false)}
                  className={({ isActive }) => cn('group mb-0.5 flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-[13px] transition-all duration-200',
                    isActive ? 'bg-gradient-to-r from-brand-600 to-brand-500 font-semibold text-white shadow-[0_10px_22px_-10px_rgba(58,103,242,.9)]' : 'font-medium text-slate-300 hover:translate-x-0.5 hover:bg-white/[0.06] hover:text-white')}>
                  {({ isActive }) => (<>
                    <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg transition', isActive ? 'bg-white/20' : 'bg-white/[0.07] group-hover:bg-white/10')}><i.icon className="h-4 w-4" /></span>
                    <span className="flex-1 truncate">{i.label}</span>
                    {!!i.badge && <span className={cn('grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10.5px] font-bold', isActive ? 'bg-white/25 text-white' : 'bg-gold-500 text-navy-950')}>{i.badge}</span>}
                  </>)}
                </NavLink>
              ))}
            </div>
          )
        })}
      </nav>
      <div className="border-t border-white/10 p-3">
        <a href={`mailto:${supportMail}?subject=GPS%20SMS%20Manager%20support`} className="mb-2 flex items-center gap-3 rounded-xl bg-gradient-to-r from-brand-700 to-brand-600 px-3.5 py-2.5 text-white shadow-lg shadow-brand-900/30 transition hover:brightness-110">
          <Headset className="size-7 shrink-0" />
          <span className="leading-tight"><span className="block text-[14px] font-bold">Need Help?</span><span className="block text-[12px] text-white/80">Contact Support</span></span>
        </a>
        <button onClick={() => { nav('/profile'); setOpen(false) }} className="flex w-full items-center gap-3 rounded-xl bg-white/[0.05] px-3 py-2 text-left transition hover:bg-white/10">
          <Avatar name={user.name} size={36} />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[13px] font-semibold text-white">{user.name}</span>
            <span className="block truncate text-[11px] text-slate-400">{admin ? 'Super Admin' : user.designation || 'Staff'}</span>
          </span>
        </button>
      </div>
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

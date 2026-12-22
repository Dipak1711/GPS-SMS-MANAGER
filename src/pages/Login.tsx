import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, Building2, Eye, EyeOff, ListChecks, MapPin, MessageSquare, ShieldCheck } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { DEMO_ADMIN, DEMO_STAFF_PASSWORD } from '../services/storage/seed'
import { errorMessage } from '../services/errors'
import { Button, Field, Input } from '../components/ui'

export default function Login() {
  const { user, login } = useApp()
  const nav = useNavigate()
  const staff = useRepo(db.users).filter((u) => u.role === 'staff' && !u.deletedAt)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to="/" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(username, password)
      nav('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const fill = (u: string, p: string) => { setUsername(u); setPassword(p); setError('') }

  const initials = (n: string) => n.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const tones = ['from-lime-500 to-emerald-700', 'from-sky-500 to-indigo-700', 'from-emerald-500 to-green-700', 'from-amber-500 to-yellow-700', 'from-cyan-500 to-blue-700', 'from-fuchsia-500 to-rose-700']
  const admin = db.users.get('usr_admin')
  const cards = [
    { key: 'admin', title: 'Super Admin', name: admin?.name ?? 'Administrator', u: DEMO_ADMIN.username, p: DEMO_ADMIN.password, ok: true },
    ...staff.map((s) => ({ key: s.id, title: 'Staff', name: s.name, u: s.username, p: DEMO_STAFF_PASSWORD, ok: s.active })),
  ]
  const features = [
    { icon: Building2, t: 'One central SIM', d: 'Single gateway for the whole team' },
    { icon: ListChecks, t: 'Smart queue', d: 'One command at a time, tracked' },
    { icon: MessageSquare, t: 'Live replies', d: 'Device responses in one inbox' },
    { icon: ShieldCheck, t: 'Full audit trail', d: 'Every action per staff & device' },
  ]

  return (
    <div className="flex min-h-full bg-white">
      <div className="relative hidden w-[52%] flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-slate-900 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute inset-0 opacity-[0.12]" style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
        <div className="relative flex items-center gap-3">
          <div className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-brand-500 shadow-lg shadow-brand-500/40">
            <MapPin className="h-5 w-5" />
            <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-amber-300 ring-2 ring-brand-900" />
          </div>
          <div>
            <p className="text-[22px] font-bold leading-none tracking-tight">GPS SMS <span className="text-amber-300">MANAGER</span></p>
            <p className="mt-1 text-[10.5px] uppercase tracking-[0.14em] text-slate-300">Device configuration gateway</p>
          </div>
        </div>
        <div className="relative">
          <h1 className="max-w-xl text-[46px] font-bold leading-[1.08] tracking-tight">
            One gateway for <span className="text-amber-300">every device, every command</span> &amp; every reply.
          </h1>
          <p className="mt-5 max-w-lg text-[16px] leading-relaxed text-slate-300">
            Configure GPS trackers from the browser, queue them through a single gateway SIM, and see each response in one simple workspace.
          </p>
          <div className="mt-9 grid max-w-xl grid-cols-2 gap-3">
            {features.map(({ icon: Icon, t, d }) => (
              <div key={t} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-4">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                <div><p className="text-[14px] font-semibold">{t}</p><p className="text-[12.5px] text-slate-300">{d}</p></div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-[12px] text-slate-400">© 2026 GPS SMS Manager · Device configuration gateway</p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-slate-50/60 p-6">
        <div className="w-full max-w-[460px]">
          <h2 className="text-[34px] font-bold tracking-tight text-slate-900">Welcome back</h2>
          <p className="mt-1.5 text-[14.5px] text-slate-500">Sign in to continue to your workspace.</p>

          <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
            <Field label="Username" required>
              <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus placeholder="e.g. admin" className="h-11 rounded-xl bg-brand-50/60" />
            </Field>
            <Field label="Password" required>
              <div className="relative">
                <Input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="h-11 rounded-xl bg-brand-50/60 pr-10" />
                <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>
            {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">{error}</p>}
            <Button type="submit" loading={busy} className="h-11 w-full rounded-xl text-[15px] shadow-lg shadow-brand-600/25"><ArrowRight className="h-4 w-4" /> Sign in</Button>
          </form>

          <div className="my-6 flex items-center gap-3 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            <span className="h-px flex-1 bg-slate-200" /> Quick access by role <span className="h-px flex-1 bg-slate-200" />
          </div>

          <div className="grid max-h-[300px] grid-cols-2 gap-2.5 overflow-y-auto pr-1">
            {cards.map((c, i) => (
              <button key={c.key} type="button" disabled={!c.ok} onClick={() => fill(c.u, c.p)} title={c.ok ? `Fill ${c.u}` : `${c.name} (deactivated)`}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-brand-300 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-[13px] font-bold text-white ${tones[i % tones.length]}`}>{initials(c.name)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-semibold text-slate-900">{c.title}</span>
                  <span className="block truncate text-[12px] text-slate-500">{c.name}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

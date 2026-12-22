import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { ChevronLeft, ChevronRight, Inbox, Loader2, Search, X } from 'lucide-react'
import { cn } from '../lib/utils'

// ------------------------------------------------------------------ Button
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success'
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-brand-200 shadow-[0_6px_16px_-6px_rgba(40,80,221,.7)] hover:shadow-[0_10px_22px_-8px_rgba(40,80,221,.8)]',
  secondary: 'bg-white text-slate-700 border border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/40 focus-visible:ring-brand-100',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-200 shadow-[0_6px_16px_-8px_rgba(225,29,72,.7)]',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-emerald-200 shadow-[0_6px_16px_-8px_rgba(5,150,105,.7)]',
  ghost: 'text-slate-600 hover:bg-slate-100 focus-visible:ring-slate-200',
}
export function Button({
  variant = 'primary', size = 'md', loading, className, children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-all duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' ? 'h-8 gap-1.5 rounded-[10px] px-3 text-[13px]' : 'h-10 gap-2 rounded-xl px-4 text-sm',
        variants[variant], className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  )
}

const iconTones = {
  blue: 'bg-brand-50 text-brand-600 hover:bg-brand-100',
  green: 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100',
  red: 'bg-rose-50 text-rose-600 hover:bg-rose-100',
  amber: 'bg-amber-50 text-amber-600 hover:bg-amber-100',
  violet: 'bg-violet-50 text-violet-600 hover:bg-violet-100',
  slate: 'bg-slate-100 text-slate-500 hover:bg-slate-200',
}
function toneForLabel(label: string): keyof typeof iconTones {
  const l = label.toLowerCase()
  if (/delete|cancel|reject|remove|archive|block|deactivate/.test(l)) return 'red'
  if (/approve|retry|activate|confirm|reconnect/.test(l)) return 'green'
  if (/edit|reset|rename/.test(l)) return 'amber'
  if (/duplicate|copy/.test(l)) return 'violet'
  if (/view|details|activity|open|history|send/.test(l)) return 'blue'
  return 'slate'
}
export function IconButton({ label, className, children, tone, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: keyof typeof iconTones }) {
  const cls = (className ?? '').replace(/\btext-(?:brand|rose|emerald|amber|slate|red|green)-\d+\b/g, '').trim()
  return (
    <button type="button" title={label} aria-label={label} {...rest}
      className={cn('mx-0.5 inline-flex size-8 items-center justify-center rounded-lg transition-all duration-150 hover:scale-105 active:scale-95 disabled:pointer-events-none disabled:opacity-30', iconTones[tone ?? toneForLabel(label)], cls)}>
      {children}
    </button>
  )
}

// ------------------------------------------------------------------ Cards
export function Card({ className, children, hover }: { className?: string; children: ReactNode; hover?: boolean }) {
  return <div className={cn('card', hover && 'card-hover', className)}>{children}</div>
}
export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-5 pb-3 pt-5">
      <div className="min-w-0">
        <h3 className="truncate font-display text-[15px] font-bold text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-extrabold leading-tight text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function StatCard({ label, value, hint, icon, tone = 'brand' }: { label: string; value: ReactNode; hint?: ReactNode; icon: ReactNode; tone?: 'brand' | 'green' | 'red' | 'amber' | 'slate' | 'violet' }) {
  const tones = {
    brand: 'bg-brand-50 text-brand-600', green: 'bg-emerald-50 text-emerald-600', red: 'bg-rose-50 text-rose-600',
    amber: 'bg-gold-100 text-gold-600', slate: 'bg-slate-100 text-slate-600', violet: 'bg-violet-50 text-violet-600',
  }
  return (
    <div className="card card-hover group relative overflow-hidden p-4 sm:p-5">
      <div className="absolute -right-8 -top-8 size-28 rounded-full bg-gradient-to-br from-brand-100/60 to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">{label}</p>
          <p className="mt-1.5 font-display text-[26px] font-extrabold leading-tight tabular-nums text-ink">{value}</p>
          {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
        </div>
        <span className={cn('grid size-11 shrink-0 place-items-center rounded-2xl transition-transform duration-300 group-hover:rotate-3 group-hover:scale-110 [&>svg]:h-5 [&>svg]:w-5', tones[tone])}>{icon}</span>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Badges
const badgeTones = {
  slate: 'bg-slate-100 text-slate-600 ring-slate-400/25',
  blue: 'bg-brand-100/70 text-brand-700 ring-brand-500/25',
  green: 'bg-emerald-100/80 text-emerald-700 ring-emerald-600/25',
  red: 'bg-rose-100/80 text-rose-700 ring-rose-600/25',
  amber: 'bg-amber-100/80 text-amber-800 ring-amber-600/30',
  violet: 'bg-violet-100/80 text-violet-700 ring-violet-600/25',
  orange: 'bg-orange-100/80 text-orange-700 ring-orange-600/30',
  sky: 'bg-sky-100/80 text-sky-700 ring-sky-600/25',
  teal: 'bg-teal-100/80 text-teal-700 ring-teal-600/25',
}
export type Tone = keyof typeof badgeTones
export function Badge({ tone = 'slate', children, dot = true, pulse }: { tone?: Tone; children: ReactNode; dot?: boolean; pulse?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11.5px] font-semibold ring-1 ring-inset', badgeTones[tone])}>
      {dot && <span className={cn('size-1.5 rounded-full bg-current opacity-80', pulse && 'pulse-dot')} />}
      {children}
    </span>
  )
}

// Simulation labels are intentionally not shown in the UI.
export function SimTag(_props: { className?: string }) {
  return null
}

// ------------------------------------------------------------------ Form
export function Field({ label, error, hint, required, children, className }: { label: string; error?: string; hint?: ReactNode; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">
        {label}{required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
      {error ? <span className="mt-1 block text-[12px] text-rose-600">{error}</span> : hint ? <span className="mt-1 block text-[11.5px] text-slate-500">{hint}</span> : null}
    </label>
  )
}
const ok = ''
const bad = 'err'
export function Input({ invalid, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input {...rest} className={cn('input h-10', invalid ? bad : ok, className)} />
}
export function Select({ invalid, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return <select {...rest} className={cn('input h-10', invalid ? bad : ok, className)}>{children}</select>
}
/** Dropdown over a fixed list. A value that is not in the list (older data) is kept as an extra option. */
export function ChoiceSelect<V extends string | number>({ value, onChange, options, placeholder, invalid, className, ...rest }: {
  value: V | ''; onChange: (v: V) => void; options: readonly (V | readonly [V, string])[]; placeholder?: string; invalid?: boolean; className?: string
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'>) {
  const opts = options.map((o) => (Array.isArray(o) ? ([o[0], o[1]] as [V, string]) : ([o, String(o)] as [V, string])))
  if (value !== '' && !opts.some(([v]) => v === value)) opts.unshift([value as V, String(value)])
  return (
    <select {...rest} value={String(value)} className={cn('input h-10', invalid && 'err', className)}
      onChange={(e) => { const raw = e.target.value; const m = opts.find(([v]) => String(v) === raw); onChange((m ? m[0] : raw) as V) }}>
      {placeholder && <option value="">{placeholder}</option>}
      {opts.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
    </select>
  )
}

/** Text box with suggestions: pick an existing value or type a new one. */
export function Combo({ value, onChange, suggestions, invalid, className, id, ...rest }: {
  value: string; onChange: (v: string) => void; suggestions: readonly string[]; invalid?: boolean
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'>) {
  const lid = `combo-${id ?? Math.abs([...suggestions.join('|').slice(0, 40)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7))}`
  return (
    <>
      <input {...rest} list={lid} value={value} onChange={(e) => onChange(e.target.value)} className={cn('input h-10', invalid && 'err', className)} />
      <datalist id={lid}>{suggestions.map((x) => <option key={x} value={x} />)}</datalist>
    </>
  )
}

export function Textarea({ invalid, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea {...rest} className={cn('input', invalid ? bad : ok, className)} />
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className={cn('input h-10 !border-transparent !bg-slate-100/80 pl-9 focus:!border-brand-500 focus:!bg-white', value && 'pr-8')} />
      {value && (
        <button className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" onClick={() => onChange('')} aria-label="Clear search">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50', checked ? 'bg-brand-600 shadow-[0_0_0_3px_rgba(58,103,242,.15)]' : 'bg-slate-300')}>
      <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-0.5')} />
    </button>
  )
}

// ------------------------------------------------------------------ Modal
export function Modal({ open, title, onClose, children, footer, size = 'md' }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size]
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-navy-950/55 backdrop-blur-[3px] sm:items-start sm:p-6 sm:pt-[7vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cn('pop-in w-full rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl', w)}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 pb-4 pt-5">
          <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X className="h-[18px] w-[18px]" /></button>
        </div>
        <div className="max-h-[68vh] overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-3xl border-t border-line bg-slate-50/70 px-6 py-4">{footer}</div>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Table & states
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('overflow-x-auto', className)}><table className="tbl">{children}</table></div>
}
export function Th({ children, className, align }: { children?: ReactNode; className?: string; align?: 'left' | 'right' }) {
  return <th className={cn(align === 'right' && 'r', className)}>{children}</th>
}
export function Td({ children, className, align }: { children?: ReactNode; className?: string; align?: 'left' | 'right' }) {
  return <td className={cn(align === 'right' && 'r', className)}>{children}</td>
}

export function EmptyState({ title, message, action, icon }: { title: string; message?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 grid size-16 place-items-center rounded-3xl bg-gradient-to-br from-brand-50 to-slate-100 text-brand-500 [&>svg]:h-7 [&>svg]:w-7">{icon ?? <Inbox />}</div>
      <p className="font-display font-bold text-ink">{title}</p>
      {message && <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Pagination({ page, pages, total, onPage, pageSize }: { page: number; pages: number; total: number; onPage: (p: number) => void; pageSize: number }) {
  if (total === 0) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <div className="no-print flex items-center justify-between border-t border-line px-4 py-3 text-sm text-muted">
      <span>Showing {from}–{to} of {total}</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} className="grid size-8 place-items-center rounded-lg hover:bg-slate-100 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
        <span className="px-2 font-medium tabular-nums text-ink">{page} / {pages}</span>
        <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)} className="grid size-8 place-items-center rounded-lg hover:bg-slate-100 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: ReactNode }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-slate-100/80 p-1" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={cn('h-8 whitespace-nowrap rounded-lg px-3.5 text-[13px] font-semibold transition-all', value === t.key ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex h-full min-h-[240px] items-center justify-center gap-2 text-slate-500">
      <Loader2 className="h-5 w-5 animate-spin" /> <span className="text-[13px]">{label}</span>
    </div>
  )
}

export function KeyValue({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</dt>
          <dd className="mt-0.5 break-words text-[13px] text-slate-800">{v || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

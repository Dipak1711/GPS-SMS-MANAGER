import type { ReactNode } from 'react'
import { AlertCircle, ArrowLeft, Save } from 'lucide-react'
import { Button } from './ui'
import { cn } from '../lib/utils'

/** A numbered section card inside a form page. */
export function FormSection({ n, title, desc, error, children }: { n: number; title: string; desc?: string; error?: boolean; children: ReactNode }) {
  return (
    <section className={cn('fade-in overflow-hidden rounded-2xl border bg-slate-50/60', error ? 'border-rose-300 bg-rose-50/30' : 'border-line')} style={{ animationDelay: `${n * 40}ms` }}>
      <header className="flex items-center gap-3 border-b border-line/80 bg-white/70 px-4 py-3 sm:px-5 sm:py-3.5">
        <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg text-[12px] font-bold text-white', error ? 'bg-rose-500' : 'bg-brand-600')}>{n}</span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[15px] font-bold leading-tight text-ink">{title}</h2>
          {desc && <p className="mt-0.5 text-xs text-muted">{desc}</p>}
        </div>
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  )
}

/** Full-page form: back link, header, sections, sticky save bar. */
export function FormPage({ title, subtitle, backLabel, onBack, children, onSave, saveLabel = 'Save', errorCount = 0 }: {
  title: string; subtitle?: string; backLabel: string; onBack: () => void; children: ReactNode; onSave: () => void; saveLabel?: string; errorCount?: number
}) {
  return (
    <div className="mx-auto min-w-0 max-w-5xl">
      <button onClick={onBack} className="group mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-brand-700">
        <span className="grid size-8 place-items-center rounded-full border border-line bg-white transition group-hover:-translate-x-0.5 group-hover:border-brand-300"><ArrowLeft className="h-4 w-4" /></span>
        {backLabel}
      </button>
      <div className="card overflow-hidden">
        <div className="border-b border-line bg-gradient-to-r from-slate-50 to-white px-4 py-5 sm:px-8 sm:py-6">
          <h1 className="font-display text-[22px] font-extrabold leading-tight text-ink sm:text-[28px]">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
        {errorCount > 0 && (
          <div className="flex items-center gap-3 border-b border-rose-200 bg-rose-50 px-6 py-3 text-sm font-medium text-rose-700 sm:px-8">
            <AlertCircle className="h-[18px] w-[18px] shrink-0" /> Please correct the highlighted field{errorCount > 1 ? 's' : ''} below, then save again.
          </div>
        )}
        <div className="space-y-4 p-3 sm:space-y-5 sm:p-7">{children}</div>
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line bg-white/95 px-6 py-4 backdrop-blur sm:px-8">
          <p className="min-w-[160px] flex-1 text-xs text-muted"><span className="font-bold text-rose-500">*</span> Required fields</p>
          <Button variant="secondary" onClick={onBack}>Cancel</Button>
          <Button onClick={onSave}><Save className="h-4 w-4" /> {saveLabel}</Button>
        </div>
      </div>
    </div>
  )
}

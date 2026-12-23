import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Bell, CheckCircle2, ChevronRight, Satellite, Send, Signal, Smartphone, Wifi } from 'lucide-react'
import { cn } from '../lib/utils'

export const FLOW_STEPS = [
  { title: 'Staff sends a command', short: 'Command sent', desc: 'A staff member picks a GPS device and a command template, checks the SMS preview and presses Send.' },
  { title: 'Request joins the queue', short: 'Queued', desc: 'The request waits in the SMS queue. If the command needs approval, an admin approves it first. Only one request runs per device at a time.' },
  { title: 'Gateway sends the SMS', short: 'SMS sent', desc: 'The Android gateway phone takes the oldest pending request and sends the SMS from the company SIM to the GPS device.' },
  { title: 'GPS device replies', short: 'Device replies', desc: 'The tracker answers with an SMS. The gateway reads it and passes it to the system.' },
  { title: 'Result is saved', short: 'Result saved', desc: 'The reply is matched to the request, the status turns Success or Failed, and the full history stays in Conversations and Reports.' },
] as const

export function useFlowStep(ms = 4200): [number, (n: number) => void] {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s + 1) % FLOW_STEPS.length), ms)
    return () => clearInterval(id)
  }, [ms, step])
  return [step, setStep]
}

const anim = (name: string, dur: string, delay = '0s', extra = 'both'): CSSProperties => ({ animation: `${name} ${dur} ${delay} ${extra}` })

function Pill({ children, tone }: { children: ReactNode; tone: 'green' | 'amber' | 'blue' | 'slate' }) {
  const t = { green: 'bg-emerald-100 text-emerald-700', amber: 'bg-amber-100 text-amber-700', blue: 'bg-blue-100 text-blue-700', slate: 'bg-slate-100 text-slate-600' }[tone]
  return <span className={cn('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[9.5px] font-semibold', t)}>{children}</span>
}

function Scene({ step }: { step: number }) {
  if (step === 0) return (
    <div className="space-y-2.5 p-3.5">
      <div className="fp-fade"><p className="mb-1 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">GPS device</p>
        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-800">Pune Truck 16</div></div>
      <div className="fp-fade" style={{ animationDelay: '.25s' }}><p className="mb-1 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">Command</p>
        <div className="flex items-center justify-between rounded-lg border border-brand-300 bg-brand-50 px-2.5 py-2 text-[11px] font-semibold text-brand-700">Restart GPS Device <ChevronRight className="size-3" /></div></div>
      <div className="fp-fade" style={{ animationDelay: '.5s' }}><p className="mb-1 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">SMS preview</p>
        <div className="rounded-lg bg-slate-900 px-2.5 py-2 font-mono text-[11px] text-emerald-300"><span className="inline-block overflow-hidden whitespace-nowrap align-bottom" style={anim('fp-type', '1s', '.9s', 'both steps(8)')}>RESTART#</span></div></div>
      <div className="relative pt-1">
        <span className="absolute inset-x-6 top-1 h-9 rounded-xl bg-brand-400" style={anim('fp-ripple', '3.4s', '0s', 'both')} />
        <div className="relative flex h-9 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-600 to-brand-500 text-[11.5px] font-bold text-white shadow-md" style={anim('fp-press', '3.4s')}><Send className="size-3.5" /> Send SMS</div>
      </div>
      <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] font-medium text-emerald-700" style={anim('fp-toast', '3.4s')}><CheckCircle2 className="size-3.5" /> Request created</div>
    </div>
  )
  if (step === 1) return (
    <div className="p-3.5">
      <p className="fp-fade mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">SMS Queue</p>
      <div className="space-y-2">
        <div className="fp-fade flex items-center justify-between rounded-lg bg-white px-2.5 py-2 shadow-sm"><div><p className="text-[10.5px] font-semibold text-slate-800">Deccan Cab 03</p><p className="text-[9px] text-slate-400">Get Device Location</p></div><Pill tone="green">Success</Pill></div>
        <div className="fp-fade rounded-lg border-2 border-brand-300 bg-white px-2.5 py-2 shadow-md" style={{ animationDelay: '.35s' }}>
          <div className="flex items-center justify-between"><div><p className="text-[10.5px] font-semibold text-slate-800">Pune Truck 16</p><p className="text-[9px] text-slate-400">Restart GPS Device</p></div>
            <span className="relative grid h-5 w-[58px] place-items-center">
              <span className="absolute" style={anim('fp-out', '4s', '.4s')}><Pill tone="amber">Pending</Pill></span>
              <span className="absolute" style={anim('fp-in', '4s', '.4s')}><Pill tone="blue">Processing</Pill></span>
            </span></div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full origin-left rounded-full bg-brand-500" style={anim('fp-bar', '3s', '.8s', 'both linear')} /></div>
        </div>
        <div className="fp-fade flex items-center justify-between rounded-lg bg-white px-2.5 py-2 opacity-70 shadow-sm" style={{ animationDelay: '.15s' }}><div><p className="text-[10.5px] font-semibold text-slate-800">Nashik Cab 18</p><p className="text-[9px] text-slate-400">Set APN</p></div><Pill tone="green">Success</Pill></div>
      </div>
      <p className="fp-fade mt-3 rounded-lg bg-amber-50 px-2.5 py-2 text-[9.5px] leading-snug text-amber-800" style={{ animationDelay: '.9s' }}>The gateway always takes the oldest pending request first.</p>
    </div>
  )
  const down = step === 2
  return (
    <div className="p-3.5">
      <div className="relative mx-auto h-[262px] w-full">
        <div className="absolute inset-x-0 top-0 flex flex-col items-center">
          <span className="relative grid size-12 place-items-center rounded-2xl bg-brand-100 text-brand-700">
            {!down && <span className="absolute inset-0 rounded-2xl border-2 border-emerald-400" style={anim('fp-ring', '1.4s', '2s', 'infinite')} />}
            <Smartphone className="size-6" />
          </span>
          <p className="mt-1 text-[10px] font-semibold text-slate-700">Gateway phone</p><p className="text-[8.5px] text-slate-400">Company SIM</p>
        </div>
        <div className="fp-dashed absolute left-1/2 top-[78px] h-[110px] -translate-x-1/2" />
        <div className="absolute left-1/2 top-[88px] -translate-x-1/2" style={anim(down ? 'fp-down' : 'fp-up', '2.6s', '.5s', 'both ease-in-out')}>
          <span className={cn('block whitespace-nowrap rounded-xl px-2.5 py-1 font-mono text-[10px] font-bold text-white shadow-lg', down ? 'bg-brand-600' : 'bg-emerald-500')}>{down ? 'RESTART#' : 'Restart OK'}</span>
        </div>
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
          <span className="relative grid size-12 place-items-center rounded-2xl bg-violet-100 text-violet-700">
            {down && <span className="absolute inset-0 rounded-2xl border-2 border-violet-400" style={anim('fp-ring', '1.4s', '2.4s', 'infinite')} />}
            <Satellite className="size-6" />
          </span>
          <p className="mt-1 text-[10px] font-semibold text-slate-700">GPS device</p><p className="text-[8.5px] text-slate-400">Pune Truck 16</p>
        </div>
      </div>
      <p className="fp-fade rounded-lg bg-white px-2.5 py-2 text-center text-[9.5px] leading-snug text-slate-600 shadow-sm" style={{ animationDelay: '.8s' }}>{down ? 'Plain SMS: gateway SIM → device SIM' : 'The device answers, the gateway forwards it'}</p>
    </div>
  )
}

function Done() {
  return (
    <div className="p-3.5 text-center">
      <span className="mx-auto mt-2 grid size-16 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/40" style={anim('fp-pop', '.7s')}><CheckCircle2 className="size-9" strokeWidth={2.2} /></span>
      <p className="fp-fade mt-2.5 text-[13px] font-bold text-slate-800" style={{ animationDelay: '.4s' }}>Configuration confirmed</p>
      <div className="fp-fade mt-3 space-y-1.5 rounded-xl bg-white p-2.5 text-left shadow-sm" style={{ animationDelay: '.6s' }}>
        {[['Device', 'Pune Truck 16'], ['Command', 'Restart GPS Device'], ['Reply', 'Restart OK']].map(([k, v]) => (
          <div key={k} className="flex justify-between text-[10px]"><span className="text-slate-400">{k}</span><span className="font-semibold text-slate-700">{v}</span></div>
        ))}
        <div className="flex items-center justify-between border-t border-slate-100 pt-1.5 text-[10px]"><span className="text-slate-400">Status</span><Pill tone="green">Success</Pill></div>
      </div>
      <div className="fp-fade mt-2.5 flex items-center justify-center gap-1.5 text-[9.5px] text-slate-500" style={{ animationDelay: '.9s' }}><Bell className="size-3 text-brand-500" /> Staff sees it in Queue, Conversations &amp; Reports</div>
    </div>
  )
}

/** Animated phone that walks through the request → SMS → reply → result flow. */
export function FlowPhone({ step, scale = 1 }: { step: number; scale?: number }) {
  const W = 208, H = 416
  return (
    <div style={{ width: W * scale, height: H * scale }} aria-hidden="true">
      <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: 'top left' }}
        className="rounded-[36px] bg-gradient-to-br from-[#3a4a8a] to-[#141c3d] p-[6px] shadow-[0_18px_30px_-10px_rgba(20,28,61,.55)] ring-1 ring-white/20">
        <div className="relative h-full overflow-hidden rounded-[30px] bg-slate-100">
          <div className="relative bg-gradient-to-br from-brand-600 via-indigo-500 to-violet-500 px-4 pb-3 pt-2.5 text-white">
            <div className="flex items-center justify-between text-[9px] font-semibold"><span>9:41</span><span className="h-4 w-16 rounded-full bg-black/80" /><span className="flex items-center gap-1"><Signal className="size-2.5" /><Wifi className="size-2.5" /></span></div>
            <p key={step} className="fp-fade mt-3 text-[13px] font-bold leading-tight">{FLOW_STEPS[step].title}</p>
            <div className="mt-2 flex gap-1">{FLOW_STEPS.map((_, i) => <span key={i} className={cn('h-1 flex-1 rounded-full', i <= step ? 'bg-white' : 'bg-white/30')} />)}</div>
          </div>
          <div key={step}>{step === 4 ? <Done /> : <Scene step={step} />}</div>
          <span className="absolute bottom-1.5 left-1/2 h-1 w-20 -translate-x-1/2 rounded-full bg-slate-400/60" />
        </div>
      </div>
    </div>
  )
}

/** Large walkthrough: phone on the left, clickable step list on the right. */
export function FlowGuide({ step, setStep }: { step: number; setStep: (n: number) => void }) {
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
      <div className="shrink-0 rounded-3xl bg-slate-50 p-5"><FlowPhone step={step} scale={0.95} /></div>
      <ol className="w-full space-y-2">
        {FLOW_STEPS.map((s, i) => (
          <li key={s.title}>
            <button onClick={() => setStep(i)} className={cn('flex w-full gap-3 rounded-2xl border p-3 text-left transition', i === step ? 'border-brand-300 bg-brand-50 shadow-soft' : 'border-transparent hover:bg-slate-50')}>
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold', i < step ? 'bg-emerald-500 text-white' : i === step ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500')}>{i < step ? '✓' : i + 1}</span>
              <span><span className="block text-[14px] font-bold text-navy-900">{s.title}</span><span className="mt-0.5 block text-[12.5px] leading-snug text-slate-600">{s.desc}</span></span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}

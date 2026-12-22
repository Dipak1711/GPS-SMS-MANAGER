import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Circle, Loader2, Send, ShieldAlert, XCircle } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { visibleDevices, visibleTransactions } from '../services/access'
import { activeSessionFor, compatibleTemplates, createRequest } from '../services/sms'
import { isGatewayOnline } from '../services/gateway'
import { buildCommand, defaultValues, MAX_SMS_LENGTH } from '../lib/template'
import { cn, formatPhone, randomId } from '../lib/utils'
import { ServiceError, errorMessage } from '../services/errors'
import type { Priority, SmsTransaction } from '../types'
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, KeyValue, Modal, PageHeader, Select, SimTag } from '../components/ui'
import { ConfigBadge, DeviceStatusBadge, QueueBadge } from '../components/badges'
import { TxDetail } from '../components/TxDetail'

const STEPS = ['Queued', 'Processing', 'SMS sent', 'Waiting for GPS reply', 'Result'] as const
function stepOf(t: SmsTransaction): { idx: number; state: 'ok' | 'bad' | 'run' } {
  switch (t.queueStatus) {
    case 'awaiting_approval': return { idx: 0, state: 'run' }
    case 'pending': return { idx: 0, state: 'run' }
    case 'processing': return { idx: 1, state: 'run' }
    case 'sent': return { idx: 2, state: 'run' }
    case 'waiting_reply': return { idx: 3, state: 'run' }
    case 'completed': return { idx: 4, state: t.configResult === 'failure' ? 'bad' : 'ok' }
    case 'timed_out': return { idx: 4, state: 'bad' }
    case 'failed': return { idx: 1, state: 'bad' }
    default: return { idx: 0, state: 'bad' }
  }
}

function Progress({ tx }: { tx: SmsTransaction }) {
  const { idx, state } = stepOf(tx)
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {STEPS.map((label, i) => {
        const done = i < idx || (i === idx && state === 'ok')
        const current = i === idx && state === 'run'
        const bad = i === idx && state === 'bad'
        return (
          <li key={label} className="flex items-center gap-2">
            <span className={cn('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium', done && 'bg-emerald-50 text-emerald-700', current && 'bg-blue-50 text-blue-700', bad && 'bg-rose-50 text-rose-700', !done && !current && !bad && 'bg-slate-100 text-slate-400')}>
              {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : current ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : bad ? <XCircle className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
              {i === 4 && bad ? (tx.queueStatus === 'timed_out' ? 'Timed out' : 'Config failed') : i === 1 && bad ? 'SMS failed' : label}
            </span>
            {i < STEPS.length - 1 && <span className="h-px w-3 bg-slate-300" />}
          </li>
        )
      })}
    </ol>
  )
}

export default function SendSms() {
  const { user, toast } = useApp()
  const [params] = useSearchParams()
  const gws = useRepo(db.gateways)
  const allDevices = useRepo(db.devices)
  useRepo(db.templates); useRepo(db.brands); useRepo(db.models)
  const sms = useRepo(db.sms)

  const [deviceId, setDeviceId] = useState(params.get('device') ?? '')
  const [templateId, setTemplateId] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const [priority, setPriority] = useState<Priority>('normal')
  const [touched, setTouched] = useState(false)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [openTx, setOpenTx] = useState<string | null>(null)
  const requestId = useRef(randomId('req'))

  const devices = useMemo(() => (user ? visibleDevices(user) : []).sort((a, b) => a.name.localeCompare(b.name)), [user, allDevices])
  const device = devices.find((d) => d.id === deviceId)
  const templates = useMemo(() => (device ? compatibleTemplates(device) : []), [device, sms, allDevices])
  const template = templates.find((t) => t.id === templateId)

  useEffect(() => {
    if (template) { setValues(defaultValues(template)); setTouched(false); setServerErrors({}) }
  }, [template?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (templateId && !templates.some((t) => t.id === templateId)) setTemplateId('') }, [templates, templateId])

  if (!user) return null
  const gw = gws[0]
  const active = device ? activeSessionFor(device.id) : undefined
  const built = template ? buildCommand(template, values) : null
  const errors = { ...(built?.errors ?? {}), ...serverErrors }
  const hasErrors = Object.keys(errors).length > 0
  const created = createdId ? sms.find((t) => t.id === createdId) : undefined
  const needsApproval = !!template?.requiresApproval && user.role !== 'super_admin'
  const recent = visibleTransactions(user).filter((t) => t.staffId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)

  const reviewClick = () => {
    setTouched(true)
    if (!device || !template || hasErrors || active) return
    setConfirming(true)
  }
  const send = async () => {
    if (!device || !template) return
    setBusy(true)
    try {
      const tx = createRequest({ deviceId: device.id, templateId: template.id, params: values, priority, requestId: requestId.current })
      requestId.current = randomId('req')
      setCreatedId(tx.id)
      setConfirming(false)
      setTemplateId('')
      setPriority('normal')
    } catch (e) {
      setConfirming(false)
      if (e instanceof ServiceError) setServerErrors(e.fields)
      toast(errorMessage(e), 'error')
    } finally { setBusy(false) }
  }

  return (
    <>
      <PageHeader title="Send SMS command" subtitle="Configure a GPS device through the central gateway SIM." actions={<SimTag />} />

      {created && (
        <Card className="mb-4 border-brand-200">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
            <div>
              <p className="text-[13px] font-semibold text-slate-900">{created.id} · {created.commandName} → {created.deviceName}</p>
              <p className="text-[12px] text-slate-500">Live status — this updates automatically as the simulated gateway processes the queue.</p>
            </div>
            <div className="flex items-center gap-2"><QueueBadge status={created.queueStatus} /><ConfigBadge result={created.configResult} /></div>
          </div>
          <div className="px-5 py-4"><Progress tx={created} /></div>
          {created.queueStatus === 'awaiting_approval' && <p className="mx-5 mb-3 rounded-lg bg-violet-50 px-3 py-2 text-[12.5px] text-violet-800">This command requires Super Admin approval before it enters the SMS queue.</p>}
          {created.queueStatus === 'pending' && gw && !isGatewayOnline(gw) && <p className="mx-5 mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">The gateway is offline — your request stays queued and will be sent automatically after reconnection.</p>}
          {created.error && <p className="mx-5 mb-3 rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">{created.error}</p>}
          {created.gpsReply && <p className="mx-5 mb-3 rounded-lg bg-slate-100 px-3 py-2 font-mono text-[12.5px] text-slate-800">GPS reply: {created.gpsReply}</p>}
          <div className="flex gap-2 border-t border-slate-100 px-5 py-3">
            <Button size="sm" variant="secondary" onClick={() => setOpenTx(created.id)}>View details</Button>
            <Link to="/queue"><Button size="sm" variant="secondary">Open queue</Button></Link>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <div className="space-y-4 xl:col-span-3">
          <Card>
            <CardHeader title="1 · Select GPS device" />
            <div className="space-y-4 p-5">
              <Field label="Device" required hint={`${devices.length} device(s) available to you`}>
                <Select value={deviceId} onChange={(e) => { setDeviceId(e.target.value); setTemplateId('') }}>
                  <option value="">Choose a device…</option>
                  {devices.map((d) => <option key={d.id} value={d.id} disabled={d.status !== 'active'}>{d.name} · {d.vehicleNumber} · {formatPhone(d.mobile)}{d.status !== 'active' ? ` (${d.status})` : ''}</option>)}
                </Select>
              </Field>
              {device && (() => {
                const brand = db.brands.get(device.brandId); const model = db.models.get(device.modelId)
                return (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                    <KeyValue items={[
                      ['Brand / model', `${brand?.name ?? '—'} · ${model?.name ?? '—'}`], ['Mobile number', formatPhone(device.mobile)],
                      ['Vehicle', device.vehicleNumber], ['Customer', device.customerName], ['IMEI', <span key="i" className="font-mono">{device.imei}</span>],
                      ['Status', <DeviceStatusBadge key="s" status={device.status} />],
                    ]} />
                  </div>
                )
              })()}
              {active && (
                <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12.5px] text-amber-900">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>This device already has an active configuration session (<button className="font-semibold underline" onClick={() => setOpenTx(active.id)}>{active.id}</button> · {active.commandName} · {active.queueStatus.replace('_', ' ')}). Wait until it finishes before sending another command.</span>
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="2 · Select command & enter parameters" subtitle={device ? 'Only commands supported by this device’s model are listed.' : 'Select a device first.'} />
            <div className="space-y-4 p-5">
              {!device ? <EmptyState title="No device selected" message="Pick a GPS device to see its compatible commands." /> : templates.length === 0 ? (
                <EmptyState title="No commands for this model" message="Ask a Super Admin to assign command templates to this model." />
              ) : (
                <>
                  <Field label="Command" required>
                    <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                      <option value="">Choose a command…</option>
                      {templates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.requiresApproval ? ' (needs approval)' : ''}</option>)}
                    </Select>
                  </Field>
                  {template && (
                    <>
                      <p className="text-[12.5px] text-slate-500">{template.description}</p>
                      {template.requiresApproval && <Badge tone="violet">{needsApproval ? 'Requires admin approval before sending' : 'Approval required for staff — auto-approved for you'}</Badge>}
                      {template.params.length > 0 ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          {template.params.map((p) => (
                            <Field key={p.key} label={p.label} required={p.required} error={touched || values[p.key] ? errors[p.key] : undefined} hint={p.help}>
                              {p.type === 'select' ? (
                                <Select value={values[p.key] ?? ''} invalid={!!errors[p.key] && touched} onChange={(e) => setValues({ ...values, [p.key]: e.target.value })}>
                                  {p.options?.map((o) => <option key={o}>{o}</option>)}
                                </Select>
                              ) : (
                                <Input value={values[p.key] ?? ''} invalid={!!errors[p.key] && (touched || !!values[p.key])} inputMode={p.type === 'number' ? 'numeric' : undefined}
                                  onChange={(e) => { setValues({ ...values, [p.key]: e.target.value }); setServerErrors({}) }} />
                              )}
                            </Field>
                          ))}
                        </div>
                      ) : <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] text-slate-500">This command has no parameters.</p>}
                      <label className="flex items-center gap-2 text-[13px] text-slate-700">
                        <input type="checkbox" className="h-4 w-4 rounded border-slate-300" checked={priority === 'high'} onChange={(e) => setPriority(e.target.checked ? 'high' : 'normal')} />
                        High priority (processed before normal requests)
                      </label>
                    </>
                  )}
                </>
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-2">
          <Card className="xl:sticky xl:top-0">
            <CardHeader title="3 · Preview & send" />
            <div className="space-y-4 p-5">
              <div>
                <p className="mb-1 text-[11.5px] font-medium uppercase tracking-wide text-slate-400">Final SMS text</p>
                <code className={cn('block min-h-[56px] break-all rounded-lg px-3 py-2.5 text-[12.5px]', template ? 'bg-slate-900 text-emerald-300' : 'bg-slate-100 text-slate-400')}>{built?.content ?? 'Select a command to preview the SMS…'}</code>
                {built && <p className={cn('mt-1 text-right text-[11.5px]', built.content.length > MAX_SMS_LENGTH ? 'text-rose-600' : 'text-slate-400')}>{built.content.length}/{MAX_SMS_LENGTH} characters</p>}
              </div>
              {device && <p className="text-[12.5px] text-slate-600">To: <strong>{device.name}</strong> · {formatPhone(device.mobile)}<br />From: central gateway SIM <span className="text-slate-400">(simulated)</span></p>}
              {errors._ && <p className="rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">{errors._}</p>}
              {gw && !isGatewayOnline(gw) && <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Gateway is offline. You can still queue the request; it will be sent after reconnection.</p>}
              <Button className="h-10 w-full" disabled={!device || !template || !!active} onClick={reviewClick}><Send className="h-4 w-4" /> Review & send</Button>
              {touched && hasErrors && <p className="text-[12px] text-rose-600">Fix the highlighted fields to continue.</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Your recent requests" />
            {recent.length === 0 ? <p className="px-5 py-6 text-center text-[12.5px] text-slate-400">Nothing sent yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {recent.map((t) => (
                  <li key={t.id}><button className="flex w-full items-center justify-between gap-2 px-5 py-2.5 text-left hover:bg-slate-50" onClick={() => setOpenTx(t.id)}>
                    <span className="min-w-0"><span className="block truncate text-[12.5px] font-medium text-slate-800">{t.commandName} → {t.deviceName}</span><span className="font-mono text-[11px] text-slate-400">{t.id}</span></span>
                    <QueueBadge status={t.queueStatus} />
                  </button></li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Modal open={confirming} title="Confirm SMS sending" onClose={() => setConfirming(false)} size="md"
        footer={<><Button variant="secondary" onClick={() => setConfirming(false)}>Back</Button><Button loading={busy} onClick={send}><Send className="h-3.5 w-3.5" /> {needsApproval ? 'Submit for approval' : 'Add to queue'}</Button></>}>
        {device && template && built && (
          <div className="space-y-3">
            <KeyValue items={[['Device', device.name], ['Mobile', formatPhone(device.mobile)], ['Command', template.name], ['Priority', priority === 'high' ? 'High' : 'Normal']]} />
            <code className="block break-all rounded-lg bg-slate-900 px-3 py-2.5 text-[12.5px] text-emerald-300">{built.content}</code>
            <p className="text-[12.5px] text-slate-500">
              {needsApproval ? 'This command needs admin approval before it is queued.' : 'The request enters the SMS queue and is processed one at a time by the simulated gateway. No real SMS is sent.'}
            </p>
          </div>
        )}
      </Modal>
      <TxDetail id={openTx} onClose={() => setOpenTx(null)} />
    </>
  )
}

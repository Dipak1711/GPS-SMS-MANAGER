import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, FlaskConical, MessageSquareOff, Send, TriangleAlert } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useNow, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { can, canSeeMessage, visibleDevices } from '../services/access'
import { simulateIncoming } from '../simulation/engine'
import { buildSimulatedReply } from '../simulation/scenario'
import { cn, formatPhone, normalizePhone, timeAgo } from '../lib/utils'
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, SearchInput, Select, SimTag } from '../components/ui'
import { ChatThread } from '../components/Chat'
import { TxDetail } from '../components/TxDetail'
import { DeviceStatusBadge } from '../components/badges'

export default function Conversations() {
  const { user, attempt, toast } = useApp()
  const [params, setParams] = useSearchParams()
  const now = useNow(5000)
  const msgs = useRepo(db.messages)
  const sms = useRepo(db.sms)
  const allDevices = useRepo(db.devices)
  const [list, setList] = useState('')
  const [query, setQuery] = useState('')
  const [openTx, setOpenTx] = useState<string | null>(null)
  const [simOpen, setSimOpen] = useState(false)
  const [simFrom, setSimFrom] = useState('')
  const [simBody, setSimBody] = useState('')

  const selected = params.get('device') ?? ''
  const rows = useMemo(() => {
    if (!user) return []
    return visibleDevices(user).map((d) => {
      const last = msgs.filter((m) => m.deviceId === d.id && canSeeMessage(user, m)).reduce<typeof msgs[number] | null>((a, m) => (!a || m.at > a.at ? m : a), null)
      return { d, last }
    }).filter((r) => r.last)
      .filter((r) => !list.trim() || `${r.d.name} ${r.d.vehicleNumber} ${r.d.mobile} ${r.d.customerName}`.toLowerCase().includes(list.trim().toLowerCase()))
      .sort((a, b) => b.last!.at.localeCompare(a.last!.at))
  }, [user, msgs, allDevices, list])

  if (!user) return null
  const unmatchedCount = msgs.filter((m) => !m.matched && canSeeMessage(user, m)).length
  const showUnmatched = can(user, 'conversations.view_all')
  const device = allDevices.find((d) => d.id === selected)
  const setSel = (id: string) => { setParams(id ? { device: id } : {}); setQuery('') }
  const view: string | 'unmatched' = selected === 'unmatched' ? 'unmatched' : device ? device.id : ''

  const waiting = device ? sms.find((t) => t.deviceId === device.id && (t.queueStatus === 'waiting_reply' || t.queueStatus === 'sent')) : undefined
  const tpl = waiting ? db.templates.get(waiting.templateId) : undefined
  const quick = (kind: 'success' | 'failure' | 'garbled') => {
    if (!device) return
    setSimFrom(device.mobile)
    if (waiting && tpl) setSimBody(buildSimulatedReply(kind, tpl, device, waiting))
    else setSimBody(kind === 'success' ? 'SET OK' : kind === 'failure' ? 'ERR INVALID PARAM' : 'ACK 0x1F')
  }
  const sendSim = async () => {
    const from = simFrom || device?.mobile || ''
    if (!normalizePhone(from)) { toast('Enter a valid sender mobile number', 'error'); return }
    if (!simBody.trim()) { toast('Enter the SMS text', 'error'); return }
    const ok = await attempt(() => simulateIncoming(from, simBody.trim()), 'Simulated incoming SMS delivered to the gateway inbox')
    if (ok) setSimBody('')
  }

  return (
    <>
      <PageHeader title="GPS conversations" subtitle="Device-wise message history — outgoing commands and incoming GPS replies." />
      <Card className="flex h-[calc(100vh-190px)] min-h-[520px] overflow-hidden">
        <div className={cn('w-full shrink-0 flex-col border-r border-slate-200 md:flex md:w-80', view ? 'hidden' : 'flex')}>
          <div className="border-b border-slate-100 p-3"><SearchInput value={list} onChange={setList} placeholder="Search devices…" /></div>
          <div className="flex-1 overflow-y-auto">
            {showUnmatched && (
              <button onClick={() => setSel('unmatched')} className={cn('flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50', view === 'unmatched' && 'bg-brand-50/60')}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-100 text-amber-700"><TriangleAlert className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium text-slate-900">Unmatched replies</span><span className="block text-[11.5px] text-slate-500">Not assigned to any session</span></span>
                {unmatchedCount > 0 && <Badge tone="amber">{unmatchedCount}</Badge>}
              </button>
            )}
            {rows.length === 0 ? <EmptyState icon={<MessageSquareOff />} title="No conversations" message="Conversations appear once you send a command to a device." /> : rows.map(({ d, last }) => (
              <button key={d.id} onClick={() => setSel(d.id)} className={cn('flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50', view === d.id && 'bg-brand-50/60')}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[12px] font-semibold text-brand-700">{d.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="truncate text-[13px] font-medium text-slate-900">{d.name}</span><span className="shrink-0 text-[11px] text-slate-400">{timeAgo(last!.at, now)}</span></span>
                  <span className="block truncate text-[12px] text-slate-500">{last!.direction === 'out' ? 'You: ' : ''}{last!.body}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className={cn('min-w-0 flex-1 flex-col', view ? 'flex' : 'hidden md:flex')}>
          {!view ? <div className="flex flex-1 items-center justify-center"><EmptyState title="Select a conversation" message="Choose a device on the left to see its message history." /></div> : (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
                <button className="text-[13px] text-brand-700 md:hidden" onClick={() => setSel('')}>← Back</button>
                {view === 'unmatched' ? (
                  <div><p className="text-[14px] font-semibold text-slate-900">Unmatched replies</p><p className="text-[12px] text-slate-500">Incoming SMS that could not be safely linked to a staff member’s session.</p></div>
                ) : device && (
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[14px] font-semibold text-slate-900"><Link to={`/devices/${device.id}`} className="hover:underline">{device.name}</Link><DeviceStatusBadge status={device.status} /></p>
                    <p className="text-[12px] text-slate-500">{formatPhone(device.mobile)} · {device.vehicleNumber} · {db.models.get(device.modelId)?.name} · IMEI {device.imei}</p>
                  </div>
                )}
                <SearchInput value={query} onChange={setQuery} placeholder="Search messages…" className="w-48" />
                {device && can(user, 'sms.send') && <Link to={`/sms/send?device=${device.id}`}><Button size="sm"><Send className="h-3.5 w-3.5" /> New command</Button></Link>}
              </div>
              <ChatThread deviceId={view} query={query} onOpenTx={setOpenTx} className="flex-1" />
              <div className="border-t border-slate-200 bg-white">
                <button className="flex w-full items-center justify-between px-4 py-2 text-[12.5px] font-medium text-slate-600 hover:bg-slate-50" onClick={() => setSimOpen(!simOpen)}>
                  <span className="flex items-center gap-2"><FlaskConical className="h-3.5 w-3.5 text-amber-600" /> Incoming reply simulator <SimTag /></span>
                  {simOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                </button>
                {simOpen && (
                  <div className="space-y-3 border-t border-slate-100 bg-amber-50/40 p-4">
                    <p className="text-[12px] text-slate-600">Pretend the gateway just received an SMS. It goes through the real matching rules: sender verification, active-session correlation and success/failure pattern checks.</p>
                    {device && <p className="text-[12px]">{waiting ? <>Device has an active session: <strong>{waiting.id}</strong> ({waiting.commandName}). A reply will be matched to it.</> : <>No session is waiting for this device — a reply will be shown as <strong>unmatched</strong>.</>}</p>}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Field label="Sender number">
                        <Select value={simFrom} onChange={(e) => setSimFrom(e.target.value)}>
                          <option value="">{device ? `${device.name} (this device)` : 'Select sender…'}</option>
                          {allDevices.filter((d) => !d.deletedAt && d.id !== device?.id).map((d) => <option key={d.id} value={d.mobile}>{d.name} · {formatPhone(d.mobile)}</option>)}
                          <option value="+919876500001">Unknown number · +91 98765 00001</option>
                        </Select>
                      </Field>
                      <Field label="SMS text" className="sm:col-span-2"><Input value={simBody} onChange={(e) => setSimBody(e.target.value)} placeholder="e.g. SET OK PIP:…" /></Field>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => quick('success')}>Fill success reply</Button>
                      <Button size="sm" variant="secondary" onClick={() => quick('failure')}>Fill error reply</Button>
                      <Button size="sm" variant="secondary" onClick={() => quick('garbled')}>Fill unrecognised reply</Button>
                      <Button size="sm" className="ml-auto" onClick={sendSim}>Simulate incoming SMS</Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </Card>
      <TxDetail id={openTx} onClose={() => setOpenTx(null)} />
    </>
  )
}

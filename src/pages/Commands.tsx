import { useMemo, useState } from 'react'
import { Copy, Pencil, Plus, Power, ShieldCheck, Terminal, Trash2, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useNumberOptions } from '../hooks/useOptions'
import { usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { deleteTemplate, saveTemplate, setTemplateStatus, validateTemplate, type TemplateInput } from '../services/catalog'
import { ServiceError, errorMessage } from '../services/errors'
import { getSettings } from '../services/settings'
import { buildCommand, defaultValues, placeholdersOf } from '../lib/template'
import { safeRegex } from '../lib/utils'
import type { CommandParam, CommandTemplate, ParamType } from '../types'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, PageHeader, Pagination, SearchInput, Select, ChoiceSelect, Switch, Table, Td, Textarea, Th } from '../components/ui'
import { ActiveBadge } from '../components/badges'
import { FormPage, FormSection } from '../components/FormPage'
import { useNavigate, useParams } from 'react-router-dom'

const PARAM_TYPES: { v: ParamType; l: string }[] = [
  { v: 'text', l: 'Text' }, { v: 'number', l: 'Number' }, { v: 'host', l: 'Host / domain / IP' }, { v: 'ip', l: 'IPv4 address' }, { v: 'apn', l: 'APN' }, { v: 'select', l: 'Choice list' },
]

const blank = (brandId: string): TemplateInput => ({
  name: '', brandId, modelIds: [], code: '', description: '', params: [], expectsReply: true, expectedResponse: '', failureResponse: '',
  successPattern: '', failurePattern: '', timeoutSec: getSettings().sim.defaultTimeoutSec, requiresApproval: false, status: 'active',
})

function CommandForm({ tpl, copy, onClose }: { tpl: CommandTemplate | null; copy?: boolean; onClose: () => void }) {
  const { toast } = useApp()
  const timeouts = useNumberOptions('reply_timeouts')
  const brands = useRepo(db.brands)
  const models = useRepo(db.models)
  const [f, setF] = useState<TemplateInput>(() => tpl ? { ...tpl, name: copy ? `${tpl.name} (copy)` : tpl.name, params: tpl.params.map((p) => ({ ...p })) } : blank(''))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const editId = tpl && !copy ? tpl.id : undefined
  const set = <K extends keyof TemplateInput>(k: K, v: TemplateInput[K]) => { setF((p) => ({ ...p, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })) }
  const brandModels = models.filter((m) => m.brandId === f.brandId)
  const setParam = (i: number, patch: Partial<CommandParam>) => set('params', f.params.map((p, j) => (j === i ? { ...p, ...patch } : p)))

  const preview = useMemo(() => buildCommand({ code: f.code, params: f.params }, defaultValues({ params: f.params })), [f.code, f.params])
  const undefinedKeys = placeholdersOf(f.code).filter((k) => !f.params.some((p) => p.key === k))
  const sampleOk = safeRegex(f.successPattern)?.test(f.expectedResponse.replace(/\{\{.*?\}\}/g, 'x'))
  const sampleBad = safeRegex(f.failurePattern)?.test(f.failureResponse)

  const submit = () => {
    const v = validateTemplate(f, editId)
    if (Object.keys(v).length) { setErrors(v); toast('Please correct the highlighted fields', 'error'); return }
    try { saveTemplate(f, editId); toast(editId ? 'Command updated' : 'Command created', 'success'); onClose() }
    catch (e) { if (e instanceof ServiceError) setErrors(e.fields); toast(errorMessage(e), 'error') }
  }

  const err = (...k: string[]) => k.some((x) => errors[x])
  return (
    <FormPage title={editId ? 'Edit command template' : copy ? 'Duplicate command template' : 'New command template'}
      subtitle="Define the exact SMS text, the values staff must fill in, and how the device reply is judged."
      backLabel="Back to command templates" onBack={onClose} onSave={submit} saveLabel={editId ? 'Save changes' : 'Create command'} errorCount={Object.values(errors).filter(Boolean).length}>
      <FormSection n={1} title="Command details" desc="Name, the brand and models it works on" error={err('name', 'brandId', 'modelIds')}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Command name" required error={errors.name}><Input value={f.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Change Server IP" /></Field>
        <Field label="GPS brand" required error={errors.brandId}>
          <Select value={f.brandId} invalid={!!errors.brandId} onChange={(e) => { set('brandId', e.target.value); set('modelIds', []) }}>
            <option value="">Select brand…</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
        <div className="md:col-span-2">
          <p className="mb-1 text-[12.5px] font-medium text-slate-700">GPS models using this command <span className="text-rose-500">*</span></p>
          {!f.brandId ? <p className="text-[12.5px] text-slate-400">Select a brand to list its models.</p> : (
            <div className="flex flex-wrap gap-2">
              {brandModels.map((m) => {
                const on = f.modelIds.includes(m.id)
                return <button key={m.id} type="button" onClick={() => set('modelIds', on ? f.modelIds.filter((x) => x !== m.id) : [...f.modelIds, m.id])}
                  className={`rounded-lg border px-3 py-1.5 text-[12.5px] ${on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{m.name}</button>
              })}
            </div>
          )}
          {errors.modelIds && <p className="mt-1 text-[12px] text-rose-600">{errors.modelIds}</p>}
        </div>
        <Field label="Description" className="md:col-span-2"><Input value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>

        </div>
      </FormSection>
      <FormSection n={2} title="SMS text & parameters" desc="Use {{key}} placeholders for values staff fill in at send time" error={err('code', 'params')}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Command code (SMS template)" required error={errors.code} className="md:col-span-2" hint="Use {{key}} placeholders for dynamic values. The exact text format is preserved.">
          <Textarea rows={2} value={f.code} invalid={!!errors.code} onChange={(e) => set('code', e.target.value)} className="font-mono text-[12.5px]" placeholder="rpointais,SET PIP:{{host}},PPT:{{port}}" />
        </Field>
        <div className="md:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[12.5px] font-medium text-slate-700">Required parameters</p>
            <Button size="sm" variant="secondary" onClick={() => set('params', [...f.params, { key: '', label: '', type: 'text', required: true, defaultValue: '' }])}><Plus className="h-3.5 w-3.5" /> Add parameter</Button>
          </div>
          {f.params.length === 0 ? <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] text-slate-500">No parameters — the command is sent exactly as written.</p> : (
            <div className="space-y-2">
              {f.params.map((p, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 rounded-lg border border-slate-200 p-2.5">
                  <Input className="col-span-6 sm:col-span-2" placeholder="key" value={p.key} aria-label="Parameter key" onChange={(e) => setParam(i, { key: e.target.value.trim() })} />
                  <Input className="col-span-6 sm:col-span-3" placeholder="Label shown to staff" value={p.label} aria-label="Parameter label" onChange={(e) => setParam(i, { label: e.target.value })} />
                  <Select className="col-span-6 sm:col-span-2" value={p.type} aria-label="Type" onChange={(e) => setParam(i, { type: e.target.value as ParamType })}>{PARAM_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</Select>
                  <Input className="col-span-6 sm:col-span-2" placeholder="Default" value={p.defaultValue} aria-label="Default value" onChange={(e) => setParam(i, { defaultValue: e.target.value })} />
                  <label className="col-span-8 flex items-center gap-1.5 text-[12px] text-slate-600 sm:col-span-2"><input type="checkbox" checked={p.required} onChange={(e) => setParam(i, { required: e.target.checked })} /> Required</label>
                  <IconButton label="Remove parameter" className="col-span-4 justify-self-end sm:col-span-1" onClick={() => set('params', f.params.filter((_, j) => j !== i))}><X className="h-4 w-4" /></IconButton>
                  {p.type === 'number' && (<>
                    <Input className="col-span-6 sm:col-span-3 sm:col-start-6" type="number" placeholder="Min" value={p.min ?? ''} aria-label="Minimum" onChange={(e) => setParam(i, { min: e.target.value === '' ? undefined : Number(e.target.value) })} />
                    <Input className="col-span-6 sm:col-span-3" type="number" placeholder="Max" value={p.max ?? ''} aria-label="Maximum" onChange={(e) => setParam(i, { max: e.target.value === '' ? undefined : Number(e.target.value) })} />
                  </>)}
                  {p.type === 'select' && <Input className="col-span-12 sm:col-span-7 sm:col-start-6" placeholder="Options, comma separated (e.g. TCP,UDP)" value={(p.options ?? []).join(',')} aria-label="Options" onChange={(e) => setParam(i, { options: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />}
                </div>
              ))}
            </div>
          )}
          {errors.params && <p className="mt-1 text-[12px] text-rose-600">{errors.params}</p>}
          {undefinedKeys.length > 0 && !errors.code && <p className="mt-1 text-[12px] text-amber-700">Placeholder(s) without a parameter: {undefinedKeys.map((k) => `{{${k}}}`).join(', ')}</p>}
        </div>

        <div className="md:col-span-2">
          <p className="mb-1 text-[11.5px] font-medium uppercase tracking-wide text-slate-400">Preview with default values</p>
          <code className="block break-all rounded-lg bg-slate-900 px-3 py-2 text-[12.5px] text-emerald-300">{preview.content || '—'}</code>
        </div>

        </div>
      </FormSection>
      <FormSection n={3} title="Rules & device reply" desc="Approval, timeout and how success or failure is detected" error={err('successPattern', 'failurePattern', 'timeoutSec')}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="md:col-span-2 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-lg bg-slate-50 px-4 py-3">
          <label className="flex items-center gap-2 text-[13px] text-slate-700"><Switch checked={f.expectsReply} onChange={(v) => set('expectsReply', v)} label="Expects reply" /> GPS device replies to this command</label>
          <label className="flex items-center gap-2 text-[13px] text-slate-700"><Switch checked={f.requiresApproval} onChange={(v) => set('requiresApproval', v)} label="Requires approval" /> Requires admin approval (for staff)</label>
          <label className="flex items-center gap-2 text-[13px] text-slate-700"><Switch checked={f.status === 'active'} onChange={(v) => set('status', v ? 'active' : 'inactive')} label="Active" /> Active</label>
        </div>

        {f.expectsReply && (
          <>
            <Field label="Expected GPS response (sample)" hint="Used by the simulator. May contain {{key}}, {{imei}}, {{lat}}, {{lon}}, {{time}}, {{battery}}."><Textarea rows={2} value={f.expectedResponse} onChange={(e) => set('expectedResponse', e.target.value)} className="font-mono text-[12.5px]" /></Field>
            <Field label="Sample failure response" hint="Simulated when the device rejects the command."><Textarea rows={2} value={f.failureResponse} onChange={(e) => set('failureResponse', e.target.value)} className="font-mono text-[12.5px]" /></Field>
            <Field label="Success response pattern (regex)" required error={errors.successPattern} hint={f.successPattern ? (sampleOk ? '✓ matches the sample success response' : '✗ does not match the sample success response') : undefined}><Input value={f.successPattern} invalid={!!errors.successPattern} onChange={(e) => set('successPattern', e.target.value)} className="font-mono" placeholder="SET\s*OK" /></Field>
            <Field label="Failure response pattern (regex)" error={errors.failurePattern} hint={f.failurePattern ? (sampleBad ? '✓ matches the sample failure response' : '✗ does not match the sample failure response') : undefined}><Input value={f.failurePattern} invalid={!!errors.failurePattern} onChange={(e) => set('failurePattern', e.target.value)} className="font-mono" placeholder="ERR|FAIL" /></Field>
            <Field label="Reply timeout (seconds)" required error={errors.timeoutSec}><ChoiceSelect value={f.timeoutSec} invalid={!!errors.timeoutSec} onChange={(v) => set('timeoutSec', Number(v))} options={timeouts} /></Field>
          </>
        )}
        </div>
      </FormSection>
    </FormPage>
  )
}

/** Route page: /commands/new, /commands/:id/edit, /commands/:id/copy */
export function CommandFormPage({ mode }: { mode: 'new' | 'edit' | 'copy' }) {
  const { id } = useParams()
  const nav = useNavigate()
  const tpls = useRepo(db.templates)
  const tpl = mode === 'new' ? null : tpls.find((t) => t.id === id) ?? null
  if (mode !== 'new' && !tpl) return <EmptyState icon={<Terminal />} title="Command not found" message="It may have been deleted." action={<Button onClick={() => nav('/commands')}>Back to command templates</Button>} />
  return <CommandForm key={`${mode}-${id ?? 'new'}`} tpl={tpl} copy={mode === 'copy'} onClose={() => nav('/commands')} />
}

export default function Commands() {
  const { attempt, confirm } = useApp()
  const nav = useNavigate()
  const tpls = useRepo(db.templates)
  const brands = useRepo(db.brands)
  const models = useRepo(db.models)
  const [q, setQ] = useState('')
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [status, setStatus] = useState('')
  const filtered = useMemo(() => tpls.filter((t) => (!brand || t.brandId === brand) && (!model || t.modelIds.includes(model)) && (!status || t.status === status)
    && (!q.trim() || `${t.name} ${t.code} ${t.description}`.toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => a.name.localeCompare(b.name)), [tpls, q, brand, model, status])
  const size = getSettings().prefs.pageSize
  const { page, setPage, pages, slice } = usePaged(filtered, size)

  return (
    <>
      <PageHeader title="Command templates" subtitle="GPS commands are data, not code — every brand and model can use its own exact SMS format."
        actions={<Button onClick={() => nav('/commands/new')}><Plus className="h-4 w-4" /> New command</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search name or command text…" className="w-full sm:w-72" />
          <Select value={brand} onChange={(e) => { setBrand(e.target.value); setModel(''); setPage(1) }} className="w-40" aria-label="Brand"><option value="">All brands</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
          <Select value={model} onChange={(e) => { setModel(e.target.value); setPage(1) }} className="w-40" aria-label="Model"><option value="">All models</option>{models.filter((m) => !brand || m.brandId === brand).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="w-36" aria-label="Status"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></Select>
        </div>
        {filtered.length === 0 ? <EmptyState icon={<Terminal />} title="No commands found" /> : (
          <>
            <Table>
              <thead><tr><Th>Command</Th><Th>Brand · models</Th><Th>SMS template</Th><Th>Params</Th><Th>Rules</Th><Th>Status</Th><Th align="right">Actions</Th></tr></thead>
              <tbody>{slice.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70">
                  <Td><span className="font-medium text-slate-900">{t.name}</span><div className="max-w-[220px] truncate text-[11.5px] text-slate-400">{t.description}</div></Td>
                  <Td>{brands.find((b) => b.id === t.brandId)?.name}<div className="text-[11.5px] text-slate-400">{t.modelIds.map((id) => models.find((m) => m.id === id)?.name).join(', ')}</div></Td>
                  <Td><code className="block max-w-[320px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11.5px]" title={t.code}>{t.code}</code></Td>
                  <Td>{t.params.length}</Td>
                  <Td><div className="flex flex-wrap gap-1">{t.requiresApproval && <Badge tone="violet"><ShieldCheck className="h-3 w-3" /> Approval</Badge>}<Badge>{t.timeoutSec}s timeout</Badge></div></Td>
                  <Td><ActiveBadge status={t.status} /></Td>
                  <Td align="right"><div className="flex justify-end">
                    <IconButton label={t.status === 'active' ? 'Deactivate' : 'Activate'} onClick={() => attempt(() => setTemplateStatus(t.id, t.status === 'active' ? 'inactive' : 'active'), t.status === 'active' ? 'Command deactivated' : 'Command activated')}><Power className="h-4 w-4" /></IconButton>
                    <IconButton label="Duplicate" onClick={() => nav(`/commands/${t.id}/copy`)}><Copy className="h-4 w-4" /></IconButton>
                    <IconButton label="Edit" onClick={() => nav(`/commands/${t.id}/edit`)}><Pencil className="h-4 w-4" /></IconButton>
                    <IconButton label="Delete" className="text-rose-600" onClick={async () => { if (await confirm({ title: 'Delete command?', message: `Delete "${t.name}"? Commands that already appear in SMS history cannot be deleted — deactivate them instead.`, confirmLabel: 'Delete', danger: true })) attempt(() => deleteTemplate(t.id), 'Command deleted') }}><Trash2 className="h-4 w-4" /></IconButton>
                  </div></Td>
                </tr>))}</tbody>
            </Table>
            <Pagination page={page} pages={pages} total={filtered.length} onPage={setPage} pageSize={size} />
          </>
        )}
      </Card>
    </>
  )
}

import { useMemo, useState } from 'react'
import { Boxes, Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useTextOptions } from '../hooks/useOptions'
import { usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { deleteModel, saveModel, supportedCommandsFor, type ModelInput } from '../services/catalog'
import { ServiceError, errorMessage } from '../services/errors'
import { getSettings } from '../services/settings'
import type { GpsModel } from '../types'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Pagination, SearchInput, Select, Combo, Table, Td, Textarea, Th } from '../components/ui'
import { ActiveBadge } from '../components/badges'

export function ModelForm({ model, defaultBrand, onClose }: { model: GpsModel | null; defaultBrand: string; onClose: () => void }) {
  const { toast } = useApp()
  const formats = useTextOptions('response_formats')
  const brands = useRepo(db.brands)
  const [f, setF] = useState<ModelInput>({ brandId: model?.brandId ?? defaultBrand, name: model?.name ?? '', modelNumber: model?.modelNumber ?? '', responseFormat: model?.responseFormat ?? '', defaultConfig: model?.defaultConfig ?? '', status: model?.status ?? 'active' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: keyof ModelInput, v: string) => { setF({ ...f, [k]: v }); setErrors({ ...errors, [k]: '' }) }
  const submit = () => {
    try { saveModel(f, model?.id); toast(model ? 'Model updated' : 'Model created', 'success'); onClose() }
    catch (e) { if (e instanceof ServiceError) setErrors(e.fields); toast(errorMessage(e), 'error') }
  }
  const cmds = model ? supportedCommandsFor(model.id) : []
  return (
    <Modal open title={model ? 'Edit GPS model' : 'Add GPS model'} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>{model ? 'Save changes' : 'Create model'}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Brand" required error={errors.brandId}><Select value={f.brandId} invalid={!!errors.brandId} onChange={(e) => set('brandId', e.target.value)}><option value="">Select brand…</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => set('status', e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></Select></Field>
        <Field label="Model name" required error={errors.name}><Input value={f.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} autoFocus /></Field>
        <Field label="Model number" required error={errors.modelNumber}><Input value={f.modelNumber} invalid={!!errors.modelNumber} onChange={(e) => set('modelNumber', e.target.value)} /></Field>
        <Field label="Response format" className="sm:col-span-2" hint="How this model replies to commands (documentation for staff)"><Combo value={f.responseFormat} onChange={(v) => set('responseFormat', v)} suggestions={formats} placeholder="Select a format or describe your own" /></Field>
        <Field label="Default configuration" className="sm:col-span-2"><Textarea rows={2} value={f.defaultConfig} onChange={(e) => set('defaultConfig', e.target.value)} /></Field>
        <div className="sm:col-span-2">
          <p className="mb-1 text-[12.5px] font-medium text-slate-700">Supported commands</p>
          {model ? (cmds.length ? <div className="flex flex-wrap gap-1.5">{cmds.map((c) => <Badge key={c.id} tone={c.status === 'active' ? 'blue' : 'slate'}>{c.name}</Badge>)}</div> : <p className="text-[12.5px] text-slate-500">None yet.</p>) : <p className="text-[12.5px] text-slate-500">Commands are not hardcoded — assign command templates to this model from the Command Templates page after creating it.</p>}
        </div>
      </div>
    </Modal>
  )
}

export default function Models() {
  const { attempt, confirm } = useApp()
  const models = useRepo(db.models)
  const brands = useRepo(db.brands)
  const devices = useRepo(db.devices)
  useRepo(db.templates)
  const [q, setQ] = useState('')
  const [brand, setBrand] = useState('')
  const [status, setStatus] = useState('')
  const [edit, setEdit] = useState<GpsModel | 'new' | null>(null)
  const filtered = useMemo(() => models.filter((m) => (!brand || m.brandId === brand) && (!status || m.status === status) && (!q.trim() || `${m.name} ${m.modelNumber}`.toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => a.name.localeCompare(b.name)), [models, q, brand, status])
  const size = getSettings().prefs.pageSize
  const { page, setPage, pages, slice } = usePaged(filtered, size)
  return (
    <>
      <PageHeader title="GPS models" subtitle="Models under each brand and the commands they support." actions={<Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> Add model</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search models…" className="w-full sm:w-64" />
          <Select value={brand} onChange={(e) => { setBrand(e.target.value); setPage(1) }} className="w-40" aria-label="Brand"><option value="">All brands</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="w-36" aria-label="Status"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></Select>
        </div>
        {filtered.length === 0 ? <EmptyState icon={<Boxes />} title="No models found" /> : (
          <>
            <Table>
              <thead><tr><Th>Model</Th><Th>Brand</Th><Th>Response format</Th><Th>Supported commands</Th><Th align="right">Devices</Th><Th>Status</Th><Th align="right">Actions</Th></tr></thead>
              <tbody>{slice.map((m) => {
                const cmds = supportedCommandsFor(m.id)
                return (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <Td><span className="font-medium text-slate-900">{m.name}</span><div className="text-[11.5px] text-slate-400">{m.modelNumber}</div></Td>
                    <Td>{brands.find((b) => b.id === m.brandId)?.name}</Td>
                    <Td className="max-w-[220px] truncate text-slate-500">{m.responseFormat || '—'}</Td>
                    <Td><span title={cmds.map((c) => c.name).join(', ')}>{cmds.length} command(s)</span></Td>
                    <Td align="right">{devices.filter((d) => d.modelId === m.id && !d.deletedAt).length}</Td>
                    <Td><ActiveBadge status={m.status} /></Td>
                    <Td align="right"><div className="flex justify-end">
                      <IconButton label={m.status === 'active' ? 'Deactivate' : 'Activate'} onClick={() => attempt(() => saveModel({ ...m, status: m.status === 'active' ? 'inactive' : 'active' }, m.id), m.status === 'active' ? 'Model deactivated' : 'Model activated')}><Power className="h-4 w-4" /></IconButton>
                      <IconButton label="Edit" onClick={() => setEdit(m)}><Pencil className="h-4 w-4" /></IconButton>
                      <IconButton label="Delete" className="text-rose-600" onClick={async () => { if (await confirm({ title: 'Delete model?', message: `Delete "${m.name}"? Only possible when no devices or commands use it.`, confirmLabel: 'Delete', danger: true })) attempt(() => deleteModel(m.id), 'Model deleted') }}><Trash2 className="h-4 w-4" /></IconButton>
                    </div></Td>
                  </tr>)
              })}</tbody>
            </Table>
            <Pagination page={page} pages={pages} total={filtered.length} onPage={setPage} pageSize={size} />
          </>
        )}
      </Card>
      {edit && <ModelForm model={edit === 'new' ? null : edit} defaultBrand={brand} onClose={() => setEdit(null)} />}
    </>
  )
}

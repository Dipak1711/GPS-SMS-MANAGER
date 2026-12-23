import { useMemo, useState } from 'react'
import { Pencil, Plus, Power, Tags, Trash2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useTextOptions } from '../hooks/useOptions'
import { usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { deleteBrand, saveBrand, type BrandInput } from '../services/catalog'
import { ServiceError, errorMessage } from '../services/errors'
import { getSettings } from '../services/settings'
import { fmtDate } from '../lib/utils'
import type { GpsBrand } from '../types'
import { Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Pagination, SearchInput, Select, ChoiceSelect, Combo, Table, Td, Textarea, Th } from '../components/ui'
import { ActiveBadge } from '../components/badges'

export function BrandForm({ brand, onClose }: { brand: GpsBrand | null; onClose: () => void }) {
  const { toast } = useApp()
  const countries = useTextOptions('countries')
  const manufacturers = useTextOptions('manufacturers')
  const [f, setF] = useState<BrandInput>({ name: brand?.name ?? '', manufacturer: brand?.manufacturer ?? '', country: brand?.country ?? '', description: brand?.description ?? '', status: brand?.status ?? 'active' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const submit = () => {
    try { saveBrand(f, brand?.id); toast(brand ? 'Brand updated' : 'Brand created', 'success'); onClose() }
    catch (e) { if (e instanceof ServiceError) setErrors(e.fields); toast(errorMessage(e), 'error') }
  }
  const set = (k: keyof BrandInput, v: string) => { setF({ ...f, [k]: v }); setErrors({ ...errors, [k]: '' }) }
  return (
    <Modal open title={brand ? 'Edit GPS brand' : 'Add GPS brand'} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>{brand ? 'Save changes' : 'Create brand'}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Brand name" required error={errors.name}><Input value={f.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} autoFocus /></Field>
        <Field label="Manufacturer" required error={errors.manufacturer}><Combo value={f.manufacturer} invalid={!!errors.manufacturer} onChange={(v) => set('manufacturer', v)} suggestions={manufacturers} placeholder="Select or type a manufacturer" /></Field>
        <Field label="Country"><ChoiceSelect value={f.country} onChange={(v) => set('country', v)} options={countries} placeholder="Select country" /></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => set('status', e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></Select></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea rows={3} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

export default function Brands() {
  const { attempt, confirm } = useApp()
  const brands = useRepo(db.brands)
  const models = useRepo(db.models)
  const devices = useRepo(db.devices)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [edit, setEdit] = useState<GpsBrand | 'new' | null>(null)
  const filtered = useMemo(() => brands.filter((b) => (!status || b.status === status) && (!q.trim() || `${b.name} ${b.manufacturer} ${b.country}`.toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => a.name.localeCompare(b.name)), [brands, q, status])
  const size = getSettings().prefs.pageSize
  const { page, setPage, pages, slice } = usePaged(filtered, size)
  return (
    <>
      <PageHeader title="GPS brands" subtitle="Manufacturers whose devices you configure." actions={<Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> Add brand</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search brands…" className="w-full sm:w-64" />
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="w-36" aria-label="Status"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></Select>
        </div>
        {filtered.length === 0 ? <EmptyState icon={<Tags />} title="No brands found" /> : (
          <>
            <Table>
              <thead><tr><Th>Brand</Th><Th>Manufacturer</Th><Th>Country</Th><Th align="right">Models</Th><Th align="right">Devices</Th><Th>Status</Th><Th>Updated</Th><Th align="right">Actions</Th></tr></thead>
              <tbody>{slice.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/70">
                  <Td><span className="font-medium text-slate-900">{b.name}</span><div className="max-w-xs truncate text-[11.5px] text-slate-400">{b.description}</div></Td>
                  <Td>{b.manufacturer}</Td><Td>{b.country || '—'}</Td>
                  <Td align="right">{models.filter((m) => m.brandId === b.id).length}</Td><Td align="right">{devices.filter((d) => d.brandId === b.id && !d.deletedAt).length}</Td>
                  <Td><ActiveBadge status={b.status} /></Td><Td className="whitespace-nowrap">{fmtDate(b.updatedAt)}</Td>
                  <Td align="right"><div className="flex justify-end">
                    <IconButton label={b.status === 'active' ? 'Deactivate' : 'Activate'} onClick={() => attempt(() => saveBrand({ ...b, status: b.status === 'active' ? 'inactive' : 'active' }, b.id), b.status === 'active' ? 'Brand deactivated' : 'Brand activated')}><Power className="h-4 w-4" /></IconButton>
                    <IconButton label="Edit" onClick={() => setEdit(b)}><Pencil className="h-4 w-4" /></IconButton>
                    <IconButton label="Delete" className="text-rose-600" onClick={async () => { if (await confirm({ title: 'Delete brand?', message: `Delete "${b.name}"? This only works when the brand has no models or devices.`, confirmLabel: 'Delete', danger: true })) attempt(() => deleteBrand(b.id), 'Brand deleted') }}><Trash2 className="h-4 w-4" /></IconButton>
                  </div></Td>
                </tr>))}</tbody>
            </Table>
            <Pagination page={page} pages={pages} total={filtered.length} onPage={setPage} pageSize={size} />
          </>
        )}
      </Card>
      {edit && <BrandForm brand={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

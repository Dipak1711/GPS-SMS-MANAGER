import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, ListFilter, Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { deleteOption, itemsOf, saveOption } from '../services/dropdowns'
import { deleteBrand, deleteModel, deleteTemplate } from '../services/catalog'
import { deleteStaff } from '../services/users'
import { deleteDevice } from '../services/devices'
import { ServiceError, errorMessage } from '../services/errors'
import { DROPDOWN_LISTS, UNIT_FIELD, UNIT_RANGE, dropdownMeta, formatChoice, type DropdownMeta } from '../lib/options'
import { cn, downloadText, toCsv } from '../lib/utils'
import type { DropdownItem, DropdownKey, GpsBrand, GpsDevice, GpsModel, User } from '../types'
import { BrandForm } from './Brands'
import { ModelForm } from './Models'
import { StaffForm } from './Users'
import { DeviceForm } from '../components/DeviceForm'
import { Badge, Button, Card, ChoiceSelect, EmptyState, Field, IconButton, Input, Modal, PageHeader, SearchInput, Table, Td, Th } from '../components/ui'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Opens a clean printable page (use "Save as PDF" in the print dialog). */
function printList(meta: Pick<DropdownMeta, 'title' | 'usedIn'>, headers: string[], rows: string[][]) {
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.write(`<!doctype html><title>${esc(meta.title)}</title><style>body{font:14px system-ui,sans-serif;padding:32px;color:#0f172a}h1{font-size:20px;margin:0 0 4px}p{color:#64748b;margin:0 0 18px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e2e8f0;padding:8px 10px;text-align:left}th{background:#f1f5f9;font-size:12px;text-transform:uppercase;letter-spacing:.04em}</style>
<h1>${esc(meta.title)}</h1><p>Used in: ${esc(meta.usedIn)}</p><table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
  w.document.close(); w.focus(); w.print()
  return true
}

function OptionForm({ meta, item, onClose }: { meta: DropdownMeta; item: DropdownItem | null; onClose: () => void }) {
  const { toast } = useApp()
  const numeric = meta.kind === 'number'
  const [text, setText] = useState(item?.label ?? '')
  const [num, setNum] = useState(item?.value !== null && item?.value !== undefined ? String(item.value) : '')
  const [err, setErr] = useState('')
  const preview = numeric && num.trim() !== '' && Number.isInteger(Number(num)) ? formatChoice(meta.unit!, Number(num)) : ''
  const submit = () => {
    try {
      saveOption(meta.key, numeric ? { value: num.trim() === '' ? null : Number(num) } : { label: text }, item?.id)
      toast(item ? `${meta.singular} updated` : `${meta.singular} added`, 'success'); onClose()
    } catch (e) {
      setErr(e instanceof ServiceError ? (Object.values(e.fields)[0] ?? e.message) : errorMessage(e))
    }
  }
  const [min, max] = numeric ? UNIT_RANGE[meta.unit!] : [0, 0]
  return (
    <Modal open size="sm" title={`${item ? 'Edit' : 'Add'} ${meta.singular.toLowerCase()}`} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>{item ? 'Save changes' : `Add ${meta.singular.toLowerCase()}`}</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); submit() }}>
        {numeric ? (
          <Field label={UNIT_FIELD[meta.unit!]} required error={err} hint={preview ? `Shown in dropdowns as “${preview}”` : `Whole number from ${min} to ${max}`}>
            <Input autoFocus type="number" min={min} max={max} value={num} invalid={!!err} onChange={(e) => { setNum(e.target.value); setErr('') }} />
          </Field>
        ) : (
          <Field label={`${meta.singular} name`} required error={err} hint="Records that already use the old name keep it.">
            <Input autoFocus value={text} invalid={!!err} maxLength={200} onChange={(e) => { setText(e.target.value); setErr('') }} />
          </Field>
        )}
      </form>
    </Modal>
  )
}

type RecKey = 'brands' | 'models' | 'templates' | 'staff' | 'devices'
const RECORDS: { key: RecKey; title: string; singular: string; usedIn: string; headers: string[]; note: string }[] = [
  { key: 'brands', title: 'GPS Brands', singular: 'Brand', usedIn: 'Brand dropdown in Models, Command Templates and Devices', headers: ['Brand name', 'Manufacturer', 'Country', 'Status'], note: 'A brand can only be deleted when it has no models or devices. Set it to Inactive in Edit to hide it from the dropdowns.' },
  { key: 'models', title: 'GPS Models', singular: 'Model', usedIn: 'Model dropdown in Command Templates and Devices', headers: ['Model name', 'Brand', 'Model number', 'Status'], note: 'A model can only be deleted when no devices or commands use it.' },
  { key: 'templates', title: 'Command Templates', singular: 'Command', usedIn: 'Command dropdown in Send SMS', headers: ['Command', 'Brand', 'Status'], note: 'Commands open on their own page. A command that is already used by requests cannot be deleted; set it to Inactive instead.' },
  { key: 'staff', title: 'Staff', singular: 'Staff member', usedIn: 'Assigned-staff dropdowns and filters', headers: ['Name', 'Designation', 'Status'], note: 'Deleting a staff member archives the account. Their history stays in the logs.' },
  { key: 'devices', title: 'GPS Devices', singular: 'Device', usedIn: 'Device dropdown in Send SMS, Queue and Conversations', headers: ['Device name', 'Vehicle', 'Customer', 'Status'], note: 'Deleting a device archives it. Its SMS history is kept.' },
]

interface RecRow { id: string; name: string; cells: ReactNode[]; text: string[]; edit: () => void; remove: () => void }

function StatusPill({ s }: { s: string }) {
  return <Badge tone={s === 'active' ? 'green' : s === 'maintenance' ? 'amber' : 'slate'} dot>{s === 'active' ? 'Active' : s === 'maintenance' ? 'Maintenance' : 'Inactive'}</Badge>
}

function RecordPanel({ kind }: { kind: RecKey }) {
  const nav = useNavigate()
  const { attempt, confirm, toast } = useApp()
  const brands = useRepo(db.brands); const models = useRepo(db.models); const templates = useRepo(db.templates)
  const users = useRepo(db.users); const devices = useRepo(db.devices)
  const [q, setQ] = useState('')
  const [form, setForm] = useState<{ item: unknown } | null>(null)
  const def = RECORDS.find((r) => r.key === kind)!
  const brandName = (id: string) => brands.find((b) => b.id === id)?.name ?? '—'
  const ask = (name: string) => confirm({ title: `Delete “${name}”?`, message: def.note, confirmLabel: 'Delete', danger: true })
  const row = (id: string, name: string, cells: ReactNode[], text: string[], edit: () => void, del: () => void): RecRow =>
    ({ id, name, cells, text, edit, remove: async () => { if (await ask(name)) attempt(del, `${def.singular} deleted`) } })

  let all: RecRow[] = []
  if (kind === 'brands') all = [...brands].sort((a, b) => a.name.localeCompare(b.name)).map((b) => row(b.id, b.name, [b.name, b.manufacturer, b.country || '—', <StatusPill key="s" s={b.status} />], [b.name, b.manufacturer, b.country, b.status], () => setForm({ item: b }), () => deleteBrand(b.id)))
  if (kind === 'models') all = [...models].sort((a, b) => a.name.localeCompare(b.name)).map((m) => row(m.id, m.name, [m.name, brandName(m.brandId), m.modelNumber, <StatusPill key="s" s={m.status} />], [m.name, brandName(m.brandId), m.modelNumber, m.status], () => setForm({ item: m }), () => deleteModel(m.id)))
  if (kind === 'templates') all = [...templates].sort((a, b) => a.name.localeCompare(b.name)).map((t) => row(t.id, t.name, [t.name, brandName(t.brandId), <StatusPill key="s" s={t.status} />], [t.name, brandName(t.brandId), t.status], () => nav(`/commands/${t.id}/edit`), () => deleteTemplate(t.id)))
  if (kind === 'staff') all = users.filter((u) => u.role === 'staff' && !u.deletedAt).sort((a, b) => a.name.localeCompare(b.name)).map((u) => row(u.id, u.name, [u.name, u.designation || '—', <StatusPill key="s" s={u.active ? 'active' : 'inactive'} />], [u.name, u.designation, u.active ? 'active' : 'inactive'], () => setForm({ item: u }), () => deleteStaff(u.id)))
  if (kind === 'devices') all = devices.filter((d) => !d.deletedAt).sort((a, b) => a.name.localeCompare(b.name)).map((d) => row(d.id, d.name, [d.name, d.vehicleNumber || '—', d.customerName || '—', <StatusPill key="s" s={d.status} />], [d.name, d.vehicleNumber, d.customerName, d.status], () => setForm({ item: d }), () => deleteDevice(d.id)))
  const rows = all.filter((r) => !q.trim() || r.text.join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  const table = rows.map((r) => r.text)
  const close = () => setForm(null)

  return (
    <Card className="min-w-0 p-5">
      <h2 className="font-display text-[20px] font-bold text-navy-900">{def.title}</h2>
      <p className="mt-0.5 text-[12.5px] text-slate-500">Used in: {def.usedIn}</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput value={q} onChange={setQ} placeholder="Search…" className="w-full sm:w-64" />
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => (kind === 'templates' ? nav('/commands/new') : setForm({ item: null }))}><Plus className="h-4 w-4" /> Add {def.singular.toLowerCase()}</Button>
          <Button variant="secondary" title="Download as CSV (opens in Excel)" onClick={() => { downloadText(`${kind}.csv`, toCsv(def.headers, table)); toast(`Exported ${table.length} entries`, 'success') }}><Download className="h-4 w-4" /> Excel</Button>
          <Button variant="secondary" onClick={() => { if (!printList(def, def.headers, table)) toast('Allow pop-ups for this site to print or save as PDF', 'error') }}><Printer className="h-4 w-4" /> PDF</Button>
        </div>
      </div>
      <div className="mt-4">
        {rows.length === 0 ? <EmptyState icon={<ListFilter />} title={q ? 'No matching entries' : `No ${def.title.toLowerCase()} yet`} message={q ? 'Try a different search.' : `Use “Add ${def.singular.toLowerCase()}” to create the first one.`} /> : (
          <Table>
            <thead><tr>{def.headers.map((h) => <Th key={h}>{h}</Th>)}<Th align="right">Actions</Th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                {r.cells.map((c, i) => <Td key={i} className={i === 0 ? 'font-medium text-slate-800' : undefined}>{c}</Td>)}
                <Td align="right"><div className="flex justify-end">
                  <IconButton label="Edit" onClick={r.edit}><Pencil className="h-4 w-4" /></IconButton>
                  <IconButton label="Delete" onClick={r.remove}><Trash2 className="h-4 w-4" /></IconButton>
                </div></Td>
              </tr>))}
            </tbody>
          </Table>
        )}
      </div>
      <p className="mt-3 text-[12px] text-slate-500">{def.note}</p>
      {form && kind === 'brands' && <BrandForm brand={form.item as GpsBrand | null} onClose={close} />}
      {form && kind === 'models' && <ModelForm model={form.item as GpsModel | null} defaultBrand="" onClose={close} />}
      {form && kind === 'staff' && <StaffForm user={form.item as User | null} onClose={close} />}
      {form && kind === 'devices' && <DeviceForm device={form.item as GpsDevice | null} onClose={close} />}
    </Card>
  )
}

export default function DropdownLists() {
  const { attempt, confirm, toast } = useApp()
  const all = useRepo(db.dropdowns)
  const brandsAll = useRepo(db.brands); const modelsAll = useRepo(db.models); const templatesAll = useRepo(db.templates)
  const usersAll = useRepo(db.users); const devicesAll = useRepo(db.devices)
  const [sel, setSel] = useState<DropdownKey | RecKey>('countries')
  const [q, setQ] = useState('')
  const [form, setForm] = useState<{ item: DropdownItem | null } | null>(null)
  const recKind = RECORDS.some((r) => r.key === sel) ? (sel as RecKey) : null
  const meta = dropdownMeta(recKind ? 'countries' : (sel as DropdownKey))
  const recCounts: Record<RecKey, number> = { brands: brandsAll.length, models: modelsAll.length, templates: templatesAll.length, staff: usersAll.filter((u) => u.role === 'staff' && !u.deletedAt).length, devices: devicesAll.filter((d) => !d.deletedAt).length }
  const numeric = meta.kind === 'number'
  const counts = useMemo(() => Object.fromEntries(DROPDOWN_LISTS.map((l) => [l.key, all.filter((i) => i.list === l.key).length])) as Record<DropdownKey, number>, [all])
  const rows = useMemo(() => itemsOf(meta.key).filter((i) => !q.trim() || i.label.toLowerCase().includes(q.trim().toLowerCase())), [all, meta.key, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const headers = numeric ? ['Display name', UNIT_FIELD[meta.unit!]] : [`${meta.singular} name`]
  const table = rows.map((i) => (numeric ? [i.label, String(i.value)] : [i.label]))
  const pick = (k: DropdownKey | RecKey) => { setSel(k); setQ('') }

  return (
    <>
      <PageHeader title="Drop-down Lists" subtitle="Manage the choices that appear in dropdown fields across the app. Changes apply immediately." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
        <div className="lg:hidden"><ChoiceSelect value={sel} onChange={pick} options={[...DROPDOWN_LISTS.map((l) => [l.key, `${l.title} (${counts[l.key]})`] as [DropdownKey | RecKey, string]), ...RECORDS.map((r) => [r.key, `${r.title} (${recCounts[r.key]})`] as [DropdownKey | RecKey, string])]} /></div>
        <Card className="hidden self-start p-2 lg:block">
          <nav aria-label="Drop-down lists">
            {([['Simple lists', DROPDOWN_LISTS.map((l) => ({ key: l.key as DropdownKey | RecKey, title: l.title, n: counts[l.key] }))], ['Linked records', RECORDS.map((r) => ({ key: r.key as DropdownKey | RecKey, title: r.title, n: recCounts[r.key] }))]] as const).map(([group, items]) => (
              <div key={group} className="mb-1 last:mb-0">
                <p className="px-3.5 pb-1 pt-2.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{group}</p>
                {items.map((l) => (
                  <button key={l.key} onClick={() => pick(l.key)} aria-current={l.key === sel}
                    className={cn('flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-[14px] transition', l.key === sel ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-700 hover:bg-slate-50')}>
                    <span className="truncate">{l.title}</span>
                    <span className={cn('grid h-5 min-w-6 place-items-center rounded-full px-1.5 text-[11px] font-bold', l.key === sel ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500')}>{l.n}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </Card>

        {recKind ? <RecordPanel key={recKind} kind={recKind} /> : (
        <Card className="min-w-0 p-5">
          <h2 className="font-display text-[20px] font-bold text-navy-900">{meta.title}</h2>
          <p className="mt-0.5 text-[12.5px] text-slate-500">Used in: {meta.usedIn}</p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <SearchInput value={q} onChange={setQ} placeholder="Search…" className="w-full sm:w-64" />
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setForm({ item: null })}><Plus className="h-4 w-4" /> Add {meta.singular.toLowerCase()}</Button>
              <Button variant="secondary" title="Download as CSV (opens in Excel)" onClick={() => { downloadText(`${meta.key}.csv`, toCsv(headers, table)); toast(`Exported ${table.length} entries`, 'success') }}><Download className="h-4 w-4" /> Excel</Button>
              <Button variant="secondary" onClick={() => { if (!printList(meta, headers, table)) toast('Allow pop-ups for this site to print or save as PDF', 'error') }}><Printer className="h-4 w-4" /> PDF</Button>
            </div>
          </div>
          <div className="mt-4">
            {rows.length === 0 ? (
              <EmptyState icon={<ListFilter />} title={q ? 'No matching entries' : `No ${meta.title.toLowerCase()} yet`} message={q ? 'Try a different search.' : `Use “Add ${meta.singular.toLowerCase()}” to create the first one.`} />
            ) : (
              <Table>
                <thead><tr>{headers.map((h) => <Th key={h}>{h}</Th>)}<Th align="right">Actions</Th></tr></thead>
                <tbody>{rows.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50/70">
                    <Td className="font-medium text-slate-800">{i.label}</Td>
                    {numeric && <Td>{i.value}</Td>}
                    <Td align="right"><div className="flex justify-end">
                      <IconButton label="Edit" onClick={() => setForm({ item: i })}><Pencil className="h-4 w-4" /></IconButton>
                      <IconButton label="Delete" onClick={async () => {
                        if (await confirm({ title: `Delete “${i.label}”?`, message: 'It will no longer appear in the dropdown. Records that already use it keep their value.', confirmLabel: 'Delete', danger: true })) attempt(() => deleteOption(i.id), 'Entry deleted')
                      }}><Trash2 className="h-4 w-4" /></IconButton>
                    </div></Td>
                  </tr>))}
                </tbody>
              </Table>
            )}
          </div>
        </Card>
        )}
      </div>
      {form && <OptionForm meta={meta} item={form.item} onClose={() => setForm(null)} />}
    </>
  )
}

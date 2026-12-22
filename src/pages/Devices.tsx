import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Cpu, Download, Pencil, Plus, Send, Trash2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { can, visibleDevices } from '../services/access'
import { deleteDevice, isDeviceOnline } from '../services/devices'
import { getSettings } from '../services/settings'
import { downloadText, fmtDate, formatPhone, toCsv } from '../lib/utils'
import { Button, Card, EmptyState, IconButton, PageHeader, Pagination, SearchInput, Select, Table, Td, Th } from '../components/ui'
import { DeviceStatusBadge, OnlineBadge } from '../components/badges'
import { DeviceForm } from '../components/DeviceForm'
import type { GpsDevice } from '../types'

export default function Devices() {
  const { user, attempt, confirm } = useApp()
  const nav = useNavigate()
  const all = useRepo(db.devices)
  const brands = useRepo(db.brands)
  const models = useRepo(db.models)
  const users = useRepo(db.users)
  useRepo(db.settings)
  const [q, setQ] = useState('')
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [status, setStatus] = useState('')
  const [staff, setStaff] = useState('')
  const [editing, setEditing] = useState<GpsDevice | null | 'new'>(null)

  const settings = getSettings()
  const mine = useMemo(() => (user ? visibleDevices(user) : []), [user, all])
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return mine
      .filter((d) => !brand || d.brandId === brand)
      .filter((d) => !model || d.modelId === model)
      .filter((d) => !status || d.status === status)
      .filter((d) => !staff || (staff === '_none' ? !d.assignedStaffId : d.assignedStaffId === staff))
      .filter((d) => !s || [d.name, d.imei, d.mobile, d.vehicleNumber, d.customerName].some((v) => v.toLowerCase().includes(s)))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [mine, q, brand, model, status, staff])
  const { page, setPage, pages, slice } = usePaged(filtered, settings.prefs.pageSize)
  if (!user) return null
  const manage = can(user, 'devices.manage')
  const nameOf = (id: string | null) => (id ? users.find((u) => u.id === id)?.name ?? '—' : 'Unassigned')

  const exportCsv = () => {
    downloadText('gps-devices.csv', toCsv(
      ['Name', 'IMEI', 'Brand', 'Model', 'Mobile', 'Vehicle', 'Customer', 'Installed', 'Status', 'Assigned staff'],
      filtered.map((d) => [d.name, d.imei, brands.find((b) => b.id === d.brandId)?.name, models.find((m) => m.id === d.modelId)?.name, d.mobile, d.vehicleNumber, d.customerName, d.installationDate, d.status, nameOf(d.assignedStaffId)]),
    ))
  }

  return (
    <>
      <PageHeader title="GPS devices" subtitle={`${mine.length} device(s) ${user.role === 'super_admin' || can(user, 'devices.view_all') ? 'registered' : 'assigned to you'}`}
        actions={<><Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" /> Export CSV</Button>{manage && <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Add device</Button>}</>} />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search name, IMEI, mobile, vehicle…" className="w-full sm:w-72" />
          <Select value={brand} onChange={(e) => { setBrand(e.target.value); setModel(''); setPage(1) }} className="w-36" aria-label="Brand"><option value="">All brands</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
          <Select value={model} onChange={(e) => { setModel(e.target.value); setPage(1) }} className="w-40" aria-label="Model"><option value="">All models</option>{models.filter((m) => !brand || m.brandId === brand).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="w-36" aria-label="Status"><option value="">All statuses</option><option value="active">Active</option><option value="maintenance">Maintenance</option><option value="inactive">Inactive</option></Select>
          {(user.role === 'super_admin' || can(user, 'devices.view_all')) && (
            <Select value={staff} onChange={(e) => { setStaff(e.target.value); setPage(1) }} className="w-40" aria-label="Staff"><option value="">All staff</option><option value="_none">Unassigned</option>{users.filter((u) => u.role === 'staff' && !u.deletedAt).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
          )}
        </div>
        {filtered.length === 0 ? (
          <EmptyState icon={<Cpu />} title="No devices found" message={mine.length ? 'No device matches the current filters.' : 'No devices are available to you yet.'} action={manage && !mine.length ? <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Add device</Button> : undefined} />
        ) : (
          <>
            <Table>
              <thead><tr><Th>Device</Th><Th>Brand / model</Th><Th>Mobile</Th><Th>Vehicle</Th><Th>Customer</Th><Th>Connectivity</Th><Th>Status</Th><Th>Staff</Th><Th align="right">Actions</Th></tr></thead>
              <tbody>
                {slice.map((d) => (
                  <tr key={d.id} className="cursor-pointer hover:bg-slate-50/70" onClick={() => nav(`/devices/${d.id}`)}>
                    <Td><span className="font-medium text-slate-900">{d.name}</span><div className="font-mono text-[11px] text-slate-400">{d.imei}</div></Td>
                    <Td>{brands.find((b) => b.id === d.brandId)?.name}<div className="text-[11.5px] text-slate-400">{models.find((m) => m.id === d.modelId)?.name}</div></Td>
                    <Td className="whitespace-nowrap">{formatPhone(d.mobile)}</Td>
                    <Td>{d.vehicleNumber}</Td>
                    <Td>{d.customerName}<div className="text-[11.5px] text-slate-400">Installed {fmtDate(d.installationDate)}</div></Td>
                    <Td><OnlineBadge online={isDeviceOnline(d, settings.prefs.onlineWindowHours)} /></Td>
                    <Td><DeviceStatusBadge status={d.status} /></Td>
                    <Td>{nameOf(d.assignedStaffId)}</Td>
                    <Td align="right">
                      <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                        {can(user, 'sms.send') && d.status === 'active' && <IconButton label="Send command" className="text-brand-600" onClick={() => nav(`/sms/send?device=${d.id}`)}><Send className="h-4 w-4" /></IconButton>}
                        {manage && <IconButton label="Edit" onClick={() => setEditing(d)}><Pencil className="h-4 w-4" /></IconButton>}
                        {manage && <IconButton label="Delete" className="text-rose-600" onClick={async () => { if (await confirm({ title: 'Delete device?', message: `${d.name} will be archived and removed from lists. Its SMS history is retained for audit.`, confirmLabel: 'Delete device', danger: true })) attempt(() => deleteDevice(d.id), 'Device deleted (history retained)') }}><Trash2 className="h-4 w-4" /></IconButton>}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pages={pages} total={filtered.length} onPage={setPage} pageSize={settings.prefs.pageSize} />
          </>
        )}
      </Card>
      {editing && <DeviceForm device={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

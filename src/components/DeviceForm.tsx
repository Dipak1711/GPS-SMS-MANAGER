import { useState } from 'react'
import { useTextOptions } from '../hooks/useOptions'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { saveDevice, validateDevice, type DeviceInput } from '../services/devices'
import { can, isAdmin } from '../services/access'
import { ServiceError, errorMessage } from '../services/errors'
import type { GpsDevice } from '../types'
import { Button, Combo, Field, Input, Modal, Select, Textarea } from './ui'

const empty = (): DeviceInput => ({
  name: '', imei: '', brandId: '', modelId: '', mobile: '', vehicleNumber: '', customerName: '',
  installationDate: new Date().toISOString().slice(0, 10), status: 'active', assignedStaffId: null, notes: '',
})

export function DeviceForm({ device, onClose, onSaved }: { device?: GpsDevice | null; onClose: () => void; onSaved?: (d: GpsDevice) => void }) {
  const { user, toast } = useApp()
  const customers = useTextOptions('customers')
  const brands = useRepo(db.brands)
  const models = useRepo(db.models)
  const users = useRepo(db.users)
  const [f, setF] = useState<DeviceInput>(() => (device ? {
    name: device.name, imei: device.imei, brandId: device.brandId, modelId: device.modelId, mobile: device.mobile, vehicleNumber: device.vehicleNumber,
    customerName: device.customerName, installationDate: device.installationDate, status: device.status, assignedStaffId: device.assignedStaffId, notes: device.notes,
  } : { ...empty(), assignedStaffId: user && !can(user, 'devices.view_all') ? user.id : null }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof DeviceInput>(k: K, v: DeviceInput[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }))
  }
  const brandModels = models.filter((m) => m.brandId === f.brandId && (m.status === 'active' || m.id === device?.modelId))
  const canAssign = !!user && (isAdmin(user) || can(user, 'devices.view_all'))

  const submit = () => {
    const v = validateDevice(f, device?.id)
    if (Object.keys(v).length) { setErrors(v); return }
    setBusy(true)
    try {
      const saved = saveDevice(f, device?.id)
      toast(device ? 'Device updated' : 'Device registered', 'success')
      onSaved?.(saved)
      onClose()
    } catch (e) {
      if (e instanceof ServiceError) setErrors(e.fields)
      toast(errorMessage(e), 'error')
    } finally { setBusy(false) }
  }

  return (
    <Modal open size="lg" title={device ? `Edit device — ${device.name}` : 'Register GPS device'} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={submit}>{device ? 'Save changes' : 'Register device'}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Device name" required error={errors.name}><Input value={f.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Sahyadri Truck 01" /></Field>
        <Field label="IMEI number" required error={errors.imei} hint="15 digits"><Input value={f.imei} invalid={!!errors.imei} inputMode="numeric" maxLength={15} onChange={(e) => set('imei', e.target.value.replace(/\D/g, ''))} className="font-mono" /></Field>
        <Field label="GPS brand" required error={errors.brandId}>
          <Select value={f.brandId} invalid={!!errors.brandId} onChange={(e) => { set('brandId', e.target.value); set('modelId', '') }}>
            <option value="">Select brand…</option>
            {brands.filter((b) => b.status === 'active' || b.id === device?.brandId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
        <Field label="GPS model" required error={errors.modelId}>
          <Select value={f.modelId} invalid={!!errors.modelId} disabled={!f.brandId} onChange={(e) => set('modelId', e.target.value)}>
            <option value="">{f.brandId ? 'Select model…' : 'Select a brand first'}</option>
            {brandModels.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.modelNumber})</option>)}
          </Select>
        </Field>
        <Field label="SIM / device mobile number" required error={errors.mobile} hint="Indian mobile number, e.g. 9000100010"><Input value={f.mobile} invalid={!!errors.mobile} onChange={(e) => set('mobile', e.target.value)} placeholder="+91 90001 00010" /></Field>
        <Field label="Vehicle number" required error={errors.vehicleNumber}><Input value={f.vehicleNumber} invalid={!!errors.vehicleNumber} onChange={(e) => set('vehicleNumber', e.target.value.toUpperCase())} placeholder="MH12AB1234" /></Field>
        <Field label="Customer name" required error={errors.customerName}><Combo value={f.customerName} invalid={!!errors.customerName} onChange={(v) => set('customerName', v)} suggestions={customers} placeholder="Select existing or type new customer" /></Field>
        <Field label="Installation date" required error={errors.installationDate}><Input type="date" value={f.installationDate} invalid={!!errors.installationDate} onChange={(e) => set('installationDate', e.target.value)} /></Field>
        <Field label="Device status" required>
          <Select value={f.status} onChange={(e) => set('status', e.target.value as DeviceInput['status'])}>
            <option value="active">Active</option><option value="maintenance">Maintenance</option><option value="inactive">Inactive</option>
          </Select>
        </Field>
        {canAssign ? (
          <Field label="Assigned staff" error={errors.assignedStaffId}>
            <Select value={f.assignedStaffId ?? ''} onChange={(e) => set('assignedStaffId', e.target.value || null)}>
              <option value="">Unassigned</option>
              {users.filter((u) => u.role === 'staff' && u.active && !u.deletedAt).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Select>
          </Field>
        ) : <Field label="Assigned staff"><Input value={user?.name ?? ''} disabled /></Field>}
        <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

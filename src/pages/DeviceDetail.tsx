import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Send, Trash2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { can, canSeeDevice, canSeeTransaction } from '../services/access'
import { deleteDevice, isDeviceOnline } from '../services/devices'
import { getSettings } from '../services/settings'
import { fmtDate, fmtDateTime, formatPhone, timeAgo } from '../lib/utils'
import { Card, CardHeader, EmptyState, KeyValue, PageHeader, Pagination, Table, Tabs, Td, Th, Button } from '../components/ui'
import { ConfigBadge, DeviceStatusBadge, OnlineBadge, QueueBadge } from '../components/badges'
import { ChatThread } from '../components/Chat'
import { DeviceForm } from '../components/DeviceForm'
import { TxDetail } from '../components/TxDetail'

type Tab = 'overview' | 'sms' | 'chat' | 'config'

export default function DeviceDetail() {
  const { id } = useParams()
  const { user, attempt, confirm } = useApp()
  const nav = useNavigate()
  const devices = useRepo(db.devices)
  const txs = useRepo(db.sms)
  const users = useRepo(db.users)
  useRepo(db.settings); useRepo(db.models); useRepo(db.brands)
  const [tab, setTab] = useState<Tab>('overview')
  const [edit, setEdit] = useState(false)
  const [openTx, setOpenTx] = useState<string | null>(null)
  const device = devices.find((d) => d.id === id && !d.deletedAt)
  const history = device && user ? txs.filter((t) => t.deviceId === device.id && canSeeTransaction(user, t)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : []
  const cfg = history.filter((t) => t.configResult === 'success')
  const pg = usePaged(history, 8)
  const pc = usePaged(cfg, 8)

  if (!user) return null
  if (!device || !canSeeDevice(user, device)) {
    return <EmptyState title="Device not found" message="It may have been deleted or you may not have access." action={<Link to="/devices" className="text-[13px] font-medium text-brand-700 hover:underline">← Back to devices</Link>} />
  }
  const brand = db.brands.get(device.brandId)
  const model = db.models.get(device.modelId)
  const manage = can(user, 'devices.manage')
  const online = isDeviceOnline(device, getSettings().prefs.onlineWindowHours)

  return (
    <>
      <Link to="/devices" className="mb-2 inline-flex items-center gap-1 text-[12.5px] text-slate-500 hover:text-slate-800"><ArrowLeft className="h-3.5 w-3.5" /> All devices</Link>
      <PageHeader title={device.name} subtitle={<span className="inline-flex flex-wrap items-center gap-2">{device.vehicleNumber} · {formatPhone(device.mobile)} <DeviceStatusBadge status={device.status} /> <OnlineBadge online={online} /></span>}
        actions={<>
          {can(user, 'sms.send') && device.status === 'active' && <Button onClick={() => nav(`/sms/send?device=${device.id}`)}><Send className="h-4 w-4" /> Send command</Button>}
          {manage && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" /> Edit</Button>}
          {manage && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete device?', message: `${device.name} will be archived. SMS history is retained.`, confirmLabel: 'Delete device', danger: true }) && await attempt(() => deleteDevice(device.id), 'Device deleted (history retained)')) nav('/devices') }}><Trash2 className="h-4 w-4" /> Delete</Button>}
        </>} />

      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'overview', label: 'Overview' }, { key: 'sms', label: `SMS history (${history.length})` },
        { key: 'chat', label: 'Conversation' }, { key: 'config', label: `Configuration history (${cfg.length})` },
      ]} />

      <div className="mt-4">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Device information" />
              <div className="p-5"><KeyValue items={[
                ['Device name', device.name], ['IMEI', <span key="i" className="font-mono">{device.imei}</span>],
                ['GPS brand', brand?.name], ['GPS model', model ? `${model.name} (${model.modelNumber})` : '—'],
                ['SIM / mobile number', formatPhone(device.mobile)], ['Vehicle number', device.vehicleNumber],
                ['Customer', device.customerName], ['Installation date', fmtDate(device.installationDate)],
                ['Assigned staff', users.find((u) => u.id === device.assignedStaffId)?.name ?? 'Unassigned'],
                ['Last seen', device.lastSeenAt ? `${fmtDateTime(device.lastSeenAt)} (${timeAgo(device.lastSeenAt)})` : 'Never'],
                ['Notes', device.notes],
              ]} /></div>
            </Card>
            <Card>
              <CardHeader title="Model details" />
              <div className="space-y-3 p-5 text-[13px]">
                <div><p className="text-[11.5px] font-medium uppercase tracking-wide text-slate-400">Response format</p><p className="mt-0.5 text-slate-700">{model?.responseFormat || '—'}</p></div>
                <div><p className="text-[11.5px] font-medium uppercase tracking-wide text-slate-400">Default configuration</p><p className="mt-0.5 font-mono text-[12px] text-slate-700">{model?.defaultConfig || '—'}</p></div>
                <div><p className="text-[11.5px] font-medium uppercase tracking-wide text-slate-400">Supported commands</p>
                  <ul className="mt-1 list-disc pl-4 text-slate-700">{db.templates.filter((t) => t.modelIds.includes(device.modelId) && t.status === 'active').map((t) => <li key={t.id}>{t.name}</li>)}</ul></div>
              </div>
            </Card>
          </div>
        )}

        {tab === 'sms' && (
          <Card>
            {history.length === 0 ? <EmptyState title="No SMS history" message="Commands sent to this device will be listed here." /> : (
              <>
                <Table>
                  <thead><tr><Th>SMS</Th><Th>Created</Th><Th>Command</Th><Th>Staff</Th><Th>Status</Th><Th>Config</Th></tr></thead>
                  <tbody>{pg.slice.map((t) => (
                    <tr key={t.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenTx(t.id)}>
                      <Td className="font-mono text-[12px] text-brand-700">{t.id}</Td><Td className="whitespace-nowrap">{fmtDateTime(t.createdAt)}</Td><Td>{t.commandName}<div className="max-w-xs truncate font-mono text-[11px] text-slate-400">{t.content}</div></Td>
                      <Td>{t.staffName}</Td><Td><QueueBadge status={t.queueStatus} /></Td><Td><ConfigBadge result={t.configResult} /></Td>
                    </tr>))}</tbody>
                </Table>
                <Pagination page={pg.page} pages={pg.pages} total={history.length} onPage={pg.setPage} pageSize={8} />
              </>
            )}
          </Card>
        )}

        {tab === 'chat' && <Card className="overflow-hidden"><ChatThread deviceId={device.id} onOpenTx={setOpenTx} className="h-[480px]" /></Card>}

        {tab === 'config' && (
          <Card>
            <CardHeader title="Successful configuration changes" subtitle="Only commands confirmed by a matching GPS reply are listed." />
            {cfg.length === 0 ? <EmptyState title="No confirmed configuration yet" /> : (
              <>
                <Table>
                  <thead><tr><Th>Date</Th><Th>Command</Th><Th>Parameters</Th><Th>GPS reply</Th><Th>By</Th></tr></thead>
                  <tbody>{pc.slice.map((t) => (
                    <tr key={t.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenTx(t.id)}>
                      <Td className="whitespace-nowrap">{fmtDateTime(t.repliedAt ?? t.createdAt)}</Td><Td className="font-medium">{t.commandName}</Td>
                      <Td className="font-mono text-[11.5px]">{Object.entries(t.params).map(([k, v]) => `${k}=${v}`).join(', ') || '—'}</Td>
                      <Td className="font-mono text-[11.5px]">{t.gpsReply}</Td><Td>{t.staffName}</Td>
                    </tr>))}</tbody>
                </Table>
                <Pagination page={pc.page} pages={pc.pages} total={cfg.length} onPage={pc.setPage} pageSize={8} />
              </>
            )}
          </Card>
        )}
      </div>
      {edit && <DeviceForm device={device} onClose={() => setEdit(false)} />}
      <TxDetail id={openTx} onClose={() => setOpenTx(null)} />
    </>
  )
}

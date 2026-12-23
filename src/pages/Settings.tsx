import { useState } from 'react'
import { Database, Download, RotateCcw } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useNumberOptions } from '../hooks/useOptions'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { exportAll } from '../services/storage/storage'
import { getSettings, saveSettings } from '../services/settings'
import { resetDemoData } from '../services/bootstrap'
import { AUTO_RULES } from '../simulation/scenario'
import { downloadText } from '../lib/utils'
import type { AppSettings, SimScenario } from '../types'
import { Badge, Button, Card, CardHeader, Field, Input, ChoiceSelect, PageHeader, Select, SimTag, Switch, Tabs, Table, Td, Th } from '../components/ui'

type Tab = 'company' | 'prefs' | 'sim' | 'data'

export default function Settings() {
  const { attempt, confirm, toast } = useApp()
  const onlineWindows = useNumberOptions('online_windows')
  const timeouts = useNumberOptions('reply_timeouts')
  const retries = useNumberOptions('retry_limits')
  useRepo(db.settings)
  const [tab, setTab] = useState<Tab>('company')
  const [s, setS] = useState<AppSettings>(() => structuredClone(getSettings()))
  const save = (area: string) => attempt(() => saveSettings(s, area), `${area[0].toUpperCase() + area.slice(1)} settings saved`)
  const num = (v: string, d: number) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d)
  const counts = [['Users', db.users.list().length], ['GPS devices', db.devices.list().length], ['SMS transactions', db.sms.list().length], ['Messages', db.messages.list().length], ['Activity logs', db.activity.list().length]] as const

  return (
    <>
      <PageHeader title="Settings" subtitle="Company details, preferences, gateway behaviour and data management." />
      <Card>
        <div className="px-4 pt-2"><Tabs value={tab} onChange={setTab} tabs={[{ key: 'company', label: 'Company' }, { key: 'prefs', label: 'Preferences' }, { key: 'sim', label: 'SMS simulation' }, { key: 'data', label: 'Demo data' }]} /></div>
        <div className="p-5">
          {tab === 'company' && (
            <div className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Company name" className="sm:col-span-2"><Input value={s.company.name} onChange={(e) => setS({ ...s, company: { ...s.company, name: e.target.value } })} /></Field>
              <Field label="Address" className="sm:col-span-2"><Input value={s.company.address} onChange={(e) => setS({ ...s, company: { ...s.company, address: e.target.value } })} /></Field>
              <Field label="Support email"><Input value={s.company.email} onChange={(e) => setS({ ...s, company: { ...s.company, email: e.target.value } })} /></Field>
              <Field label="Phone"><Input value={s.company.phone} onChange={(e) => setS({ ...s, company: { ...s.company, phone: e.target.value } })} /></Field>
              <Field label="GSTIN / registration"><Input value={s.company.gstin} onChange={(e) => setS({ ...s, company: { ...s.company, gstin: e.target.value } })} /></Field>
              <div className="sm:col-span-2"><Button onClick={() => { if (!s.company.name.trim()) { toast('Company name is required', 'error'); return } save('company') }}>Save company settings</Button></div>
            </div>
          )}

          {tab === 'prefs' && (
            <div className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Rows per page"><Select value={s.prefs.pageSize} onChange={(e) => setS({ ...s, prefs: { ...s.prefs, pageSize: Number(e.target.value) } })}>{[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
              <Field label="Device “online” window (hours)" hint="A device is online if it replied within this time"><ChoiceSelect value={s.prefs.onlineWindowHours} onChange={(v) => setS({ ...s, prefs: { ...s.prefs, onlineWindowHours: Number(v) } })} options={onlineWindows} /></Field>
              <div className="sm:col-span-2"><Button onClick={() => save('preferences')}>Save preferences</Button></div>
            </div>
          )}

          {tab === 'sim' && (
            <div className="space-y-6">
              <div className="flex items-center gap-2"><SimTag /><p className="text-[12.5px] text-slate-500">These settings only affect the simulated gateway and devices.</p></div>
              <div className="grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Scenario" className="lg:col-span-3">
                  <Select value={s.sim.scenario} onChange={(e) => setS({ ...s, sim: { ...s.sim, scenario: e.target.value as SimScenario } })}>
                    <option value="auto">Automatic — outcome depends on device number (deterministic)</option>
                    <option value="all_success">Everything succeeds</option>
                    <option value="sms_fail">Every SMS submission fails</option>
                    <option value="no_reply">SMS sent, GPS never replies (timeout)</option>
                    <option value="config_fail">SMS sent, GPS replies with an error</option>
                  </Select>
                </Field>
                <Field label="Gateway send time (ms)"><Input type="number" min={200} value={s.sim.sendDelayMs} onChange={(e) => setS({ ...s, sim: { ...s.sim, sendDelayMs: Math.max(200, num(e.target.value, 2500)) } })} /></Field>
                <Field label="“Sent” display time (ms)"><Input type="number" min={0} value={s.sim.sentDwellMs} onChange={(e) => setS({ ...s, sim: { ...s.sim, sentDwellMs: Math.max(0, num(e.target.value, 1200)) } })} /></Field>
                <Field label="GPS reply delay (ms)"><Input type="number" min={200} value={s.sim.replyDelayMs} onChange={(e) => setS({ ...s, sim: { ...s.sim, replyDelayMs: Math.max(200, num(e.target.value, 4000)) } })} /></Field>
                <Field label="Default reply timeout (s)" hint="Used for new commands"><ChoiceSelect value={s.sim.defaultTimeoutSec} onChange={(v) => setS({ ...s, sim: { ...s.sim, defaultTimeoutSec: Number(v) } })} options={timeouts} /></Field>
                <Field label="Max retries per request"><ChoiceSelect value={s.sim.maxRetries} onChange={(v) => setS({ ...s, sim: { ...s.sim, maxRetries: Number(v) } })} options={retries} /></Field>
                <Field label="Auto-retry delay (ms)"><Input type="number" min={1000} value={s.sim.retryDelayMs} onChange={(e) => setS({ ...s, sim: { ...s.sim, retryDelayMs: Math.max(1000, num(e.target.value, 5000)) } })} /></Field>
                <label className="flex items-center gap-3 text-[13px] text-slate-700 lg:col-span-3"><Switch checked={s.sim.autoRetry} label="Auto retry" onChange={(v) => setS({ ...s, sim: { ...s.sim, autoRetry: v } })} /> Automatically retry failed SMS submissions (up to the max retries)</label>
                <div className="lg:col-span-3"><Button onClick={() => save('simulation')}>Save simulation settings</Button></div>
              </div>
              <div>
                <h3 className="mb-2 text-[14px] font-semibold text-slate-900">Automatic scenario rules (deterministic test cases)</h3>
                <p className="mb-3 text-[12.5px] text-slate-500">In “Automatic” mode the outcome is decided by the <strong>last digit of the GPS device’s mobile number</strong>, so every test can be repeated exactly.</p>
                <div className="overflow-hidden rounded-lg border border-slate-200"><Table><thead><tr><Th>Rule</Th><Th>Simulated result</Th></tr></thead>
                  <tbody>{AUTO_RULES.map((r) => <tr key={r.digit}><Td className="whitespace-nowrap font-medium">{r.title}</Td><Td>{r.effect}</Td></tr>)}</tbody></Table></div>
              </div>
            </div>
          )}

          {tab === 'data' && (
            <div className="max-w-3xl space-y-6">
              <div><CardHeader title={<span className="flex items-center gap-2"><Database className="h-4 w-4 text-slate-400" /> Stored in this browser</span>} />
                <div className="mt-3 flex flex-wrap gap-2">{counts.map(([l, n]) => <Badge key={l} tone="blue">{l}: {n}</Badge>)}</div>
                <p className="mt-3 text-[12.5px] text-slate-500">All data lives in LocalStorage on this computer. Clearing browser data erases it; nothing is sent to any server.</p></div>
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => { downloadText(`gps-sms-manager-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(exportAll(), null, 2), 'application/json'); toast('Backup downloaded', 'success') }}><Download className="h-4 w-4" /> Export JSON backup</Button>
                <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Restore original data?', message: 'This erases ALL current data (staff, devices, SMS history, logs, settings) and restores the original sample dataset. This cannot be undone.', confirmLabel: 'Reset everything', danger: true })) { if (await attempt(() => resetDemoData(), 'Original data restored')) setS(structuredClone(getSettings())) } }}><RotateCcw className="h-4 w-4" /> Restore original data</Button>
              </div>
            </div>
          )}
        </div>
      </Card>
    </>
  )
}

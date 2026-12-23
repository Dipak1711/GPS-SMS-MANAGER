import { useState } from 'react'
import { Check, KeyRound, UserCircle } from 'lucide-react'
import { useTextOptions } from '../hooks/useOptions'
import { useApp } from '../context/AppContext'
import { useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { changeOwnPassword, updateProfile } from '../services/users'
import { ServiceError, errorMessage } from '../services/errors'
import { ALL_PERMISSIONS } from '../types'
import { fmtDateTime } from '../lib/utils'
import { Badge, Button, Card, CardHeader, Field, Input, ChoiceSelect, PageHeader } from '../components/ui'

export default function Profile() {
  const { user, toast } = useApp()
  const designations = useTextOptions('designations')
  const logs = useRepo(db.activity)
  const [f, setF] = useState({ name: user?.name ?? '', email: user?.email ?? '', phone: user?.phone ?? '', designation: user?.designation ?? '' })
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({})
  if (!user) return null
  const mine = logs.filter((l) => l.userId === user.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8)

  const saveProfile = () => {
    try { updateProfile(f); setErrors({}); toast('Profile updated', 'success') }
    catch (e) { if (e instanceof ServiceError) setErrors(e.fields); toast(errorMessage(e), 'error') }
  }
  const savePw = async () => {
    if (pw.next !== pw.confirm) { setPwErrors({ confirm: 'Passwords do not match' }); return }
    try { await changeOwnPassword(pw.current, pw.next); setPw({ current: '', next: '', confirm: '' }); setPwErrors({}); toast('Password changed', 'success') }
    catch (e) { if (e instanceof ServiceError) setPwErrors(e.fields); toast(errorMessage(e), 'error') }
  }

  return (
    <>
      <PageHeader title="My profile" subtitle={`${user.role === 'super_admin' ? 'Super Admin' : 'Staff'} · username ${user.username}`} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><UserCircle className="h-4 w-4 text-slate-400" /> Profile details</span>} />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <Field label="Full name" required error={errors.name}><Input value={f.name} invalid={!!errors.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Designation"><ChoiceSelect value={f.designation} onChange={(v) => setF({ ...f, designation: v })} options={designations} placeholder="Select designation" /></Field>
            <Field label="Email" required error={errors.email}><Input value={f.email} invalid={!!errors.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Button onClick={saveProfile}><Check className="h-4 w-4" /> Save profile</Button></div>
          </div>
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-slate-400" /> Change password</span>} />
          <div className="space-y-4 p-5">
            <Field label="Current password" error={pwErrors.current}><Input type="password" value={pw.current} invalid={!!pwErrors.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
            <Field label="New password" error={pwErrors.next} hint="Min 8 characters with letters and digits"><Input type="password" value={pw.next} invalid={!!pwErrors.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
            <Field label="Confirm new password" error={pwErrors.confirm}><Input type="password" value={pw.confirm} invalid={!!pwErrors.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" /></Field>
            <Button onClick={savePw}>Update password</Button>
          </div>
        </Card>
        <Card>
          <CardHeader title="My permissions" subtitle="Managed by your Super Admin" />
          <div className="flex flex-wrap gap-2 p-5">
            {ALL_PERMISSIONS.map((p) => { const on = user.role === 'super_admin' || user.permissions.includes(p.key); return <Badge key={p.key} tone={on ? 'green' : 'slate'}>{on ? '✓' : '✕'} {p.label}</Badge> })}
          </div>
        </Card>
        <Card>
          <CardHeader title="My recent activity" />
          {mine.length === 0 ? <p className="p-5 text-[13px] text-slate-400">No activity yet.</p> : (
            <ul className="divide-y divide-slate-100">{mine.map((l) => <li key={l.id} className="flex justify-between gap-3 px-5 py-2.5 text-[12.5px]"><span className="text-slate-700">{l.details}</span><span className="shrink-0 text-slate-400">{fmtDateTime(l.at)}</span></li>)}</ul>
          )}
        </Card>
      </div>
    </>
  )
}

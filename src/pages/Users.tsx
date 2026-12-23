import { useMemo, useState } from 'react'
import { History, KeyRound, Pencil, Plus, Power, Trash2, Users as UsersIcon } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useTextOptions } from '../hooks/useOptions'
import { usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { deleteStaff, resetPassword, saveStaff, setUserActive, type UserInput } from '../services/users'
import { ServiceError, errorMessage } from '../services/errors'
import { getSettings } from '../services/settings'
import { fmtDateTime, timeAgo } from '../lib/utils'
import { ALL_PERMISSIONS, type User } from '../types'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Pagination, SearchInput, Select, ChoiceSelect, Table, Td, Th } from '../components/ui'

export function StaffForm({ user, onClose }: { user: User | null; onClose: () => void }) {
  const { toast } = useApp()
  const designations = useTextOptions('designations')
  const [f, setF] = useState<UserInput>({
    name: user?.name ?? '', username: user?.username ?? '', email: user?.email ?? '', phone: user?.phone ?? '', designation: user?.designation ?? '',
    password: '', permissions: user?.permissions ?? ['sms.send'], active: user?.active ?? true,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof UserInput>(k: K, v: UserInput[K]) => { setF({ ...f, [k]: v }); setErrors({ ...errors, [k]: '' }) }
  const isAdminUser = user?.role === 'super_admin'
  const submit = async () => {
    setBusy(true)
    try { await saveStaff(f, user?.id); toast(user ? 'Account updated' : 'Staff account created', 'success'); onClose() }
    catch (e) { if (e instanceof ServiceError) setErrors(e.fields); toast(errorMessage(e), 'error') }
    finally { setBusy(false) }
  }
  return (
    <Modal open size="lg" title={user ? `Edit ${user.name}` : 'Add staff account'} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={submit}>{user ? 'Save changes' : 'Create account'}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name" required error={errors.name}><Input value={f.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} autoFocus /></Field>
        <Field label="Designation"><ChoiceSelect value={f.designation} onChange={(v) => set('designation', v)} options={designations} placeholder="Select designation" /></Field>
        <Field label="Username" required error={errors.username}><Input value={f.username} invalid={!!errors.username} onChange={(e) => set('username', e.target.value)} autoComplete="off" /></Field>
        <Field label="Email" required error={errors.email}><Input type="email" value={f.email} invalid={!!errors.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Phone" error={errors.phone}><Input value={f.phone} invalid={!!errors.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label={user ? 'New password (leave blank to keep)' : 'Password'} required={!user} error={errors.password} hint="Min 8 characters with letters and digits"><Input type="password" value={f.password} invalid={!!errors.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" /></Field>
        {!isAdminUser && (
          <div className="sm:col-span-2">
            <p className="mb-2 text-[12.5px] font-medium text-slate-700">Permissions</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ALL_PERMISSIONS.map((p) => {
                const on = f.permissions.includes(p.key)
                return (
                  <label key={p.key} className={`flex cursor-pointer gap-2.5 rounded-lg border p-2.5 ${on ? 'border-brand-300 bg-brand-50/50' : 'border-slate-200'}`}>
                    <input type="checkbox" className="mt-0.5 h-4 w-4" checked={on} onChange={() => set('permissions', on ? f.permissions.filter((x) => x !== p.key) : [...f.permissions, p.key])} />
                    <span><span className="block text-[13px] font-medium text-slate-800">{p.label}</span><span className="block text-[11.5px] text-slate-500">{p.help}</span></span>
                  </label>
                )
              })}
            </div>
          </div>
        )}
        <label className="flex items-center gap-2 text-[13px] text-slate-700 sm:col-span-2"><input type="checkbox" className="h-4 w-4" checked={f.active} disabled={isAdminUser} onChange={(e) => set('active', e.target.checked)} /> Account active (can log in)</label>
      </div>
    </Modal>
  )
}

function UserActivity({ user, onClose }: { user: User; onClose: () => void }) {
  const logs = useRepo(db.activity)
  const txs = useRepo(db.sms)
  const mine = logs.filter((l) => l.userId === user.id).sort((a, b) => b.at.localeCompare(a.at))
  const t = txs.filter((x) => x.staffId === user.id)
  const stat = (l: string, v: number) => <div className="rounded-lg bg-slate-50 px-3 py-2"><p className="text-[18px] font-semibold tabular-nums">{v}</p><p className="text-[11px] text-slate-500">{l}</p></div>
  return (
    <Modal open size="lg" title={`Activity — ${user.name}`} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {stat('Requests', t.length)}{stat('SMS sent', t.filter((x) => x.sendStatus === 'submitted').length)}{stat('SMS failed', t.filter((x) => x.sendStatus === 'failed').length)}
        {stat('Configured', t.filter((x) => x.configResult === 'success').length)}{stat('Log entries', mine.length)}
      </div>
      {mine.length === 0 ? <EmptyState title="No recorded activity" /> : (
        <ul className="divide-y divide-slate-100">
          {mine.slice(0, 40).map((l) => <li key={l.id} className="flex items-start justify-between gap-3 py-2"><span><Badge>{l.category}</Badge> <span className="ml-1 text-[12.5px] text-slate-700">{l.details}</span></span><span className="shrink-0 text-[11.5px] text-slate-400">{fmtDateTime(l.at)}</span></li>)}
        </ul>
      )}
      {mine.length > 40 && <p className="mt-2 text-center text-[12px] text-slate-400">Showing the latest 40 of {mine.length} entries. See Activity Logs for everything.</p>}
    </Modal>
  )
}

export default function Users() {
  const { user: me, attempt, confirm, toast } = useApp()
  const users = useRepo(db.users)
  const txs = useRepo(db.sms)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [edit, setEdit] = useState<User | 'new' | null>(null)
  const [viewing, setViewing] = useState<User | null>(null)
  const [reset, setReset] = useState<User | null>(null)
  const [pw, setPw] = useState('')
  const list = useMemo(() => users.filter((u) => !u.deletedAt && (!status || (status === 'active') === u.active) && (!q.trim() || `${u.name} ${u.username} ${u.email} ${u.designation}`.toLowerCase().includes(q.trim().toLowerCase()))), [users, q, status])
  const size = getSettings().prefs.pageSize
  const { page, setPage, pages, slice } = usePaged(list, size)

  return (
    <>
      <PageHeader title="Staff & users" subtitle="Create accounts, set permissions and review activity." actions={<Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> Add staff</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search staff…" className="w-full sm:w-64" />
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="w-36" aria-label="Status"><option value="">All accounts</option><option value="active">Active</option><option value="inactive">Deactivated</option></Select>
        </div>
        {list.length === 0 ? <EmptyState icon={<UsersIcon />} title="No users found" /> : (
          <>
            <Table>
              <thead><tr><Th>Name</Th><Th>Username</Th><Th>Role</Th><Th>Permissions</Th><Th align="right">Requests</Th><Th>Last login</Th><Th>Status</Th><Th align="right">Actions</Th></tr></thead>
              <tbody>{slice.map((u) => {
                const self = u.id === me?.id
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <Td><span className="font-medium text-slate-900">{u.name}</span>{self && <span className="ml-1.5 text-[11px] text-slate-400">(you)</span>}<div className="text-[11.5px] text-slate-400">{u.designation} · {u.email}</div></Td>
                    <Td className="font-mono text-[12px]">{u.username}</Td>
                    <Td>{u.role === 'super_admin' ? <Badge tone="violet">Super Admin</Badge> : <Badge>Staff</Badge>}</Td>
                    <Td className="text-slate-500">{u.role === 'super_admin' ? 'Everything' : `${u.permissions.length} of ${ALL_PERMISSIONS.length}`}</Td>
                    <Td align="right">{txs.filter((t) => t.staffId === u.id).length}</Td>
                    <Td className="whitespace-nowrap text-slate-500">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'never'}</Td>
                    <Td><Badge tone={u.active ? 'green' : 'slate'} dot>{u.active ? 'Active' : 'Deactivated'}</Badge></Td>
                    <Td align="right"><div className="flex justify-end">
                      <IconButton label="View activity" onClick={() => setViewing(u)}><History className="h-4 w-4" /></IconButton>
                      <IconButton label="Edit" onClick={() => setEdit(u)}><Pencil className="h-4 w-4" /></IconButton>
                      <IconButton label="Reset password" onClick={() => { setReset(u); setPw('') }}><KeyRound className="h-4 w-4" /></IconButton>
                      {!self && <IconButton label={u.active ? 'Deactivate' : 'Activate'} onClick={() => attempt(() => setUserActive(u.id, !u.active), u.active ? 'Account deactivated' : 'Account activated')}><Power className="h-4 w-4" /></IconButton>}
                      {!self && u.role !== 'super_admin' && <IconButton label="Delete" className="text-rose-600" onClick={async () => { if (await confirm({ title: 'Delete staff account?', message: `${u.name} will be archived and can no longer log in. Their SMS history stays intact and their devices become unassigned.`, confirmLabel: 'Delete account', danger: true })) attempt(() => deleteStaff(u.id), 'Account deleted (history retained)') }}><Trash2 className="h-4 w-4" /></IconButton>}
                    </div></Td>
                  </tr>)
              })}</tbody>
            </Table>
            <Pagination page={page} pages={pages} total={list.length} onPage={setPage} pageSize={size} />
          </>
        )}
      </Card>
      {edit && <StaffForm user={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {viewing && <UserActivity user={viewing} onClose={() => setViewing(null)} />}
      <Modal open={!!reset} size="sm" title={`Reset password — ${reset?.name}`} onClose={() => setReset(null)}
        footer={<><Button variant="secondary" onClick={() => setReset(null)}>Cancel</Button><Button onClick={async () => { if (reset && await attempt(() => resetPassword(reset.id, pw))) { toast('Password reset', 'success'); setReset(null) } }}>Reset password</Button></>}>
        <Field label="New password" hint="Min 8 characters with letters and digits"><Input type="text" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="off" /></Field>
      </Modal>
    </>
  )
}

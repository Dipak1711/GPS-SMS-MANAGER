import { useMemo, useState } from 'react'
import { Download, ScrollText } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { getSettings } from '../services/settings'
import { dayKey, downloadText, fmtDateTime, toCsv } from '../lib/utils'
import type { ActivityCategory } from '../types'
import { Badge, Button, Card, EmptyState, Input, PageHeader, Pagination, SearchInput, Select, Table, Td, Th, type Tone } from '../components/ui'

const CATS: ActivityCategory[] = ['auth', 'user', 'brand', 'model', 'device', 'command', 'sms', 'gateway', 'settings']
const tone: Record<ActivityCategory, Tone> = { auth: 'slate', user: 'violet', brand: 'blue', model: 'blue', device: 'green', command: 'orange', sms: 'blue', gateway: 'amber', settings: 'slate' }

export default function Activity() {
  const { toast } = useApp()
  const logs = useRepo(db.activity)
  const users = useRepo(db.users)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [uid, setUid] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return logs.filter((l) => (!cat || l.category === cat) && (!uid || (uid === '_system' ? !l.userId : l.userId === uid)) && (!from || dayKey(l.at) >= from) && (!to || dayKey(l.at) <= to)
      && (!s || `${l.action} ${l.details} ${l.userName}`.toLowerCase().includes(s))).sort((a, b) => b.at.localeCompare(a.at))
  }, [logs, q, cat, uid, from, to])
  const size = getSettings().prefs.pageSize + 5
  const { page, setPage, pages, slice } = usePaged(rows, size)
  const reset = (fn: () => void) => { fn(); setPage(1) }
  return (
    <>
      <PageHeader title="Activity logs" subtitle="Audit trail of logins, configuration changes, SMS requests and gateway events."
        actions={<Button onClick={() => { downloadText('activity-logs.csv', toCsv(['Time', 'User', 'Category', 'Action', 'Entity', 'Details'], rows.map((l) => [fmtDateTime(l.at), l.userName, l.category, l.action, `${l.entityType}:${l.entityId}`, l.details]))); toast(`Exported ${rows.length} entries`, 'success') }}><Download className="h-4 w-4" /> Export CSV</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SearchInput value={q} onChange={(v) => reset(() => setQ(v))} placeholder="Search activity…" className="w-full sm:w-64" />
          <Select value={cat} onChange={(e) => reset(() => setCat(e.target.value))} className="w-36" aria-label="Category"><option value="">All categories</option>{CATS.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          <Select value={uid} onChange={(e) => reset(() => setUid(e.target.value))} className="w-44" aria-label="User"><option value="">All users</option><option value="_system">System / Gateway</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
          <Input type="date" value={from} onChange={(e) => reset(() => setFrom(e.target.value))} className="w-40" aria-label="From date" />
          <Input type="date" value={to} onChange={(e) => reset(() => setTo(e.target.value))} className="w-40" aria-label="To date" />
        </div>
        {rows.length === 0 ? <EmptyState icon={<ScrollText />} title="No activity found" message="Adjust the filters." /> : (
          <>
            <Table>
              <thead><tr><Th>Time</Th><Th>User</Th><Th>Category</Th><Th>Action</Th><Th>Details</Th></tr></thead>
              <tbody>{slice.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70"><Td className="whitespace-nowrap">{fmtDateTime(l.at)}</Td><Td>{l.userName}</Td><Td><Badge tone={tone[l.category]}>{l.category}</Badge></Td><Td className="whitespace-nowrap">{l.action.replace(/_/g, ' ')}</Td><Td>{l.details}</Td></tr>
              ))}</tbody>
            </Table>
            <Pagination page={page} pages={pages} total={rows.length} onPage={setPage} pageSize={size} />
          </>
        )}
      </Card>
    </>
  )
}

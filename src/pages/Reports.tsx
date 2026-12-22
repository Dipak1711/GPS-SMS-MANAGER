import { useMemo, useState } from 'react'
import { Download, FileBarChart } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { usePaged, useRepo } from '../hooks/useData'
import { db } from '../services/storage/db'
import { REPORT_TYPES, runReport, type ReportKind } from '../services/reports'
import { isAdmin } from '../services/access'
import { getSettings } from '../services/settings'
import { dayKey, downloadText, toCsv } from '../lib/utils'
import { Button, Card, EmptyState, Field, Input, PageHeader, Pagination, SearchInput, Table, Tabs, Td, Th } from '../components/ui'

export default function Reports() {
  const { user, toast } = useApp()
  useRepo(db.sms); useRepo(db.activity); useRepo(db.devices)
  const [kind, setKind] = useState<ReportKind>('daily')
  const [from, setFrom] = useState(() => dayKey(new Date(Date.now() - 29 * 86_400_000).toISOString()))
  const [to, setTo] = useState(() => dayKey(new Date().toISOString()))
  const [q, setQ] = useState('')
  const size = getSettings().prefs.pageSize

  const result = useMemo(() => (user ? runReport(kind, user, from, to) : { columns: [], rows: [] }), [kind, user, from, to, db.sms.list(), db.activity.list()]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? result.rows.filter((r) => Object.values(r).some((v) => String(v).toLowerCase().includes(s))) : result.rows
  }, [result, q])
  const { page, setPage, pages, slice } = usePaged(rows, size)
  if (!user) return null
  const tabs = REPORT_TYPES.filter((t) => !t.adminOnly || isAdmin(user)).map((t) => ({ key: t.kind, label: t.label }))

  const exportCsv = () => {
    if (!rows.length) { toast('Nothing to export for this selection', 'warning'); return }
    downloadText(`report-${kind}-${from || 'start'}_${to || 'end'}.csv`, toCsv(result.columns.map((c) => c.label), rows.map((r) => result.columns.map((c) => r[c.key]))))
    toast(`Exported ${rows.length} row(s) to CSV`, 'success')
  }

  return (
    <>
      <PageHeader title="Reports & analytics" subtitle={isAdmin(user) ? 'Company-wide reports.' : 'Reports are limited to the data you can access.'} actions={<Button onClick={exportCsv}><Download className="h-4 w-4" /> Export CSV</Button>} />
      <Card>
        <div className="px-4 pt-2"><Tabs tabs={tabs} value={kind} onChange={(k) => { setKind(k); setPage(1); setQ('') }} /></div>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <Field label="From"><Input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(1) }} /></Field>
          <Field label="To"><Input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(1) }} /></Field>
          <div className="flex gap-1.5">
            {[['7 days', 6], ['30 days', 29], ['90 days', 89]].map(([l, d]) => (
              <Button key={l} size="sm" variant="secondary" onClick={() => { setFrom(dayKey(new Date(Date.now() - Number(d) * 86_400_000).toISOString())); setTo(dayKey(new Date().toISOString())); setPage(1) }}>{l}</Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => { setFrom(''); setTo(''); setPage(1) }}>All time</Button>
          </div>
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search in report…" className="ml-auto w-full sm:w-60" />
        </div>
        {rows.length === 0 ? <EmptyState icon={<FileBarChart />} title="No data for this report" message="Try widening the date range." /> : (
          <>
            <Table>
              <thead><tr>{result.columns.map((c) => <Th key={c.key} align={c.align}>{c.label}</Th>)}</tr></thead>
              <tbody>{slice.map((r, i) => <tr key={i} className="hover:bg-slate-50/70">{result.columns.map((c) => <Td key={c.key} align={c.align} className={c.key === 'id' ? 'font-mono text-[12px]' : ''}>{String(r[c.key] ?? '')}</Td>)}</tr>)}</tbody>
            </Table>
            <Pagination page={page} pages={pages} total={rows.length} onPage={setPage} pageSize={size} />
          </>
        )}
      </Card>
    </>
  )
}

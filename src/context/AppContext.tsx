import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react'
import type { User } from '../types'
import { db } from '../services/storage/db'
import { currentUserId, login as doLogin, logout as doLogout } from '../services/session'
import { useRepo } from '../hooks/useData'
import { errorMessage } from '../services/errors'
import { Modal, Button } from '../components/ui'

type ToastKind = 'success' | 'error' | 'info' | 'warning'
interface Toast { id: number; kind: ToastKind; message: string }
interface ConfirmOpts { title: string; message: string; confirmLabel?: string; danger?: boolean }

interface Ctx {
  user: User | null
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  toast: (message: string, kind?: ToastKind) => void
  /** Run an action; toast the error message if it throws. Returns true when it succeeded. */
  attempt: (fn: () => unknown, successMessage?: string) => Promise<boolean>
  confirm: (opts: ConfirmOpts) => Promise<boolean>
}

const AppCtx = createContext<Ctx | null>(null)

export function useApp(): Ctx {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp must be used inside AppProvider')
  return c
}

const toastIcon = { success: CheckCircle2, error: XCircle, info: Info, warning: TriangleAlert }
const toastColor = { success: 'text-emerald-600', error: 'text-rose-600', info: 'text-brand-600', warning: 'text-amber-600' }

export function AppProvider({ children }: { children: ReactNode }) {
  const [uid, setUid] = useState<string | null>(() => currentUserId())
  const users = useRepo(db.users)
  const user = useMemo(() => {
    const u = uid ? users.find((x) => x.id === uid) : undefined
    return u && u.active && !u.deletedAt ? u : null
  }, [uid, users])

  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const toast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = ++toastId.current
    setToasts((t) => [...t.slice(-3), { id, kind, message }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6500 : 3800)
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const u = await doLogin(username, password)
    setUid(u.id)
  }, [])
  const logout = useCallback(() => {
    doLogout()
    setUid(null)
  }, [])

  const attempt = useCallback(async (fn: () => unknown, successMessage?: string) => {
    try {
      await fn()
      if (successMessage) toast(successMessage, 'success')
      return true
    } catch (e) {
      toast(errorMessage(e), 'error')
      return false
    }
  }, [toast])

  const [dialog, setDialog] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const confirm = useCallback((opts: ConfirmOpts) => new Promise<boolean>((resolve) => setDialog({ ...opts, resolve })), [])
  const close = (v: boolean) => {
    dialog?.resolve(v)
    setDialog(null)
  }

  const value = useMemo(() => ({ user, login, logout, toast, attempt, confirm }), [user, login, logout, toast, attempt, confirm])

  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((t) => {
          const Icon = toastIcon[t.kind]
          return (
            <div key={t.id} className="slide-in pointer-events-auto flex items-start gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-[var(--shadow-lift)]" role="status">
              <Icon className={`h-5 w-5 shrink-0 ${toastColor[t.kind]}`} />
              <p className="flex-1 text-sm font-medium leading-snug text-ink">{t.message}</p>
              <button className="text-slate-400 hover:text-slate-600" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label="Dismiss">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
      </div>
      {dialog && (
        <Modal open title={dialog.title} onClose={() => close(false)} size="sm"
          footer={
            <>
              <Button variant="secondary" onClick={() => close(false)}>Cancel</Button>
              <Button variant={dialog.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>{dialog.confirmLabel ?? 'Confirm'}</Button>
            </>
          }>
          <div className="flex gap-3">
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${dialog.danger ? 'bg-rose-50 text-rose-600' : 'bg-brand-50 text-brand-600'}`}><TriangleAlert className="h-5 w-5" /></span>
            <p className="pt-1.5 text-sm leading-relaxed text-slate-600">{dialog.message}</p>
          </div>
        </Modal>
      )}
    </AppCtx.Provider>
  )
}

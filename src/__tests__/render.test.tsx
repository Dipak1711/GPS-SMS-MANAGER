import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { seedDemoData } from '../services/storage/seed'
import { kv, notifyAll } from '../services/storage/storage'
import { login, logout } from '../services/session'
import App from '../App'
import { db } from '../services/storage/db'

;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
class RO { observe() {} unobserve() {} disconnect() {} }
;(globalThis as Record<string, unknown>).ResizeObserver = RO
Element.prototype.scrollIntoView = () => {}

const routes = ['/', '/devices', '/devices/dev_01', '/sms/send?device=dev_01', '/queue', '/conversations?device=dev_01', '/conversations?device=unmatched',
  '/brands', '/models', '/commands', '/gateway', '/reports', '/users', '/activity', '/settings', '/dropdowns', '/profile']

async function mount(path: string) {
  window.history.pushState({}, '', path)
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => { root.render(<App />) })
  const text = el.textContent ?? ''
  await act(async () => { root.unmount() })
  el.remove()
  return text
}

describe('every page renders without crashing', () => {
  const errors: unknown[][] = []
  beforeAll(async () => {
    vi.spyOn(console, 'error').mockImplementation((...a) => { errors.push(a) })
    kv.remove('session'); await seedDemoData(); notifyAll()
  })
  it('login page shows quick access cards', async () => {
    logout()
    const t = await mount('/login')
    expect(t).toContain('Quick access by role')
  })
  it('admin: all routes', async () => {
    await login('admin', 'Admin@123')
    const tid = db.templates.list()[0].id
    for (const r of [...routes, '/commands/new', `/commands/${tid}/edit`, `/commands/${tid}/copy`]) {
      const t = await mount(r)
      expect(t.length, r).toBeGreaterThan(100)
      expect(t, r).not.toContain('Access restricted')
    }
    expect(await mount('/commands/new')).toContain('Command details')
    expect(await mount(`/commands/${tid}/edit`)).toContain('Edit command template')
    const dd = await mount('/dropdowns')
    expect(dd).toContain('Drop-down Lists')
    expect(dd).toContain('Countries')
    expect(dd).toContain('India')
    expect(errors.map((e) => String(e[0]).slice(0, 200))).toEqual([])
  })
  it('admin: drop-down page shows every linked record list', async () => {
    await login('admin', 'Admin@123')
    window.history.pushState({}, '', '/dropdowns')
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => { root.render(<App />) })
    const expectations: [string, string][] = [['GPS Brands', db.brands.list()[0].name], ['GPS Models', db.models.list()[0].name], ['Command Templates', db.templates.list()[0].name], ['Staff', 'Kavita Joshi'], ['GPS Devices', db.devices.list()[0].name]]
    for (const [label, expected] of expectations) {
      const btn = [...el.querySelectorAll('nav button')].find((b) => new RegExp(`^${label}\\d+$`).test(b.textContent ?? ''))
      expect(btn, label).toBeTruthy()
      await act(async () => { (btn as HTMLButtonElement).click() })
      expect(el.textContent, label).toContain(expected)
      expect(el.textContent, label).toContain('Add ')
    }
    await act(async () => { root.unmount() }); el.remove()
    expect(errors.map((e) => String(e[0]).slice(0, 200))).toEqual([])
  })
  it('staff: restricted pages are blocked, others render', async () => {
    logout(); await login('kavita', 'Staff@123')
    for (const r of ['/', '/devices', '/queue', '/conversations', '/sms/send', '/profile']) expect((await mount(r)).length, r).toBeGreaterThan(100)
    for (const r of ['/users', '/settings', '/gateway', '/commands', '/dropdowns']) expect(await mount(r), r).toContain('Access restricted')
    expect(errors.map((e) => String(e[0]).slice(0, 200))).toEqual([])
  })
})

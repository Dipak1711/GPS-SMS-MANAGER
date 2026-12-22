import type { AppSettings } from '../types'
import { db } from './storage/db'
import { logActivity } from './activity'

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'settings',
  company: {
    name: 'GPS Tracking Solutions Pvt. Ltd.',
    address: '12 Industrial Estate, Pune, Maharashtra 411001',
    email: 'support@gpssolutions.example',
    phone: '+91 20 5550 0100',
    gstin: '27ABCDE1234F1Z5',
  },
  prefs: { pageSize: 10, onlineWindowHours: 24, showDemoBanner: true },
  sim: {
    scenario: 'auto',
    sendDelayMs: 2500,
    sentDwellMs: 1200,
    replyDelayMs: 4000,
    defaultTimeoutSec: 60,
    autoRetry: false,
    maxRetries: 3,
    retryDelayMs: 5000,
  },
}

export function getSettings(): AppSettings {
  const s = db.settings.get('settings')
  if (!s) return DEFAULT_SETTINGS
  // merge so that newly-added setting keys never break older stored data
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    company: { ...DEFAULT_SETTINGS.company, ...s.company },
    prefs: { ...DEFAULT_SETTINGS.prefs, ...s.prefs },
    sim: { ...DEFAULT_SETTINGS.sim, ...s.sim },
  }
}

export function saveSettings(next: AppSettings, area: string): void {
  db.settings.update('settings', next)
  logActivity('settings', 'update', 'settings', 'settings', `Updated ${area} settings`)
}

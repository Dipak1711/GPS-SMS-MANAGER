// GPS brands, models and command templates (admin-managed, fully dynamic — nothing hardcoded).
import type { CommandParam, CommandTemplate, GpsBrand, GpsModel, Status } from '../types'
import { db } from './storage/db'
import { nowIso, randomId, safeRegex } from '../lib/utils'
import { placeholdersOf } from '../lib/template'
import { ServiceError } from './errors'
import { ensureOption } from './dropdowns'
import { logActivity } from './activity'
import { requireAdmin } from './guards'

function fail(fields: Record<string, string>): never {
  throw new ServiceError('Please correct the highlighted fields', fields)
}

// ----------------------------------------------------------------- brands
export interface BrandInput { name: string; manufacturer: string; country: string; description: string; status: Status }

export function saveBrand(input: BrandInput, id?: string): GpsBrand {
  requireAdmin()
  const e: Record<string, string> = {}
  const name = input.name.trim()
  if (!name) e.name = 'Brand name is required'
  else if (db.brands.find((b) => b.id !== id && b.name.toLowerCase() === name.toLowerCase())) e.name = 'A brand with this name already exists'
  if (!input.manufacturer.trim()) e.manufacturer = 'Manufacturer is required'
  if (Object.keys(e).length) fail(e)
  const data = { name, manufacturer: input.manufacturer.trim(), country: input.country.trim(), description: input.description.trim(), status: input.status }
  if (id) {
    ensureOption('manufacturers', data.manufacturer)
    const r = db.brands.update(id, { ...data, updatedAt: nowIso() })
    logActivity('brand', 'update', 'brand', id, `Updated brand ${name}`)
    return r
  }
  ensureOption('manufacturers', data.manufacturer)
  const r = db.brands.create({ id: randomId('brand'), ...data, createdAt: nowIso(), updatedAt: nowIso() })
  logActivity('brand', 'create', 'brand', r.id, `Created brand ${name}`)
  return r
}

export function deleteBrand(id: string): void {
  requireAdmin()
  const b = db.brands.get(id)
  if (!b) return
  const models = db.models.filter((m) => m.brandId === id).length
  if (models) throw new ServiceError(`Cannot delete "${b.name}": it has ${models} model(s). Delete the models first or set the brand to Inactive.`)
  if (db.devices.find((d) => d.brandId === id)) throw new ServiceError(`Cannot delete "${b.name}": devices reference it. Set it to Inactive instead.`)
  db.brands.remove(id)
  logActivity('brand', 'delete', 'brand', id, `Deleted brand ${b.name}`)
}

// ----------------------------------------------------------------- models
export interface ModelInput { brandId: string; name: string; modelNumber: string; responseFormat: string; defaultConfig: string; status: Status }

export function saveModel(input: ModelInput, id?: string): GpsModel {
  requireAdmin()
  const e: Record<string, string> = {}
  const name = input.name.trim()
  if (!input.brandId || !db.brands.get(input.brandId)) e.brandId = 'Select a brand'
  if (!name) e.name = 'Model name is required'
  else if (db.models.find((m) => m.id !== id && m.brandId === input.brandId && m.name.toLowerCase() === name.toLowerCase())) e.name = 'This brand already has a model with that name'
  if (!input.modelNumber.trim()) e.modelNumber = 'Model number is required'
  if (Object.keys(e).length) fail(e)
  const existing = id ? db.models.get(id) : undefined
  if (existing && existing.brandId !== input.brandId && (db.devices.find((d) => d.modelId === id) || db.templates.find((t) => t.modelIds.includes(id!)))) {
    throw new ServiceError('Cannot move a model to another brand while devices or commands use it')
  }
  const data = {
    brandId: input.brandId, name, modelNumber: input.modelNumber.trim(), responseFormat: input.responseFormat.trim(),
    defaultConfig: input.defaultConfig.trim(), status: input.status,
  }
  if (id) {
    const r = db.models.update(id, { ...data, updatedAt: nowIso() })
    logActivity('model', 'update', 'model', id, `Updated model ${name}`)
    return r
  }
  const r = db.models.create({ id: randomId('model'), ...data, createdAt: nowIso(), updatedAt: nowIso() })
  logActivity('model', 'create', 'model', r.id, `Created model ${name}`)
  return r
}

export function deleteModel(id: string): void {
  requireAdmin()
  const m = db.models.get(id)
  if (!m) return
  const devices = db.devices.filter((d) => d.modelId === id).length
  if (devices) throw new ServiceError(`Cannot delete "${m.name}": ${devices} device(s) use it. Set it to Inactive instead.`)
  const tpls = db.templates.filter((t) => t.modelIds.includes(id))
  if (tpls.length) throw new ServiceError(`Cannot delete "${m.name}": ${tpls.length} command template(s) are assigned to it. Remove it from those commands first.`)
  db.models.remove(id)
  logActivity('model', 'delete', 'model', id, `Deleted model ${m.name}`)
}

export function supportedCommandsFor(modelId: string): CommandTemplate[] {
  return db.templates.filter((t) => t.modelIds.includes(modelId))
}

// ----------------------------------------------------------------- templates
export interface TemplateInput {
  name: string; brandId: string; modelIds: string[]; code: string; description: string; params: CommandParam[]
  expectsReply: boolean; expectedResponse: string; failureResponse: string; successPattern: string; failurePattern: string
  timeoutSec: number; requiresApproval: boolean; status: Status
}

export function validateTemplate(input: TemplateInput, id?: string): Record<string, string> {
  const e: Record<string, string> = {}
  const name = input.name.trim()
  if (!name) e.name = 'Command name is required'
  if (!input.brandId || !db.brands.get(input.brandId)) e.brandId = 'Select a brand'
  if (!input.modelIds.length) e.modelIds = 'Select at least one model'
  else if (input.modelIds.some((m) => db.models.get(m)?.brandId !== input.brandId)) e.modelIds = 'All models must belong to the selected brand'
  if (name && input.modelIds.some((m) => db.templates.find((t) => t.id !== id && t.modelIds.includes(m) && t.name.toLowerCase() === name.toLowerCase()))) {
    e.name = 'A command with this name already exists for one of the selected models'
  }
  if (!input.code.trim()) e.code = 'Command code is required'
  const keys = input.params.map((p) => p.key)
  if (keys.some((k) => !/^[a-zA-Z_]\w*$/.test(k))) e.params = 'Parameter keys must be letters, digits or underscore (no spaces)'
  else if (new Set(keys).size !== keys.length) e.params = 'Parameter keys must be unique'
  else if (input.params.some((p) => !p.label.trim())) e.params = 'Every parameter needs a label'
  else if (input.params.some((p) => p.type === 'select' && !(p.options?.length))) e.params = 'Select-type parameters need at least one option'
  if (!e.code && !e.params) {
    const missing = placeholdersOf(input.code).filter((k) => !keys.includes(k))
    if (missing.length) e.code = `Placeholder(s) without a parameter: ${missing.map((m) => `{{${m}}}`).join(', ')}`
  }
  if (input.successPattern.trim() && !safeRegex(input.successPattern)) e.successPattern = 'Invalid regular expression'
  if (input.failurePattern.trim() && !safeRegex(input.failurePattern)) e.failurePattern = 'Invalid regular expression'
  if (input.expectsReply && !input.successPattern.trim()) e.successPattern = 'Success pattern is required when a reply is expected'
  if (!Number.isInteger(input.timeoutSec) || input.timeoutSec < 5 || input.timeoutSec > 3600) e.timeoutSec = 'Timeout must be 5–3600 seconds'
  return e
}

export function saveTemplate(input: TemplateInput, id?: string): CommandTemplate {
  requireAdmin()
  const e = validateTemplate(input, id)
  if (Object.keys(e).length) fail(e)
  const data = {
    name: input.name.trim(), brandId: input.brandId, modelIds: input.modelIds, code: input.code.trim(), description: input.description.trim(),
    params: input.params, expectsReply: input.expectsReply, expectedResponse: input.expectedResponse, failureResponse: input.failureResponse,
    successPattern: input.successPattern.trim(), failurePattern: input.failurePattern.trim(), timeoutSec: input.timeoutSec,
    requiresApproval: input.requiresApproval, status: input.status,
  }
  if (id) {
    const r = db.templates.update(id, { ...data, updatedAt: nowIso() })
    logActivity('command', 'update', 'command', id, `Updated command "${data.name}"`)
    return r
  }
  const r = db.templates.create({ id: randomId('cmd'), ...data, createdAt: nowIso(), updatedAt: nowIso() })
  logActivity('command', 'create', 'command', r.id, `Created command "${data.name}"`)
  return r
}

export function setTemplateStatus(id: string, status: Status): void {
  requireAdmin()
  const t = db.templates.get(id)
  if (!t) return
  db.templates.update(id, { status, updatedAt: nowIso() })
  logActivity('command', status === 'active' ? 'activate' : 'deactivate', 'command', id, `${status === 'active' ? 'Activated' : 'Deactivated'} command "${t.name}"`)
}

export function deleteTemplate(id: string): void {
  requireAdmin()
  const t = db.templates.get(id)
  if (!t) return
  const used = db.sms.filter((x) => x.templateId === id).length
  if (used) throw new ServiceError(`Cannot delete "${t.name}": it is used by ${used} transaction(s). Transaction history is never deleted — deactivate the command instead.`)
  db.templates.remove(id)
  logActivity('command', 'delete', 'command', id, `Deleted command "${t.name}"`)
}

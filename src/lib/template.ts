import type { CommandParam, CommandTemplate } from '../types'

const PLACEHOLDER = /\{\{\s*([a-zA-Z_][\w]*)\s*\}\}/g

export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(PLACEHOLDER, (_, key: string) => (key in vars ? vars[key] : `{{${key}}}`))
}

export function placeholdersOf(text: string): string[] {
  const out = new Set<string>()
  for (const m of text.matchAll(PLACEHOLDER)) out.add(m[1])
  return [...out]
}

const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/
const APN_RE = /^[A-Za-z0-9._-]{1,63}$/

/** Returns an error message or null when the value is valid for the parameter definition. */
export function validateParam(p: CommandParam, raw: string | undefined): string | null {
  const v = (raw ?? '').trim()
  if (!v) return p.required ? `${p.label} is required` : null
  switch (p.type) {
    case 'number': {
      if (!/^-?\d+$/.test(v)) return `${p.label} must be a whole number`
      const n = Number(v)
      if (p.min != null && n < p.min) return `${p.label} must be at least ${p.min}`
      if (p.max != null && n > p.max) return `${p.label} must be at most ${p.max}`
      return null
    }
    case 'ip':
      return IPV4_RE.test(v) ? null : `${p.label} must be a valid IPv4 address`
    case 'host':
      return IPV4_RE.test(v) || HOST_RE.test(v) ? null : `${p.label} must be a valid domain name or IPv4 address`
    case 'apn':
      return APN_RE.test(v) ? null : `${p.label} may only contain letters, digits, dot, dash, underscore`
    case 'select':
      return p.options?.includes(v) ? null : `Choose a valid ${p.label}`
    default:
      if (/[,\n\r{}]/.test(v)) return `${p.label} cannot contain commas, line breaks or braces`
      if (v.length > 60) return `${p.label} is too long (max 60)`
      return null
  }
}

export const MAX_SMS_LENGTH = 160

export function buildCommand(
  template: Pick<CommandTemplate, 'code' | 'params'>,
  values: Record<string, string>,
): { content: string; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const clean: Record<string, string> = {}
  for (const p of template.params) {
    const err = validateParam(p, values[p.key])
    if (err) errors[p.key] = err
    clean[p.key] = (values[p.key] ?? '').trim()
  }
  const content = fillTemplate(template.code, clean)
  if (!Object.keys(errors).length && content.length > MAX_SMS_LENGTH) {
    errors._ = `Final SMS is ${content.length} characters; the limit is ${MAX_SMS_LENGTH} (single SMS).`
  }
  return { content, errors }
}

export function defaultValues(template: Pick<CommandTemplate, 'params'>): Record<string, string> {
  return Object.fromEntries(template.params.map((p) => [p.key, p.defaultValue ?? '']))
}

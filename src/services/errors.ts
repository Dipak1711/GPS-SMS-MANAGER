export class ServiceError extends Error {
  fields: Record<string, string>
  constructor(message: string, fields: Record<string, string> = {}) {
    super(message)
    this.name = 'ServiceError'
    this.fields = fields
  }
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Unexpected error'
}

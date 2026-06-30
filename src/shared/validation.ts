import { ValidationException } from './exceptions'

export function assertString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ValidationException(`${field} must be a non-empty string`)
  }
  return value
}

export function assertEnum<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ValidationException(`${field} must be one of: ${allowed.join(', ')}`)
  }
  return value as T
}

export function optionalInt(value: unknown, field: string, defaultValue: number, opts: { min?: number; max?: number } = {}): number {
  if (value === undefined) return defaultValue
  const num = Number(value)
  if (!Number.isInteger(num) || (opts.min !== undefined && num < opts.min) || (opts.max !== undefined && num > opts.max)) {
    throw new ValidationException(`${field} must be an integer${opts.min !== undefined ? ` >= ${opts.min}` : ''}`)
  }
  return num
}

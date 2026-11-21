import { isCalendarDate, type DateWindow } from './dates'

export const FILTER_STORAGE_KEY = 'money-manager-visualizer:filters'

export interface FilterSettings extends DateWindow {
  emaEnabled: boolean
  decayRate: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFilterSettings(value: unknown): value is FilterSettings {
  if (!isRecord(value)) return false
  const { mode, month, year, start, end, emaEnabled, decayRate } = value
  if (typeof mode !== 'string' || typeof month !== 'string' || typeof year !== 'string'
    || typeof start !== 'string' || typeof end !== 'string' || typeof emaEnabled !== 'boolean'
    || typeof decayRate !== 'string') return false
  return ['all', 'month', 'year', 'custom'].includes(mode)
    && isCalendarDate(`${year}-01-01`)
    && (month === '' || isCalendarDate(`${month}-01`))
    && (start === '' || isCalendarDate(start))
    && (end === '' || isCalendarDate(end))
    && Number.isFinite(Number(decayRate))
    && (!emaEnabled || mode === 'month' || mode === 'year')
}

export function loadFilters(): FilterSettings | null {
  const stored = localStorage.getItem(FILTER_STORAGE_KEY)
  if (stored === null) return null
  const value: unknown = JSON.parse(stored)
  if (!isRecord(value) || value.version !== 1 || !isFilterSettings(value.filters)) {
    throw new Error('Saved filters are invalid or from an unsupported version.')
  }
  return value.filters
}

export function saveFilters(filters: FilterSettings): void {
  localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify({ version: 1, filters }))
}

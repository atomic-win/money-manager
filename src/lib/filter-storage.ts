import { isCalendarDate, type DateWindow } from './dates'

export const FILTER_STORAGE_KEY = 'money-manager-visualizer:filters'

export interface FilterSettings extends DateWindow {
  dataStartDate: string
  emaEnabled: boolean
  decayRate: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFilterSettings(value: unknown): value is FilterSettings {
  if (!isRecord(value)) return false
  const { mode, month, year, start, end, dataStartDate, emaEnabled, decayRate } = value
  if (typeof mode !== 'string' || typeof month !== 'string' || typeof year !== 'string'
    || typeof start !== 'string' || typeof end !== 'string' || typeof emaEnabled !== 'boolean'
    || typeof decayRate !== 'string' || typeof dataStartDate !== 'string') return false
  return ['all', 'month', 'year', 'custom'].includes(mode)
    && isCalendarDate(`${year}-01-01`)
    && (month === '' || isCalendarDate(`${month}-01`))
    && (start === '' || isCalendarDate(start))
    && (end === '' || isCalendarDate(end))
    && (dataStartDate === '' || isCalendarDate(dataStartDate))
    && Number.isFinite(Number(decayRate))
    && (!emaEnabled || mode === 'month' || mode === 'year')
}

export function loadFilters(uid: string): FilterSettings | null {
  const stored = localStorage.getItem(`${FILTER_STORAGE_KEY}:${uid}`)
  if (stored === null) return null
  const value: unknown = JSON.parse(stored)
  if (!isRecord(value) || value.version !== 1) {
    throw new Error('Saved filters are invalid or from an unsupported version.')
  }
  // Existing version-1 preferences predate the optional global cutoff.
  const filters = isRecord(value.filters) && !('dataStartDate' in value.filters)
    ? { ...value.filters, dataStartDate: '' } : value.filters
  if (!isFilterSettings(filters)) throw new Error('Saved filters are invalid or from an unsupported version.')
  return filters
}

export function saveFilters(uid: string, filters: FilterSettings): void {
  localStorage.setItem(`${FILTER_STORAGE_KEY}:${uid}`, JSON.stringify({ version: 1, filters }))
}

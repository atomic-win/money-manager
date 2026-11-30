import { SSF } from 'xlsx'

export interface DateWindow {
  mode: string
  month: string
  year: string
  start: string
  end: string
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  return year >= 1 && date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function parseTransactionDateTime(value: unknown, date1904: boolean): { date: string; time?: string } | undefined {
  let key: string
  let time: string | undefined
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parts = SSF.parse_date_code(value, { date1904 })
    if (!parts) return undefined
    key = `${String(parts.y).padStart(4, '0')}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`
    time = [parts.H, parts.M, Math.floor(parts.S)].map((part) => String(part).padStart(2, '0')).join(':')
  } else if (typeof value === 'string') {
    const match = /^(\d{2})-(\d{2})-(\d{4})(?:\s+([01]\d|2[0-3]):([0-5]\d):([0-5]\d))?$/.exec(value.trim())
    if (!match) return undefined
    key = `${match[3]}-${match[2]}-${match[1]}`
    if (match[4] !== undefined) time = `${match[4]}:${match[5]}:${match[6]}`
  } else {
    return undefined
  }
  return isCalendarDate(key) ? { date: key, time } : undefined
}

export function adjacentDateWindow(window: DateWindow, direction: -1 | 1): DateWindow | null {
  if (window.mode === 'month') {
    if (!isCalendarDate(`${window.month}-01`)) return null
    const date = new Date(`${window.month}-01T00:00:00Z`)
    date.setUTCMonth(date.getUTCMonth() + direction)
    const key = date.toISOString().slice(0, 10)
    return isCalendarDate(key) ? { ...window, month: key.slice(0, 7) } : null
  }
  if (window.mode === 'year') {
    if (!isCalendarDate(`${window.year}-01-01`)) return null
    const year = String(Number(window.year) + direction).padStart(4, '0')
    return isCalendarDate(`${year}-01-01`) ? { ...window, year } : null
  }
  if (window.mode === 'custom') {
    if (!isCalendarDate(window.start) || !isCalendarDate(window.end) || window.start > window.end) return null
    const startTime = new Date(`${window.start}T00:00:00Z`).getTime()
    const endTime = new Date(`${window.end}T00:00:00Z`).getTime()
    // UTC day arithmetic keeps inclusive windows the same length across DST changes.
    const offset = (endTime - startTime + 86400000) * direction
    const start = new Date(startTime + offset).toISOString().slice(0, 10)
    const end = new Date(endTime + offset).toISOString().slice(0, 10)
    return isCalendarDate(start) && isCalendarDate(end) ? { ...window, start, end } : null
  }
  return null
}

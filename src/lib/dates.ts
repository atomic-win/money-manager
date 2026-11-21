import { SSF } from 'xlsx'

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

export function parseTransactionDate(value: unknown, date1904: boolean): string | undefined {
  let key: string
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parts = SSF.parse_date_code(value, { date1904 })
    if (!parts) return undefined
    key = `${String(parts.y).padStart(4, '0')}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`
  } else if (typeof value === 'string') {
    const match = /^(\d{2})-(\d{2})-(\d{4})(?:\s+([01]\d|2[0-3]):([0-5]\d):([0-5]\d))?$/.exec(value.trim())
    if (!match) return undefined
    key = `${match[3]}-${match[2]}-${match[1]}`
  } else {
    return undefined
  }
  return isCalendarDate(key) ? key : undefined
}

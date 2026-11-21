import { describe, expect, it } from 'vitest'
import { adjacentDateWindow, type DateWindow } from './dates'

const window: DateWindow = {
  mode: 'custom', month: '2026-12', year: '2026', start: '2026-01-01', end: '2026-01-07',
}

describe('adjacent date windows', () => {
  it('moves months and years across calendar boundaries', () => {
    expect(adjacentDateWindow({ ...window, mode: 'month' }, 1)?.month).toBe('2027-01')
    expect(adjacentDateWindow({ ...window, mode: 'month', month: '2026-01' }, -1)?.month).toBe('2025-12')
    expect(adjacentDateWindow({ ...window, mode: 'year' }, 1)?.year).toBe('2027')
    expect(adjacentDateWindow({ ...window, mode: 'year' }, -1)?.year).toBe('2025')
  })

  it('moves an inclusive custom window without gaps or overlap', () => {
    expect(adjacentDateWindow(window, 1)).toMatchObject({ start: '2026-01-08', end: '2026-01-14' })
    expect(adjacentDateWindow(window, -1)).toMatchObject({ start: '2025-12-25', end: '2025-12-31' })
  })

  it('preserves leap days and calendar-day lengths around daylight-saving dates', () => {
    expect(adjacentDateWindow({ ...window, start: '2024-02-28', end: '2024-03-01' }, 1))
      .toMatchObject({ start: '2024-03-02', end: '2024-03-04' })
    expect(adjacentDateWindow({ ...window, start: '2024-03-09', end: '2024-03-11' }, -1))
      .toMatchObject({ start: '2024-03-06', end: '2024-03-08' })
    expect(adjacentDateWindow({ ...window, start: '2024-02-29', end: '2024-02-29' }, 1))
      .toMatchObject({ start: '2024-03-01', end: '2024-03-01' })
  })

  it('disables unavailable windows and respects the supported calendar limits', () => {
    expect(adjacentDateWindow({ ...window, mode: 'all' }, 1)).toBeNull()
    expect(adjacentDateWindow({ ...window, mode: 'month', month: '' }, 1)).toBeNull()
    expect(adjacentDateWindow({ ...window, start: '2026-02-30' }, 1)).toBeNull()
    expect(adjacentDateWindow({ ...window, start: '2026-01-08' }, -1)).toBeNull()
    expect(adjacentDateWindow({ ...window, mode: 'month', month: '9999-12' }, 1)).toBeNull()
    expect(adjacentDateWindow({ ...window, mode: 'month', month: '0001-01' }, -1)).toBeNull()
    expect(adjacentDateWindow({ ...window, mode: 'year', year: '9999' }, 1)).toBeNull()
    expect(adjacentDateWindow({ ...window, mode: 'year', year: '0001' }, -1)).toBeNull()
    expect(adjacentDateWindow({ ...window, start: '0001-01-01', end: '0001-01-07' }, -1)).toBeNull()
    expect(adjacentDateWindow({ ...window, start: '9999-12-31', end: '9999-12-31' }, 1)).toBeNull()
  })
})

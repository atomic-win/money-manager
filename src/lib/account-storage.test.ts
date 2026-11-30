import { beforeEach, expect, it } from 'vitest'
import { clearWorkbook, loadWorkbook, saveWorkbook, WORKBOOK_STORAGE_KEY } from './workbook-storage'
import { loadFilters, saveFilters, FILTER_STORAGE_KEY, type FilterSettings } from './filter-storage'

beforeEach(() => localStorage.clear())

it('keeps each account workbook separate, including clearing and legacy data', () => {
  const alice = { filename: 'alice.xlsx', content: new Uint8Array([1, 2, 3]).buffer }
  const bob = { filename: 'bob.xls', content: new Uint8Array([4, 5]).buffer }
  localStorage.setItem(WORKBOOK_STORAGE_KEY, 'legacy anonymous data')
  expect(loadWorkbook('alice')).toBeNull()
  saveWorkbook('alice', alice)
  expect(loadWorkbook('bob')).toBeNull()
  saveWorkbook('bob', bob)
  expect(loadWorkbook('alice')).toEqual(alice)
  expect(loadWorkbook('bob')).toEqual(bob)
  clearWorkbook('alice')
  expect(loadWorkbook('alice')).toBeNull()
  expect(loadWorkbook('bob')).toEqual(bob)
  expect(localStorage.getItem(WORKBOOK_STORAGE_KEY)).toBe('legacy anonymous data')
})

it('restores only the signed-in account filters and leaves anonymous filters untouched', () => {
  const filters: FilterSettings = {
    mode: 'year', year: '2026', month: '', start: '', end: '', dataStartDate: '', emaEnabled: false, decayRate: '0.2',
  }
  localStorage.setItem(FILTER_STORAGE_KEY, 'legacy anonymous filters')
  expect(loadFilters('alice')).toBeNull()
  saveFilters('alice', filters)
  expect(loadFilters('bob')).toBeNull()
  saveFilters('bob', { ...filters, year: '2025' })
  expect(loadFilters('alice')).toEqual(filters)
  expect(loadFilters('bob')?.year).toBe('2025')
  expect(localStorage.getItem(FILTER_STORAGE_KEY)).toBe('legacy anonymous filters')
})

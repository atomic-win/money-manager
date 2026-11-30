import { createContext, useContext } from 'react'
import type { DatedAmounts } from '@/lib/import-xls'
import type { PeriodOptions, PeriodResult } from '@/lib/period-summary'

interface DashboardState {
  transactions: DatedAmounts[] | undefined
  dataStartDate: string
  options: PeriodOptions
  period: PeriodResult
  loading: boolean
}

export const DashboardContext = createContext<DashboardState | null>(null)

export function useDashboard() {
  const dashboard = useContext(DashboardContext)
  if (!dashboard) throw new Error('Dashboard views must be rendered within the dashboard layout.')
  return dashboard
}

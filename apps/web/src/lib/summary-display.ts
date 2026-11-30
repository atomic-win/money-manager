import { ArrowDownLeft, ArrowUpRight, Landmark, Wallet } from 'lucide-react'

export const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
export const percentage = new Intl.NumberFormat('en-IN', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const summaryRows = [
  { name: 'Income', key: 'incomePaise', icon: ArrowDownLeft, color: 'bg-emerald-50 text-emerald-700', stroke: '#047857' },
  { name: 'Investment', key: 'investmentPaise', icon: Landmark, color: 'bg-indigo-50 text-indigo-700', stroke: '#4338ca' },
  { name: 'Expense', key: 'expensePaise', icon: ArrowUpRight, color: 'bg-rose-50 text-rose-700', stroke: '#be123c' },
  { name: 'Surplus', key: 'surplusPaise', icon: Wallet, color: 'bg-amber-50 text-amber-700', stroke: '#b45309' },
] as const

export type SummaryValueKey = (typeof summaryRows)[number]['key']

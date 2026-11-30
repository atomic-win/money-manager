import type { ExpenseScope } from './expense-groups'

export type ExpenseLink =
  | { to: '/expenses' }
  | { to: '/expenses/$categoryType'; params: { categoryType: string } }
  | { to: '/expenses/$categoryType/$category'; params: { categoryType: string; category: string } }
  | { to: '/expenses/$categoryType/$category/$subcategory'; params: { categoryType: string; category: string; subcategory: string } }

export function expenseLink(scope: ExpenseScope): ExpenseLink {
  if (scope.categoryType === undefined) return { to: '/expenses' }
  if (scope.category === undefined) return { to: '/expenses/$categoryType', params: { categoryType: scope.categoryType } }
  if (scope.subcategory === undefined) return {
    to: '/expenses/$categoryType/$category', params: { categoryType: scope.categoryType, category: scope.category },
  }
  return {
    to: '/expenses/$categoryType/$category/$subcategory',
    // Prefix every value so a blank subcategory has a nonempty, collision-free path segment.
    params: { categoryType: scope.categoryType, category: scope.category, subcategory: `name:${scope.subcategory}` },
  }
}

export function decodeSubcategory(value: string): string | undefined {
  return value.startsWith('name:') ? value.slice(5) : undefined
}

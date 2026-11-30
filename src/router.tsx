import { createRootRoute, createRoute, createRouter, type RouterHistory } from '@tanstack/react-router'
import App from './App'
import { AuthGate } from './components/auth-gate'
import { OverviewPage } from './pages/overview'
import { ExpensesPage, ExpenseTypePage, ExpenseCategoryPage, ExpenseSubcategoryPage } from './pages/expenses'

const rootRoute = createRootRoute({
  component: () => <AuthGate>{(uid) => <App userId={uid} />}</AuthGate>,
  notFoundComponent: () => <section className="p-8">Page not found. <a href="/" className="underline">Return to the summary</a>.</section>,
})
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: OverviewPage,
})

const expensesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses',
  component: ExpensesPage,
})
const expenseTypeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/$categoryType',
  component: ExpenseTypePage,
})
const expenseCategoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/$categoryType/$category',
  component: ExpenseCategoryPage,
})
const expenseSubcategoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/$categoryType/$category/$subcategory',
  component: ExpenseSubcategoryPage,
})
const routeTree = rootRoute.addChildren([indexRoute, expensesRoute, expenseTypeRoute, expenseCategoryRoute, expenseSubcategoryRoute])

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, history })
}

export const router = createAppRouter()

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

import { createRootRoute, createRoute, createRouter, type RouterHistory } from '@tanstack/react-router'
import App from './App'
import { OverviewPage } from './pages/overview'
import { ExpensesPage } from './pages/expenses'

const rootRoute = createRootRoute({
  component: App,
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
const routeTree = rootRoute.addChildren([indexRoute, expensesRoute])

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, history })
}

export const router = createAppRouter()

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

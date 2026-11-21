import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router'
import App from './App'

const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: () => <main className="p-8">Page not found. <a href="/" className="underline">Return to the summary</a>.</main>,
})
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: App,
})

export const router = createRouter({ routeTree: rootRoute.addChildren([indexRoute]) })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

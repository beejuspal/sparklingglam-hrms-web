import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type PropsWithChildren } from 'react'
import { ErrorBoundary } from '../../components/shared/ErrorBoundary'
import { SessionEvents } from '../../features/auth/SessionEvents'

export function AppProviders({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false } },
  }))
  return <ErrorBoundary><QueryClientProvider client={queryClient}><SessionEvents />{children}</QueryClientProvider></ErrorBoundary>
}

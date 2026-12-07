import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server, systemStatus } from '../../../tests/mocks/server'
import { FoundationPage } from './FoundationPage'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><FoundationPage /></QueryClientProvider>)
}

describe('Foundation API connectivity', () => {
  it('announces loading before displaying the validated API status', async () => {
    server.use(http.get('*/api/v1/system/status', async () => { await delay(50); return HttpResponse.json(systemStatus) }))
    renderPage()
    expect(screen.getByRole('status')).toHaveTextContent('Checking API connection')
    expect(await screen.findByText('API connected')).toBeInTheDocument()
    expect(screen.getByText('SparklingGlam HRMS API · version 1.0.0')).toBeInTheDocument()
    expect(screen.getByText(/connectivity is separate from SQL Server readiness/)).toBeInTheDocument()
  })

  it('shows a safe error and lets the user retry successfully', async () => {
    server.use(http.get('*/api/v1/system/status', () => HttpResponse.json({ detail: 'sensitive database error' }, { status: 503 })))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Connection unavailable')
    expect(screen.queryByText('sensitive database error')).not.toBeInTheDocument()
    server.use(http.get('*/api/v1/system/status', () => HttpResponse.json(systemStatus)))
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('API connected')).toBeInTheDocument()
  })

  it('rejects an incompatible API contract instead of claiming connectivity', async () => {
    server.use(http.get('*/api/v1/system/status', () => HttpResponse.json({ name: 'API', version: 'nine' })))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('unexpected response')
    expect(screen.queryByText('API connected')).not.toBeInTheDocument()
  })

  it('renders a useful network failure without exposing internal diagnostics', async () => {
    server.use(http.get('*/api/v1/system/status', () => HttpResponse.error()))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('backend is running')
  })
})

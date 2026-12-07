import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() {
    // Do not log request bodies, employee data or credentials. Add sanitized telemetry when approved.
  }
  render() {
    if (this.state.failed) {
      return <main className="standalone-state"><h1 className="text-3xl font-semibold">The page could not be displayed</h1><p className="mt-4">Reload the page to try again.</p><button className="primary-button mt-6" onClick={() => window.location.reload()}>Reload page</button></main>
    }
    return this.props.children
  }
}

import { ArrowUpRight, Check, CircleDot, Layers3, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react'
import { useSystemStatus } from './api'

export function FoundationPage() {
  const status = useSystemStatus()
  return (
    <div className="min-h-screen">
      <a href="#main" className="skip-link">Skip to main content</a>
      <header className="border-b border-stone-200 bg-white/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5 md:px-10">
          <a href="/" className="flex items-center gap-3 text-lg font-semibold tracking-tight" aria-label="SparklingGlam HRMS home"><span className="rounded-xl bg-emerald-950 p-2.5 text-white"><Sparkles size={21} aria-hidden="true" /></span>SparklingGlam <span className="font-normal text-stone-500">HRMS</span></a>
          <span className="rounded-full border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600">Development workspace</span>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-6 py-12 md:px-10 md:py-20">
        <div className="mb-7 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800"><span className="h-px w-8 bg-emerald-800" />Phase 02 · Project foundation</div>
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-20">
          <section aria-labelledby="overview-title">
            <h1 id="overview-title" className="max-w-xl text-4xl font-semibold leading-tight tracking-tight md:text-5xl">Your HRMS foundation starts here.</h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-stone-600">One workspace for attendance, leave and payroll. The project foundation is ready for verification before feature development begins.</p>
            <div className="mt-9 flex items-center gap-3 text-sm text-stone-600"><ShieldCheck size={20} className="text-emerald-800" aria-hidden="true" /><span>Passwordless authentication is available through sign in.</span></div>
          </section>
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm md:p-8" aria-labelledby="connection-title">
            <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-widest text-stone-500">Environment</p><h2 id="connection-title" className="mt-2 text-xl font-semibold">API connectivity</h2></div><CircleDot size={24} className="text-emerald-800" aria-hidden="true" /></div>
            <div className="mt-7 min-h-28" aria-live="polite" aria-atomic="true">
              {status.isPending && <p role="status" className="text-stone-600">Checking API connection…</p>}
              {status.isError && <div role="alert"><p className="font-medium text-red-800">Connection unavailable</p><p className="mt-2 text-sm leading-relaxed text-stone-600">{status.error.message}</p></div>}
              {status.isSuccess && <><p className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-900"><Check size={16} aria-hidden="true" />API connected</p><p className="mt-3 text-sm text-stone-600">{status.data.name}</p><p className="mt-2 text-xs leading-relaxed text-stone-500">API connectivity is separate from SQL Server readiness. Verify the database using the backend setup guide.</p></>}
            </div>
            <button className="secondary-button mt-5" type="button" disabled={status.isFetching} onClick={() => { void status.refetch() }}><RefreshCw size={15} aria-hidden="true" />{status.isFetching ? 'Checking…' : 'Check again'}</button>
          </section>
        </div>
        <section aria-labelledby="foundation-title" className="mt-16 border-t border-stone-200 pt-8 md:mt-24">
          <div className="flex items-center gap-3"><Layers3 size={20} className="text-stone-500" aria-hidden="true" /><h2 id="foundation-title" className="text-lg font-semibold">Built to grow, one phase at a time</h2></div>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {[['01', 'Independent applications', 'Frontend, API and worker have separate deployment boundaries.'], ['02', 'Feature-based structure', 'Clear ownership for each workflow, contract and test.'], ['03', 'Verification before features', 'Builds and automated checks establish the starting point.']].map(([number, title, description]) => <article key={number} className="rounded-xl border border-stone-200 p-5"><p className="text-xs font-semibold text-emerald-800">{number}</p><h3 className="mt-4 font-semibold">{title}</h3><p className="mt-2 text-sm leading-relaxed text-stone-600">{description}</p></article>)}
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 border-t border-stone-200 px-6 py-6 text-xs text-stone-500 md:px-10"><p>SparklingGlam HRMS · Phase 2 foundation</p><p className="inline-flex items-center gap-1">Ready for project verification <ArrowUpRight size={13} aria-hidden="true" /></p></footer>
    </div>
  )
}

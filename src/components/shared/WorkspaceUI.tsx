import type { ReactNode } from 'react'
import { ArrowLeft, Inbox } from 'lucide-react'
import { Link } from 'react-router'

export function PageHeader({ eyebrow, title, description, actions, back }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode; back?: { to: string; label: string } }) {
  return <header className="page-heading">
    {back && <Link className="back-link" to={back.to}><ArrowLeft size={15} aria-hidden="true" />{back.label}</Link>}
    <div className="flex flex-wrap items-start justify-between gap-5"><div className="min-w-0 max-w-3xl">{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p className="page-description">{description}</p>}</div>{actions && <div className="flex shrink-0 flex-wrap gap-3">{actions}</div>}</div>
  </header>
}

export function StatusBadge({ value, children }: { value: string; children?: ReactNode }) {
  const tone = ['Active', 'Approved', 'Complete'].includes(value) ? 'positive' : ['Inactive', 'Rejected', 'Resigned', 'Cancelled'].includes(value) ? 'neutral' : 'pending'
  return <span className="status-badge" data-tone={tone}><span aria-hidden="true" />{children ?? value}</span>
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty-state"><span className="empty-state-icon"><Inbox size={24} aria-hidden="true" /></span><p>{children}</p></div>
}

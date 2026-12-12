import { ChevronDown } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { NavLink, useLocation } from 'react-router'
import { matches, navGroups, type NavAccess, type NavItem } from './navModel'

const storageKey = 'hrms.nav.groups'
function readStored(): Record<string, boolean> {
  try { const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}'); return value && typeof value === 'object' ? value as Record<string, boolean> : {} }
  catch { return {} }
}

/** Grouped sidebar navigation. Expanded groups are a UI preference saved only when the user toggles one. */
export function WorkspaceNav({ access, rail }: { access: NavAccess; rail: boolean }) {
  const { pathname } = useLocation()
  const groups = navGroups(access)
  const [stored, setStored] = useState(readStored)
  const activeGroup = groups.find(group => group.items.some(item => matches(item, pathname)))?.id
  // Navigating into a group the user had collapsed opens it again (not saved).
  const [seenPath, setSeenPath] = useState(pathname)
  if (seenPath !== pathname) {
    setSeenPath(pathname)
    if (activeGroup && stored[activeGroup] === false) setStored({ ...stored, [activeGroup]: true })
  }
  function toggle(id: string, open: boolean) {
    setStored(previous => {
      const next = { ...previous, [id]: !open }
      try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* preference only */ }
      return next
    })
  }
  function moveFocus(event: KeyboardEvent<HTMLElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a, button')).filter(element => !element.closest('[hidden]'))
    const index = items.indexOf(document.activeElement as HTMLElement)
    if (index < 0) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[next]?.focus()
  }
  const link = (item: NavItem, nested: boolean) => <NavLink key={item.to} className={'workspace-nav-link' + (nested ? ' nested' : '')} to={item.to} end={item.end} title={rail ? item.label : undefined}>
    <item.icon size={18} aria-hidden="true" /><span className="nav-text">{item.label}</span></NavLink>
  return <div className="workspace-nav-list" onKeyDown={moveFocus}>
    {groups.map(group => {
      if (group.items.length === 1 || rail) return <div key={group.id} className="nav-section">{group.items.map(item => link(item, false))}</div>
      const open = stored[group.id] ?? group.id === activeGroup
      const panel = 'nav-group-' + group.id
      return <div key={group.id} className="nav-section" data-active={group.id === activeGroup}>
        <button type="button" className="nav-group-toggle" aria-expanded={open} aria-controls={panel} onClick={() => toggle(group.id, open)}>
          <group.icon size={18} aria-hidden="true" /><span className="nav-text">{group.label}</span><ChevronDown size={15} className="nav-chevron" aria-hidden="true" />
        </button>
        <div id={panel} className="nav-group-items" hidden={!open}>{group.items.map(item => link(item, true))}</div>
      </div>
    })}
  </div>
}

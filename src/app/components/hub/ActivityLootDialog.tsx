'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { lootItemTypeLabel, type ActivityLootItem, type ActivityLootTable } from '@/lib/destiny/activityLootTypes'

type LoadStatus = 'loading' | 'ready' | 'empty' | 'error'

interface ButtonProps {
  name: string
  kindLabel: string
  iconUrl?: string
  featured?: boolean
}

interface ViewProps {
  name: string
  kindLabel: string
  iconUrl?: string
  featured?: boolean
  status: LoadStatus
  items: ActivityLootItem[]
  notes: string[]
  featuredLabel?: string
  onClose: () => void
  onRetry?: () => void
}

function sectionsFor(items: ActivityLootItem[]): { title: string; items: ActivityLootItem[] }[] {
  const sections: { title: string; items: ActivityLootItem[] }[] = []
  for (const item of items) {
    const title = item.encounter || 'Loot'
    const last = sections[sections.length - 1]
    if (last?.title === title) last.items.push(item)
    else sections.push({ title, items: [item] })
  }
  return sections
}

export function ActivityLootDialogView({
  name,
  kindLabel,
  iconUrl,
  featured = false,
  status,
  items,
  notes,
  featuredLabel,
  onClose,
  onRetry,
}: ViewProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (typeof document === 'undefined') return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const root = dialogRef.current
      if (!root) return
      const nodes = Array.from(
        root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      ).filter((element) => !element.hasAttribute('disabled'))
      if (!nodes.length) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !root.contains(active))) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
      previous?.focus()
    }
  }, [])

  const sections = sectionsFor(items)
  const tree = (
    <div className="gh-loot-backdrop" onClick={() => onCloseRef.current()}>
      <div
        ref={dialogRef}
        className="gh-loot-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header
          className={iconUrl ? 'gh-loot-hero has-art' : 'gh-loot-hero'}
          style={iconUrl ? { backgroundImage: `url(${iconUrl})` } : undefined}
        >
          <p className="gh-loot-kicker">{kindLabel}</p>
          <h2 id={titleId}>{name}</h2>
          {featured ? <p className="gh-loot-featured">{featuredLabel || 'Featured this week'}</p> : null}
          <button ref={closeRef} type="button" className="gh-loot-close" onClick={() => onCloseRef.current()} aria-label="Close loot">
            Close
          </button>
        </header>
        <div className="gh-loot-body">
          {status === 'loading' ? <p className="gh-loot-status">Loading loot…</p> : null}
          {status === 'error' ? (
            <p className="gh-loot-status" role="alert">
              Loot could not be loaded.{' '}
              {onRetry ? (
                <button type="button" className="gh-text-btn" onClick={onRetry}>
                  Try again
                </button>
              ) : null}
            </p>
          ) : null}
          {status === 'empty' ? <p className="gh-loot-status">No weapon or armor table is published for this activity.</p> : null}
          {status === 'ready'
            ? sections.map((section) => (
                <section key={section.title} className="gh-loot-section" aria-label={section.title}>
                  <h3>{section.title}</h3>
                  <ul className="gh-loot-grid">
                    {section.items.map((item) => (
                      <li key={item.hash} className={`gh-loot-item is-${item.tier.toLowerCase()}`}>
                        {/* Bungie CDN icons stay as img; CSP already allows www.bungie.net. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.iconUrl} alt="" width={56} height={56} decoding="async" referrerPolicy="no-referrer" />
                        <span className="gh-loot-item-name">{item.name}</span>
                        <span className="gh-loot-item-type">{lootItemTypeLabel(item)}</span>
                        {item.obtain ? <span className="gh-loot-item-obtain">{item.obtain}</span> : null}
                        {item.detail ? <span className="gh-loot-item-obtain">{item.detail}</span> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            : null}
          {notes.length ? (
            <ul className="gh-loot-notes">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  )

  if (typeof document === 'undefined') return tree
  return createPortal(tree, document.body)
}

export function ActivityLootDialog({
  name,
  kindLabel,
  iconUrl,
  featured = false,
  onClose,
}: ButtonProps & { onClose: () => void }) {
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [items, setItems] = useState<ActivityLootItem[]>([])
  const [notes, setNotes] = useState<string[]>([])
  const [featuredLabel, setFeaturedLabel] = useState<string | undefined>()

  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    setItems([])
    setNotes([])
    fetch(`/api/destiny/loot?activity=${encodeURIComponent(name)}`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as Partial<ActivityLootTable> & { found?: boolean; notes?: string[] }
        if (!response.ok || !body.found || !body.items) {
          setNotes(body.notes ?? [])
          setStatus('empty')
          return
        }
        setItems(body.items)
        setNotes(body.notes ?? [])
        setFeaturedLabel(body.featuredLabel)
        setStatus('ready')
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') return
        setStatus('error')
      })
    return () => controller.abort()
  }, [attempt, name])

  return (
    <ActivityLootDialogView
      name={name}
      kindLabel={kindLabel}
      iconUrl={iconUrl}
      featured={featured}
      status={status}
      items={items}
      notes={notes}
      featuredLabel={featuredLabel}
      onClose={onClose}
      onRetry={() => setAttempt((value) => value + 1)}
    />
  )
}

export function ActivityLootButton({ name, kindLabel, iconUrl, featured = true }: ButtonProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="gh-week-loot"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Loot for ${name}`}
        onClick={() => setOpen(true)}
      >
        Loot
      </button>
      {open ? (
        <ActivityLootDialog
          name={name}
          kindLabel={kindLabel}
          iconUrl={iconUrl}
          featured={featured}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}

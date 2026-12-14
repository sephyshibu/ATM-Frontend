import { ArrowLeft, ChevronRight, Eye, Info, Pencil, type LucideIcon } from "lucide-react"
import { useState } from "react"

import { showToast } from "@/components/common/toast"
import { Field } from "@/components/common/form"
import { LimitedTextarea } from "@/components/common/limited-textarea"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

// The pieces every Settings section shares: its card, the read-only note, and a helper that runs a change and
// reports the result as a toast.

/** A section: its tab's panel, headed by its title and a one-line description, with an action on the right. */
export function SectionCard({
  value,
  title,
  description,
  action,
  children,
  canEdit,
  toolbar,
  readOnlyNote = "You can look, but your roles don't allow changes here.",
  lock = true,
  onBack,
  backLabel = "Back",
  status,
  onEditTitle,
  end,
  subtitle,
}: {
  value: string
  title: string
  description: string
  action?: React.ReactNode
  children: React.ReactNode
  /** False: a note says so, and the controls inside are switched off. */
  canEdit: boolean
  /** Search, filter and sort: usable by everyone who can look. */
  toolbar?: React.ReactNode
  readOnlyNote?: string
  /** False: the section hides its own change controls, so browsing (tabs, history, toggles) stays usable. */
  lock?: boolean
  /** Shows a back button before the title (for one item opened from a list). Shown to everyone, not only editors. */
  onBack?: () => void
  backLabel?: string
  /** Shown at the right edge of the header (e.g. a Draft chip). The description line is then left out; it shows on hover over the title instead. */
  status?: React.ReactNode
  /** Makes the title editable: a pencil on hover, and a click calls this. */
  onEditTitle?: () => void
  /** The last items in the header, after the status (e.g. Save and Publish). */
  end?: React.ReactNode
  /** A short line under the title (for example a form's address). */
  subtitle?: React.ReactNode
}) {
  return (
    <TabsContent value={value} className="flex min-h-[calc(100dvh-105px)] flex-col overflow-clip rounded-xl border bg-card shadow-xs data-[state=inactive]:hidden">
      <div className="sticky top-14 z-20 flex min-h-12 items-center justify-between gap-4 rounded-t-xl border-b bg-card px-4 py-2">
        <div className="flex min-w-0 items-center gap-3">
          {onBack && (
            <Button variant="outline" size="icon-sm" className="shrink-0" onClick={onBack} aria-label={backLabel} title={backLabel}>
              <ArrowLeft />
            </Button>
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex min-w-0 items-center gap-2" title={description}>
              {onEditTitle ? (
                <button type="button" onClick={onEditTitle} title="Edit the name" className="group/title -mx-1.5 inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left hover:bg-muted">
                  <h2 className="truncate text-sm font-semibold">{title}</h2>
                  <Pencil className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/title:opacity-100 group-focus-visible/title:opacity-100" />
                </button>
              ) : (
                <h2 className="truncate text-sm font-semibold">{title}</h2>
              )}
            </div>
            {subtitle}
          </div>
        </div>
        {((action && canEdit) || status || end) && (
          <div className="flex shrink-0 items-center gap-2 [&_[data-slot=button]:not([data-size^=icon])]:h-8 [&_[data-slot=button]:not([data-size^=icon])]:px-3">
            {action && canEdit && action}
            {status && <span className="flex items-center gap-1">{status}</span>}
            {end}
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-5 p-5">
        {!canEdit && (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-muted-foreground">
            <Eye className="mt-0.5 size-4 shrink-0" />
            <span>{readOnlyNote}</span>
          </div>
        )}
        {toolbar}
        <fieldset disabled={!canEdit && lock} className="contents">
          {children}
        </fieldset>
      </div>
    </TabsContent>
  )
}

/**
 * A plain horizontal tab bar inside a section, to show one group at a time (Fields, Gates, Facts, templates).
 * The active tab's underline sits on the bar's bottom border.
 */
export function SubTabs<T extends string>({ items, value, onChange, label }: { items: { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as T)} className="-mx-5 border-b px-5 first:-mt-5">
      <TabsList variant="line" aria-label={label} className="h-10 w-full justify-start gap-5 p-0">
        {items.map((i) => (
          <TabsTrigger key={i.value} value={i.value} className="h-full flex-none px-0 hover:text-primary data-active:font-semibold data-active:text-primary! after:bottom-[-1px]! after:bg-primary!">
            {i.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

/** A group inside a section: a small heading, a line under it, then its content. */
export function Group({ title, hint, action, children, className }: { title?: string; hint?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-2.5", className)}>
      {/* No heading row at all when there's nothing to put in it (a tab bar already names the group). */}
      {(title || hint || action) && (
        <div className="flex items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            {title && <h3 className="font-semibold">{title}</h3>}
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

/** A short "why" behind an info icon. */
export function Why({ children }: { children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label="Why" className="inline-flex text-muted-foreground hover:text-foreground">
          <Info className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">{children}</TooltipContent>
    </Tooltip>
  )
}

/** Runs a change: a success toast when it works, the server's sentence as a warning when it doesn't. */
export async function attempt<T>(run: () => Promise<T>, done?: string | ((r: T) => string)): Promise<T | undefined> {
  try {
    const r = await run()
    if (done) showToast(typeof done === "function" ? done(r) : done)
    return r
  } catch (e) {
    showToast(e instanceof Error ? e.message : String(e), "warning")
    return undefined
  }
}

/** A busy flag around attempt(), for buttons that shouldn't be pressed twice. */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  const run = async <T,>(fn: () => Promise<T>) => {
    setBusy(true)
    try {
      return await fn()
    } finally {
      setBusy(false)
    }
  }
  return [busy, run] as const
}

/** The row of a list that failed to load. */
export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed px-4 py-4 text-muted-foreground">
      <span>{message}</span>
      <button type="button" onClick={retry} className="font-medium text-primary underline-offset-4 hover:underline">
        Try again
      </button>
    </div>
  )
}

export function Loading() {
  return (
    <div className="flex flex-col gap-2" aria-busy>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-10 animate-pulse rounded-lg bg-muted/60" />
      ))}
    </div>
  )
}

/** A clickable card for a Settings list (email templates, forms, pipelines): icon with the menu and arrow on one line, then the title and its status. */
export function ItemCard({ icon: Icon, title, status, onOpen, menu, dim }: { icon: LucideIcon; title: string; status?: React.ReactNode; onOpen: () => void; menu?: React.ReactNode; dim?: boolean }) {
  return (
    <li className={cn("group/card relative flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-foreground/20 hover:bg-muted/40", dim && "opacity-60")}>
      <button type="button" onClick={onOpen} aria-label={`Open ${title}`} className="absolute inset-0 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" />
      <span className="flex items-center justify-between gap-2">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
          <Icon className="size-4" />
        </span>
        <span className="-mr-1 flex shrink-0 items-center gap-0.5">
          {menu && <span className="relative z-10">{menu}</span>}
          <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover/card:translate-x-0.5 group-hover/card:text-foreground motion-reduce:transition-none" />
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="truncate font-semibold" title={title}>
          {title}
        </span>
        {status && <span className="flex flex-wrap gap-1">{status}</span>}
      </span>
    </li>
  )
}

/** Three cards a row on wide screens. */
export function ItemCards({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>
}

/** Rename something opened from a Settings list (a pipeline, a form). Changes are kept on the page and saved with its Save button. */
export function RenameDialog({ what, name: start, description: startDesc, descriptionMax, onCancel, onDone }: { what: string; name: string; description?: string; descriptionMax?: number; onCancel: () => void; onDone: (name: string, description: string) => void }) {
  const [name, setName] = useState(start)
  const [description, setDescription] = useState(startDesc ?? "")
  const ok = name.trim().length >= 2 && (!descriptionMax || description.length <= descriptionMax)
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogTitle>Edit {what}</DialogTitle>
        <DialogDescription>Saved when you press Save.</DialogDescription>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (ok) onDone(name.trim(), description.trim())
          }}
        >
          <Field label="Name">
            <Input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="h-8 text-foreground" />
          </Field>
          {descriptionMax !== undefined && (
            <Field label="Description (optional)">
              <LimitedTextarea value={description} max={descriptionMax} onChange={(e) => setDescription(e.target.value)} placeholder="What it's for" className="min-h-20 text-foreground" />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!ok}>
              Done
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

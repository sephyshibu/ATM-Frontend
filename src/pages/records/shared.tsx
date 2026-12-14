import { CircleAlert, CircleCheck, Search, X } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { EmptyState } from "@/components/common/empty-state"
import { Textarea } from "@/components/ui/textarea"
import { dateTimeLabel } from "@/lib/format"
import type { AuditEntry, ListOption, Person } from "@/lib/types"
import { cn } from "@/lib/utils"

// Pieces the Records screens share: a titled card, a label/value row, the archive form, the history list.

/** `count`: shown after the title in a small, quiet circle. */
export function Card({ title, count, action, children, className }: { title: string; count?: number; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-card shadow-xs", className)}>
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {title}
          {count !== undefined && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium text-muted-foreground tabular-nums">{count}</span>
          )}
        </h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  )
}

/** Label on the left (with an optional icon), value on the right; a dash when empty. */
export function Row({ label, icon: Icon, children }: { label: string; icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>; children: React.ReactNode }) {
  const empty = children === null || children === undefined || children === "" || (Array.isArray(children) && !children.length)
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 py-1.5">
      <dt className="flex items-start gap-2 text-muted-foreground">
        {Icon && <Icon aria-hidden className="mt-0.5 size-4 shrink-0 opacity-80" />}
        <span className="min-w-0">{label}</span>
      </dt>
      <dd className="min-w-0 break-words">{empty ? <span className="text-muted-foreground">—</span> : children}</dd>
    </div>
  )
}

const CHECK_LABEL: Record<string, { text: string; className: string }> = {
  deliverable: { text: "deliverable", className: "text-[#067647]" },
  risky: { text: "risky", className: "text-[#b54708]" },
  undeliverable: { text: "undeliverable", className: "text-destructive" },
  unknown: { text: "check unclear", className: "text-muted-foreground" },
  pending: { text: "checking…", className: "text-muted-foreground" },
  error: { text: "couldn't check", className: "text-muted-foreground" },
}

/** The email's status icon, and lemlist's address check (with its date) when there is one. */
export function EmailStatus({ status, check, checkedAt }: { status: Person["emailStatus"]; check?: string | null; checkedAt?: string | null }) {
  const c = check ? CHECK_LABEL[check] : null
  return (
    <>
      {status === "verified" && <CircleCheck className="size-3.5 shrink-0 text-[#17b26a]" aria-label="Email verified" />}
      {status === "invalid" && <CircleAlert className="size-3.5 shrink-0 text-destructive" aria-label="Email bounced or invalid" />}
      {c && (
        <span className={c.className} title={checkedAt && check !== "pending" ? `lemlist check, ${new Date(checkedAt).toLocaleDateString()}` : "lemlist check"}>
          · {c.text}
        </span>
      )}
    </>
  )
}

/** The archive form inside a ⋯ menu: a reason from the list, an optional note. */
export function ArchivePanel({ what, reasons, note, onConfirm, close }: { what: string; reasons: ListOption[]; note?: string; onConfirm: (reasonCode: string, reason: string) => Promise<unknown> | void; close: () => void }) {
  const [code, setCode] = useState("")
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <>
      <p className="font-medium break-words">Archive {what}?</p>
      <p className="text-xs text-muted-foreground">{note ?? "It disappears from lists but nothing is deleted. You can restore it any time."}</p>
      <Select value={code} onValueChange={setCode}>
        <SelectTrigger size="sm" className="w-full bg-card" aria-label="Reason">
          <SelectValue placeholder="Reason" />
        </SelectTrigger>
        <SelectContent>
          {reasons
            .filter((r) => !r.retired)
            .map((r) => (
              <SelectItem key={r.code} value={r.code}>
                {r.label}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Note (optional)" aria-label="Note" className="min-h-14" />
      <div className="flex justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={close}>
          Back
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={!code || busy}
          onClick={async () => {
            setBusy(true)
            try {
              await onConfirm(code, text.trim())
              close()
            } finally {
              setBusy(false)
            }
          }}
        >
          Archive
        </Button>
      </div>
    </>
  )
}

/** A record's history from the change log, newest first. */
export function HistoryList({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) return <EmptyState size="sm" bordered={false}>Nothing yet.</EmptyState>
  return (
    <ol className="flex flex-col">
      {entries.map((e) => (
        <li key={e.id} className="relative border-l pb-4 pl-4 last:pb-0">
          <span className="absolute top-1.5 -left-[4.5px] size-2 rounded-full bg-border" />
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">{e.action}</span>
            <span className="text-xs text-muted-foreground">
              {e.actorLabel.replace(/\s*<[^>]*>$/, "")} · {dateTimeLabel(e.at)}
            </span>
          </div>
          {(e.before || e.after) && (
            <div className="mt-1 grid grid-cols-2 gap-3 text-xs">
              <span className="whitespace-pre-wrap text-muted-foreground">{e.before ? e.before : ""}</span>
              <span className="whitespace-pre-wrap">{e.after ?? ""}</span>
            </div>
          )}
          {e.reason && <p className="mt-1 text-xs text-muted-foreground">Why: {e.reason}</p>}
        </li>
      ))}
    </ol>
  )
}

/** The table frame the three lists use. */
export function Table({ columns, head, children }: { columns: string; head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="grid items-center gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground" style={{ gridTemplateColumns: columns }}>
        {head.map((h, i) => (
          <span key={`${h}${i}`}>{h}</span>
        ))}
      </div>
      <ul className="divide-y">{children}</ul>
    </div>
  )
}

export function EmptyList({ children }: { children: React.ReactNode }) {
  return <EmptyState className="bg-card py-10">{children}</EmptyState>
}

// ---------------------------------------------------------------- Long lists in a card

/** How many rows a card shows before "Show more". */
export const PAGE_SIZE = 10

/** A card list's search and "Show more" state. Only the screen filters: nothing is sent to the server. */
export function useListPaging() {
  const [query, setQueryState] = useState("")
  const [limit, setLimit] = useState(PAGE_SIZE)
  return {
    query,
    setQuery: (v: string) => {
      setQueryState(v)
      setLimit(PAGE_SIZE)
    },
    more: () => setLimit((n) => n + PAGE_SIZE),
    reset: () => setLimit(PAGE_SIZE),
    /** The items that match the search, and the first `limit` of them to show. */
    apply<T>(items: T[], match: (item: T, q: string) => boolean) {
      const q = query.trim().toLowerCase()
      const filtered = q ? items.filter((it) => match(it, q)) : items
      return { filtered, visible: filtered.slice(0, limit), left: Math.max(0, filtered.length - limit), searching: !!q }
    },
  }
}

/** True when any of the values contains the (lower-case) search. */
export function matches(q: string, ...values: (string | null | undefined | false)[]) {
  return values.some((v) => v && v.toLowerCase().includes(q))
}

export function CardSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative mb-3">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="h-8 pr-8 pl-8" />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}

/** "Show more" under a card list, adding the next ten. Nothing when everything is shown. */
export function ShowMore({ left, onMore }: { left: number; onMore: () => void }) {
  if (left <= 0) return null
  return (
    <div className="mt-3 flex justify-center">
      <Button variant="outline" size="sm" onClick={onMore}>
        Show more ({Math.min(PAGE_SIZE, left)} of {left} left)
      </Button>
    </div>
  )
}

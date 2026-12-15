import { CalendarDays, Check, ChevronDown, ChevronUp, GripVertical, Loader2, Lock, Pencil, Plus, RotateCcw, Send, Trash2, X } from "lucide-react"
import { type DragEvent, useEffect, useMemo, useState } from "react"
import { Link, Navigate, useSearchParams } from "react-router-dom"

import { Chip } from "@/components/common/chip"
import { EmailPreview } from "@/components/common/email-preview"
import { Field } from "@/components/common/form"
import { AMBER, BLUE, GREEN, MUTED, RED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import type { RenderedStep } from "@/lib/types"

import { EmptyList } from "../records/shared"
import { attempt, LoadError, Loading, useBusy } from "../settings/shared"

// Review & launch: a lead reaching Target waits here. Someone with "Approve the weekly batch" reads every email as the
// contact will get it, may switch to another approved template or add email steps for this brand only, picks the
// launch date (next Monday by default) and approves. The first email goes to lemlist on the launch date.

type Status = "review" | "scheduled" | "released" | "cancelled"
type Kind = "sequence" | "booking" | "nurture" | "step"
const KIND_TONE: Record<Kind, typeof BLUE> = { sequence: BLUE, booking: GREEN, nurture: AMBER, step: MUTED }
type Row = {
  id: string
  leadId: string
  status: Status
  kind: Kind
  kindLabel: string
  brand: { id: string; name: string; domain: string | null } | null
  template: string | null
  extraSteps: number
  launchDate: string | null
  approvedBy: string | null
  approvedAt: string | null
  releasedAt: string | null
  error: string | null
  note: string | null
  createdAt: string
}
type ListResult = { defaultLaunch: string; today: string; rows: Row[] }
/** after: how many of the template's emails come before it (1 = right after email 1; empty = at the end). */
type ExtraStep = { subject: string; body: string; delayDays: number; after?: number | null }
/** This brand's own wording for one of the template's emails; the template itself is never changed. */
type StepEdit = { step: number; subject: string; body: string }
type TemplateEmail = { step: number; name: string; channel: string; subject: string; body: string; delayDays: number }
type Detail = {
  kind: Kind
  kindLabel: string
  release: { id: string; leadId: string; status: Status; templateId: string | null; extraSteps: ExtraStep[]; stepEdits: StepEdit[]; launchDate: string | null; note: string | null; error: string | null; approvedBy: string | null; approvedAt: string | null; releasedAt: string | null }
  brand: { id: string; name: string; domain: string | null } | null
  contact: { id: string; name: string; email: string | null; why: string | null } | null
  template: { id: string; name: string } | null
  version: number | null
  matchedBy: string | null
  steps: (RenderedStep & { extra: boolean; edited?: boolean })[]
  /** When the first email goes: the start of the contact's working day in their time zone. */
  /** When the sequence has LinkedIn steps: the LinkedIn accounts in lemlist and the one chosen for this brand. */
  linkedin?: { hasSteps: boolean; accounts: { userId: string; name: string; email: string; problem: string | null; blocking: boolean }[]; chosen: string | null; defaultId: string | null; defaultName: string | null; error: string | null }
  sendAt: { tz: string; source: "contact" | "country" | "company"; guess: boolean; date: string; theirTime: string; companyTz: string; ours: { date: string; time: string } }
  templateSteps: number
  templateEmails: TemplateEmail[]
  warnings: string[]
  check: { score: number } | null
  templates: { id: string; name: string; version: number | null; steps: number }[]
  defaultLaunch: string
  today: string
  maxExtra: number
}

const TABS: { key: Status | "all"; label: string }[] = [
  { key: "review", label: "To review" },
  { key: "scheduled", label: "Scheduled" },
  { key: "released", label: "Sent to lemlist" },
  { key: "all", label: "All" },
]
const STATUS_CHIP: Record<Status, { tone: typeof GREEN; label: string }> = {
  review: { tone: AMBER, label: "To review" },
  scheduled: { tone: BLUE, label: "Scheduled" },
  released: { tone: GREEN, label: "Sent to lemlist" },
  cancelled: { tone: MUTED, label: "Not sent" },
}
const fmtDate = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—")

export function ReviewPage() {
  const { can } = useSession()
  const approver = can("outreach.approve_batch")
  const [tab, setTab] = useState<Status | "all">("review")
  const list = useApi<ListResult>(`/outreach/releases?status=${tab}`)
  // A link from a brand's Lead card opens its review straight away (/review?open=<id>).
  const [params, setParams] = useSearchParams()
  const [open, setOpenRaw] = useState<string | null>(() => params.get("open"))
  const setOpen = (v: string | null) => {
    setOpenRaw(v)
    if (!v && params.get("open")) setParams({}, { replace: true })
  }
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [batchDate, setBatchDate] = useState("")
  const [busy, run] = useBusy()

  useEffect(() => setPicked(new Set()), [tab])
  useEffect(() => {
    if (list.data && !batchDate) setBatchDate(list.data.defaultLaunch)
  }, [list.data, batchDate])

  if (!can("records.view")) return <Navigate to="/no-access" replace />
  const rows = list.data?.rows ?? []
  const reviewable = rows.filter((r) => r.status === "review")

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-xl font-semibold tracking-[-0.01em]">Review & launch</h1>
        <p className="text-sm text-muted-foreground">
          Check each brand's emails and approve before launch.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {TABS.map((t) => (
          <Button key={t.key} size="sm" variant={tab === t.key ? "default" : "outline"} onClick={() => setTab(t.key)}>
            {t.label}
          </Button>
        ))}
        {approver && tab === "review" && reviewable.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Launch the ticked brands on</span>
            <Input type="date" value={batchDate} min={list.data?.today} onChange={(e) => setBatchDate(e.target.value)} className="h-8 w-40" aria-label="Launch date" />
            <Button
              size="sm"
              disabled={busy || !picked.size || !batchDate}
              onClick={() =>
                run(async () => {
                  await attempt(() => api.post<{ message: string }>("/outreach/releases/approve", { ids: [...picked], launchDate: batchDate }), (x) => x.message)
                  setPicked(new Set())
                })
              }
            >
              <Check /> Approve {picked.size ? `(${picked.size})` : ""}
            </Button>
          </div>
        )}
      </div>
      {approver && tab === "review" && reviewable.length > 0 && (
        <p className="-mt-2 text-xs text-muted-foreground">Approve ticked brands only after opening and reading them. Each keeps its own template and extra emails.</p>
      )}

      {list.error && <LoadError message={list.error} retry={list.reload} />}
      {!list.data && !list.error && <Loading />}
      {list.data &&
        (!rows.length ? (
          <EmptyList>{tab === "review" ? "Nothing waiting for review. Brands appear here when they reach Target." : "Nothing here."}</EmptyList>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <ul className="min-w-[720px] divide-y">
              {rows.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  {approver && tab === "review" && (
                    <Checkbox
                      checked={picked.has(r.id)}
                      aria-label={`Pick ${r.brand?.name ?? "brand"}`}
                      onCheckedChange={(v) => setPicked((s) => (v === true ? new Set(s).add(r.id) : new Set([...s].filter((x) => x !== r.id))))}
                    />
                  )}
                  <button type="button" onClick={() => setOpen(r.id)} className="flex min-w-0 flex-1 flex-col text-left">
                    <span className="flex items-center gap-2 truncate font-medium hover:underline">
                      {r.brand?.name ?? "Brand"}
                      <Chip tone={KIND_TONE[r.kind] ?? BLUE}>{r.kindLabel}</Chip>
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {r.template ?? "Template matrix"}
                      {r.extraSteps ? ` · +${r.extraSteps} email${r.extraSteps === 1 ? "" : "s"}` : ""}
                      {r.approvedBy ? ` · approved by ${r.approvedBy.replace(/ <.*>$/, "")}` : ""}
                    </span>
                    {r.error && <span className="truncate text-xs text-[#b42318]">{r.error}</span>}
                    {r.status === "cancelled" && r.note && <span className="truncate text-xs text-muted-foreground">{r.note}</span>}
                  </button>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarDays className="size-3.5" /> {r.status === "released" && r.releasedAt ? new Date(r.releasedAt).toLocaleDateString() : fmtDate(r.launchDate)}
                  </span>
                  <Chip tone={STATUS_CHIP[r.status].tone}>{STATUS_CHIP[r.status].label}</Chip>
                  <Button size="sm" variant="outline" onClick={() => setOpen(r.id)}>
                    {r.status === "review" && approver ? "Review" : "Open"}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      {open && <ReviewDialog id={open} approver={approver} onClose={() => setOpen(null)} />}
    </div>
  )
}

function ReviewDialog({ id, approver, onClose }: { id: string; approver: boolean; onClose: () => void }) {
  const d = useApi<Detail>(`/outreach/releases/${id}`)
  const [extra, setExtra] = useState<ExtraStep[] | null>(null)
  const [edits, setEdits] = useState<StepEdit[] | null>(null)
  const [launch, setLaunch] = useState("")
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState("")
  const [busy, run] = useBusy()

  const r = d.data?.release
  useEffect(() => {
    if (!d.data) return
    setExtra((cur) => cur ?? d.data!.release.extraSteps)
    setEdits((cur) => cur ?? d.data!.release.stepEdits ?? [])
    setLaunch((cur) => cur || d.data!.release.launchDate || d.data!.defaultLaunch)
  }, [d.data])

  const editable = approver && !!r && (r.status === "review" || r.status === "scheduled")
  const extraDirty = useMemo(
    () => !!r && (JSON.stringify(extra ?? []) !== JSON.stringify(r.extraSteps) || JSON.stringify(edits ?? []) !== JSON.stringify(r.stepEdits ?? [])),
    [extra, edits, r],
  )

  const saveExtra = () => run(() => attempt(() => api.post(`/outreach/releases/${id}/update`, { extraSteps: extra ?? [], stepEdits: edits ?? [] }), "Saved. The preview shows the emails as they'll go."))
  const switchTemplate = (templateId: string) =>
    run(async () => {
      const ok = await attempt(() => api.post(`/outreach/releases/${id}/update`, { templateId: templateId || null }), "Template switched.")
      if (ok) setEdits([])
      return ok
    })
  const approve = async () => {
    if (extraDirty) {
      const saved = await attempt(() => api.post(`/outreach/releases/${id}/update`, { extraSteps: extra ?? [], stepEdits: edits ?? [] }))
      if (!saved) return
    }
    const ok = await run(() => attempt(() => api.post<{ message: string }>(`/outreach/releases/${id}/approve`, { launchDate: launch }), (x) => x.message))
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[94dvh] flex-col gap-0 p-0 sm:max-w-[880px]">
        <div className="flex flex-col gap-1 border-b px-6 py-4">
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {d.data?.brand ? (
              <Link to={`/records/brands/${d.data.brand.id}`} className="hover:underline">
                {d.data.brand.name}
              </Link>
            ) : (
              "Review"
            )}
            {d.data && <Chip tone={KIND_TONE[d.data.kind] ?? BLUE}>{d.data.kindLabel}</Chip>}
            {r && <Chip tone={STATUS_CHIP[r.status].tone}>{STATUS_CHIP[r.status].label}</Chip>}
          </DialogTitle>
          <DialogDescription>
            {d.data?.contact ? `To ${d.data.contact.name}${d.data.contact.email ? ` <${d.data.contact.email}>` : " (no email)"}` : "No contact yet"}
            {r?.approvedBy ? ` · approved by ${r.approvedBy.replace(/ <.*>$/, "")}` : ""}
          </DialogDescription>
        </div>

        {d.error && (
          <div className="p-6">
            <LoadError message={d.error} retry={d.reload} />
          </div>
        )}
        {!d.data && !d.error && (
          <div className="p-6">
            <Loading />
          </div>
        )}
        {d.data && r && (
          <div className="flex flex-col gap-5 overflow-y-auto px-6 py-5 text-sm">
            {r.status === "scheduled" && (
              <p className="rounded-md border border-[#b2ddff] bg-[#eff8ff] px-3 py-2 text-xs text-[#175cd3]">
                Approved for {fmtDate(r.launchDate)}. Changing anything sends it back to review, and it needs approving again.
              </p>
            )}
            {r.error && <p className="rounded-md border border-[#fecdca] bg-[#fef3f2] px-3 py-2 text-xs text-[#b42318]">{r.error}</p>}

            <div className="flex flex-wrap items-end gap-3">
              <Field label="Template" className="min-w-64 flex-1">
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-60"
                  value={r.templateId ?? ""}
                  disabled={!editable || busy}
                  onChange={(e) => void switchTemplate(e.target.value)}
                >
                  <option value="">Template matrix{!r.templateId && d.data.template ? ` (${d.data.template.name})` : ""}</option>
                  {d.data.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · v{t.version} · {t.steps} steps
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex items-center gap-2 pb-1 text-xs text-muted-foreground">
                {d.data.template ? `${d.data.template.name} v${d.data.version}` : "No template"}
                {d.data.matchedBy && ` · ${d.data.matchedBy}`}
                {d.data.check && <Chip tone={d.data.check.score >= 80 ? GREEN : d.data.check.score >= 60 ? AMBER : RED}>Content {d.data.check.score}/100</Chip>}
              </div>
            </div>

            <SendTime s={d.data.sendAt} contact={d.data.contact?.name ?? "the contact"} saved={launch === (r.launchDate ?? d.data.defaultLaunch)} />

            {d.data.linkedin?.hasSteps && (
              <LinkedinPick
                li={d.data.linkedin}
                disabled={!editable || busy}
                onPick={(userId) => run(() => attempt(() => api.post(`/outreach/releases/${id}/update`, { linkedinSenderId: userId }), "LinkedIn account saved."))}
              />
            )}

            {d.data.warnings.length > 0 && (
              <ul className="flex flex-col gap-1 rounded-md border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-xs text-[#b54708]">
                {d.data.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-muted-foreground">Every email, exactly as {d.data.contact?.name ?? "the contact"} gets it</p>
              {d.data.steps.length ? <EmailPreview steps={d.data.steps} /> : <p className="text-muted-foreground">No emails: pick a template.</p>}
            </div>

            {editable && extra && (
              <div className="flex flex-col gap-3 rounded-md border px-3 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <p className="text-xs font-medium text-muted-foreground">This brand's sequence</p>
                    <p className="text-xs text-muted-foreground">Reword any template email for this brand only (the template and other brands don't change), add extra emails and drag them anywhere, even first. The first email goes on the launch date.</p>
                  </div>
                  <Button size="sm" variant="outline" disabled={extra.length >= d.data.maxExtra} onClick={() => setExtra([...extra, { subject: "", body: "", delayDays: 3, after: d.data!.templateSteps }])}>
                    <Plus /> Add an email
                  </Button>
                </div>
                <SequenceOrder template={d.data.templateEmails} extra={extra} onChange={setExtra} edits={edits ?? []} onEdits={setEdits} />
                {extraDirty && (
                  <div className="flex justify-end">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void saveExtra()}>
                      Save and update the preview
                    </Button>
                  </div>
                )}
              </div>
            )}

            {cancelling && (
              <div className="flex flex-col gap-2 rounded-md border px-3 py-3">
                <p className="font-medium">Don't send {d.data.brand?.name}'s outreach?</p>
                <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why (for the history)" className="min-h-16" />
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => setCancelling(false)}>
                    Back
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={!reason.trim() || busy}
                    onClick={async () => {
                      const ok = await run(() => attempt(() => api.post(`/outreach/releases/${id}/cancel`, { reason }), "Not sent. The brand stays at Target."))
                      if (ok) onClose()
                    }}
                  >
                    Don't send
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {d.data && r && (
          <div className="flex flex-wrap items-center gap-2 border-t px-6 py-3">
            {editable && !cancelling && (
              <Button variant="ghost" size="sm" onClick={() => setCancelling(true)}>
                <X /> Don't send
              </Button>
            )}
            {approver && r.status === "cancelled" && (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => attempt(() => api.post(`/outreach/releases/${id}/reopen`), "Back to review."))}>
                <RotateCcw /> Back to review
              </Button>
            )}
            <div className="ml-auto flex items-center gap-2">
              {editable && (
                <>
                  <span className="text-xs text-muted-foreground">First email on</span>
                  <Input type="date" value={launch} min={d.data.today} onChange={(e) => setLaunch(e.target.value)} className="h-9 w-40" aria-label="Launch date" />
                  <Button disabled={busy || !launch || !d.data.steps.length || !d.data.contact?.email} onClick={() => void approve()}>
                    {busy ? <Loader2 className="animate-spin" /> : <Send />} {r.status === "scheduled" ? "Approve again" : "Approve and schedule"}
                  </Button>
                </>
              )}
              {!editable && (
                <Button variant="ghost" onClick={onClose}>
                  Close
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Extra emails placed in the sequence

type Token = { kind: "tpl"; k: number } | { kind: "x"; i: number }
/** The template position an extra email sits after (0 = before email 1). */
const placeAt = (after: number | null | undefined, n: number) => (after == null ? n : Math.max(0, Math.min(n, Math.round(after))))
/** The whole sequence in order: the template's emails, with each extra after the template email it names. */
function orderOf(n: number, extra: ExtraStep[]): Token[] {
  const out: Token[] = []
  for (let p = 0; p <= n; p++) {
    if (p > 0) out.push({ kind: "tpl", k: p })
    extra.forEach((e, i) => {
      if (placeAt(e.after, n) === p) out.push({ kind: "x", i })
    })
  }
  return out
}
/** Back from an order to the extra emails, each with the template email it now follows. */
function fromOrder(tokens: Token[], extra: ExtraStep[]): ExtraStep[] {
  let seen = 0
  const next: ExtraStep[] = []
  for (const t of tokens) {
    if (t.kind === "tpl") seen = t.k
    else next.push({ ...extra[t.i], after: seen })
  }
  return next
}

function SequenceOrder({
  template,
  extra,
  onChange,
  edits,
  onEdits,
}: {
  template: TemplateEmail[]
  extra: ExtraStep[]
  onChange: (x: ExtraStep[]) => void
  edits: StepEdit[]
  onEdits: (x: StepEdit[]) => void
}) {
  const n = template.length
  const [open, setOpen] = useState<number | null>(null)
  const editOf = (k: number) => edits.find((e) => e.step === k)
  const setEdit = (k: number, patch: Partial<StepEdit>) => {
    const cur = editOf(k) ?? { step: k, subject: template[k - 1]?.subject ?? "", body: template[k - 1]?.body ?? "" }
    onEdits([...edits.filter((e) => e.step !== k), { ...cur, ...patch }].sort((a, b) => a.step - b.step))
  }
  const tokens = orderOf(n, extra)
  const [armed, setArmed] = useState<number | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= tokens.length) return
    const next = [...tokens]
    const [it] = next.splice(from, 1)
    next.splice(to, 0, it)
    onChange(fromOrder(next, extra))
  }
  const edit = (i: number, patch: Partial<ExtraStep>) => onChange(extra.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const end = () => {
    setDragging(null)
    setOver(null)
    setArmed(null)
  }
  // Extra emails before the template's email 1: the first goes on the launch date; each one's days is the wait before
  // the email after it.
  const lead = tokens.findIndex((x) => x.kind === "tpl")
  const leading = (ti: number) => lead === -1 || ti < lead
  const waitLabel = (ti: number, own: number) => {
    if (ti === 0) return "on the launch date"
    if (ti <= lead && lead > 0) {
      const prev = tokens[ti - 1]
      return `${prev.kind === "x" ? extra[prev.i].delayDays : own} days after the previous`
    }
    return `${own} days after the previous`
  }

  return (
    <ol className="flex flex-col gap-1.5">
      {tokens.map((t, ti) => {
        const dropLine = over === ti && dragging !== null && dragging !== ti
        const lineCls = dropLine ? (dragging! < ti ? "border-b-2 border-b-primary" : "border-t-2 border-t-primary") : ""
        const dropProps = {
          onDragOver: (e: DragEvent) => {
            if (dragging === null) return
            e.preventDefault()
            setOver(ti)
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault()
            if (dragging !== null) move(dragging, ti)
            end()
          },
        }
        if (t.kind === "tpl") {
          const s = template[t.k - 1]
          const ed = editOf(t.k)
          const isEmail = (s?.channel ?? "email") === "email"
          return (
            <li key={`t${t.k}`} {...dropProps} className={`flex flex-col gap-2 rounded-md border bg-background px-3 py-2 text-xs ${lineCls}`}>
              <div className="flex items-center gap-2">
                <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="font-medium">{s?.name || `Email ${t.k}`}</span>
                <span className="truncate text-muted-foreground">{ed?.subject ?? s?.subject}</span>
                {ed && <Chip tone={BLUE}>Reworded for this brand</Chip>}
                <span className="ml-auto shrink-0 text-muted-foreground">{waitLabel(ti, s?.delayDays ?? 0)}</span>
                {isEmail && (
                  <Button size="icon" variant="ghost" className="size-7" aria-label="Edit this email for this brand" onClick={() => setOpen(open === t.k ? null : t.k)}>
                    <Pencil />
                  </Button>
                )}
              </div>
              {open === t.k && s && (
                <div className="flex flex-col gap-2">
                  <Input value={ed?.subject ?? s.subject} placeholder="Subject" onChange={(ev) => setEdit(t.k, { subject: ev.target.value })} />
                  <Textarea value={ed?.body ?? s.body} rows={6} onChange={(ev) => setEdit(t.k, { body: ev.target.value })} />
                  <div className="flex justify-end gap-1.5">
                    {ed && (
                      <Button size="sm" variant="ghost" onClick={() => onEdits(edits.filter((x) => x.step !== t.k))}>
                        <RotateCcw /> Back to the template's wording
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setOpen(null)}>
                      Done
                    </Button>
                  </div>
                </div>
              )}
            </li>
          )
        }
        const e = extra[t.i]
        const num = tokens.slice(0, ti + 1).filter((x) => x.kind === "x").length
        return (
          <li
            key={`x${t.i}`}
            {...dropProps}
            draggable={armed === ti}
            onDragStart={(ev) => {
              ev.dataTransfer.effectAllowed = "move"
              ev.dataTransfer.setData("text/plain", String(ti))
              setDragging(ti)
            }}
            onDragEnd={end}
            className={`flex flex-col gap-2 rounded-md border border-dashed border-primary/40 bg-muted/40 p-3 ${dragging === ti ? "opacity-50" : ""} ${lineCls}`}
          >
            <div className="flex items-center gap-2">
              <span
                className="cursor-grab text-muted-foreground active:cursor-grabbing"
                onMouseDown={() => setArmed(ti)}
                onMouseUp={() => setArmed(null)}
                title="Drag to move"
                aria-hidden
              >
                <GripVertical className="size-4" />
              </span>
              <span className="text-xs font-medium">Extra email {num}</span>
              <span className="text-xs text-muted-foreground">· email {ti + 1} of {tokens.length} ·</span>
              <Input type="number" min={1} max={60} value={e.delayDays} onChange={(ev) => edit(t.i, { delayDays: Number(ev.target.value) || 1 })} className="h-7 w-16" aria-label="Days after the previous email" />
              <span className="text-xs text-muted-foreground">{leading(ti) ? (ti === 0 ? "days until the next email (this one goes on the launch date)" : "days until the next email") : "days after the previous email"}</span>
              <div className="ml-auto flex items-center">
                <Button size="icon" variant="ghost" className="size-7" aria-label="Move up" disabled={ti === 0} onClick={() => move(ti, ti - 1)}>
                  <ChevronUp />
                </Button>
                <Button size="icon" variant="ghost" className="size-7" aria-label="Move down" disabled={ti === tokens.length - 1} onClick={() => move(ti, ti + 1)}>
                  <ChevronDown />
                </Button>
                <Button size="icon" variant="ghost" className="size-7" aria-label="Remove this email" onClick={() => onChange(extra.filter((_, j) => j !== t.i))}>
                  <Trash2 />
                </Button>
              </div>
            </div>
            <Input value={e.subject} placeholder="Subject" onChange={(ev) => edit(t.i, { subject: ev.target.value })} />
            <Textarea value={e.body} placeholder="Body. Merge fields like {{firstName}} work here too." rows={4} onChange={(ev) => edit(t.i, { body: ev.target.value })} />
          </li>
        )
      })}
    </ol>
  )
}

/** When the first email goes, in the contact's time zone and in ours. */
function SendTime({ s, contact, saved }: { s: Detail["sendAt"]; contact: string; saved: boolean }) {
  const short = (tz: string) => tz.split("/").pop()!.replace(/_/g, " ")
  const same = s.tz === s.companyTz
  return (
    <div className="flex flex-col gap-1 rounded-md border px-3 py-2 text-xs">
      <p>
        <span className="font-medium">First email:</span> {fmtDate(s.date)}, {s.theirTime} {contact}'s time ({short(s.tz)}
        {same ? "" : ` · ${s.ours.time} ${short(s.companyTz)}${s.ours.date !== s.date ? ` on ${fmtDate(s.ours.date)}` : ""}`}).{" "}
        <span className="text-muted-foreground">
          {s.source === "contact" ? "Time zone set on the contact." : s.source === "country" ? "From the contact's country." : "The contact has no country: company time used."}
          {!saved && " For the saved date; the time follows the date you approve."}
        </span>
      </p>
      {(s.guess || s.source === "company") && (
        <p className="text-[#b54708]">
          {s.guess ? "Their country has several time zones, so this is its main one." : ""} Set the contact's country or time zone (on the contact) for exact timing.
        </p>
      )}
      <p className="text-muted-foreground">lemlist sends the later emails in the same time zone's working hours.</p>
    </div>
  )
}

/** Which LinkedIn account (a lemlist team member with LinkedIn connected) does this brand's LinkedIn steps. */
function LinkedinPick({ li, disabled, onPick }: { li: NonNullable<Detail["linkedin"]>; disabled: boolean; onPick: (userId: string | null) => unknown }) {
  const value = li.chosen ?? "__default__"
  const chosen = li.accounts.find((a) => a.userId === (li.chosen ?? li.defaultId))
  return (
    <div className="flex flex-col gap-1.5 rounded-md border px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">LinkedIn steps from</span>
        <Select value={value} disabled={disabled} onValueChange={(v) => void onPick(v === "__default__" ? null : v)}>
          <SelectTrigger className="h-8 w-auto min-w-64" aria-label="LinkedIn account">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__default__">Default ({li.defaultName ?? "the sender's own LinkedIn"})</SelectItem>
            {li.accounts.map((a) => (
              <SelectItem key={a.userId} value={a.userId}>
                {a.name}
                {a.email ? ` · ${a.email}` : ""}
                {a.problem ? ` · ${a.blocking ? "not working" : "warning"}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {li.error && <p className="text-destructive">lemlist couldn't list the LinkedIn accounts: {li.error}</p>}
      {!li.error && !li.accounts.length && <p className="text-muted-foreground">No one in the lemlist team has LinkedIn connected yet.</p>}
      {chosen?.problem && <p className={chosen.blocking ? "text-destructive" : "text-[#93370d]"}>{chosen.name}'s LinkedIn: {chosen.problem}</p>}
      <p className="text-muted-foreground">The list comes from lemlist: the team members with LinkedIn connected.</p>
    </div>
  )
}

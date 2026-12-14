import { Archive, ArchiveRestore, ArrowRight, BadgeCheck, Clock, ExternalLink, Eye, GripVertical, Mail, Minus, Pencil, Plus, Trash2, X } from "lucide-react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

import { EmptyState } from "@/components/common/empty-state"
import { Canvas } from "@/components/common/canvas"
import { Chip } from "@/components/common/chip"
import { ContentCheckPanel } from "@/components/common/content-check"
import { EmailPreview } from "@/components/common/email-preview"
import { Field } from "@/components/common/form"
import { MoreMenu } from "@/components/common/more-menu"
import { LimitedTextarea } from "@/components/common/limited-textarea"
import { SearchPick } from "@/components/common/search-pick"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { dateLabel } from "@/lib/format"
import { useSession } from "@/lib/session"
import type { Brand, MergeField, StepChannel, TemplateDetail, TemplateKind, TemplatePreview, TemplateStep, TemplateSummary, TemplateVersion } from "@/lib/types"

import { attempt, Group, ItemCard, ItemCards, LoadError, Loading, SectionCard, SubTabs, useBusy } from "./shared"

// Email templates: outreach sequences (1–15 steps: emails and LinkedIn actions, each waiting its days after the
// previous step; a reply stops the rest) and booking emails (email 1 and the reminder). Every edit is a
// draft version; anyone with "Approve templates" approves it (its author too: recorded as self-approved); only the approved version is used, and a newer
// approval replaces it for future contacts only. Which brand gets which template is set in Template matrix.

const KIND: Record<TemplateKind, { title: string; hint: string; steps: number }> = {
  sequence: { title: "Outreach sequences", hint: "Emails and LinkedIn steps, sent days apart. A reply stops the rest.", steps: 7 },
  booking: { title: "Booking emails", hint: "The booking link email and its reminder.", steps: 2 },
}
/** A template description's limit. The backend allows 500, so a shorter limit is safe. */
const DESCRIPTION_MAX = 150
/** The most steps a sequence can have (the backend's limit). */
const MAX_STEPS = 15
/** Step canvas layout: card width, the gap holding the wait, and empty room around the row. */
const STEP_W = 340
const STEP_GAP = 150
const STEP_PITCH = STEP_W + STEP_GAP
const STEP_ROOM = 480

/** A small icon for a step type: an envelope for email, the LinkedIn mark otherwise. */
function ChannelIcon({ channel }: { channel: StepChannel }) {
  return channel === "email" ? <Mail className="size-4 shrink-0 text-muted-foreground" /> : <span aria-hidden className="inline-flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-[#0a66c2] text-[9px] leading-none font-bold text-white">in</span>
}

/** The list with one item taken out and put back at another index. */
function moveItem<T>(list: T[], from: number, to: number): T[] {
  const out = [...list]
  const [item] = out.splice(from, 1)
  out.splice(to, 0, item)
  return out
}
/** LinkedIn's limit for a connection request's note. */
const INVITE_NOTE_MAX = 200
const CHANNELS: { value: StepChannel; label: string; hint: string }[] = [
  { value: "email", label: "Email", hint: "" },
  { value: "linkedin_visit", label: "LinkedIn: visit profile", hint: "A warm-up: lemlist visits their profile from the sender's LinkedIn. No text." },
  { value: "linkedin_invite", label: "LinkedIn: connection request", hint: `An optional note, up to ${INVITE_NOTE_MAX} characters (LinkedIn's limit).` },
  { value: "linkedin_message", label: "LinkedIn: message", hint: "Sent once they're connected with the sender on LinkedIn." },
]
const channelOf = (s: { channel?: StepChannel }) => s.channel ?? "email"
/** A step's name: booking emails by role; in a sequence, emails numbered among the emails, LinkedIn steps by action. */
const stepName = (kind: TemplateKind, steps: TemplateStep[], i: number) => {
  if (kind === "booking") return i === 0 ? "Booking email 1" : "Booking reminder"
  const c = channelOf(steps[i])
  if (c !== "email") return CHANNELS.find((x) => x.value === c)!.label
  return `Email ${steps.slice(0, i + 1).filter((x) => channelOf(x) === "email").length}`
}
const newStep = (channel: StepChannel): TemplateStep =>
  channel === "email"
    ? { channel, subject: "Re: {{brandName}} in Asia", body: "Hi {{firstName|there}},\n\n…\n\n{{senderFirstName}}", delayDays: 3 }
    : channel === "linkedin_invite"
      ? { channel, subject: "", body: "Hi {{firstName|there}}, I work with {{category|brands}} brands growing in Asia. Happy to connect.", delayDays: 3 }
      : channel === "linkedin_message"
        ? { channel, subject: "", body: "Thanks for connecting, {{firstName|there}}. …\n\n{{senderFirstName}}", delayDays: 2 }
        : { channel, subject: "", body: "", delayDays: 1 }
const STATUS: Record<TemplateVersion["status"], { tone: (typeof TONES)[keyof typeof TONES]; label: string }> = {
  draft: { tone: TONES.AMBER, label: "Draft" },
  approved: { tone: TONES.GREEN, label: "In use" },
  superseded: { tone: TONES.MUTED, label: "Replaced" },
  discarded: { tone: TONES.MUTED, label: "Discarded" },
}

const blankSteps = (kind: TemplateKind): TemplateStep[] =>
  Array.from({ length: KIND[kind].steps }, (_, i) =>
    kind === "sequence"
      ? { subject: i === 0 ? "{{brandName}} in Asia" : `Re: {{brandName}} in Asia`, body: i === 0 ? "Hi {{firstName|there}},\n\n{{touchOne}}\n\n…\n\n{{senderFirstName}}" : "Hi {{firstName|there}},\n\n…\n\n{{senderFirstName}}", delayDays: i === 0 ? 0 : 3 }
      : { subject: i === 0 ? "Booking a call about {{brandName}}" : "Re: Booking a call about {{brandName}}", body: i === 0 ? "Hi {{firstName|there}},\n\nPick a time that suits you: {{bookingLink}}\n\n{{senderFirstName}}" : "Hi {{firstName|there}},\n\nA quick reminder: {{bookingLink}}\n\n{{senderFirstName}}", delayDays: 0 },
  )

const KINDS: TemplateKind[] = ["sequence", "booking"]

export function TemplatesSection() {
  const { can } = useSession()
  const list = useApi<TemplateSummary[]>("/templates")
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState<TemplateKind | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [tab, setTab] = useState<TemplateKind>("sequence")
  const canWrite = can("templates.write")
  const rows = list.data ?? []

  return (
    <SectionCard
      value="templates"
      title="Email campaigns"
      description="The wording of the emails brands get."
      canEdit={canWrite || can("templates.approve")}
      lock={false}
      readOnlyNote="You can look, but your roles don't allow writing or approving templates."
    >
      {list.error ? (
        <LoadError message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : (
        <>
        {/* Sequences and booking emails as a horizontal tab bar: one kind at a time. */}
        <SubTabs label="Template kinds" items={KINDS.map((k) => ({ value: k, label: KIND[k].title }))} value={tab} onChange={setTab} />
        {[tab].map((kind) => {
          const shown = rows.filter((t) => t.kind === kind && (showArchived || !t.archived))
          const newButton = canWrite && (
            <Button size="sm" variant="outline" onClick={() => setAdding(kind)}>
              <Plus /> New {kind === "sequence" ? "sequence" : "booking template"}
            </Button>
          )
          return (
            <Group key={kind} action={shown.length ? newButton : undefined}>
              {shown.length === 0 ? (
                <EmptyState action={newButton || undefined}>None yet.</EmptyState>
              ) : (
                <ItemCards>
                  {shown.map((t) => (
                    <TemplateCard key={t.id} template={t} canWrite={canWrite} onOpen={() => setOpen(t.id)} onChanged={() => void list.reload()} />
                  ))}
                </ItemCards>
              )}
            </Group>
          )
        })}
        </>
      )}
      {rows.some((t) => t.archived) && (
        <button type="button" className="w-fit text-xs text-muted-foreground hover:text-foreground" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? "Hide archived templates" : "Show archived templates"}
        </button>
      )}
      {adding && (
        <TemplateEditor
          kind={adding}
          onClose={() => setAdding(null)}
          onSaved={(id) => {
            setAdding(null)
            void list.reload()
            if (id) setOpen(id)
          }}
        />
      )}
      {open && (
        <TemplateEditor
          id={open}
          onClose={() => {
            setOpen(null)
            void list.reload()
          }}
          onSaved={() => void list.reload()}
        />
      )}
    </SectionCard>
  )
}

/** One template: its versions, the wording (edit = draft), approve / discard, preview against a brand. */
function TemplateEditor({ id, kind: newKind, onClose, onSaved }: { id?: string; kind?: TemplateKind; onClose: () => void; onSaved: (id?: string) => void }) {
  const { can } = useSession()
  const detail = useApi<TemplateDetail>(id ? `/templates/${id}` : null)
  const fields = useApi<MergeField[]>("/templates/merge-fields")
  const brands = useApi<Brand[]>("/records/brands")
  const d = detail.data
  const kind: TemplateKind = d?.kind ?? newKind ?? "sequence"
  const [viewing, setViewing] = useState<string | null>(null)
  const [editing, setEditing] = useState(!id)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [steps, setSteps] = useState<TemplateStep[]>(blankSteps(kind))
  const [openingFallback, setOpeningFallback] = useState(kind === "sequence" ? "Looking at how {{category|brands like yours}} brands are landing in Southeast Asia, one question keeps coming up." : "")
  const [note, setNote] = useState("")
  const [brandId, setBrandId] = useState("")
  const [preview, setPreview] = useState<TemplatePreview | null>(null)
  const [busy, run] = useBusy()
  const canWrite = can("templates.write")
  /** The name and description modal: opens first for a new template, and from the title afterwards. */
  const [metaOpen, setMetaOpen] = useState(false)
  /** A new template opens the editor only once it has a name. */
  const [named, setNamed] = useState(!!id)

  const draft = d?.versions.find((v) => v.status === "draft") ?? null
  const live = d?.versions.find((v) => v.status === "approved") ?? null
  const shown = d?.versions.find((v) => v.id === viewing) ?? draft ?? live ?? d?.versions[0] ?? null

  useEffect(() => {
    if (!d) return
    setName(d.name)
    setDescription(d.description)
  }, [d])

  const startEditing = () => {
    const from = draft ?? live ?? shown
    if (from) {
      setSteps(from.steps.map((s) => ({ ...s })))
      setOpeningFallback(from.openingFallback)
    }
    setNote(draft?.note ?? "")
    setPreview(null)
    setEditing(true)
  }

  const brandOptions = useMemo(() => (brands.data ?? []).filter((b) => !b.archivedAt).map((b) => ({ value: b.id, label: b.name })), [brands.data])
  const runPreview = async (wording: { steps: TemplateStep[]; openingFallback: string }) => {
    if (!brandId) return
    const r = await attempt(() => api.post<TemplatePreview>(`/templates/preview/${kind}`, { brandId, steps: wording.steps, openingFallback: wording.openingFallback }))
    if (r) setPreview(r)
  }

  const save = async () => {
    const body = { steps, openingFallback, note: note.trim() || undefined, name: name.trim(), description: description.trim() }
    if (!id) {
      const r = await run(() => attempt(() => api.post<{ id: string }>("/templates", { ...body, kind }), "Template added as a draft. Approve it to use it."))
      if (r) onSaved(r.id)
      return
    }
    const r = await run(() => attempt(() => api.put<{ version: number }>(`/templates/${id}/draft`, body), (x) => `Draft version ${x.version} saved. Approve it to use it.`))
    if (r) {
      setEditing(false)
      setViewing(null)
      void detail.reload()
      onSaved()
    }
  }

  // A stable key per step card (kept outside the step, so nothing extra is saved), so cards can glide when reordered.
  const stepKeys = useRef(new WeakMap<TemplateStep, number>())
  const lastKey = useRef(0)
  const keyOf = (st: TemplateStep) => {
    let k = stepKeys.current.get(st)
    if (k === undefined) {
      k = ++lastKey.current
      stepKeys.current.set(st, k)
    }
    return k
  }
  const setStep = (i: number, patch: Partial<TemplateStep>) =>
    setSteps((all) =>
      all.map((st, j) => {
        if (j !== i) return st
        const next = { ...st, ...patch }
        stepKeys.current.set(next, keyOf(st))
        return next
      }),
    )
  // The card being dragged by its handle: how far it has moved, and the slot it would drop into.
  const [drag, setDrag] = useState<{ k: number; dx: number; to: number } | null>(null)
  const order = useMemo(() => {
    const from = drag ? steps.findIndex((st) => keyOf(st) === drag.k) : -1
    return drag && from >= 0 && from !== drag.to ? moveItem(steps, from, drag.to) : steps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, drag])
  const cardEls = useRef(new Map<number, HTMLDivElement>())
  const [heights, setHeights] = useState<Record<number, number>>({})
  useLayoutEffect(() => {
    const next: Record<number, number> = {}
    cardEls.current.forEach((el, k) => (next[k] = el.offsetHeight))
    const same = Object.keys(next).length === Object.keys(heights).length && Object.entries(next).every(([k, h]) => heights[Number(k)] === h)
    if (!same) setHeights(next)
  })
  const startDrag = (e: React.MouseEvent<HTMLElement>, st: TemplateStep) => {
    if (e.button !== 0) return
    e.preventDefault()
    const zoomEl = e.currentTarget.closest("[data-board]")?.parentElement
    const scale = (zoomEl && parseFloat(getComputedStyle(zoomEl).zoom)) || 1
    const from = steps.indexOf(st)
    const hi = steps.length - 1
    const k = keyOf(st)
    const sx = e.clientX
    let cur = { k, dx: 0, to: from }
    let frame = 0
    setDrag(cur)
    const move = (m: MouseEvent) => {
      const x = Math.min(hi * STEP_PITCH + 40, Math.max(-40, from * STEP_PITCH + (m.clientX - sx) / scale))
      cur = { k, dx: x - from * STEP_PITCH, to: Math.min(hi, Math.max(0, Math.round(x / STEP_PITCH))) }
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0
        setDrag(cur)
      })
    }
    const end = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("mousemove", move)
      window.removeEventListener("mouseup", end)
      setDrag(null)
      if (cur.to !== from) setSteps((all) => moveItem(all, from, cur.to))
    }
    window.addEventListener("mousemove", move)
    window.addEventListener("mouseup", end)
  }

  if (!named)
    return (
      <TemplateMetaDialog
        isNew
        kind={kind}
        name={name}
        description={description}
        onCancel={onClose}
        onDone={(n, desc) => {
          setName(n)
          setDescription(desc)
          setNamed(true)
        }}
      />
    )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[94vh] w-[97vw] flex-col gap-0 p-0 sm:max-w-[1600px]">
        <div className="flex items-center gap-2 border-b py-4 pr-14 pl-6">
          <DialogTitle className="min-w-0 flex-1">
            {canWrite && !d?.archived ? (
              <button
                type="button"
                onClick={() => {
                  if (!editing) startEditing()
                  setMetaOpen(true)
                }}
                title="Edit the name and description"
                className="group/title -mx-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left hover:bg-muted"
              >
                <span className="truncate">{name.trim() || (id ? (d?.name ?? "Template") : `New ${kind === "sequence" ? "outreach sequence" : "booking template"}`)}</span>
                <Pencil className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/title:opacity-100 group-focus-visible/title:opacity-100" />
              </button>
            ) : (
              <span className="truncate">{d?.name ?? "Template"}</span>
            )}
          </DialogTitle>
          <DialogDescription className="sr-only">{KIND[kind].hint}</DialogDescription>
        </div>
        {id && detail.error ? (
          <div className="p-6">
            <LoadError message={detail.error} retry={detail.reload} />
          </div>
        ) : id && !d ? (
          <div className="p-6">
            <Loading />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 gap-0 overflow-hidden lg:grid-cols-[minmax(0,1fr)_380px]">
            {/* Left: versions and wording */}
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-5">
              {d && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {d.versions.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setViewing(v.id)
                        setEditing(false)
                        setPreview(null)
                      }}
                      className={`rounded-md border px-2 py-1 text-xs ${shown?.id === v.id && !editing ? "border-primary bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}`}
                    >
                      v{v.version} · {STATUS[v.status].label}
                    </button>
                  ))}
                </div>
              )}

              {!editing && shown ? (
                <VersionView kind={kind} v={shown} />
              ) : (
                <>
                  <Canvas
                    className="-mx-1 min-h-80 flex-1"
                    fab={
                      kind === "sequence" ? (
                        <span className="flex items-center gap-2">
                          <span title="A reply stops the rest for that person." className={`rounded-full border bg-card px-2.5 py-1 text-xs font-medium tabular-nums shadow-sm ${steps.length >= MAX_STEPS ? "text-[#b54708]" : "text-muted-foreground"}`}>
                            {steps.length}/{MAX_STEPS} steps
                          </span>
                          {steps.length < MAX_STEPS && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button className="rounded-full shadow-lg">
                                  <Plus /> Add step
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent side="top" align="end" className="min-w-64">
                                {CHANNELS.map((c) => (
                                  <DropdownMenuItem key={c.value} className="whitespace-nowrap" onSelect={() => setSteps((all) => [...all, newStep(c.value)])}>
                                    <ChannelIcon channel={c.value} />
                                    {c.label}
                                  </DropdownMenuItem>
                                ))}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </span>
                      ) : undefined
                    }
                  >
                    <div
                      data-board
                      data-pan
                      className="relative"
                      style={{ width: steps.length * STEP_PITCH - STEP_GAP + STEP_ROOM * 2, height: Math.max(...steps.map((st) => heights[keyOf(st)] ?? 320)) + STEP_ROOM * 2 }}
                    >
                      {/* The gap between two cards: the wait before a step (hidden while a card is dragged). */}
                      {order.map((st, slot) => {
                        if (slot === 0) return null
                        const i = steps.indexOf(st)
                        const ch = kind === "sequence" ? channelOf(st) : "email"
                        return (
                          <div
                            key={keyOf(st)}
                            className="absolute flex flex-col items-center gap-1.5 px-1 transition-[left] duration-300 ease-out motion-reduce:transition-none"
                            style={{ left: STEP_ROOM + slot * STEP_PITCH - STEP_GAP, top: STEP_ROOM + 56, width: STEP_GAP, opacity: drag ? 0 : 1, transition: drag ? "opacity 120ms ease-out" : "left 300ms ease-out, opacity 220ms ease-out 300ms" }}
                          >
                            {kind === "sequence" ? (
                              <div className="flex items-center rounded-full border bg-card p-0.5 shadow-xs" role="group" aria-label={`Wait before step ${slot + 1}`}>
                                <button type="button" aria-label="One day less" disabled={st.delayDays <= (ch === "email" ? 1 : 0)} onClick={() => setStep(i, { delayDays: Math.max(ch === "email" ? 1 : 0, st.delayDays - 1) })} className="flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40">
                                  <Minus className="size-3" />
                                </button>
                                <span className="flex min-w-[4.5rem] items-center justify-center gap-1 px-1 text-xs font-medium tabular-nums" title="Days to wait after the previous step">
                                  <Clock className="size-3 text-muted-foreground" />
                                  {st.delayDays} {st.delayDays === 1 ? "day" : "days"}
                                </span>
                                <button type="button" aria-label="One day more" disabled={st.delayDays >= 60} onClick={() => setStep(i, { delayDays: Math.min(60, st.delayDays + 1) })} className="flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40">
                                  <Plus className="size-3" />
                                </button>
                              </div>
                            ) : (
                              <span className="rounded-full border bg-card px-2 py-1 text-xs text-muted-foreground">If not booked</span>
                            )}
                            <span className="flex w-full items-center">
                              <span className="h-px flex-1 bg-border" />
                              <ArrowRight className="size-3.5 text-muted-foreground" />
                            </span>
                          </div>
                        )
                      })}
                      {steps.map((s, i) => {
                        const k = keyOf(s)
                        const slot = order.indexOf(s)
                        const ch = kind === "sequence" ? channelOf(s) : "email"
                        const noteLength = s.body.replace(/\{\{[^}]*\}\}/g, "").length
                        const day = order.slice(1, slot + 1).reduce((n, x) => n + (Number(x.delayDays) || 0), 0)
                        const dragging = drag?.k === k
                        return (
                          <div
                            key={k}
                            ref={(el) => {
                              if (el) cardEls.current.set(k, el)
                              else cardEls.current.delete(k)
                            }}
                            data-canvas-home={i === 0 ? "" : undefined}
                            style={{ left: STEP_ROOM + (dragging ? i * STEP_PITCH + drag.dx : slot * STEP_PITCH), top: STEP_ROOM, width: STEP_W }}
                            className={`absolute flex flex-col rounded-lg border bg-card ${
                              dragging
                                ? "z-20 -translate-y-1.5 rotate-[0.6deg] scale-[1.02] cursor-grabbing shadow-xl ring-2 ring-primary/30 transition-[transform,box-shadow] duration-150"
                                : "shadow-sm transition-[left,transform,box-shadow] duration-300 ease-out motion-reduce:transition-none"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 rounded-t-lg border-b bg-muted/40 px-3 py-2">
                              <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
                                {kind === "sequence" && steps.length > 1 && (
                                  <button
                                    type="button"
                                    aria-label={`Reorder step ${slot + 1}`}
                                    title="Drag to reorder (or use ← →)"
                                    onMouseDown={(e) => startDrag(e, s)}
                                    onKeyDown={(e) => {
                                      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
                                      e.preventDefault()
                                      const j = e.key === "ArrowLeft" ? i - 1 : i + 1
                                      if (j >= 0 && j < steps.length) setSteps((all) => moveItem(all, i, j))
                                    }}
                                    className="-ml-1 flex h-7 w-5 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
                                  >
                                    <GripVertical className="size-4" />
                                  </button>
                                )}
                                {ch === "email" ? <Mail className="size-4 shrink-0 text-muted-foreground" /> : <span aria-label="LinkedIn" className="inline-flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-[#0a66c2] text-[9px] leading-none font-bold text-white">in</span>}
                                {kind === "sequence" && <span className="text-xs font-normal text-muted-foreground">{slot + 1}.</span>}
                                <span className="truncate">{stepName(kind, order, slot)}</span>
                              </span>
                              {kind === "sequence" && (
                                <Button variant="ghost" size="icon-xs" aria-label="Remove step" title="Remove step" disabled={steps.length === 1} onClick={() => setSteps((all) => all.filter((_, j) => j !== i))}>
                                  <X />
                                </Button>
                              )}
                            </div>
                            <div className="flex flex-col gap-2 p-3">
                            {kind === "sequence" && <span className="text-xs text-muted-foreground">{slot === 0 ? "Day 0 · the release day" : `Day ${day}`}</span>}
                            {kind === "sequence" && (
                              <Select
                                value={ch}
                                onValueChange={(v) => {
                                  const c = v as StepChannel
                                  const fresh = newStep(c)
                                  setStep(i, { channel: c, subject: c === "email" ? s.subject || fresh.subject : "", body: c === "linkedin_visit" ? "" : s.body || fresh.body })
                                }}
                              >
                                <SelectTrigger className="h-8 w-full" aria-label="What this step does">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {CHANNELS.map((c) => (
                                    <SelectItem key={c.value} value={c.value}>
                                      <ChannelIcon channel={c.value} />
                                      {c.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                            {ch !== "email" && <p className="text-xs text-muted-foreground">{CHANNELS.find((c) => c.value === ch)!.hint}</p>}
                            {ch === "email" && <Input value={s.subject} onChange={(e) => setStep(i, { subject: e.target.value })} placeholder="Subject" maxLength={200} className="h-8 text-foreground" />}
                            {ch !== "linkedin_visit" && <Textarea value={s.body} onChange={(e) => setStep(i, { body: e.target.value })} placeholder={ch === "email" ? "The email" : ch === "linkedin_invite" ? "The note (optional)" : "The message"} className={`${ch === "email" ? "min-h-44" : "min-h-24"} font-mono text-[13px] text-foreground`} />}
                            {ch === "linkedin_invite" && (
                              <span className={`text-xs ${noteLength > INVITE_NOTE_MAX ? "text-destructive" : "text-muted-foreground"}`}>
                                {noteLength}/{INVITE_NOTE_MAX} characters, merge fields not counted
                              </span>
                            )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </Canvas>
                  <div className="grid gap-3 md:grid-cols-2">
                    {kind === "sequence" && (
                      <Field label="Back-up opening line">
                        <Textarea value={openingFallback} onChange={(e) => setOpeningFallback(e.target.value)} title="Used in place of {{touchOne}} when a brand has no verified touch-one observation." className="min-h-16 text-foreground" />
                      </Field>
                    )}
                    <Field label="What changed (optional)">
                      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Shorter first email" className="h-8 text-foreground" />
                    </Field>
                  </div>
                </>
              )}
            </div>

            {/* Right: merge fields and preview */}
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto border-t bg-muted/20 px-6 py-5 lg:border-t-0 lg:border-l">
              <Group title="Preview with a brand" hint="See the emails filled for one brand.">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <SearchPick options={brandOptions} value={brandId} onChange={(v) => {
                      setBrandId(v)
                      setPreview(null)
                    }} placeholder="Pick a brand" aria-label="Brand to preview" />
                  </div>
                  <Button size="sm" variant="outline" disabled={!brandId} onClick={() => void runPreview(editing || !shown ? { steps, openingFallback } : { steps: shown.steps, openingFallback: shown.openingFallback })}>
                    <Eye /> Preview
                  </Button>
                </div>
                {preview && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs text-muted-foreground">
                      {preview.contact ? `To ${preview.contact.name}${preview.contact.email ? ` <${preview.contact.email}>` : " (no email)"} · ${preview.contact.why}` : "This brand has no contact."}
                      {" · "}
                      Touch-one: {preview.touchOne === "verified" ? "verified" : preview.touchOne === "not_verified" ? "entered, not verified (not used)" : "none"}
                      {preview.usedFallbackOpening ? " · back-up opening line used" : ""}
                    </p>
                    {preview.problems.length > 0 && <p className="text-xs text-destructive">{preview.problems.join(" ")}</p>}
                    {preview.missing.length > 0 && <p className="text-xs text-[#b54708]">Empty for this brand: {preview.missing.join(", ")}.</p>}
                    {preview.check && <ContentCheckPanel check={preview.check} />}
                    <EmailPreview steps={preview.steps} />
                  </div>
                )}
              </Group>
              <Group title="Merge fields" hint={<>Add a fallback like {"{{firstName|there}}"}. Hover a field for details.</>}>
                <ul className="flex flex-col gap-1 text-xs">
                  {(fields.data ?? []).map((f) => (
                    <li key={f.key} title={f.help || undefined} className={f.help ? "cursor-help" : undefined}>
                      <code className="rounded bg-muted px-1">{`{{${f.key}}}`}</code> <span className="text-muted-foreground">{f.label}</span>
                    </li>
                  ))}
                </ul>
              </Group>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {d && !editing && canWrite && !d.archived && (
              <Button size="sm" variant="outline" onClick={startEditing}>
                <Pencil /> {draft ? "Edit the draft" : "Edit (makes a new draft)"}
              </Button>
            )}
            {d && !editing && shown?.status === "draft" && d.can.approve && (
              <Button
                size="sm"
                disabled={busy}
                title={shown.mine ? "You wrote or edited this version: it will be recorded as self-approved." : undefined}
                onClick={async () => {
                  const ok = await run(() => attempt(() => api.post(`/templates/versions/${shown.id}/approve`), `Version ${shown.version} ${shown.mine ? "self-approved" : "approved"}. Future contacts get it.`))
                  if (ok) {
                    setViewing(null)
                    void detail.reload()
                    onSaved()
                  }
                }}
              >
                <BadgeCheck /> Approve version {shown.version}
              </Button>
            )}
            {d && !editing && shown?.status === "draft" && canWrite && (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                disabled={busy}
                onClick={async () => {
                  const ok = await run(() => attempt(() => api.post(`/templates/versions/${shown.id}/discard`), "Draft discarded."))
                  if (ok) {
                    setViewing(null)
                    void detail.reload()
                    onSaved()
                  }
                }}
              >
                <Trash2 /> Discard draft
              </Button>
            )}
            {d && !editing && canWrite && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={async () => {
                  const ok = await run(() => attempt(() => api.post(`/templates/${d.id}/${d.archived ? "restore" : "archive"}`), d.archived ? "Template restored." : "Template archived."))
                  if (ok) {
                    void detail.reload()
                    onSaved()
                  }
                }}
              >
                {d.archived ? <ArchiveRestore /> : <Archive />} {d.archived ? "Restore" : "Archive"}
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            {editing && id && (
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancel edit
              </Button>
            )}
            {editing ? (
              <Button disabled={busy || name.trim().length < 2} onClick={save}>
                {busy ? "Saving…" : "Save draft"}
              </Button>
            ) : (
              <Button variant="ghost" onClick={onClose}>
                Close
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
      {metaOpen && (
        <TemplateMetaDialog
          isNew={false}
          kind={kind}
          name={name}
          description={description}
          onCancel={() => setMetaOpen(false)}
          onDone={(n, desc) => {
            setName(n)
            setDescription(desc)
            setMetaOpen(false)
          }}
        />
      )}
    </Dialog>
  )
}

/** Name and description: asked for first when making a template, edited from the title afterwards (saved with the next draft). */
function TemplateMetaDialog({ isNew, kind, name: start, description: startDesc, onCancel, onDone }: { isNew: boolean; kind: TemplateKind; name: string; description: string; onCancel: () => void; onDone: (name: string, description: string) => void }) {
  const [name, setName] = useState(start)
  const [description, setDescription] = useState(startDesc)
  const ok = name.trim().length >= 2 && description.length <= DESCRIPTION_MAX
  const what = kind === "sequence" ? "outreach sequence" : "booking template"
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogTitle>{isNew ? `New ${what}` : "Name and description"}</DialogTitle>
        <DialogDescription>{isNew ? "Name it first. You'll write the steps next." : "Saved with the next draft."}</DialogDescription>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (ok) onDone(name.trim(), description.trim())
          }}
        >
          <Field label="Name">
            <Input autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Health supplements – Entry" className="h-8 text-foreground" />
          </Field>
          <Field label="Description (optional)">
            <LimitedTextarea value={description} max={DESCRIPTION_MAX} onChange={(e) => setDescription(e.target.value)} placeholder="Who it's for" className="min-h-20 text-foreground" />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!ok}>
              {isNew ? "Continue" : "Done"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function VersionView({ kind, v }: { kind: TemplateKind; v: TemplateVersion }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Chip tone={STATUS[v.status].tone}>{STATUS[v.status].label}</Chip>
        Version {v.version} by {v.createdBy.replace(/ <.*>$/, "")} · {dateLabel(v.updatedAt)}
        {v.approvedBy && ` · ${v.selfApproved ? "self-approved" : "approved"} by ${v.approvedBy.replace(/ <.*>$/, "")} on ${dateLabel(v.approvedAt!)}`}
        {v.note && ` · “${v.note}”`}
      </p>
      {v.steps.map((s, i) => (
        <div key={i} className="flex flex-col gap-1 rounded-lg border p-3">
          <span className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-semibold">
              {channelOf(s) === "email" ? <Mail className="size-3.5 text-muted-foreground" /> : <span aria-label="LinkedIn" className="inline-flex size-4 items-center justify-center rounded-[3px] bg-[#0a66c2] text-[9px] leading-none font-bold text-white">in</span>}
              {stepName(kind, v.steps, i)}
            </span>
            <span className="text-muted-foreground">{i === 0 ? "On the release day" : kind === "booking" ? "After the reminder wait (Configuration)" : `${s.delayDays} ${s.delayDays === 1 ? "day" : "days"} after the previous step`}</span>
          </span>
          {s.subject && <span className="font-medium">{s.subject}</span>}
          {channelOf(s) === "linkedin_visit" ? <span className="text-sm text-muted-foreground">Visits their LinkedIn profile.</span> : <span className="text-sm whitespace-pre-wrap text-muted-foreground">{s.body || (channelOf(s) === "linkedin_invite" ? "(no note)" : "")}</span>}
        </div>
      ))}
      {kind === "sequence" && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Back-up opening line: </span>
          {v.openingFallback || "none (the first email has no opening line when there's no touch-one)"}
        </p>
      )}
    </div>
  )
}

/** An email template in the list: in use, draft or archived. Its own card, so it can show template-specific details later. */
function TemplateCard({ template: t, canWrite, onOpen, onChanged }: { template: TemplateSummary; canWrite: boolean; onOpen: () => void; onChanged: () => void }) {
  return (
    <ItemCard
      icon={Mail}
      title={t.name}
      dim={t.archived}
      onOpen={onOpen}
      status={
        <>
          {t.archived ? <Chip tone={TONES.MUTED}>Archived</Chip> : t.live ? <Chip tone={TONES.GREEN}>In use</Chip> : null}
          {t.draft && <Chip tone={TONES.AMBER}>Draft</Chip>}
        </>
      }
      menu={
        <MoreMenu
            label={`More options for ${t.name}`}
            actions={[
              { label: "Open", icon: ExternalLink, onSelect: onOpen },
              canWrite &&
                (t.archived
                  ? {
                      label: "Restore",
                      icon: ArchiveRestore,
                      onSelect: async () => {
                        if (await attempt(() => api.post(`/templates/${t.id}/restore`), "Template restored.")) onChanged()
                      },
                    }
                  : {
                      label: "Archive",
                      icon: Archive,
                      destructive: true,
                      disabled: t.usedIn > 0,
                      title: t.usedIn > 0 ? `Used in ${t.usedIn} matrix ${t.usedIn === 1 ? "cell" : "cells"}. Point them at another template first.` : undefined,
                      onSelect: async () => {
                        if (await attempt(() => api.post(`/templates/${t.id}/archive`), "Template archived.")) onChanged()
                      },
                    }),
            ]}
          />
      }
    />
  )
}

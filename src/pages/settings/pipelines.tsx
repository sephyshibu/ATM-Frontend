import { GripVertical, Lock, Copy, ExternalLink, Plus, Rocket, Star, Trash2, Workflow } from "lucide-react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

import { Canvas } from "@/components/common/canvas"
import { Chip } from "@/components/common/chip"
import { Field } from "@/components/common/form"
import { LimitedTextarea } from "@/components/common/limited-textarea"
import { MoreMenu } from "@/components/common/more-menu"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import type { BuildingBlocks, Pipeline, PipelineStatus, StageAction, TemplateSummary } from "@/lib/types"

import { attempt, ItemCard, ItemCards, LoadError, Loading, RenameDialog, SectionCard, useBusy } from "./shared"

// Settings → Pipelines: lead pipelines built from stage building blocks. A draft can be changed freely; publishing
// checks the building blocks and locks it. Live pipelines are offered at Move to Target; to change one, duplicate
// it. Inactive pipelines aren't offered any more, but their leads carry on.

const STATUS: Record<PipelineStatus, { label: string; tone: (typeof TONES)[keyof typeof TONES] }> = {
  draft: { label: "Draft", tone: TONES.AMBER },
  live: { label: "Live", tone: TONES.GREEN },
  inactive: { label: "Inactive", tone: TONES.MUTED },
}

export function PipelinesSection() {
  const { can } = useSession()
  const canEdit = can("settings.edit")
  const list = useApi<Pipeline[]>("/pipelines")
  const [open, setOpen] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [busy, run] = useBusy()

  if (open) return <Builder id={open} canEdit={canEdit} onBack={() => { setOpen(null); void list.reload() }} onOpen={setOpen} />

  const act = async (fn: () => Promise<unknown>, done: string) => (await run(() => attempt(fn, done))) && list.reload()

  return (
    <SectionCard
      value="pipelines"
      title="Pipelines"
      description="The stages a lead moves through after Target."
      canEdit={canEdit}
      lock={false}
      action={
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus /> New pipeline
        </Button>
      }
    >
      {list.error ? (
        <LoadError message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : (
        <ItemCards>
          {list.data.map((p) => (
            <PipelineCard key={p.id} pipeline={p} canEdit={canEdit} onOpen={() => setOpen(p.id)} act={act} />
          ))}
        </ItemCards>
      )}
      {creating && <NewPipeline busy={busy} onClose={() => setCreating(false)} onCreate={async (name, description) => { const r = await run(() => attempt(() => api.post<Pipeline>("/pipelines", { name, ...(description ? { description } : {}) }), "Draft created with the six core stages.")); if (r) { setCreating(false); setOpen(r.id) } }} />}
    </SectionCard>
  )
}

/** A pipeline description's limit. The backend allows 500, so a shorter limit is safe. */
const DESCRIPTION_MAX = 150

function NewPipeline({ busy, onClose, onCreate }: { busy: boolean; onClose: () => void; onCreate: (name: string, description: string) => void }) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>New pipeline</DialogTitle>
          <DialogDescription>Starts as a draft. Edit it, then publish.</DialogDescription>
        </DialogHeader>
        <Field label="Name">
          <Input autoFocus placeholder="e.g. Outbound Asia expansion" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </Field>
        <Field label="Description (optional)">
          <LimitedTextarea value={description} max={DESCRIPTION_MAX} onChange={(e) => setDescription(e.target.value)} placeholder="What it's for" className="min-h-20" />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || name.trim().length < 2} onClick={() => onCreate(name.trim(), description.trim())}>
            Create draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type EditStage = { key: string; id?: string; type: string; name: string; description: string; actions: StageAction[] }
let seq = 0
const keyed = (s: Omit<EditStage, "key">): EditStage => ({ ...s, key: s.id ?? `new-${++seq}` })

function Builder({ id, canEdit, onBack, onOpen }: { id: string; canEdit: boolean; onBack: () => void; onOpen: (id: string) => void }) {
  const p = useApi<Pipeline>(`/pipelines/${id}`)
  const blocks = useApi<BuildingBlocks>("/pipelines/building-blocks")
  const templates = useApi<TemplateSummary[]>("/templates")
  const forms = useApi<{ id: string; name: string }[]>("/forms/stage-live")
  const [stages, setStages] = useState<EditStage[] | null>(null)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [renaming, setRenaming] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [busy, run] = useBusy()
  const d = p.data
  const editable = !!d?.editable && canEdit

  // Old builds kept card positions in this browser; the canvas is a fixed row now, so clear them.
  useEffect(() => {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith("atm.pipeline-layout.")).forEach((k) => localStorage.removeItem(k))
    } catch {
      /* storage blocked: nothing to clear */
    }
  }, [])
  // The card being dragged by its handle: how far it has moved, and the slot it would drop into.
  const [live, setLive] = useState<{ key: string; dx: number; to: number } | null>(null)
  const [home] = useState(0)
  // The order on screen: while dragging, the dragged stage already sits in the slot it would drop into.
  const shown = useMemo(() => {
    const list = stages ?? []
    const from = live ? list.findIndex((x) => x.key === live.key) : -1
    return live && from >= 0 && from !== live.to ? moveTo(list, from, live.to) : list
  }, [stages, live])
  const placed = useMemo(() => Object.fromEntries(shown.map((st, i) => [st.key, { x: i * STEP, y: 0 }])) as Record<string, Point>, [shown])
  // Card heights, for the board's height and the arrows.
  const cardEls = useRef(new Map<string, HTMLDivElement>())
  const [heights, setHeights] = useState<Record<string, number>>({})
  useLayoutEffect(() => {
    const next: Record<string, number> = {}
    cardEls.current.forEach((el, k) => (next[k] = el.offsetHeight))
    const same = Object.keys(next).length === Object.keys(heights).length && Object.entries(next).every(([k, h]) => heights[k] === h)
    if (!same) setHeights(next)
  })
  const isFixedType = (type: string) => (FIXED_START as readonly string[]).includes(type)
  const canMove = (st: EditStage) => editable && !isFixedType(st.type)
  // Drag a card sideways by its handle; the others slide aside, and letting go puts it in that slot.
  const startDrag = (e: React.MouseEvent<HTMLElement>, st: EditStage) => {
    if (e.button !== 0 || !canMove(st)) return
    e.preventDefault()
    const zoomEl = e.currentTarget.closest("[data-board]")?.parentElement
    const scale = (zoomEl && parseFloat(getComputedStyle(zoomEl).zoom)) || 1
    const list = stages ?? []
    const from = list.findIndex((x) => x.key === st.key)
    const hi = list.length - 1
    const lo = Math.min(FIXED_START.length, hi)
    const sx = e.clientX
    let cur = { key: st.key, dx: 0, to: from }
    let frame = 0
    setLive(cur)
    const move = (m: MouseEvent) => {
      const x = Math.min(hi * STEP + 40, Math.max(lo * STEP - 40, from * STEP + (m.clientX - sx) / scale))
      cur = { key: st.key, dx: x - from * STEP, to: Math.min(hi, Math.max(lo, Math.round(x / STEP))) }
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0
        setLive(cur)
      })
    }
    const end = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("mousemove", move)
      window.removeEventListener("mouseup", end)
      setLive(null)
      if (cur.to !== from) change((l) => moveTo(l, from, cur.to))
    }
    window.addEventListener("mousemove", move)
    window.addEventListener("mouseup", end)
  }

  useEffect(() => {
    if (!d) return
    setStages(d.stages.map((s) => keyed({ id: s.id, type: s.type, name: s.name, description: s.description ?? "", actions: s.actions })))
    setName(d.name)
    setDescription(d.description ?? "")
    setDirty(false)
  }, [d])

  const change = (fn: (list: EditStage[]) => EditStage[]) => {
    setStages((cur) => (cur ? fn(cur) : cur))
    setDirty(true)
  }
  const label = (type: string) => blocks.data?.types.find((t) => t.type === type)?.label ?? type

  const save = async () => {
    if (!stages) return
    const ok = await run(() =>
      attempt(async () => {
        if (name.trim() !== d!.name || description.trim() !== (d!.description ?? "")) await api.patch(`/pipelines/${id}`, { name: name.trim(), description: description.trim() })
        if (editable) await api.put(`/pipelines/${id}/stages`, { stages: stages.map((s) => ({ id: s.id, type: s.type, name: s.name, description: s.description, actions: s.actions })) })
        return true
      }, "Saved."),
    )
    if (ok) void p.reload()
  }

  return (
    <SectionCard
      value="pipelines"
      title={d ? name || d.name : "Pipeline"}
      onEditTitle={d && canEdit ? () => setRenaming(true) : undefined}
      status={
        d ? (
          <>
            {d.isDefault && <Chip tone={TONES.BLUE}>Default</Chip>}
            {d.isDefault && (
              <span className="flex size-6 items-center justify-center rounded-full bg-muted text-muted-foreground" title="Locked: duplicate it to make changes" aria-label="Locked">
                <Lock className="size-3.5" />
              </span>
            )}
            <Chip tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Chip>
          </>
        ) : undefined
      }
      description={d?.editable ? "Draft: change anything, then publish it." : d?.status === "live" ? "Live: locked. Duplicate it to make changes." : "Inactive: no longer offered at Target."}
      canEdit={canEdit}
      lock={false}
      onBack={onBack}
      backLabel="Back to all pipelines"
      end={
        d && stages && (
          <span className="ml-2 flex items-center gap-2 border-l pl-3">
            {dirty && <span className="text-xs text-muted-foreground">Unsaved</span>}
            {canEdit && !d.editable && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  const r = await run(() => attempt(() => api.post<Pipeline>(`/pipelines/${id}/duplicate`), "Duplicated as a draft."))
                  if (r) onOpen(r.id)
                }}
              >
                <Copy /> Duplicate to change it
              </Button>
            )}
            {canEdit && (
              <Button size="sm" variant="outline" disabled={busy || !dirty} onClick={() => void save()}>
                Save
              </Button>
            )}
            {editable && (
              <Button
                size="sm"
                disabled={busy || dirty}
                title={dirty ? "Save first" : undefined}
                onClick={async () => (await run(() => attempt(() => api.post(`/pipelines/${id}/publish`), `${d.name} is live.`))) && p.reload()}
              >
                <Rocket /> Publish
              </Button>
            )}
          </span>
        )
      }
    >
      {p.error ? (
        <LoadError message={p.error} retry={p.reload} />
      ) : !d || !stages || !blocks.data ? (
        <Loading />
      ) : (
        <>
          {renaming && (
            <RenameDialog
              what="pipeline"
              name={name}
              description={description}
              descriptionMax={DESCRIPTION_MAX}
              onCancel={() => setRenaming(false)}
              onDone={(n, desc) => {
                setName(n)
                setDescription(desc)
                setDirty(true)
                setRenaming(false)
              }}
            />
          )}

          {editable && !fixedStartOk(stages) && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-sm text-[#b54708]">
              Register, Target and Contacted must come first.
              <Button size="sm" variant="outline" onClick={() => change(fixStart)}>
                Fix the order
              </Button>
            </div>
          )}
          <Canvas
            className="h-[calc(100dvh-11rem)] min-h-96"
            home={home}
            fab={
              <span className="flex items-center gap-2">
                {editable && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button className="rounded-full shadow-lg">
                      <Plus /> Add stage
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="top" className="w-72">
                    {blocks.data.types.map((t) => (
                      <DropdownMenuItem key={t.type} onSelect={() => change((list) => insertStage(list, keyed({ type: t.type, name: t.type === "custom" ? "New step" : t.label, description: "", actions: [] })))}>
                        <span className="flex flex-col">
                          <span className="font-medium">{t.label}</span>
                          <span className="text-xs text-muted-foreground">{STAGE_HELP[t.type] ?? t.help}</span>
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                )}
              </span>
            }
          >
            <div
              data-board
              data-pan
              className="relative"
              style={{ width: stages.length * STEP - GAP_X + ROOM * 2, height: Math.max(...stages.map((st) => heights[st.key] ?? 400)) + ROOM * 2 }}
            >
              <svg className="pointer-events-none absolute overflow-visible" style={{ left: ROOM, top: ROOM, width: 1, height: 1, opacity: live ? 0 : 1, transition: live ? "opacity 120ms ease-out" : "opacity 220ms ease-out 300ms" }} aria-hidden>
                <defs>
                  <marker id="stage-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0 0 L10 5 L0 10 z" className="fill-muted-foreground" />
                  </marker>
                </defs>
                {shown.slice(1).map((st, i) => (
                  <path
                    key={st.key}
                    d={linkPath({ ...placed[shown[i].key], h: heights[shown[i].key] ?? 120 }, { ...placed[st.key], h: heights[st.key] ?? 120 })}
                    style={{ d: `path("${linkPath({ ...placed[shown[i].key], h: heights[shown[i].key] ?? 120 }, { ...placed[st.key], h: heights[st.key] ?? 120 })}")`, transition: "d 300ms ease-out" } as React.CSSProperties}
                    fill="none"
                    className="stroke-muted-foreground/60"
                    strokeWidth={1.5}
                    markerEnd="url(#stage-arrow)"
                  />
                ))}
              </svg>
            {stages.map((s, i) => {
              const fixed = (FIXED_START as readonly string[]).includes(s.type)
              return (
                <div
                  key={s.key}
                  ref={(el) => {
                    if (el) cardEls.current.set(s.key, el)
                    else cardEls.current.delete(s.key)
                  }}
                  data-canvas-home={i === 0 ? "" : undefined}
                  style={{ left: ROOM + (live?.key === s.key ? i * STEP + live.dx : placed[s.key].x), top: ROOM, width: CARD_W }}
                  className={`absolute flex flex-col gap-3 rounded-xl border bg-card p-4 ${
                    live?.key === s.key
                      ? "z-20 -translate-y-1.5 rotate-[0.6deg] scale-[1.02] cursor-grabbing shadow-xl ring-2 ring-primary/30 transition-[transform,box-shadow] duration-150"
                      : "shadow-xs transition-[left,top,transform,box-shadow] duration-300 ease-out motion-reduce:transition-none"
                  }`}
                >
                    <div className="flex items-center gap-2">
                      {canMove(s) && (
                        <button
                          type="button"
                          aria-label={`Reorder ${s.name}`}
                          title="Drag to reorder (or use ← →)"
                          onMouseDown={(e) => startDrag(e, s)}
                          onKeyDown={(e) => {
                            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
                            e.preventDefault()
                            const j = e.key === "ArrowLeft" ? i - 1 : i + 1
                            if (j >= Math.min(FIXED_START.length, stages.length - 1) && j < stages.length) change((l) => moveTo(l, i, j))
                          }}
                          className="-ml-1.5 flex h-7 w-5 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
                        >
                          <GripVertical className="size-4" />
                        </button>
                      )}
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">{shown.indexOf(s) + 1}</span>
                      <Chip tone={s.type === "custom" ? TONES.VIOLET : TONES.BLUE}>{label(s.type)}</Chip>
                      {editable && (
                        <span className="ml-auto flex items-center">
                          <Button variant="ghost" size="icon-xs" aria-label="Remove stage" disabled={fixed} title={fixed ? "Register, Target and Contacted are fixed" : "Remove stage"} onClick={() => change((list) => list.filter((x) => x.key !== s.key))}>
                            <Trash2 />
                          </Button>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <InlineText
                        value={s.name}
                        label="Stage name"
                        editable={editable}
                        maxLength={60}
                        required
                        className="text-base font-semibold"
                        onChange={(v) => change((list) => list.map((x) => (x.key === s.key ? { ...x, name: v } : x)))}
                      />
                      <InlineText
                        value={s.description}
                        label="Stage description"
                        editable={editable}
                        maxLength={STAGE_DESCRIPTION_MAX}
                        counter
                        placeholder="Add a description"
                        className="text-sm text-muted-foreground"
                        onChange={(v) => change((list) => list.map((x) => (x.key === s.key ? { ...x, description: v } : x)))}
                      />
                    </div>
                    <div className="border-t pt-3">
                      <Actions stage={s} blocks={blocks.data!} templates={templates.data ?? []} forms={forms.data ?? []} editable={editable} onChange={(actions) => change((list) => list.map((x) => (x.key === s.key ? { ...x, actions } : x)))} />
                    </div>
                </div>
              )
            })}
            </div>
          </Canvas>

          {d.status === "draft" && d.problems.length > 0 && !dirty && (
            <div className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-sm text-[#b54708]">
              Before it can go live: {d.problems.join(" ")}
            </div>
          )}

        </>
      )}
    </SectionCard>
  )
}

/** Short wording for each stage type (the backend sends a longer version; it is used for any type not listed here). */
const STAGE_HELP: Record<string, string> = {
  register: "Fixed, first. Brands you import or add.",
  target: "Fixed, second. Can send the email sequence via lemlist.",
  contacted: "Fixed, third. The first email was delivered; replies move the lead on.",
  warm: "Ready for a call. Can send the booking link.",
  hot: "The prospect booked a call.",
  sql: "Marked SQL after the call. The end of the pipeline.",
  custom: "Your own step after Contacted. Can use a checklist, form or email sequence.",
}

type Point = { x: number; y: number }
const CARD_W = 400
/** Empty room around the cards, so the canvas can be moved in every direction. */
const ROOM = 480
const GAP_X = 72
const STEP = CARD_W + GAP_X

/** The list with one item taken out and put back at another index. */
function moveTo<T>(list: T[], from: number, to: number): T[] {
  const out = [...list]
  const [item] = out.splice(from, 1)
  out.splice(to, 0, item)
  return out
}
/** Stage descriptions are short notes (the backend allows 300). */
const STAGE_DESCRIPTION_MAX = 150

/** Text that reads as plain text; hovering shows a box, and a click turns it into a field (Enter or leaving saves, Esc cancels). */
function InlineText({
  value,
  label,
  editable,
  maxLength,
  required,
  counter,
  placeholder,
  className,
  onChange,
}: {
  value: string
  label: string
  editable: boolean
  maxLength: number
  required?: boolean
  /** Shows "used / limit" while editing. */
  counter?: boolean
  placeholder?: string
  className?: string
  onChange: (v: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  if (!editable) return value ? <p className={`px-2 py-1 ${className ?? ""}`}>{value}</p> : null
  const done = () => {
    if (draft === null) return
    const next = draft.trim()
    if (next !== value && (next || !required)) onChange(next)
    setDraft(null)
  }
  if (draft !== null)
    return (
      <span className="flex flex-col gap-1">
      <Input
        autoFocus
        value={draft}
        maxLength={maxLength}
        aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "Enter") done()
          if (e.key === "Escape") setDraft(null)
        }}
        className={`h-auto px-2 py-1 ${className ?? ""}`}
      />
      {counter && (
        <span className={`self-end text-xs tabular-nums ${draft.length >= maxLength ? "text-[#b54708]" : "text-muted-foreground"}`}>
          {draft.length} / {maxLength}
        </span>
      )}
      </span>
    )
  return (
    <button
      type="button"
      title={`Edit ${label.toLowerCase()}`}
      onClick={() => setDraft(value)}
      className={`w-full rounded-md px-2 py-1 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none ${className ?? ""}`}
    >
      {value || <span className="italic opacity-70">{placeholder}</span>}
    </button>
  )
}

/** An arrow from one card to the next, leaving and entering on the sides that face each other. */
function linkPath(a: Point & { h: number }, b: Point & { h: number }) {
  const head = 28
  if (b.x >= a.x + CARD_W + 24 || b.x + CARD_W <= a.x - 24) {
    const right = b.x > a.x
    const x1 = right ? a.x + CARD_W : a.x
    const x2 = right ? b.x - 2 : b.x + CARD_W + 2
    const y1 = a.y + head
    const y2 = b.y + head
    const bend = Math.max(40, Math.abs(x2 - x1) / 2) * (right ? 1 : -1)
    return `M${x1} ${y1} C${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`
  }
  const down = b.y >= a.y
  const x1 = a.x + CARD_W / 2
  const x2 = b.x + CARD_W / 2
  const y1 = down ? a.y + a.h : a.y
  const y2 = down ? b.y - 2 : b.y + b.h + 2
  const bend = Math.max(30, Math.abs(y2 - y1) / 2) * (down ? 1 : -1)
  return `M${x1} ${y1} C${x1} ${y1 + bend}, ${x2} ${y2 - bend}, ${x2} ${y2}`
}

/** Every pipeline starts Register → Target → Contacted. */
const FIXED_START = ["register", "target", "contacted"] as const
/** Whether stage i is one of the fixed first three, in its place (it can't be moved, nor anything swapped into it). */
const fixedStartOk = (list: EditStage[]) => FIXED_START.every((t, i) => list.at(i)?.type === t)
/** Moves Register, Target and Contacted to the top, in that order; everything else keeps its order below them. */
function fixStart(list: EditStage[]) {
  const first = FIXED_START.map((t) => list.find((x) => x.type === t)).filter((x): x is EditStage => !!x)
  return [...first, ...list.filter((x) => !first.includes(x))]
}

/** A new stage goes before SQL (custom steps and repeats are checked on publish). */
function insertStage(list: EditStage[], s: EditStage) {
  const at = list.findIndex((x) => x.type === "sql")
  return at < 0 ? [...list, s] : [...list.slice(0, at), s, ...list.slice(at)]
}

/** The actions a stage may carry (by its building block), each switched on with its settings. */
function Actions({ stage, blocks, templates, forms, editable, onChange }: { stage: EditStage; blocks: BuildingBlocks; templates: TemplateSummary[]; forms: { id: string; name: string }[]; editable: boolean; onChange: (a: StageAction[]) => void }) {
  const allowed = blocks.actions.filter((a) => a.stages.includes(stage.type))
  const has = (type: string) => stage.actions.find((a) => a.type === type)
  const set = (type: string, on: boolean, value?: StageAction) => onChange(on ? [...stage.actions.filter((a) => a.type !== type), value!] : stage.actions.filter((a) => a.type !== type))
  const update = (value: StageAction) => onChange(stage.actions.map((a) => (a.type === value.type ? value : a)))
  const pick = (kind: "sequence" | "booking") => templates.filter((t) => t.kind === kind && !t.archived && t.live)

  return (
    <div className="flex flex-col divide-y">
      {allowed.map((a) => {
        const on = has(a.type)
        return (
          <div key={a.type} className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0">
            <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
              <span>{a.label}</span>
              <Switch
                checked={!!on}
                disabled={!editable}
                onCheckedChange={(c) =>
                  set(a.type, c, a.type === "email_sequence" ? { type: "email_sequence", template: "matrix" } : a.type === "booking_emails" ? { type: "booking_emails", template: "matrix", reminders: 2, waitDays: 3 } : a.type === "form" ? { type: "form", formId: forms[0]?.id ?? "" } : { type: "checklist", items: [] })
                }
              />
            </label>
            {on?.type === "email_sequence" && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Template</span>
                <TemplatePick value={on.template} options={pick("sequence")} disabled={!editable} onChange={(template) => update({ ...on, template })} />
                <span className="text-xs text-muted-foreground">
                  {stage.type === "target"
                    ? "Sent 5 minutes after the lead enters Target (after its checklist or form, if it has one). The first email delivered moves it to Contacted."
                    : "Sent through lemlist, in its own campaign, 5 minutes after the lead reaches this step. Marked Interested in lemlist: the lead moves on to the next stage."}
                </span>
              </div>
            )}
            {on?.type === "email_sequence" && stage.type === "target" && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">If nobody replies</span>
                <Select value={on.noReply ?? "stay"} disabled={!editable} onValueChange={(v) => update({ ...on, noReply: v as "stay" | "rested" | "nurture" | "watch", noReplyDays: on.noReplyDays ?? 5, nurtureDays: on.nurtureDays ?? 90 })}>
                  <SelectTrigger className="h-8 w-56 max-w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stay">Stay at Contacted</SelectItem>
                    <SelectItem value="rested">Move to Rested</SelectItem>
                    <SelectItem value="nurture">Move to Nurture</SelectItem>
                    <SelectItem value="watch">Move to Watch</SelectItem>
                  </SelectContent>
                </Select>
                {on.noReply && on.noReply !== "stay" && (
                  <>
                    <Input className="h-8 w-16" type="number" min={1} max={30} value={on.noReplyDays ?? 5} disabled={!editable} onChange={(e) => update({ ...on, noReplyDays: Math.max(1, Math.min(30, Number(e.target.value) || 5)) })} aria-label="Days after the last email" />
                    <span className="text-muted-foreground">days after the last email</span>
                  </>
                )}
                {on.noReply === "nurture" && (
                  <>
                    <span className="text-muted-foreground">, for</span>
                    <Input className="h-8 w-20" type="number" min={7} max={365} value={on.nurtureDays ?? 90} disabled={!editable} onChange={(e) => update({ ...on, nurtureDays: Math.max(7, Math.min(365, Number(e.target.value) || 90)) })} aria-label="Days in Nurture" />
                    <span className="text-muted-foreground">days</span>
                  </>
                )}
                <span className="text-xs text-muted-foreground">Checked daily. Unsubscribed or bounced: Suppressed straight away. Not now: Nurture. Not interested: Disqualified.</span>
              </div>
            )}
            {on?.type === "booking_emails" && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Template</span>
                <TemplatePick value={on.template} options={pick("booking")} disabled={!editable} onChange={(template) => update({ ...on, template })} />
                <span className="text-muted-foreground">Reminders</span>
                <Select value={String(on.reminders)} disabled={!editable} onValueChange={(v) => update({ ...on, reminders: Number(v) })}>
                  <SelectTrigger className="h-8 w-20">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[0, 1, 2].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-muted-foreground">days apart</span>
                <Input className="h-8 w-16" type="number" min={1} max={14} value={on.waitDays} disabled={!editable} onChange={(e) => update({ ...on, waitDays: Math.max(1, Math.min(14, Number(e.target.value) || 1)) })} aria-label="Days between booking emails" />
                <span className="text-xs text-muted-foreground">Sent when a reply is marked Interested; stops when they book or reply.</span>
              </div>
            )}
            {on?.type === "booking_emails" && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">If they don't book</span>
                <Select value={on.noBooking ?? "stay"} disabled={!editable} onValueChange={(v) => update({ ...on, noBooking: v as "stay" | "nurture", nurtureDays: on.nurtureDays ?? 90, nurtureTemplate: on.nurtureTemplate ?? "none" })}>
                  <SelectTrigger className="h-8 w-56 max-w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stay">Stay at Warm</SelectItem>
                    <SelectItem value="nurture">Move to Nurture</SelectItem>
                  </SelectContent>
                </Select>
                {on.noBooking === "nurture" && (
                  <>
                    <span className="text-muted-foreground">for</span>
                    <Input className="h-8 w-20" type="number" min={7} max={365} value={on.nurtureDays ?? 90} disabled={!editable} onChange={(e) => update({ ...on, nurtureDays: Math.max(7, Math.min(365, Number(e.target.value) || 90)) })} aria-label="Days in Nurture" />
                    <span className="text-muted-foreground">days, with</span>
                    <Select value={on.nurtureTemplate ?? "none"} disabled={!editable} onValueChange={(v) => update({ ...on, nurtureTemplate: v })}>
                      <SelectTrigger className="h-8 w-64 max-w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No nurture emails</SelectItem>
                        {pick("sequence").map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name} (v{t.live!.version})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <span className="text-xs text-muted-foreground">Checked daily, after the last reminder plus one more wait. Back to Warm when the days are up.</span>
                  </>
                )}
              </div>
            )}
            {on?.type === "form" && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Form</span>
                <Select value={on.formId} disabled={!editable} onValueChange={(formId) => update({ ...on, formId })}>
                  <SelectTrigger className="h-8 w-64 max-w-full">
                    <SelectValue placeholder={forms.length ? "Pick a stage form" : "No live stage form yet"} />
                  </SelectTrigger>
                  <SelectContent>
                    {forms.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">Emailed to the main contact 5 minutes after the lead enters this stage (Settings → Forms).</span>
              </div>
            )}
            {on?.type === "checklist" && (
              <Textarea
                className="w-full min-w-0 text-sm"
                rows={Math.max(2, on.items.length + 1)}
                disabled={!editable}
                placeholder={"One item per line, e.g.\nConfirm the signer's name\nSend the deck"}
                value={on.items.join("\n")}
                onChange={(e) => update({ ...on, items: e.target.value.split("\n") })}
                onBlur={() => update({ ...on, items: on.items.map((x) => x.trim()).filter(Boolean) })}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

function TemplatePick({ value, options, disabled, onChange }: { value: string; options: TemplateSummary[]; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-64 max-w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="matrix">Picked by the template matrix</SelectItem>
        {options.map((t) => (
          <SelectItem key={t.id} value={t.id}>
            {t.name} (v{t.live!.version})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** A pipeline in the list: its status and whether it's the default. Its own card, so it can show pipeline-specific details later. */
function PipelineCard({ pipeline: p, canEdit, onOpen, act }: { pipeline: Pipeline; canEdit: boolean; onOpen: () => void; act: (fn: () => Promise<unknown>, done: string) => unknown }) {
  return (
    <ItemCard
      icon={Workflow}
      title={p.name}
      onOpen={onOpen}
      status={
        <>
          <Chip tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Chip>
          {p.isDefault && <Chip tone={TONES.BLUE}>Default</Chip>}
          {p.isDefault && (
            <span className="flex size-6 items-center justify-center rounded-full bg-muted text-muted-foreground" title="Locked: duplicate it to make changes" aria-label="Locked">
              <Lock className="size-3.5" />
            </span>
          )}
        </>
      }
      menu={
        <MoreMenu
          label={`More options for ${p.name}`}
          actions={[
            { label: p.editable && canEdit ? "Edit" : "Open", icon: ExternalLink, onSelect: onOpen },
            canEdit && { label: "Duplicate", icon: Copy, onSelect: () => void act(() => api.post(`/pipelines/${p.id}/duplicate`), `Duplicated ${p.name} as a draft.`) },
            canEdit && p.status === "live" && !p.isDefault && { label: "Make default", icon: Star, onSelect: () => void act(() => api.post(`/pipelines/${p.id}/default`), `${p.name} is now the default.`) },
            canEdit && p.status === "live" && !p.isDefault && { label: "Deactivate", onSelect: () => void act(() => api.post(`/pipelines/${p.id}/active`, { active: false }), `${p.name} is no longer offered at Target.`) },
            canEdit && p.status === "inactive" && { label: "Reactivate", onSelect: () => void act(() => api.post(`/pipelines/${p.id}/active`, { active: true }), `${p.name} is live again.`) },
            canEdit && !p.isDefault && !p.usedBy && { label: "Delete", icon: Trash2, destructive: true, separator: true, onSelect: () => void act(() => api.post(`/pipelines/${p.id}/delete`), `Deleted ${p.name}.`) },
          ]}
        />
      }
    />
  )
}

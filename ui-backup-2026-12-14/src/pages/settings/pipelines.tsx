import { ArrowDown, ArrowLeft, ArrowUp, Copy, Plus, Rocket, Star, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"

import { Chip } from "@/components/common/chip"
import { MoreMenu } from "@/components/common/more-menu"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import type { BuildingBlocks, Pipeline, PipelineStatus, StageAction, TemplateSummary } from "@/lib/types"

import { attempt, Group, LoadError, Loading, SectionCard, useBusy } from "./shared"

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
      description="Lead pipelines built from stage building blocks. A lead joins one when it moves to Target; each stage's actions run when a lead enters it."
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
        <div className="flex flex-col divide-y rounded-lg border">
          {list.data.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <button type="button" className="flex min-w-0 flex-col gap-1 text-left" onClick={() => setOpen(p.id)}>
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {p.name}
                  <Chip tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Chip>
                  {p.isDefault && <Chip tone={TONES.BLUE}>Default</Chip>}
                </span>
                <span className="text-xs text-muted-foreground">{p.stages.map((s) => s.name).join(" → ")}</span>
                <span className="text-xs text-muted-foreground">
                  {p.openLeads} open lead{p.openLeads === 1 ? "" : "s"}
                  {p.status === "draft" && p.problems.length ? ` · not ready: ${p.problems.length} thing${p.problems.length === 1 ? "" : "s"} to fix` : ""}
                </span>
              </button>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" onClick={() => setOpen(p.id)}>
                  {p.editable && canEdit ? "Edit" : "Open"}
                </Button>
                {canEdit && (
                  <MoreMenu
                    actions={[
                      { label: "Duplicate", icon: Copy, onSelect: () => void act(() => api.post(`/pipelines/${p.id}/duplicate`), `Duplicated ${p.name} as a draft.`) },
                      p.status === "live" && !p.isDefault && { label: "Make default", icon: Star, onSelect: () => void act(() => api.post(`/pipelines/${p.id}/default`), `${p.name} is now the default.`) },
                      p.status === "live" && !p.isDefault && { label: "Deactivate", onSelect: () => void act(() => api.post(`/pipelines/${p.id}/active`, { active: false }), `${p.name} is no longer offered at Target.`) },
                      p.status === "inactive" && { label: "Reactivate", onSelect: () => void act(() => api.post(`/pipelines/${p.id}/active`, { active: true }), `${p.name} is live again.`) },
                      !p.isDefault && !p.usedBy && { label: "Delete", icon: Trash2, destructive: true, separator: true, onSelect: () => void act(() => api.post(`/pipelines/${p.id}/delete`), `Deleted ${p.name}.`) },
                    ]}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {creating && <NewPipeline busy={busy} onClose={() => setCreating(false)} onCreate={async (name) => { const r = await run(() => attempt(() => api.post<Pipeline>("/pipelines", { name }), "Draft created with the six core stages.")); if (r) { setCreating(false); setOpen(r.id) } }} />}
    </SectionCard>
  )
}

function NewPipeline({ busy, onClose, onCreate }: { busy: boolean; onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState("")
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>New pipeline</DialogTitle>
          <DialogDescription>It starts as a draft with the six core stages; add custom steps and actions, then publish it.</DialogDescription>
        </DialogHeader>
        <Input autoFocus placeholder="e.g. Outbound Asia expansion" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || name.trim().length < 2} onClick={() => onCreate(name.trim())}>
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
  const [dirty, setDirty] = useState(false)
  const [busy, run] = useBusy()
  const d = p.data
  const editable = !!d?.editable && canEdit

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
      title={d ? d.name : "Pipeline"}
      description={d?.editable ? "Draft: change anything, then publish it. Publishing checks the building blocks and locks the pipeline." : d?.status === "live" ? "Live: locked. Duplicate it to make changes; leads already in it carry on." : "Inactive: not offered at Target any more. Its leads carry on."}
      canEdit={canEdit}
      lock={false}
      action={
        <Button size="sm" variant="ghost" onClick={onBack}>
          <ArrowLeft /> All pipelines
        </Button>
      }
    >
      {p.error ? (
        <LoadError message={p.error} retry={p.reload} />
      ) : !d || !stages || !blocks.data ? (
        <Loading />
      ) : (
        <>
          <Group title="Name">
            <div className="grid gap-2 sm:grid-cols-2">
              <Input value={name} disabled={!canEdit} onChange={(e) => { setName(e.target.value); setDirty(true) }} maxLength={80} aria-label="Pipeline name" />
              <Input value={description} disabled={!canEdit} placeholder="What it's for (optional)" onChange={(e) => { setDescription(e.target.value); setDirty(true) }} maxLength={500} aria-label="Description" />
            </div>
          </Group>

          <Group
            title="Stages"
            hint="Register, Target and Contacted always come first, in that order. Your custom steps go after Contacted: an Interested reply moves the lead to the stage right after Contacted."
            action={
              editable && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline">
                      <Plus /> Add stage
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72">
                    {blocks.data.types.map((t) => (
                      <DropdownMenuItem key={t.type} onSelect={() => change((list) => insertStage(list, keyed({ type: t.type, name: t.type === "custom" ? "New step" : t.label, description: "", actions: [] })))}>
                        <span className="flex flex-col">
                          <span className="font-medium">{t.label}</span>
                          <span className="text-xs text-muted-foreground">{t.help}</span>
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )
            }
          >
            {editable && !fixedStartOk(stages) && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-sm text-[#b54708]">
                The first three stages must be Register, Target, Contacted. Custom steps now go after Contacted.
                <Button size="sm" variant="outline" onClick={() => change(fixStart)}>
                  Put Register, Target, Contacted first
                </Button>
              </div>
            )}
            <ol className="flex flex-col gap-2">
              {stages.map((s, i) => (
                <li key={s.key} className="flex flex-col gap-3 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-5 text-right text-xs text-muted-foreground">{i + 1}</span>
                    <Chip tone={s.type === "custom" ? TONES.VIOLET : TONES.BLUE}>{label(s.type)}</Chip>
                    <Input className="h-8 max-w-64" value={s.name} disabled={!editable} onChange={(e) => change((list) => list.map((x) => (x.key === s.key ? { ...x, name: e.target.value } : x)))} maxLength={60} aria-label="Stage name" />
                    <Input className="h-8 min-w-48 flex-1" value={s.description} disabled={!editable} placeholder="What happens here (optional)" onChange={(e) => change((list) => list.map((x) => (x.key === s.key ? { ...x, description: e.target.value } : x)))} maxLength={300} aria-label="Stage description" />
                    {editable && (
                      <span className="flex items-center">
                        <Button variant="ghost" size="icon-xs" aria-label="Move up" disabled={i === 0 || isFixed(stages, i) || isFixed(stages, i - 1)} onClick={() => change((list) => swap(list, i, i - 1))}>
                          <ArrowUp />
                        </Button>
                        <Button variant="ghost" size="icon-xs" aria-label="Move down" disabled={i === stages.length - 1 || isFixed(stages, i) || isFixed(stages, i + 1)} onClick={() => change((list) => swap(list, i, i + 1))}>
                          <ArrowDown />
                        </Button>
                        <Button variant="ghost" size="icon-xs" aria-label="Remove stage" disabled={(FIXED_START as readonly string[]).includes(s.type)} title={(FIXED_START as readonly string[]).includes(s.type) ? "Register, Target and Contacted are fixed" : undefined} onClick={() => change((list) => list.filter((x) => x.key !== s.key))}>
                          <Trash2 />
                        </Button>
                      </span>
                    )}
                  </div>
                  <p className="pl-7 text-xs text-muted-foreground">{blocks.data!.types.find((t) => t.type === s.type)?.help}</p>
                  <Actions stage={s} blocks={blocks.data!} templates={templates.data ?? []} forms={forms.data ?? []} editable={editable} onChange={(actions) => change((list) => list.map((x) => (x.key === s.key ? { ...x, actions } : x)))} />
                </li>
              ))}
            </ol>
          </Group>

          {d.status === "draft" && d.problems.length > 0 && !dirty && (
            <div className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-sm text-[#b54708]">
              Before it can go live: {d.problems.join(" ")}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <Button disabled={busy || !dirty} onClick={() => void save()}>
                Save
              </Button>
            )}
            {editable && (
              <Button
                variant="outline"
                disabled={busy || dirty}
                title={dirty ? "Save first" : undefined}
                onClick={async () => (await run(() => attempt(() => api.post(`/pipelines/${id}/publish`), `${d.name} is live.`))) && p.reload()}
              >
                <Rocket /> Publish
              </Button>
            )}
            {canEdit && !d.editable && (
              <Button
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
            {dirty && <span className="text-xs text-muted-foreground">Unsaved changes.</span>}
          </div>
        </>
      )}
    </SectionCard>
  )
}

/** Every pipeline starts Register → Target → Contacted. */
const FIXED_START = ["register", "target", "contacted"] as const
/** Whether stage i is one of the fixed first three, in its place (it can't be moved, nor anything swapped into it). */
const isFixed = (list: EditStage[], i: number) => i >= 0 && i < FIXED_START.length && list.at(i)?.type === FIXED_START[i]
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

function swap(list: EditStage[], a: number, b: number) {
  const next = [...list]
  const x = next.at(a)!
  next.splice(a, 1, next.at(b)!)
  next.splice(b, 1, x)
  return next
}

/** The actions a stage may carry (by its building block), each switched on with its settings. */
function Actions({ stage, blocks, templates, forms, editable, onChange }: { stage: EditStage; blocks: BuildingBlocks; templates: TemplateSummary[]; forms: { id: string; name: string }[]; editable: boolean; onChange: (a: StageAction[]) => void }) {
  const allowed = blocks.actions.filter((a) => a.stages.includes(stage.type))
  const has = (type: string) => stage.actions.find((a) => a.type === type)
  const set = (type: string, on: boolean, value?: StageAction) => onChange(on ? [...stage.actions.filter((a) => a.type !== type), value!] : stage.actions.filter((a) => a.type !== type))
  const update = (value: StageAction) => onChange(stage.actions.map((a) => (a.type === value.type ? value : a)))
  const pick = (kind: "sequence" | "booking") => templates.filter((t) => t.kind === kind && !t.archived && t.live)

  return (
    <div className="flex flex-col gap-2 pl-7">
      {allowed.map((a) => {
        const on = has(a.type)
        return (
          <div key={a.type} className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={!!on}
                disabled={!editable}
                onCheckedChange={(c) =>
                  set(a.type, c === true, a.type === "email_sequence" ? { type: "email_sequence", template: "matrix" } : a.type === "booking_emails" ? { type: "booking_emails", template: "matrix", reminders: 2, waitDays: 3 } : a.type === "form" ? { type: "form", formId: forms[0]?.id ?? "" } : { type: "checklist", items: [] })
                }
              />
              <span>{a.label}</span>
            </label>
            {on?.type === "email_sequence" && (
              <div className="flex flex-wrap items-center gap-2 pl-6 text-sm">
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
              <div className="flex flex-wrap items-center gap-2 pl-6 text-sm">
                <span className="text-muted-foreground">If nobody replies</span>
                <Select value={on.noReply ?? "stay"} disabled={!editable} onValueChange={(v) => update({ ...on, noReply: v as "stay" | "rested" | "nurture" | "watch", noReplyDays: on.noReplyDays ?? 5, nurtureDays: on.nurtureDays ?? 90 })}>
                  <SelectTrigger className="h-8 w-56">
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
              <div className="flex flex-wrap items-center gap-2 pl-6 text-sm">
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
              <div className="flex flex-wrap items-center gap-2 pl-6 text-sm">
                <span className="text-muted-foreground">If they don't book</span>
                <Select value={on.noBooking ?? "stay"} disabled={!editable} onValueChange={(v) => update({ ...on, noBooking: v as "stay" | "nurture", nurtureDays: on.nurtureDays ?? 90, nurtureTemplate: on.nurtureTemplate ?? "none" })}>
                  <SelectTrigger className="h-8 w-56">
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
                      <SelectTrigger className="h-8 w-64">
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
              <div className="flex flex-wrap items-center gap-2 pl-6 text-sm">
                <span className="text-muted-foreground">Form</span>
                <Select value={on.formId} disabled={!editable} onValueChange={(formId) => update({ ...on, formId })}>
                  <SelectTrigger className="h-8 w-64">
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
                className="ml-6 max-w-xl text-sm"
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
      <SelectTrigger className="h-8 w-64">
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

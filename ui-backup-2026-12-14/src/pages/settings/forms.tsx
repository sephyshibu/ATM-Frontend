import { ArrowDown, ArrowLeft, ArrowUp, Copy, Plus, Rocket, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"

import { Chip } from "@/components/common/chip"
import { MoreMenu } from "@/components/common/more-menu"
import { showToast } from "@/components/common/toast"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import type { FormDef, FormField, FormFieldType, FormMeta, PipelineChoice, PipelineStatus } from "@/lib/types"

import { attempt, Group, LoadError, Loading, SectionCard, useBusy } from "./shared"

// Settings → Forms. Enquiry forms are public (a link or an embed on the website); each answer waits in Enquiries
// for triage. Stage forms are sent to a lead's contact by a pipeline stage or by hand, with a personal link; their
// choices can carry points, which add up to a readiness score. Drafts change freely; live forms are locked.

const STATUS: Record<PipelineStatus, { label: string; tone: (typeof TONES)[keyof typeof TONES] }> = {
  draft: { label: "Draft", tone: TONES.AMBER },
  live: { label: "Live", tone: TONES.GREEN },
  inactive: { label: "Inactive", tone: TONES.MUTED },
}
const TYPE_LABELS: Record<FormFieldType, string> = { text: "Short text", textarea: "Long text", email: "Email", phone: "Phone", url: "Web address", number: "Number", select: "One choice", multiselect: "Several choices", checkbox: "Tick box" }

const copy = async (text: string, what: string) => {
  try {
    await navigator.clipboard.writeText(text)
    showToast(`${what} copied.`)
  } catch {
    showToast("Couldn't copy; select it and copy by hand.", "warning")
  }
}

export function FormsSection() {
  const { can } = useSession()
  const canEdit = can("settings.edit")
  const list = useApi<FormDef[]>("/forms")
  const [open, setOpen] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [busy, run] = useBusy()

  if (open) return <Builder id={open} canEdit={canEdit} onBack={() => { setOpen(null); void list.reload() }} onOpen={setOpen} />
  const act = async (fn: () => Promise<unknown>, done: string) => (await run(() => attempt(fn, done))) && list.reload()

  return (
    <SectionCard
      value="forms"
      title="Forms"
      description="Enquiry forms for the website (answers wait in Enquiries), and stage forms or assessments sent to a lead's contact, with an optional score."
      canEdit={canEdit}
      lock={false}
      action={
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus /> New form
        </Button>
      }
    >
      {list.error ? (
        <LoadError message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : !list.data.length ? (
        <p className="text-sm text-muted-foreground">No forms yet.</p>
      ) : (
        <div className="flex flex-col divide-y rounded-lg border">
          {list.data.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <button type="button" className="flex min-w-0 flex-col gap-1 text-left" onClick={() => setOpen(f.id)}>
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {f.name}
                  <Chip tone={STATUS[f.status].tone}>{STATUS[f.status].label}</Chip>
                  <Chip tone={f.purpose === "inbound" ? TONES.BLUE : TONES.VIOLET}>{f.purpose === "inbound" ? "Enquiry form" : "Stage form"}</Chip>
                </span>
                <span className="text-xs text-muted-foreground">
                  {f.fields.length} field{f.fields.length === 1 ? "" : "s"} · {f.submissions} answer{f.submissions === 1 ? "" : "s"}
                  {f.purpose === "inbound" && f.waiting ? ` · ${f.waiting} waiting in Enquiries` : ""}
                </span>
              </button>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" onClick={() => setOpen(f.id)}>
                  {f.editable && canEdit ? "Edit" : "Open"}
                </Button>
                {canEdit && (
                  <MoreMenu
                    actions={[
                      { label: "Duplicate", icon: Copy, onSelect: () => void act(() => api.post(`/forms/${f.id}/duplicate`), `Duplicated ${f.name} as a draft.`) },
                      f.status === "live" && { label: "Deactivate", onSelect: () => void act(() => api.post(`/forms/${f.id}/active`, { active: false }), `${f.name} is closed.`) },
                      f.status === "inactive" && { label: "Reactivate", onSelect: () => void act(() => api.post(`/forms/${f.id}/active`, { active: true }), `${f.name} is open again.`) },
                      !f.submissions && { label: "Delete", icon: Trash2, destructive: true, separator: true, onSelect: () => void act(() => api.post(`/forms/${f.id}/delete`), `Deleted ${f.name}.`) },
                    ]}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {creating && (
        <NewForm
          busy={busy}
          onClose={() => setCreating(false)}
          onCreate={async (name, purpose) => {
            const r = await run(() => attempt(() => api.post<FormDef>("/forms", { name, purpose }), "Draft created."))
            if (r) {
              setCreating(false)
              setOpen(r.id)
            }
          }}
        />
      )}
    </SectionCard>
  )
}

function NewForm({ busy, onClose, onCreate }: { busy: boolean; onClose: () => void; onCreate: (name: string, purpose: string) => void }) {
  const [name, setName] = useState("")
  const [purpose, setPurpose] = useState("inbound")
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>New form</DialogTitle>
          <DialogDescription>It starts as a draft with suggested fields; change them, then publish it.</DialogDescription>
        </DialogHeader>
        <Input autoFocus placeholder="e.g. Website enquiry" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <Select value={purpose} onValueChange={setPurpose}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="inbound">Enquiry form: public, for the website (inbound)</SelectItem>
            <SelectItem value="stage">Stage form: sent to a lead's contact (assessment, pre-call questions)</SelectItem>
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || name.trim().length < 2} onClick={() => onCreate(name.trim(), purpose)}>
            Create draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Choices are edited as lines: "Label" or "Label = 10" (points). */
const optionsText = (f: FormField) => (f.options ?? []).map((o) => (o.points !== undefined ? `${o.label} = ${o.points}` : o.label)).join("\n")
const parseOptions = (text: string) =>
  text
    .split("\n")
    .map((line) => {
      const m = /^(.*?)\s*=\s*(-?\d+)\s*$/.exec(line)
      return m ? { label: m[1].trim(), points: Number(m[2]) } : { label: line.trim() }
    })
    .filter((o) => o.label)

type EditField = FormField & { optionsRaw?: string }

function Builder({ id, canEdit, onBack, onOpen }: { id: string; canEdit: boolean; onBack: () => void; onOpen: (id: string) => void }) {
  const f = useApi<FormDef>(`/forms/${id}`)
  const meta = useApi<FormMeta>("/forms/meta")
  const pipelines = useApi<PipelineChoice[]>("/pipelines/live")
  const [fields, setFields] = useState<EditField[]>([])
  const [s, setS] = useState({ name: "", slug: "", intro: "", thankYou: "", inviteSubject: "", inviteMessage: "", pipelineId: "" })
  const [dirty, setDirty] = useState(false)
  const [busy, run] = useBusy()
  const d = f.data
  const editable = !!d?.editable && canEdit

  useEffect(() => {
    if (!d) return
    setFields(d.fields.map((x) => ({ ...x, optionsRaw: optionsText(x) })))
    setS({ name: d.name, slug: d.slug, intro: d.intro ?? "", thankYou: d.thankYou ?? "", inviteSubject: d.inviteSubject ?? "", inviteMessage: d.inviteMessage ?? "", pipelineId: d.pipelineId ?? "" })
    setDirty(false)
  }, [d])

  const set = (patch: Partial<typeof s>) => {
    setS((x) => ({ ...x, ...patch }))
    setDirty(true)
  }
  const change = (i: number, patch: Partial<EditField>) => {
    setFields((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)))
    setDirty(true)
  }
  const move = (i: number, j: number) => {
    setFields((list) => {
      const next = [...list]
      const x = next.at(i)!
      next.splice(i, 1)
      next.splice(j, 0, x)
      return next
    })
    setDirty(true)
  }
  const addField = () => {
    let n = fields.length + 1
    while (fields.some((x) => x.key === `q${n}`)) n++
    setFields((list) => [...list, { key: `q${n}`, label: "", type: "text", required: false }])
    setDirty(true)
  }

  const save = async () => {
    const ok = await run(() =>
      attempt(async () => {
        await api.patch(`/forms/${id}`, {
          name: s.name,
          intro: s.intro,
          thankYou: s.thankYou,
          ...(d!.purpose === "stage" ? { inviteSubject: s.inviteSubject, inviteMessage: s.inviteMessage } : { pipelineId: s.pipelineId || null }),
          ...(editable
            ? {
                slug: s.slug,
                fields: fields.map(({ optionsRaw, ...x }) => ({ ...x, options: x.type === "select" || x.type === "multiselect" ? parseOptions(optionsRaw ?? "") : undefined })),
              }
            : {}),
        })
        return true
      }, "Saved."),
    )
    if (ok) void f.reload()
  }

  const embed = d ? `<iframe src="${d.link}?embed=1" title="${d.name}" width="100%" height="900" style="border:0;max-width:720px"></iframe>` : ""

  return (
    <SectionCard
      value="forms"
      title={d ? d.name : "Form"}
      description={d?.editable ? "Draft: change anything, then publish it." : d?.status === "live" ? "Live: its fields are locked (answers stay comparable). Wording and settings can still change; duplicate it to change the fields." : "Inactive: the link no longer opens it."}
      canEdit={canEdit}
      lock={false}
      action={
        <Button size="sm" variant="ghost" onClick={onBack}>
          <ArrowLeft /> All forms
        </Button>
      }
    >
      {f.error ? (
        <LoadError message={f.error} retry={f.reload} />
      ) : !d || !meta.data ? (
        <Loading />
      ) : (
        <>
          <Group title="Basics">
            <div className="grid gap-2 sm:grid-cols-2">
              <Input value={s.name} disabled={!canEdit} onChange={(e) => set({ name: e.target.value })} maxLength={80} aria-label="Form name" />
              <div className="flex items-center gap-1 text-sm">
                <span className="text-muted-foreground">/f/</span>
                <Input value={s.slug} disabled={!editable} onChange={(e) => set({ slug: e.target.value })} maxLength={60} aria-label="Address" />
              </div>
            </div>
            <Textarea value={s.intro} disabled={!canEdit} onChange={(e) => set({ intro: e.target.value })} placeholder="Shown above the questions (optional)" rows={2} />
            <Textarea value={s.thankYou} disabled={!canEdit} onChange={(e) => set({ thankYou: e.target.value })} placeholder="Shown after sending" rows={2} />
          </Group>

          {d.purpose === "inbound" ? (
            <Group title="When an enquiry is accepted" hint="Triage in Enquiries: Accept puts the brand's lead at Warm in this pipeline, and the Warm stage's actions run (the booking link).">
              <Select value={s.pipelineId || "default"} disabled={!canEdit} onValueChange={(v) => set({ pipelineId: v === "default" ? "" : v })}>
                <SelectTrigger className="w-80">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">The default pipeline</SelectItem>
                  {(pipelines.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Group>
          ) : (
            <Group title="Invitation email" hint="Sent by the CRM's mail (backend MAIL_* settings) to the lead's main contact. {{firstName}}, {{brandName}} and {{link}} are filled in; {{link}} is required.">
              <Input value={s.inviteSubject} disabled={!canEdit} onChange={(e) => set({ inviteSubject: e.target.value })} placeholder="Subject" maxLength={150} />
              <Textarea value={s.inviteMessage} disabled={!canEdit} onChange={(e) => set({ inviteMessage: e.target.value })} rows={6} />
            </Group>
          )}

          <Group
            title="Fields"
            hint={d.purpose === "inbound" ? "Fields marked “fills” go into the brand and contact when the enquiry is accepted. Choices can carry points (Label = 10) for a score." : "Choices can carry points (Label = 10); the total is the lead's readiness score."}
            action={
              editable && (
                <Button size="sm" variant="outline" onClick={addField}>
                  <Plus /> Add field
                </Button>
              )
            }
          >
            <ol className="flex flex-col gap-2">
              {fields.map((x, i) => (
                <li key={`${x.key}-${i}`} className="flex flex-col gap-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-5 text-right text-xs text-muted-foreground">{i + 1}</span>
                    <Input className="h-8 min-w-56 flex-1" value={x.label} disabled={!editable} placeholder="Question or label" onChange={(e) => change(i, { label: e.target.value })} maxLength={200} aria-label="Label" />
                    <Select value={x.type} disabled={!editable} onValueChange={(v) => change(i, { type: v as FormFieldType })}>
                      <SelectTrigger className="h-8 w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {meta.data!.types.map((t) => (
                          <SelectItem key={t} value={t}>
                            {TYPE_LABELS[t]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <label className="flex items-center gap-1.5 text-sm">
                      <Checkbox checked={x.required} disabled={!editable} onCheckedChange={(v) => change(i, { required: v === true })} /> Required
                    </label>
                    {editable && (
                      <span className="flex items-center">
                        <Button variant="ghost" size="icon-xs" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
                          <ArrowUp />
                        </Button>
                        <Button variant="ghost" size="icon-xs" aria-label="Move down" disabled={i === fields.length - 1} onClick={() => move(i, i + 1)}>
                          <ArrowDown />
                        </Button>
                        <Button variant="ghost" size="icon-xs" aria-label="Remove field" onClick={() => { setFields((list) => list.filter((_, j) => j !== i)); setDirty(true) }}>
                          <Trash2 />
                        </Button>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-7">
                    <Input className="h-8 min-w-56 flex-1" value={x.help ?? ""} disabled={!editable} placeholder="Help text under the question (optional)" onChange={(e) => change(i, { help: e.target.value })} maxLength={300} aria-label="Help text" />
                    {d.purpose === "inbound" && (
                      <Select value={x.maps || "none"} disabled={!editable} onValueChange={(v) => change(i, { maps: v === "none" ? null : v })}>
                        <SelectTrigger className="h-8 w-56">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Only kept with the answers</SelectItem>
                          {meta.data!.maps.map((m) => (
                            <SelectItem key={m.key} value={m.key}>
                              Fills: {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    {x.type === "checkbox" && (
                      <Input className="h-8 w-28" type="number" value={x.points ?? ""} disabled={!editable} placeholder="Points" onChange={(e) => change(i, { points: e.target.value === "" ? undefined : Number(e.target.value) })} aria-label="Points when ticked" />
                    )}
                  </div>
                  {(x.type === "select" || x.type === "multiselect") && (
                    <Textarea className="ml-7 max-w-xl text-sm" rows={Math.max(3, (x.optionsRaw ?? "").split("\n").length + 1)} disabled={!editable} placeholder={"One choice per line, with optional points:\nYes, appointed = 10\nNot yet = 0"} value={x.optionsRaw ?? ""} onChange={(e) => change(i, { optionsRaw: e.target.value })} />
                  )}
                </li>
              ))}
            </ol>
          </Group>

          {d.status !== "draft" || !d.problems.length || dirty ? null : <div className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-sm text-[#b54708]">Before it can go live: {d.problems.join(" ")}</div>}

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <Button disabled={busy || !dirty} onClick={() => void save()}>
                Save
              </Button>
            )}
            {editable && (
              <Button variant="outline" disabled={busy || dirty} title={dirty ? "Save first" : undefined} onClick={async () => (await run(() => attempt(() => api.post(`/forms/${id}/publish`), `${d.name} is live.`))) && f.reload()}>
                <Rocket /> Publish
              </Button>
            )}
            {canEdit && !d.editable && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  const r = await run(() => attempt(() => api.post<FormDef>(`/forms/${id}/duplicate`), "Duplicated as a draft."))
                  if (r) onOpen(r.id)
                }}
              >
                <Copy /> Duplicate to change the fields
              </Button>
            )}
            {dirty && <span className="text-xs text-muted-foreground">Unsaved changes.</span>}
          </div>

          {d.purpose === "inbound" && d.status === "live" && (
            <Group title="Put it on the website" hint="Share the link, or paste the embed code into a page of the website.">
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-muted px-2 py-1 text-xs">{d.link}</code>
                <Button size="sm" variant="outline" onClick={() => void copy(d.link, "Link")}>
                  Copy link
                </Button>
                <Button size="sm" variant="outline" onClick={() => void copy(embed, "Embed code")}>
                  Copy embed code
                </Button>
              </div>
            </Group>
          )}
        </>
      )}
    </SectionCard>
  )
}

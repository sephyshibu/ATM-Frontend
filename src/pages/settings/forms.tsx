import { ChevronDown, ClipboardList, Copy, ExternalLink, Globe, Pencil, Plus, Rocket, Trash2 } from "lucide-react"
import { Accordion as AccordionPrimitive } from "radix-ui"
import { useEffect, useState } from "react"

import { EmptyState } from "@/components/common/empty-state"
import { Chip } from "@/components/common/chip"
import { MoreMenu } from "@/components/common/more-menu"
import { showToast } from "@/components/common/toast"
import { TONES } from "@/components/common/tones"
import { Field } from "@/components/common/form"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import type { FormDef, FormMeta, PipelineChoice, PipelineStatus } from "@/lib/types"

import { FormCanvas, optionsText, parseOptions, type EditField } from "./form-builder"
import { attempt, Group, ItemCard, ItemCards, LoadError, Loading, RenameDialog, SectionCard, useBusy } from "./shared"

// Settings → Forms. Enquiry forms are public (a link or an embed on the website); each answer waits in Enquiries
// for triage. Stage forms are sent to a lead's contact by a pipeline stage or by hand, with a personal link; their
// choices can carry points, which add up to a readiness score. Drafts change freely; live forms are locked.

const STATUS: Record<PipelineStatus, { label: string; tone: (typeof TONES)[keyof typeof TONES] }> = {
  draft: { label: "Draft", tone: TONES.AMBER },
  live: { label: "Live", tone: TONES.GREEN },
  inactive: { label: "Inactive", tone: TONES.MUTED },
}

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
      description="Website enquiry forms, and forms sent to leads."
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
        <EmptyState>No forms yet.</EmptyState>
      ) : (
        <ItemCards>
          {list.data.map((f) => (
            <FormCard key={f.id} form={f} canEdit={canEdit} onOpen={() => setOpen(f.id)} act={act} />
          ))}
        </ItemCards>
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
          <DialogDescription>Starts as a draft. Edit it, then publish.</DialogDescription>
        </DialogHeader>
        <Input autoFocus placeholder="e.g. Website enquiry" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <Select value={purpose} onValueChange={setPurpose}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="inbound">Enquiry form (website)</SelectItem>
            <SelectItem value="stage">Stage form (sent to a lead)</SelectItem>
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


function Builder({ id, canEdit, onBack, onOpen }: { id: string; canEdit: boolean; onBack: () => void; onOpen: (id: string) => void }) {
  const f = useApi<FormDef>(`/forms/${id}`)
  const meta = useApi<FormMeta>("/forms/meta")
  const pipelines = useApi<PipelineChoice[]>("/pipelines/live")
  const [fields, setFields] = useState<EditField[]>([])
  const [renaming, setRenaming] = useState(false)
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
      title={d ? s.name || d.name : "Form"}
      onEditTitle={d && canEdit ? () => setRenaming(true) : undefined}
      status={d ? <Chip tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Chip> : undefined}
      description={d?.editable ? "Draft: change anything, then publish it." : d?.status === "live" ? "Live: fields are locked. Duplicate it to change them." : "Inactive: the link no longer opens it."}
      canEdit={canEdit}
      lock={false}
      onBack={onBack}
      backLabel="Back to all forms"
      subtitle={s && d ? <SlugText base={d.link.slice(0, d.link.lastIndexOf("/") + 1)} value={s.slug} editable={editable} onChange={(slug) => set({ slug })} /> : undefined}
      end={
        d && (
          <span className="ml-2 flex items-center gap-2 border-l pl-3">
            {dirty && <span className="text-xs text-muted-foreground">Unsaved</span>}
            {canEdit && !d.editable && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  const r = await run(() => attempt(() => api.post<FormDef>(`/forms/${id}/duplicate`), "Duplicated as a draft."))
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
              <Button size="sm" disabled={busy || dirty} title={dirty ? "Save first" : undefined} onClick={async () => (await run(() => attempt(() => api.post(`/forms/${id}/publish`), `${d.name} is live.`))) && f.reload()}>
                <Rocket /> Publish
              </Button>
            )}
          </span>
        )
      }
    >
      {f.error ? (
        <LoadError message={f.error} retry={f.reload} />
      ) : !d || !meta.data ? (
        <Loading />
      ) : (
        <>
          {renaming && (
            <RenameDialog
              what="form"
              name={s.name}
              onCancel={() => setRenaming(false)}
              onDone={(n) => {
                set({ name: n })
                setRenaming(false)
              }}
            />
          )}
          <AccordionPrimitive.Root type="single" collapsible defaultValue="basics">
            <AccordionPrimitive.Item value="basics" className="overflow-hidden rounded-lg border">
              <AccordionPrimitive.Header className="bg-muted/40 transition-colors hover:bg-muted/70">
                <AccordionPrimitive.Trigger className="group/basics flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">Basics</span>
                    <span className="hidden truncate text-xs text-muted-foreground group-data-[state=closed]/basics:block">
                      {d.purpose === "inbound" ? "Intro, thank-you message and where accepted enquiries go." : "Intro and thank-you message."}
                    </span>
                  </span>
                  <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/basics:rotate-180 motion-reduce:transition-none" />
                </AccordionPrimitive.Trigger>
              </AccordionPrimitive.Header>
              <AccordionPrimitive.Content className="overflow-hidden border-t data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down motion-reduce:animate-none">
                <div className="flex flex-col gap-4 p-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <Field label="Intro (optional)">
                      <Textarea value={s.intro} disabled={!canEdit} onChange={(e) => set({ intro: e.target.value })} placeholder="Shown above the questions" rows={2} />
                    </Field>
                    <Field label="Thank-you message">
                      <Textarea value={s.thankYou} disabled={!canEdit} onChange={(e) => set({ thankYou: e.target.value })} placeholder="Shown after sending" rows={2} />
                    </Field>
                  </div>
                  {d.purpose === "inbound" && (
                    <Field label="When an enquiry is accepted">
                      <Select value={s.pipelineId || "default"} disabled={!canEdit} onValueChange={(v) => set({ pipelineId: v === "default" ? "" : v })}>
                        <SelectTrigger className="w-80 max-w-full">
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
                      <span className="text-xs text-muted-foreground">The lead starts at Warm in this pipeline, and gets the booking link.</span>
                    </Field>
                  )}
                </div>
              </AccordionPrimitive.Content>
            </AccordionPrimitive.Item>
          </AccordionPrimitive.Root>

          {d.purpose === "inbound" ? null : (
            <Group title="Invitation email" hint="Sent by the CRM's mail (backend MAIL_* settings) to the lead's main contact. {{firstName}}, {{brandName}} and {{link}} are filled in; {{link}} is required.">
              <Input value={s.inviteSubject} disabled={!canEdit} onChange={(e) => set({ inviteSubject: e.target.value })} placeholder="Subject" maxLength={150} />
              <Textarea value={s.inviteMessage} disabled={!canEdit} onChange={(e) => set({ inviteMessage: e.target.value })} rows={6} />
            </Group>
          )}

          <FormCanvas
            title={s.name || d.name}
            intro={s.intro}
            purpose={d.purpose}
            fields={fields}
            setFields={(fn) => {
              setFields(fn)
              setDirty(true)
            }}
            types={meta.data!.types}
            maps={meta.data!.maps}
            editable={editable}
          />

          {d.status !== "draft" || !d.problems.length || dirty ? null : <div className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-sm text-[#b54708]">Before it can go live: {d.problems.join(" ")}</div>}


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

/** A form in the list: its type and status. Its own card, so it can show form-specific details later. */
function FormCard({ form: f, canEdit, onOpen, act }: { form: FormDef; canEdit: boolean; onOpen: () => void; act: (fn: () => Promise<unknown>, done: string) => unknown }) {
  return (
    <ItemCard
      icon={ClipboardList}
      title={f.name}
      onOpen={onOpen}
      status={
        <>
          <Chip tone={STATUS[f.status].tone}>{STATUS[f.status].label}</Chip>
          <Chip tone={f.purpose === "inbound" ? TONES.BLUE : TONES.VIOLET}>{f.purpose === "inbound" ? "Enquiry form" : "Stage form"}</Chip>
        </>
      }
      menu={
        <MoreMenu
          label={`More options for ${f.name}`}
          actions={[
            { label: f.editable && canEdit ? "Edit" : "Open", icon: ExternalLink, onSelect: onOpen },
            canEdit && { label: "Duplicate", icon: Copy, onSelect: () => void act(() => api.post(`/forms/${f.id}/duplicate`), `Duplicated ${f.name} as a draft.`) },
            canEdit && f.status === "live" && { label: "Deactivate", onSelect: () => void act(() => api.post(`/forms/${f.id}/active`, { active: false }), `${f.name} is closed.`) },
            canEdit && f.status === "inactive" && { label: "Reactivate", onSelect: () => void act(() => api.post(`/forms/${f.id}/active`, { active: true }), `${f.name} is open again.`) },
            canEdit && !f.submissions && { label: "Delete", icon: Trash2, destructive: true, separator: true, onSelect: () => void act(() => api.post(`/forms/${f.id}/delete`), `Deleted ${f.name}.`) },
          ]}
        />
      }
    />
  )
}

/** The form's address under its title: plain text; in a draft, a click turns it into a field (Enter or leaving keeps it, Esc cancels). */
function SlugText({ base, value, editable, onChange }: { base: string; value: string; editable: boolean; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(value)
  if (!editable)
    return (
      <p className="flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground">
        <Globe className="size-3 shrink-0" />
        {base + value}
      </p>
    )
  if (editing)
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Globe className="size-3 shrink-0" />
        <span className="whitespace-nowrap">{base}</span>
        <Input
          autoFocus
          value={text}
          maxLength={60}
          aria-label="Address"
          className="h-6 w-56 px-1.5 text-xs"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text.trim()) onChange(text.trim())
            setEditing(false)
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur()
            if (e.key === "Escape") {
              setText(value)
              setEditing(false)
            }
          }}
        />
      </span>
    )
  return (
    <button
      type="button"
      title="Edit the address"
      onClick={() => {
        setText(value)
        setEditing(true)
      }}
      className="group/slug -mx-1.5 inline-flex max-w-full items-center gap-1 self-start rounded-md px-1.5 py-0.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Globe className="size-3 shrink-0" />
      <span className="whitespace-nowrap">{base + value}</span>
      <Pencil className="size-3 shrink-0 opacity-0 transition-opacity group-hover/slug:opacity-100" />
    </button>
  )
}

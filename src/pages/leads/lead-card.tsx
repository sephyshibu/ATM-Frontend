import { CalendarClock, ChevronRight, CircleAlert, FlaskConical, Play, Shuffle, Undo2 } from "lucide-react"
import { Link } from "react-router-dom"
import { useState } from "react"

import { EmptyState } from "@/components/common/empty-state"
import { MoreMenu } from "@/components/common/more-menu"
import { NotePanel } from "@/components/common/panels"
import { SearchPick } from "@/components/common/search-pick"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { api, useApi } from "@/lib/api"
import { dateLabel, dateTimeLabel } from "@/lib/format"
import { personName } from "@/lib/records"
import { useSession } from "@/lib/session"
import type { AvailableMove, BrandDetail, Journey, LeadDetail, LeadForms as LeadFormsData, LeadPipeline, RecordOptions } from "@/lib/types"
import { cn } from "@/lib/utils"

import { Card } from "../records/shared"
import { attempt } from "../settings/shared"
import { GatesPanel } from "./gates-card"
import { FlagChips, MoveDialog, OverrideDialog, StageChip } from "./shared"

// The brand's journey on its page: where the lead is, the moves you can make now, undo, and every move so far.
// Earlier journeys of the brand (closed leads) are listed under it.

export function LeadCard({ brand, options }: { brand: BrandDetail; options?: RecordOptions }) {
  const { can } = useSession()
  const leads = useApi<LeadDetail[]>(`/leads/brand/${brand.id}`)
  const journey = useApi<Journey>("/leads/journey")
  const [opening, setOpening] = useState(false)
  const list = leads.data ?? []
  const current = list.find((l) => !l.closed) ?? list[0]
  const earlier = list.filter((l) => l !== current)

  const open = async () => {
    setOpening(true)
    try {
      if (await attempt(() => api.post(`/leads/brand/${brand.id}`, {}), "Lead opened at Register.")) void leads.reload()
    } finally {
      setOpening(false)
    }
  }

  const canOpen = can("records.edit") && !brand.archived && !brand.organisation.excluded && !list.some((l) => !l.closed)

  return (
    <Card
      title="Lead"
      action={
        canOpen && (
          <Button size="sm" variant="outline" disabled={opening} onClick={open}>
            <Play /> {list.length ? "Open a new lead" : "Open a lead"}
          </Button>
        )
      }
    >
      {leads.error ? (
        <p className="text-destructive">{leads.error}</p>
      ) : !leads.data ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : !current ? (
        <EmptyState size="sm" bordered={false}>No lead yet. {brand.organisation.excluded ? `${brand.organisation.name} is excluded, so no lead can be opened.` : "Open one to start the journey at Register."}</EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          <LeadView lead={current} brand={brand} options={options} journey={journey.data} onChanged={() => void leads.reload()} />
          {earlier.length > 0 && (
            <details className="rounded-lg border px-3 py-2">
              <summary className="cursor-pointer text-sm text-muted-foreground">Earlier journeys ({earlier.length})</summary>
              <div className="mt-3 flex flex-col gap-4">
                {earlier.map((l) => (
                  <LeadView key={l.id} lead={l} brand={brand} options={options} journey={journey.data} onChanged={() => void leads.reload()} />
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </Card>
  )
}

function LeadView({ lead, brand, options, journey, onChanged }: { lead: LeadDetail; brand: BrandDetail; options?: RecordOptions; journey?: Journey; onChanged: () => void }) {
  const { can } = useSession()
  const [moving, setMoving] = useState<AvailableMove | null>(null)
  const [overriding, setOverriding] = useState(false)
  const moves = lead.available.filter((m) => m.allowed)
  const people = brand.people.map((p) => ({ value: p.id, label: personName(p), hint: p.jobTitle || undefined }))

  const confirmMove = async (m: AvailableMove, input: { reasonCode?: string; reason?: string; until?: string; pipelineId?: string }) => {
    const r = await attempt(() => api.post(`/leads/${lead.id}/move`, { moveKey: m.key, ...input }), `${brand.name}: ${m.to}.`)
    if (r) {
      setMoving(null)
      onChanged()
    }
    return !!r
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* At one of the pipeline's own steps, the chip names the step (the CRM keeps the core stage behind it). */}
          <StageChip lead={lead.pipeline?.stage?.type === "custom" && !lead.lane ? { ...lead, position: lead.pipeline.stage.name } : lead} />
          <span className="text-xs text-muted-foreground">
            since {dateLabel(lead.stageChangedAt)}
            {lead.laneUntil && ` · until ${dateLabel(lead.laneUntil)}`} · {lead.source}
          </span>
          <FlagChips labels={lead.flagLabels} />
        </div>
        <div className="flex items-center gap-1.5">
          {lead.canUndo && (
            <MoreMenu
              label="Undo"
              actions={[
                {
                  label: lead.undoLabel ? `Undo: ${lead.undoLabel}` : "Undo the last move",
                  icon: Undo2,
                  panel: (close) => (
                    <NotePanel
                      title={lead.undoLabel ? `Undo: ${lead.undoLabel}?` : "Undo the last move?"}
                      placeholder="Why (required)"
                      confirm="Undo"
                      required
                      close={close}
                      onConfirm={async (reason) => {
                        if (await attempt(() => api.post(`/leads/${lead.id}/undo`, { reason }), "Undone.")) onChanged()
                      }}
                    />
                  ),
                },
              ]}
            />
          )}
          {can("control.override") && (
            <MoreMenu
              label="Override and test events"
              actions={[
                { label: "Override the stage…", icon: Shuffle, onSelect: () => setOverriding(true) },
                ...lead.events.map((e, i) => ({
                  label: `Test event: ${e.label} → ${e.to}`,
                  icon: FlaskConical,
                  separator: i === 0,
                  onSelect: async () => {
                    if (await attempt(() => api.post(`/leads/${lead.id}/event`, { type: e.type, note: "Recorded by hand for testing" }), `${e.label} recorded.`)) onChanged()
                  },
                })),
              ]}
            />
          )}
        </div>
      </div>

      {lead.pipeline && <PipelinePath lead={lead} pipeline={lead.pipeline} canEdit={can("records.edit")} options={options} onChanged={onChanged} />}
      <LeadForms lead={lead} canSend={can("records.edit")} />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Main contact</span>
        <div className="w-64">
          <SearchPick
            options={people}
            value={lead.personId ?? ""}
            disabled={!can("records.edit") || lead.closed}
            placeholder="None"
            aria-label="Main contact"
            onChange={async (personId) => {
              if (await attempt(() => api.patch(`/leads/${lead.id}/person`, { personId: personId || null }), "Main contact changed.")) onChanged()
            }}
          />
        </div>
      </div>

      {!lead.closed && moves.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {moves.map((m) => (
              <Button key={m.key} size="sm" variant={m.ends ? "outline" : m.key === "to_target" || m.key.startsWith("mark_") || m.key === "vp_sql" || m.key === "reply_interested" ? "default" : "outline"} className={cn(m.ends && "text-destructive")} disabled={m.blockers.length > 0} title={m.help} onClick={() => setMoving(m)}>
                {m.label}
                {(m.recommendation?.override || m.incomplete.length > 0) && <span className="ml-1 text-[10px] font-normal opacity-80">(override)</span>}
              </Button>
            ))}
          </div>
          {moves
            .filter((m) => m.blockers.length)
            .map((m) => (
              <div key={m.key} className="flex flex-col gap-1 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-xs text-[#93370d]">
                <span className="font-medium">Not ready for {m.to}:</span>
                {m.blockers.map((b) => (
                  <span key={b} className="flex items-start gap-1.5">
                    <CircleAlert className="mt-0.5 size-3 shrink-0" />
                    {b}
                  </span>
                ))}
              </div>
            ))}
        </div>
      )}
      {!lead.closed && !moves.length && <p className="text-xs text-muted-foreground">No moves for you here. {lead.available.length ? "Your roles don't allow the moves at this stage." : "The next move comes from a buyer event (email delivered, reply, booking)."}</p>}

      <GatesPanel leadId={lead.id} closed={lead.closed} options={options} onChanged={onChanged} />

      <ol className="flex flex-col border-t pt-3">
        {lead.moves.map((m) => (
          <li key={m.id} className={cn("relative border-l pb-3 pl-4 last:pb-0", m.undoneAt && "opacity-60")}>
            <span className={cn("absolute top-1.5 -left-[4.5px] size-2 rounded-full", m.kind === "system" ? "bg-primary" : m.kind === "override" ? "bg-[#f79009]" : "bg-border")} />
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className={cn("font-medium", m.undoneAt && "line-through")}>{m.label}</span>
              <span className="text-xs text-muted-foreground">
                {m.from ? `${m.from} → ` : ""}
                {m.to}
                {m.toUntil ? ` (until ${dateLabel(m.toUntil)})` : ""}
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              {m.actorLabel.replace(/\s*<[^>]*>$/, "")} · {dateTimeLabel(m.at)}
              {m.undoneAt && ` · undone ${dateTimeLabel(m.undoneAt)}`}
            </span>
            {(m.reasonCode || m.reason) && <p className="text-xs">{[m.reasonCode, m.reason].filter(Boolean).join(": ")}</p>}
          </li>
        ))}
      </ol>

      {moving && (
        <MoveDialog
          open
          title={moving.label}
          help={moving.help}
          to={moving.to}
          ends={moving.ends}
          reasonList={moving.reasonList}
          reasonRequired={moving.reasonRequired}
          untilRequired={moving.untilRequired}
          warnings={moving.warnings}
          options={options}
          recommendation={moving.recommendation}
          pipelines={moving.key === "to_target" ? lead.pipelineChoices : undefined}
          incomplete={moving.incomplete}
          onClose={() => setMoving(null)}
          onConfirm={(input) => confirmMove(moving, input)}
        />
      )}
      <OverrideDialog
        open={overriding}
        journey={journey}
        onClose={() => setOverriding(false)}
        onConfirm={async (v) => {
          const r = await attempt(() => api.post(`/leads/${lead.id}/override`, v), "Overridden.")
          if (r) {
            setOverriding(false)
            onChanged()
          }
          return !!r
        }}
      />
    </div>
  )
}

/** The lead's pipeline: its stages with the current one marked, the stage's checklist, and "Next step" for custom steps. */
function PipelinePath({ lead, pipeline, canEdit, options, onChanged }: { lead: LeadDetail; pipeline: LeadPipeline; canEdit: boolean; options?: RecordOptions; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [overriding, setOverriding] = useState(false)
  const at = pipeline.stages.findIndex((s) => s.id === pipeline.stage?.id)
  const go = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      if (await attempt(fn, done)) onChanged()
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 px-3 py-2">
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <span className="mr-1 font-medium">{pipeline.name}</span>
        {pipeline.stages.map((s, i) => (
          <span key={s.id} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-3 text-muted-foreground" />}
            <span className={cn("rounded px-1.5 py-0.5", i === at ? "bg-primary/10 font-semibold text-primary" : i < at ? "text-foreground" : "text-muted-foreground")}>{s.name}</span>
          </span>
        ))}
      </div>
      {pipeline.stage?.description && <p className="text-xs text-muted-foreground">{pipeline.stage.description}</p>}
      {pipeline.checklist.length > 0 && (
        <ul className="flex flex-col gap-1">
          {pipeline.checklist.map((c) => (
            <li key={c.item} className="flex items-center gap-2 text-sm">
              <Checkbox checked={c.done} disabled={!canEdit || busy || lead.closed} onCheckedChange={(v) => void go(() => api.post(`/leads/${lead.id}/checklist`, { item: c.item, done: v === true }), v === true ? "Ticked." : "Unticked.")} aria-label={c.item} />
              <span className={cn(c.done && "text-muted-foreground line-through")}>{c.item}</span>
              {c.done && c.by && <span className="text-xs text-muted-foreground">{c.by.replace(/\s*<[^>]*>$/, "")}</span>}
            </li>
          ))}
        </ul>
      )}
      {pipeline.release && <ReleaseLine release={pipeline.release} />}
      {pipeline.waitingReply && <p className="text-xs text-muted-foreground">{pipeline.waitingReply}</p>}
      {pipeline.missing.length > 0 && !lead.closed && (
        <p className="text-xs text-[#93370d]">
          Still to do before moving on: {pipeline.missing.join("; ")}.{" "}
          {pipeline.waitingReply ? "" : pipeline.missing.some((m) => m.startsWith("Get ")) ? "The lead moves on by itself when it's all done." : "It moves on by itself when the last item is ticked."}
        </p>
      )}
      {pipeline.next && canEdit && !lead.closed && (
        <div>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            title={pipeline.next.description ?? undefined}
            onClick={() => (pipeline.missing.length ? setOverriding(true) : void go(() => api.post(`/leads/${lead.id}/move`, { moveKey: pipeline.next!.moveKey }), `${pipeline.next!.name}: done.`))}
          >
            {pipeline.next.name}
            {pipeline.missing.length > 0 && <span className="ml-1 text-[10px] font-normal opacity-80">(override)</span>}
          </Button>
        </div>
      )}
      {overriding && pipeline.next && (
        <MoveDialog
          open
          title={pipeline.next.name}
          help={pipeline.next.description ?? "Moves the lead on in its pipeline."}
          to={pipeline.next.id === "outreach" ? "lemlist (then Contacted)" : pipeline.next.name.replace(/^Next step: /, "")}
          incomplete={pipeline.missing}
          options={options}
          onClose={() => setOverriding(false)}
          onConfirm={async (input) => {
            const ok = await attempt(() => api.post(`/leads/${lead.id}/move`, { moveKey: pipeline.next!.moveKey, ...input }), `${pipeline.next!.name}: done (override).`)
            if (ok) {
              setOverriding(false)
              onChanged()
            }
            return !!ok
          }}
        />
      )}
    </div>
  )
}

/**
 * The forms set on the lead's current pipeline stage: send one to any of the brand's contacts (the main contact is
 * ticked to start), and see what was sent before, with the answers and score. Hidden when there's nothing either way.
 */
function LeadForms({ lead, canSend }: { lead: LeadDetail; canSend: boolean }) {
  const data = useApi<LeadFormsData>(`/forms/lead/${lead.id}`)
  const [formId, setFormId] = useState("")
  const [picked, setPicked] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [again, setAgain] = useState(false)
  const d = data.data
  if (!d || (!d.sent.length && !d.stageForms.length)) return null
  const form = formId || (d.stageForms.length === 1 ? d.stageForms[0].id : "")
  const to = picked ?? d.contacts.filter((c) => c.main).map((c) => c.id)
  // Already sent at this stage (the stage sends it by itself): only "Send again", on purpose.
  const formName = d.stageForms.find((f) => f.id === form)?.name
  const stageName = lead.pipeline?.stage?.name ?? null
  const sentHere = formName ? d.sent.filter((i) => i.form === formName && i.stage === stageName) : []
  const latest = sentHere.find((i) => i.answeredAt) ?? sentHere[0]
  return (
    <div className="flex flex-col gap-2 rounded-lg border px-3 py-2">
      <span className="text-xs font-medium">Forms sent to this lead</span>
      {d.sent.map((i) => (
        <details key={i.id} className="text-sm" open={!!i.answeredAt}>
          <summary className="cursor-pointer">
            {i.form}
            {i.stage ? ` (${i.stage})` : ""} to {i.email} · {i.answeredAt ? `answered ${dateTimeLabel(i.answeredAt)}` : i.sentAt ? `sent ${dateTimeLabel(i.sentAt)}, not answered yet` : "not sent yet"}
            {i.score !== null && ` · score ${i.score}${i.maxScore ? ` / ${i.maxScore}` : ""}`}
          </summary>
          <p className="mt-1 text-xs text-muted-foreground">By {i.sentBy.replace(/\s*<[^>]*>$/, "")}</p>
          {i.answers.length > 0 && (
            <dl className="mt-1 grid gap-x-3 gap-y-0.5 text-xs sm:grid-cols-[minmax(0,200px)_1fr]">
              {i.answers.map((a) => (
                <div key={a.key} className="contents">
                  <dt className="text-muted-foreground">{a.label}</dt>
                  <dd className="whitespace-pre-line">{a.value || "\u2014"}</dd>
                </div>
              ))}
            </dl>
          )}
        </details>
      ))}
      {canSend && d.stageForms.length > 0 && sentHere.length > 0 && !again && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-2 text-xs text-muted-foreground">
          {formName} was sent at this stage{latest?.answeredAt ? ` and answered ${dateTimeLabel(latest.answeredAt)}` : latest?.sentAt ? ` (${dateTimeLabel(latest.sentAt)}), not answered yet` : ""}.
          {d.stageForms.length > 1 && (
            <Button size="sm" variant="ghost" onClick={() => setFormId("")}>
              Another form
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setAgain(true)}>
            Send again
          </Button>
        </div>
      )}
      {canSend && d.stageForms.length > 0 && (sentHere.length === 0 || again) && (
        <div className="flex flex-col gap-2 border-t pt-2">
          <span className="text-xs font-medium">Send this stage's form{lead.pipeline?.stage ? ` (${lead.pipeline.stage.name})` : ""}</span>
          {d.stageForms.length > 1 ? (
            <Select value={form} onValueChange={setFormId}>
              <SelectTrigger size="sm" className="w-64">
                <SelectValue placeholder="Which form" />
              </SelectTrigger>
              <SelectContent>
                {d.stageForms.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="text-sm">{d.stageForms[0].name}</span>
          )}
          {d.contacts.length ? (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Send to</span>
              {d.contacts.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={to.includes(c.id)} onCheckedChange={(v) => setPicked(v === true ? [...to, c.id] : to.filter((x) => x !== c.id))} />
                  {c.name} <span className="text-xs text-muted-foreground">{c.email}{c.main ? " · main contact" : ""}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Add a contact with an email to the brand to send it.</p>
          )}
          <div>
            <Button
              size="sm"
              variant="outline"
              disabled={!form || !to.length || busy}
              onClick={async () => {
                setBusy(true)
                try {
                  const r = await attempt(() => api.post<{ message: string }>(`/forms/lead/${lead.id}/send`, { formId: form, personIds: to }), (x) => x.message)
                  if (r) {
                    setPicked(null)
                    setAgain(false)
                    void data.reload()
                  }
                } finally {
                  setBusy(false)
                }
              }}
            >
              Send{to.length > 1 ? ` to ${to.length} contacts` : ""}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Where the lead's outreach is on Review & launch, with a link that opens it there. */
function ReleaseLine({ release: r }: { release: NonNullable<LeadPipeline["release"]> }) {
  const day = (d: string | null) => (d ? dateLabel(d) : "no date yet")
  const what = r.kind === "booking" ? "Booking emails" : r.kind === "nurture" ? "Nurture emails" : r.kind === "step" ? "Step emails" : "Outreach"
  const tone =
    r.status === "review" ? "border-[#fedf89] bg-[#fffaeb] text-[#b54708]" : r.status === "scheduled" ? "border-[#b2ddff] bg-[#eff8ff] text-[#175cd3]" : r.status === "released" ? "border-[#abefc6] bg-[#ecfdf3] text-[#067647]" : "border-border bg-muted/40 text-muted-foreground"
  const text =
    r.status === "review"
      ? `${what} waiting for review: nothing is sent until it's approved with a launch date.`
      : r.status === "scheduled"
        ? `${what} approved${r.approvedBy ? ` by ${r.approvedBy}` : ""}: the first email goes on ${day(r.launchDate)}.`
        : r.status === "released"
          ? `${what} sent to lemlist${r.releasedAt ? ` on ${dateLabel(r.releasedAt)}` : ""}${r.launchDate ? ` (launch date ${day(r.launchDate)})` : ""}.`
          : `${what} not sent${r.note ? `: ${r.note}` : "."}`
  return (
    <div className={cn("flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs", tone)}>
      <CalendarClock className="size-3.5 shrink-0" aria-hidden />
      <span>{text}</span>
      {r.error && <span className="text-[#b42318]">{r.error}</span>}
      <Link to={`/review?open=${r.id}`} className="ml-auto font-medium underline underline-offset-2">
        {r.status === "review" ? "Review now" : "Open in Review & launch"}
      </Link>
    </div>
  )
}

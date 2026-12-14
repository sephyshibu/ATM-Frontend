import { CircleAlert, Columns3, List, Play, Send } from "lucide-react"
import { useLayoutEffect, useMemo, useState } from "react"
import { Link, Navigate, useSearchParams } from "react-router-dom"

import { ListToolbar, NoMatches, useListControls } from "@/components/common/list-toolbar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { api, useApi } from "@/lib/api"
import { dateLabel, plural } from "@/lib/format"
import { personName, useRecordOptions } from "@/lib/records"
import { useSession } from "@/lib/session"
import type { Journey, LeadRow, Pipeline, PipelineChoice } from "@/lib/types"
import { cn } from "@/lib/utils"

import { EmptyList } from "../records/shared"
import { attempt, LoadError, Loading } from "../settings/shared"
import { RecommendationChip } from "./gates-card"
import { KbChip } from "../records/knowledge-card"
import { FlagChips, MoveDialog, StageChip } from "./shared"

// Leads: every journey, by stage. Pick a pipeline to see its own stages (custom steps included); the Board shows
// each stage as a column. Register is the Target checkpoint: tick brands and move them to Target, park
// them or mark them not pursued, many at once. Each lead's own moves, undo and history are on its brand's page.

type BulkMove = { key: string; label: string; help: string; to: string; untilRequired?: boolean; reasonList?: string; ends?: boolean; agrees?: string[] }

const BULK: Record<string, BulkMove[]> = {
  register: [
    { key: "to_target", label: "Move to Target", help: "Ready for the next weekly batch.", to: "Target", agrees: ["pursue"] },
    { key: "park", label: "Park", help: "Not now; look again on the recheck date.", to: "Parked", untilRequired: true, agrees: ["review", "not_now"] },
    { key: "not_pursued", label: "Not pursued", help: "Ends these journeys, with a reason.", to: "Not pursued", reasonList: "disqualify_reason", ends: true, agrees: ["not_now"] },
  ],
  target: [{ key: "back_to_register", label: "Back to Register", help: "Take them out of Target before they are sent.", to: "Register" }],
  parked: [{ key: "unpark", label: "Back to Register", help: "Look at them again now.", to: "Register" }],
}

export function LeadsPage() {
  const { can } = useSession()
  const [params, setParams] = useSearchParams()
  const leads = useApi<LeadRow[]>("/leads")
  const journey = useApi<Journey>("/leads/journey")
  const livePipelines = useApi<PipelineChoice[]>("/pipelines/live")
  const options = useRecordOptions()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState<BulkMove | null>(null)
  const [refused, setRefused] = useState<{ name: string; message: string }[]>([])
  const [refusedWhat, setRefusedWhat] = useState("moved")
  const [sending, setSending] = useState(false)
  const [sendBusy, setSendBusy] = useState(false)
  const [opening, setOpening] = useState(false)

  const pipelineList = useApi<Pipeline[]>("/pipelines")
  const pipelines = useMemo(() => (pipelineList.data ?? []).filter((p) => p.status !== "draft"), [pipelineList.data])
  const pipelineId = params.get("pipeline") ?? "all"
  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? null
  const view = params.get("view") === "board" ? "board" : "list"

  const all = useMemo(() => leads.data ?? [], [leads.data])
  // Tabs: the six stages (all pipelines), or the picked pipeline's own stages. `core` = the stage's building block,
  // which decides the bulk moves. Register leads aren't in a pipeline yet (it's chosen at Target), so it lists them all.
  const tabs = useMemo(() => {
    type Tab = { key: string; label: string; core: string | null; stage: boolean; rows: LeadRow[] }
    if (!pipeline) {
      const stages: Tab[] = (journey.data?.stages ?? []).map((s) => ({ key: s.key, label: s.label, core: s.key, stage: true, rows: all.filter((l) => l.stage === s.key && !l.lane) }))
      return [...stages, { key: "lanes", label: "Side lanes", core: "lanes", stage: false, rows: all.filter((l) => l.lane && !l.closed) }, { key: "closed", label: "Closed", core: null, stage: false, rows: all.filter((l) => l.closed && l.stage !== "sql") }, { key: "all", label: "All", core: null, stage: false, rows: all }]
    }
    const mine = all.filter((l) => l.pipelineId === pipeline.id)
    const stages: Tab[] = pipeline.stages.map((st) =>
      st.type === "register"
        ? { key: "register", label: st.name, core: "register", stage: true, rows: all.filter((l) => l.stage === "register" && !l.lane) }
        : { key: `s:${st.id}`, label: st.name, core: st.type === "custom" ? null : st.type, stage: true, rows: mine.filter((l) => l.pipelineStageId === st.id && !l.lane) },
    )
    return [...stages, { key: "lanes", label: "Side lanes", core: "lanes", stage: false, rows: mine.filter((l) => l.lane && !l.closed) }, { key: "closed", label: "Closed", core: null, stage: false, rows: mine.filter((l) => l.closed && l.stage !== "sql") }, { key: "all", label: "All", core: null, stage: false, rows: mine }]
  }, [all, journey.data, pipeline])
  const tab = tabs.find((t) => t.key === params.get("stage")) ?? tabs[0]
  const rows = tab?.rows ?? []

  const { shown, toolbar } = useListControls(rows, {
    placeholder: "Search brands, organisations, contacts",
    search: (l) => `${l.brand.name} ${l.brand.domain ?? ""} ${l.brand.organisation.name} ${l.person ? personName(l.person) : ""}`,
    filters: [
      { id: "rec", label: "Gates recommend", options: [...new Map(rows.filter((l) => l.recommendation).map((l) => [l.recommendation!.value, l.recommendation!.label])).entries()].map(([value, label]) => ({ value, label })), test: (l, v) => l.recommendation?.value === v },
      { id: "kb", label: "Knowledge base", options: [["not_started", "Not started"], ["in_progress", "In progress"], ["verified", "Verified"], ["stale", "Needs a refresh"]].filter(([v]) => rows.some((l) => l.brand.kbStatus === v)).map(([value, label]) => ({ value, label })), test: (l, v) => l.brand.kbStatus === v },
      { id: "lane", label: "Side lane", options: [...new Set(rows.filter((l) => l.lane).map((l) => l.lane!))].map((k) => ({ value: k, label: journey.data?.lanes.find((x) => x.key === k)?.label ?? k })), test: (l, v) => l.lane === v },
      { id: "flag", label: "Flags", options: [...new Set(rows.flatMap((l) => l.flags))].map((f) => ({ value: f, label: journey.data?.flags[f] ?? f })), test: (l, v) => l.flags.includes(v) },
      { id: "pipeline", label: "Pipeline", options: [...new Set(rows.map((l) => l.pipelineName).filter((x): x is string => !!x))].map((n) => ({ value: n, label: n })), test: (l, v) => l.pipelineName === v },
      { id: "source", label: "Source", options: [...new Set(rows.map((l) => l.source))].map((s) => ({ value: s, label: s })), test: (l, v) => l.source === v },
    ],
    sorts: [
      { value: "since", label: "Time at this stage", key: (l) => l.stageChangedAt },
      { value: "brand", label: "Brand", key: (l) => l.brand.name },
    ],
    defaultSort: "since",
  })

  if (!can("records.view")) return <Navigate to="/no-access" replace />

  const parkedOnly = shown.length > 0 && shown.every((l) => l.lane === "parked")
  const bulkMoves = can("leads.move_target") ? (tab?.core === "lanes" && parkedOnly ? BULK.parked : (BULK[tab?.core ?? ""] ?? [])) : []
  // Target leads can also be sent to lemlist together: each goes into the campaign of its own email template.
  const canSend = tab?.core === "target" && can("outreach.approve_batch")
  const ticking = bulkMoves.length > 0 || canSend
  const visibleSelected = shown.filter((l) => selected.has(l.id))
  const allTicked = shown.length > 0 && visibleSelected.length === shown.length
  const showRec = tab?.core === "register" || tab?.core === "target"
  const cols = `${ticking ? "28px " : ""}minmax(0,1.6fr) minmax(0,1.2fr) minmax(0,1.3fr) ${showRec ? "minmax(0,1.3fr) " : ""}minmax(0,1.2fr) 110px minmax(0,1.6fr)`

  const go = (patch: Record<string, string | null>) => {
    setSelected(new Set())
    setRefused([])
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        for (const [k, v] of Object.entries(patch)) {
          if (v === null) n.delete(k)
          else n.set(k, v)
        }
        return n
      },
      { replace: true },
    )
  }
  const pickTab = (key: string) => go({ stage: key })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-xl font-semibold tracking-[-0.01em]">Leads</h1>
          <p className="text-sm text-muted-foreground">Every brand's journey from Register to SQL.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can("records.edit") && (
            <Button
              size="sm"
              variant="outline"
              disabled={opening}
              title="For brands added before leads existed, or by hand"
              onClick={async () => {
                setOpening(true)
                try {
                  const r = await attempt(() => api.post<{ opened: number }>("/leads/open-missing"), (x) => (x.opened ? `${plural(x.opened, "lead")} opened at Register.` : "Every brand already has a lead."))
                  if (r?.opened) void leads.reload()
                } finally {
                  setOpening(false)
                }
              }}
            >
              <Play /> Open leads for brands without one
            </Button>
          )}
          <Select value={pipeline ? pipeline.id : "all"} onValueChange={(v) => go({ pipeline: v === "all" ? null : v, stage: null })}>
            <SelectTrigger size="sm" className="w-64" aria-label="Pipeline">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All pipelines (the six stages)</SelectItem>
              {pipelines.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                  {p.isDefault ? " (default)" : p.status === "inactive" ? " (inactive)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex rounded-md border p-0.5" role="group" aria-label="View">
            <Button size="icon-sm" variant={view === "list" ? "secondary" : "ghost"} className="size-7" onClick={() => go({ view: null })} aria-label="List view" aria-pressed={view === "list"} title="List">
              <List />
            </Button>
            <Button size="icon-sm" variant={view === "board" ? "secondary" : "ghost"} className="size-7" onClick={() => go({ view: "board" })} aria-label="Board view" aria-pressed={view === "board"} title="Board">
              <Columns3 />
            </Button>
          </div>
        </div>
      </div>

      {pipeline && <p className="-mt-2 text-xs text-muted-foreground">Register lists every brand not yet in a pipeline; it joins one at Move to Target.</p>}

      {view === "board" ? (
        <Board columns={tabs.filter((t) => t.stage || t.key === "lanes")} loading={!leads.data || !journey.data} />
      ) : (
      <>
      <div className="flex flex-wrap gap-1 border-b">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => pickTab(t.key)}
            className={cn("-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm", t.key === tab?.key ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t.label}
            <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{t.rows.length}</span>
          </button>
        ))}
      </div>

      <ListToolbar toolbar={toolbar}>
        {visibleSelected.length > 0 && canSend && (
          <Button size="sm" onClick={() => setSending(true)}>
            <Send /> Send to lemlist ({visibleSelected.length})
          </Button>
        )}
        {visibleSelected.length > 0 &&
          bulkMoves.map((m) => (
            <Button key={m.key} size="sm" variant={m.ends || canSend ? "outline" : "default"} className={cn(m.ends && "text-destructive")} onClick={() => setBulk(m)}>
              {m.label} ({visibleSelected.length})
            </Button>
          ))}
      </ListToolbar>

      {refused.length > 0 && (
        <div className="flex flex-col gap-1 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
          <span className="font-medium">{plural(refused.length, "lead")} not {refusedWhat}:</span>
          {refused.map((r) => (
            <span key={r.name} className="flex items-start gap-1.5 text-xs">
              <CircleAlert className="mt-0.5 size-3 shrink-0 text-destructive" />
              <span>
                <span className="font-medium">{r.name}:</span> {r.message}
              </span>
            </span>
          ))}
        </div>
      )}

      {leads.error ? (
        <LoadError message={leads.error} retry={leads.reload} />
      ) : !leads.data || !journey.data ? (
        <Loading />
      ) : !rows.length ? (
        <EmptyList>{all.length ? `No leads at ${tab?.label}.` : "No leads yet. Importing brands opens their leads at Register; or open them from a brand's page."}</EmptyList>
      ) : !shown.length ? (
        <NoMatches />
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <div className="grid items-center gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground" style={{ gridTemplateColumns: cols }}>
            {ticking && <Checkbox checked={allTicked ? true : visibleSelected.length ? "indeterminate" : false} onCheckedChange={(v) => setSelected(v === true ? new Set(shown.map((l) => l.id)) : new Set())} aria-label="Tick all" />}
            <span>Brand</span>
            <span>Organisation</span>
            <span>Stage</span>
            {showRec && <span>Gates recommend</span>}
            <span>Main contact</span>
            <span>Since</span>
            <span>Last move</span>
          </div>
          <ul className="divide-y">
            {shown.map((l) => (
              <li key={l.id} className="grid items-center gap-3 px-4 py-2.5 hover:bg-muted/30" style={{ gridTemplateColumns: cols }}>
                {ticking && (
                  <Checkbox
                    checked={selected.has(l.id)}
                    onCheckedChange={(v) =>
                      setSelected((s) => {
                        const n = new Set(s)
                        if (v === true) n.add(l.id)
                        else n.delete(l.id)
                        return n
                      })
                    }
                    aria-label={`Tick ${l.brand.name}`}
                  />
                )}
                <Link to={`/records/brands/${l.brand.id}`} className="flex min-w-0 flex-col hover:underline">
                  <span className="truncate font-medium">{l.brand.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{l.brand.domain}</span>
                </Link>
                <span className="truncate">{l.brand.organisation.name}</span>
                <span className="flex min-w-0 flex-col gap-1">
                  <StageChip lead={l.stageName && l.stageType === "custom" && !l.lane ? { ...l, position: l.stageName } : l} />
                  {l.pipelineName && (
                    <span className="truncate text-xs text-muted-foreground" title={l.pipelineName}>
                      {l.pipelineName}
                    </span>
                  )}
                  <FlagChips labels={l.flagLabels} />
                  {l.brand.kbStatus !== "verified" && <KbChip status={l.brand.kbStatus} />}
                </span>
                {showRec && (
                  <span className="flex min-w-0 flex-col gap-0.5" title={l.recommendation?.reasons.join("\n")}>
                    {l.recommendation && <RecommendationChip rec={l.recommendation} />}
                    {l.recommendation?.reasons[0] && <span className="truncate text-[11px] text-muted-foreground">{l.recommendation.reasons[0]}</span>}
                  </span>
                )}
                <span className="truncate">{l.person ? personName(l.person) : <span className="text-muted-foreground">—</span>}</span>
                <span className="text-xs text-muted-foreground">
                  {dateLabel(l.stageChangedAt)}
                  {l.laneUntil && <span className="block">until {dateLabel(l.laneUntil)}</span>}
                </span>
                <span className="truncate text-xs text-muted-foreground">{l.lastMove ? `${l.lastMove.label} · ${l.lastMove.actorLabel.replace(/\s*<[^>]*>$/, "")}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      </>
      )}

      {sending && (
        <Dialog open onOpenChange={(o) => !o && !sendBusy && setSending(false)}>
          <DialogContent className="sm:max-w-[480px]">
            <DialogHeader>
              <DialogTitle>Send {plural(visibleSelected.length, "lead")} to lemlist</DialogTitle>
              <DialogDescription>
                Each lead joins the lemlist campaign for its template. Sent leads are skipped; blocked ones show why.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" disabled={sendBusy} onClick={() => setSending(false)}>
                Cancel
              </Button>
              <Button
                disabled={sendBusy}
                onClick={async () => {
                  setSendBusy(true)
                  try {
                    const r = await attempt(
                      () => api.post<{ queued: number; already: number; refused: number; campaigns: Record<string, number>; results: { leadId: string; ok: boolean; message: string }[] }>("/outreach/push", { leadIds: visibleSelected.map((l) => l.id) }),
                      (x) =>
                        [
                          x.queued ? `${plural(x.queued, "lead")} queued for lemlist (${Object.entries(x.campaigns).map(([c, n]) => `${n} → ${c}`).join("; ")}).` : "",
                          x.already ? `${x.already} already sent.` : "",
                          x.refused ? `${x.refused} not sent.` : "",
                        ]
                          .filter(Boolean)
                          .join(" ") || "Nothing to send.",
                    )
                    if (!r) return
                    setRefusedWhat("sent")
                    setRefused(r.results.filter((x) => !x.ok).map((x) => ({ name: all.find((l) => l.id === x.leadId)?.brand.name ?? x.leadId, message: x.message })))
                    setSelected(new Set())
                    setSending(false)
                    void leads.reload()
                  } finally {
                    setSendBusy(false)
                  }
                }}
              >
                <Send /> Send
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {bulk && (
        <MoveDialog
          open
          title={bulk.label}
          help={bulk.help}
          to={bulk.to}
          ends={bulk.ends}
          reasonList={bulk.reasonList}
          untilRequired={bulk.untilRequired}
          options={options.data}
          count={visibleSelected.length}
          bulkOverride={bulk.agrees ? visibleSelected.filter((l) => !bulk.agrees!.includes(l.recommendation?.value ?? "")).length : 0}
          pipelines={bulk.key === "to_target" ? (livePipelines.data ?? []) : undefined}
          onClose={() => setBulk(null)}
          onConfirm={async (input) => {
            const r = await attempt(
              () => api.post<{ moved: number; refused: number; results: { id: string; ok: boolean; message: string }[] }>("/leads/bulk-move", { leadIds: visibleSelected.map((l) => l.id), moveKey: bulk.key, ...input }),
              (x) => (x.refused ? `${plural(x.moved, "lead")} moved, ${x.refused} not moved.` : `${plural(x.moved, "lead")} moved to ${bulk.to}.`),
            )
            if (!r) return false
            setRefusedWhat("moved")
            setRefused(r.results.filter((x) => !x.ok).map((x) => ({ name: all.find((l) => l.id === x.id)?.brand.name ?? x.id, message: x.message })))
            setSelected(new Set())
            setBulk(null)
            void leads.reload()
            return true
          }}
        />
      )}
    </div>
  )
}

/** The board: one column per stage (and the side lanes), a card per lead. A card opens its brand. */
function Board({ columns, loading }: { columns: { key: string; label: string; rows: LeadRow[] }[]; loading: boolean }) {
  // Reach down to the bottom of the window (columns then scroll on their own).
  const [height, setHeight] = useState<number>()
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    if (!el) return
    const fit = () => setHeight(Math.max(320, window.innerHeight - el.getBoundingClientRect().top - window.scrollY - 24))
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [el])
  if (loading) return <Loading />
  return (
    <div ref={setEl} style={{ height }} className="flex gap-3 overflow-x-auto pb-2">
      {columns.map((c) => (
        <section key={c.key} className="flex min-h-0 w-64 shrink-0 flex-col gap-2 rounded-lg border bg-muted/30 p-2">
          <header className="flex items-center justify-between px-1 text-sm font-semibold">
            <span className="truncate">{c.label}</span>
            <span className="rounded-full bg-muted px-1.5 text-xs font-normal tabular-nums">{c.rows.length}</span>
          </header>
          <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
            {c.rows.map((l) => (
              <li key={l.id}>
                <Link to={`/records/brands/${l.brand.id}`} className="flex flex-col gap-1 rounded-md border bg-card p-2.5 text-sm shadow-xs hover:border-primary/40">
                  <span className="truncate font-medium">{l.brand.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{l.person ? personName(l.person) : "No main contact"}</span>
                  <span className="flex flex-wrap items-center gap-1">
                    {c.key === "lanes" && <StageChip lead={l} />}
                    {l.pipelineName && c.key !== "lanes" && <span className="truncate text-xs text-muted-foreground">{l.pipelineName}</span>}
                    <FlagChips labels={l.flagLabels} />
                  </span>
                  <span className="text-xs text-muted-foreground">since {dateLabel(l.stageChangedAt)}</span>
                </Link>
              </li>
            ))}
            {!c.rows.length && <li className="px-1 py-4 text-center text-xs text-muted-foreground">None</li>}
          </ul>
        </section>
      ))}
    </div>
  )
}

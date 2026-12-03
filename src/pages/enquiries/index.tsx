import { CircleCheck, Inbox, Plus } from "lucide-react"
import { useState } from "react"
import { Link, Navigate } from "react-router-dom"

import { Chip } from "@/components/common/chip"
import { Field } from "@/components/common/form"
import { SearchPick } from "@/components/common/search-pick"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { dateTimeLabel } from "@/lib/format"
import { useRecordOptions } from "@/lib/records"
import { useSession } from "@/lib/session"
import type { Brand, Enquiry, FormMeta, PipelineChoice } from "@/lib/types"
import { cn } from "@/lib/utils"

import { BrandDialog } from "../records/brand-dialog"
import { attempt, LoadError, Loading } from "../settings/shared"

// Enquiries: answers to the website's enquiry forms, waiting for triage. Accept (Fit) finds or adds the brand and
// contact and puts the lead at Warm in a pipeline, where the Warm stage's actions run (the booking link). Decline
// records why: Prospective (not now), Partner, or Not relevant.

const TABS = [
  { key: "new", label: "To triage" },
  { key: "done", label: "Triaged" },
  { key: "all", label: "All" },
]

export function EnquiriesPage() {
  const { can } = useSession()
  const [tab, setTab] = useState("new")
  const list = useApi<Enquiry[]>(`/forms/enquiries?status=${tab}`)
  const [accepting, setAccepting] = useState<Enquiry | null>(null)
  const [declining, setDeclining] = useState<Enquiry | null>(null)
  if (!can("outreach.triage")) return <Navigate to="/no-access" replace />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-lg font-semibold">Enquiries</h1>
        <p className="text-sm text-muted-foreground">Answers to the website's enquiry forms (Settings → Forms). Accept a fit to put its lead at Warm; the Warm stage of its pipeline sends the booking link.</p>
      </div>
      <div className="flex gap-1 border-b">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)} className={cn("-mb-px border-b-2 px-3 py-2 text-sm", t.key === tab ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
          </button>
        ))}
      </div>
      {list.error ? (
        <LoadError message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : !list.data.length ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border bg-card py-12 text-sm text-muted-foreground">
          <Inbox className="size-6" />
          {tab === "new" ? "Nothing waiting for triage." : "No enquiries here yet."}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.data.map((e) => (
            <li key={e.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium">
                    {[e.contact.firstName, e.contact.lastName].filter(Boolean).join(" ") || "Someone"}
                    {e.contact.jobTitle ? `, ${e.contact.jobTitle}` : ""}
                    {e.brandName || e.organisationName ? ` · ${e.brandName ?? e.organisationName}` : ""}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {e.contact.email}
                    {e.contact.phone ? ` · ${e.contact.phone}` : ""} · {e.form.name} · {dateTimeLabel(e.createdAt)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {e.score !== null && (
                    <Chip tone={TONES.BLUE}>
                      Score {e.score}
                      {e.maxScore ? ` / ${e.maxScore}` : ""}
                    </Chip>
                  )}
                  {e.status === "new" ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setDeclining(e)}>
                        Decline
                      </Button>
                      <Button size="sm" onClick={() => setAccepting(e)}>
                        Accept
                      </Button>
                    </>
                  ) : (
                    <Chip tone={e.status === "accepted" ? TONES.GREEN : TONES.MUTED}>{e.status === "accepted" ? "Accepted" : `Declined: ${e.triageLabel}`}</Chip>
                  )}
                </div>
              </div>
              <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[minmax(0,220px)_1fr]">
                {e.answers
                  .filter((a) => a.value)
                  .map((a) => (
                    <div key={a.key} className="contents">
                      <dt className="text-muted-foreground">{a.label}</dt>
                      <dd className="whitespace-pre-line">{a.value}</dd>
                    </div>
                  ))}
              </dl>
              {e.status === "new" && (e.matches.person?.brands.length ?? 0) > 0 && (
                <p className="rounded-md border border-[#fecdca] bg-[#fef3f2] px-3 py-2 text-xs text-[#b42318]">
                  One email, one brand: {e.contact.email} is already the contact for {e.matches.person!.brands.map((b) => b.name).join(", ")}. Accept it only for that brand, or decline it.
                </p>
              )}
              {e.status === "new" && (e.matches.person || e.matches.brands.length > 0) && (
                <p className="rounded-md border border-[#b2ddff] bg-[#eff8ff] px-3 py-2 text-xs text-[#175cd3]">
                  {e.matches.person && `${e.contact.email} is already ${e.matches.person.name} at ${e.matches.person.organisation}${e.matches.person.brands.length ? ` (${e.matches.person.brands.map((b) => b.name).join(", ")})` : ""}. `}
                  {e.matches.brands.length > 0 && `Possibly the brand ${e.matches.brands.map((b) => `${b.name} (${b.organisation.name})`).join(", ")}.`}
                </p>
              )}
              {e.status !== "new" && (
                <p className="text-xs text-muted-foreground">
                  {e.triagedBy?.replace(/\s*<[^>]*>$/, "")} · {e.triagedAt && dateTimeLabel(e.triagedAt)}
                  {e.triageNote ? ` · ${e.triageNote}` : ""}
                  {e.brandId && (
                    <>
                      {" · "}
                      <Link className="text-primary hover:underline" to={`/records/brands/${e.brandId}`}>
                        Open the brand
                      </Link>
                    </>
                  )}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {accepting && <AcceptDialog e={accepting} onClose={() => setAccepting(null)} onDone={() => { setAccepting(null); void list.reload() }} />}
      {declining && <DeclineDialog e={declining} onClose={() => setDeclining(null)} onDone={() => { setDeclining(null); void list.reload() }} />}
    </div>
  )
}

function AcceptDialog({ e, onClose, onDone }: { e: Enquiry; onClose: () => void; onDone: () => void }) {
  const brands = useApi<Brand[]>("/records/brands")
  const pipelines = useApi<PipelineChoice[]>("/pipelines/live")
  const options = useRecordOptions()
  const suggested = [...(e.matches.person?.brands ?? []), ...e.matches.brands.filter((b) => !(e.matches.person?.brands ?? []).some((x) => x.id === b.id))]
  const [brandId, setBrandId] = useState(suggested[0]?.id ?? "")
  const [pipelineId, setPipelineId] = useState(e.form.pipelineId ?? "")
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const brandOptions = [...(added ? [{ value: added.id, label: added.name, hint: "just added" }] : []), ...(brands.data ?? []).filter((b) => !b.archived).map((b) => ({ value: b.id, label: b.name, hint: b.domain ?? undefined }))]
  const picked = brandOptions.find((b) => b.value === brandId)
  // One email, one brand: a contact already on a brand can only be accepted for that brand.
  const heldBy = e.matches.person?.brands ?? []
  const wrongBrand = heldBy.length > 0 && !!brandId && !heldBy.some((b) => b.id === brandId)

  return (
    <>
      <Dialog open={!adding} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Accept the enquiry</DialogTitle>
            <DialogDescription>
              The brand's lead goes to Warm in the pipeline; its Warm stage's actions run (the booking link). {e.contact.email} becomes the brand's contact{e.matches.person ? ` (already ${e.matches.person.name})` : " (added as a new person)"}.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <Field label="Brand">
              {suggested.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {suggested.map((b) => (
                    <Button key={b.id} size="sm" variant={brandId === b.id ? "default" : "outline"} onClick={() => setBrandId(b.id)}>
                      {brandId === b.id && <CircleCheck />} {b.name}
                    </Button>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <SearchPick options={brandOptions} value={brandId} onChange={setBrandId} placeholder="Pick a brand" aria-label="Brand" />
                </div>
                <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                  <Plus /> New brand
                </Button>
              </div>
            </Field>
            {wrongBrand && (
              <p className="rounded-md border border-[#fecdca] bg-[#fef3f2] px-3 py-2 text-xs text-[#b42318]">
                {e.contact.email} is already the contact for {heldBy.map((b) => b.name).join(", ")}. One email can only be on one brand: pick {heldBy.length === 1 ? "that brand" : "one of those brands"}, or decline the enquiry.
              </p>
            )}
            <Field label="Pipeline">
              <Select value={pipelineId || "default"} onValueChange={(v) => setPipelineId(v === "default" ? "" : v)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">The form's pipeline, or the default</SelectItem>
                  {(pipelines.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                      {p.isDefault ? " (default)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={busy || !brandId || wrongBrand}
              onClick={async () => {
                setBusy(true)
                try {
                  const r = await attempt(
                    () => api.post<{ moved: boolean; at: string; pipeline: string | null }>(`/forms/enquiries/${e.id}/accept`, { brandId, pipelineId: pipelineId || null }),
                    (x) => (x.moved ? `${picked?.label ?? "The brand"} is at Warm in ${x.pipeline}.` : `Accepted; ${picked?.label ?? "the brand"}'s lead stays at ${x.at}.`),
                  )
                  if (r) onDone()
                } finally {
                  setBusy(false)
                }
              }}
            >
              Accept
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BrandDialog
        open={adding}
        options={options.data}
        prefill={{ name: e.brandName ?? e.organisationName, domain: e.website, organisationName: e.organisationName ?? e.brandName }}
        onClose={() => setAdding(false)}
        onSaved={(b) => {
          setAdded({ id: b.id, name: b.name })
          setBrandId(b.id)
          setAdding(false)
          void brands.reload()
        }}
      />
    </>
  )
}

function DeclineDialog({ e, onClose, onDone }: { e: Enquiry; onClose: () => void; onDone: () => void }) {
  const meta = useApi<FormMeta>("/forms/meta")
  const [code, setCode] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Decline the enquiry</DialogTitle>
          <DialogDescription>No lead is opened. The answers stay here with your reason.</DialogDescription>
        </DialogHeader>
        <Select value={code} onValueChange={setCode}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Why" />
          </SelectTrigger>
          <SelectContent>
            {(meta.data?.triage ?? []).map((t) => (
              <SelectItem key={t.code} value={t.code}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Textarea value={note} onChange={(x) => setNote(x.target.value)} placeholder="Note (optional)" rows={3} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !code}
            onClick={async () => {
              setBusy(true)
              try {
                if (await attempt(() => api.post(`/forms/enquiries/${e.id}/decline`, { code, note }), "Declined.")) onDone()
              } finally {
                setBusy(false)
              }
            }}
          >
            Decline
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

import { ExternalLink, Loader2, Mail, Plus, Search, X } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"

import { Chip } from "@/components/common/chip"
import { Field } from "@/components/common/form"
import { SearchPick } from "@/components/common/search-pick"
import { AMBER, BLUE, GREEN, GREY, MUTED, RED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import type { BrandRow, RecordOptions } from "@/lib/types"

import { attempt, LoadError, Loading, useBusy } from "../settings/shared"
import { BrandDialog } from "./brand-dialog"
import { EmptyList } from "./shared"

// Find people with Clay: an ICP search, the people at a company, or one contact's work email. Everything lands in a
// review list; a person reaches Records only when someone clicks "Add to CRM" (with the usual checks: required
// fields, one email one brand). Searches and email lookups use Clay credits.

type Status = { configured: boolean; keyHint: string | null; workEmailRoutine: boolean; peopleRoutine: boolean }
type SearchRow = { id: string; kind: "icp" | "company" | "contact" | "brands"; label: string; status: "running" | "done" | "failed"; error: string | null; found: number; hasMore: boolean; createdAt: string; createdByLabel: string; results: number }
type Result = {
  id: string
  fullName: string
  firstName: string
  lastName: string
  title: string
  companyName: string
  companyDomain: string | null
  linkedinUrl: string | null
  location: string
  email: string | null
  emailState: "none" | "pending" | "found" | "not_found" | "failed"
  emailNote: string | null
  status: "new" | "added" | "dismissed"
  personId: string | null
  forBrandId: string | null
  brandId: string | null
  brandName: string | null
  inCrm: string | null
}
type SearchDetail = Omit<SearchRow, "results"> & { query: string; results: Result[] }

const KIND_LABEL: Record<SearchRow["kind"], string> = { icp: "ICP search", company: "Company → people", contact: "Contact → email", brands: "Brand enrich" }
const MODES = [
  { key: "icp", label: "ICP search" },
  { key: "company", label: "Company → people" },
  { key: "contact", label: "Contact → email" },
] as const
type Mode = (typeof MODES)[number]["key"]

export function FindPeople({ options }: { options?: RecordOptions }) {
  const { can } = useSession()
  const edit = can("records.edit")
  const status = useApi<Status>("/enrichment/status")
  const searches = useApi<SearchRow[]>("/enrichment/searches")
  const [openId, setOpenId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>("icp")

  const current = openId ?? searches.data?.[0]?.id ?? null

  if (status.error) return <LoadError message={status.error} retry={status.reload} />
  if (!status.data) return <Loading />
  const s = status.data

  return (
    <div className="flex flex-col gap-4">
      <SetupNotice status={s} />
      {edit && s.configured && (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {MODES.map((m) => (
              <Button key={m.key} size="sm" variant={mode === m.key ? "default" : "outline"} onClick={() => setMode(m.key)}>
                {m.label}
              </Button>
            ))}
            <span className="ml-auto text-xs text-muted-foreground">Uses Clay credits. Results go to a review list below.</span>
          </div>
          {mode === "icp" && <IcpForm onDone={setOpenId} />}
          {mode === "company" && <CompanyForm ready={s.peopleRoutine} onDone={setOpenId} />}
          {mode === "contact" && <ContactForm ready={s.workEmailRoutine} onDone={setOpenId} />}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">Recent searches</p>
          {searches.error && <LoadError message={searches.error} retry={searches.reload} />}
          {searches.data && !searches.data.length && <p className="text-xs text-muted-foreground">No searches yet.</p>}
          <ul className="flex flex-col gap-1">
            {(searches.data ?? []).map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(x.id)}
                  className={`flex w-full flex-col gap-0.5 rounded-md border px-3 py-2 text-left text-sm hover:bg-muted/50 ${x.id === current ? "border-primary bg-muted/40" : "bg-card"}`}
                >
                  <span className="truncate font-medium">{x.label}</span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {KIND_LABEL[x.kind]} · {x.results} {x.results === 1 ? "person" : "people"}
                    {x.status === "running" && <Loader2 className="size-3 animate-spin" />}
                    {x.status === "failed" && <Chip tone={RED}>Failed</Chip>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">{current ? <SearchResults key={current} id={current} options={options} edit={edit} emailReady={s.workEmailRoutine} /> : <EmptyList>Run a search to see people here.</EmptyList>}</div>
      </div>
    </div>
  )
}

function SetupNotice({ status }: { status: Status }) {
  const [busy, run] = useBusy()
  const missing = [!status.configured && "CLAY_API_KEY", !status.workEmailRoutine && "CLAY_WORK_EMAIL_ROUTINE", !status.peopleRoutine && "CLAY_PEOPLE_ROUTINE"].filter(Boolean) as string[]
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium">
          Clay {status.configured ? <Chip tone={GREEN}>Connected {status.keyHint}</Chip> : <Chip tone={AMBER}>Not connected</Chip>}
        </p>
        {missing.length > 0 && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Add to the backend <code>.env</code> and restart: {missing.map((m) => <code key={m} className="mr-1">{m}</code>)}. The API key is in Clay → API and CLI → API keys; the function ids are on Clay's "Work Email" and "Find People at Company" functions.
          </p>
        )}
      </div>
      {status.configured && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => attempt(() => api.post<{ ok: boolean; message: string }>("/enrichment/test"), (r) => r.message))}>
          Test the connection
        </Button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Search forms

function IcpForm({ onDone }: { onDone: (id: string) => void }) {
  const [titles, setTitles] = useState("")
  const [industry, setIndustry] = useState("")
  const [minEmp, setMin] = useState("")
  const [maxEmp, setMax] = useState("")
  const [limit, setLimit] = useState("25")
  const [advanced, setAdvanced] = useState(false)
  const [query, setQuery] = useState("")
  const [ref, setRef] = useState<string | null>(null)
  const [busy, run] = useBusy()

  const go = async () => {
    const body = advanced
      ? { query, limit: Number(limit) || 25 }
      : { titles: titles.split(/[,\n]/).map((t) => t.trim()).filter(Boolean), industry: industry || undefined, minEmployees: Number(minEmp) || undefined, maxEmployees: Number(maxEmp) || undefined, limit: Number(limit) || 25 }
    const r = await run(() => attempt(() => api.post<SearchDetail>("/enrichment/icp", body), (d) => `${d.results.length} people found.`))
    if (r) onDone(r.id)
  }

  return (
    <div className="flex flex-col gap-3">
      {!advanced ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Job titles (comma-separated)">
            <Input value={titles} onChange={(e) => setTitles(e.target.value)} placeholder="CEO, Head of International, Export Manager" />
          </Field>
          <Field label="Industry (as Clay names it)">
            <Input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Food and Beverage Manufacturing" />
          </Field>
          <Field label="Employees from">
            <Input type="number" min={1} value={minEmp} onChange={(e) => setMin(e.target.value)} placeholder="50" />
          </Field>
          <Field label="Employees up to">
            <Input type="number" min={1} value={maxEmp} onChange={(e) => setMax(e.target.value)} placeholder="1000" />
          </Field>
        </div>
      ) : (
        <Field label="Clay search query">
          <Textarea rows={4} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={'select from people where experiences.any(is_current = true and job_title is_similar_to ("Head of Export"))'} className="font-mono text-xs" />
        </Field>
      )}
      {advanced && ref !== null && <pre className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-3 text-[11px] leading-relaxed whitespace-pre-wrap">{ref}</pre>}
      <div className="flex flex-wrap items-center gap-2">
        <Field label="People per page" className="w-32">
          <Input type="number" min={1} max={100} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </Field>
        <div className="ml-auto flex items-center gap-2 self-end">
          <Button variant="ghost" size="sm" onClick={() => setAdvanced((a) => !a)}>
            {advanced ? "Use the simple fields" : "Write a query"}
          </Button>
          {advanced && (
            <Button variant="ghost" size="sm" onClick={async () => setRef((await attempt(() => api.get<{ text: string }>("/enrichment/reference")))?.text ?? null)}>
              Query reference
            </Button>
          )}
          <Button size="sm" disabled={busy || (advanced ? !query.trim() : !titles.trim() && !industry.trim() && !minEmp && !maxEmp)} onClick={go}>
            {busy ? <Loader2 className="animate-spin" /> : <Search />} Search Clay
          </Button>
        </div>
      </div>
    </div>
  )
}

function CompanyForm({ ready, onDone }: { ready: boolean; onDone: (id: string) => void }) {
  const [companyName, setName] = useState("")
  const [domain, setDomain] = useState("")
  const [linkedinUrl, setLinkedin] = useState("")
  const [busy, run] = useBusy()
  const go = async () => {
    const r = await run(() => attempt(() => api.post<SearchDetail>("/enrichment/company", { companyName, domain, linkedinUrl }), "Asked Clay for the people there; they show in a minute or two."))
    if (r) onDone(r.id)
  }
  return (
    <div className="flex flex-col gap-3">
      {!ready && <p className="text-xs text-[#b54708]">Add CLAY_PEOPLE_ROUTINE to the backend .env first.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Company name">
          <Input value={companyName} onChange={(e) => setName(e.target.value)} placeholder="Vital Proteins" />
        </Field>
        <Field label="Company website">
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="vitalproteins.com" />
        </Field>
        <Field label="or company LinkedIn page">
          <Input value={linkedinUrl} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://www.linkedin.com/company/…" />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button size="sm" disabled={busy || !ready || (!domain.trim() && !linkedinUrl.trim())} onClick={go}>
          {busy ? <Loader2 className="animate-spin" /> : <Search />} Find people
        </Button>
      </div>
    </div>
  )
}

function ContactForm({ ready, onDone }: { ready: boolean; onDone: (id: string) => void }) {
  const [fullName, setName] = useState("")
  const [companyName, setCompany] = useState("")
  const [domain, setDomain] = useState("")
  const [linkedinUrl, setLinkedin] = useState("")
  const [busy, run] = useBusy()
  const go = async () => {
    const r = await run(() => attempt(() => api.post<SearchDetail>("/enrichment/contact", { fullName, companyName, domain, linkedinUrl }), "Looking up the email; it shows in a minute or two."))
    if (r) onDone(r.id)
  }
  return (
    <div className="flex flex-col gap-3">
      {!ready && <p className="text-xs text-[#b54708]">Add CLAY_WORK_EMAIL_ROUTINE to the backend .env first.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="First and last name">
          <Input value={fullName} onChange={(e) => setName(e.target.value)} placeholder="Jane Smith" />
        </Field>
        <Field label="Company name">
          <Input value={companyName} onChange={(e) => setCompany(e.target.value)} placeholder="Vital Proteins" />
        </Field>
        <Field label="Company website">
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="vitalproteins.com" />
        </Field>
        <Field label="Their LinkedIn (optional)">
          <Input value={linkedinUrl} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://www.linkedin.com/in/…" />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button size="sm" disabled={busy || !ready || !fullName.trim().includes(" ") || !domain.trim()} onClick={go}>
          {busy ? <Loader2 className="animate-spin" /> : <Mail />} Find email
        </Button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Review list

const COLS = "28px minmax(0,1.6fr) minmax(0,1.3fr) minmax(0,1.5fr) 150px"

function SearchResults({ id, options, edit, emailReady }: { id: string; options?: RecordOptions; edit: boolean; emailReady: boolean }) {
  const s = useApi<SearchDetail>(`/enrichment/searches/${id}`)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [showDismissed, setShowDismissed] = useState(false)
  const [adding, setAdding] = useState<Result | null>(null)
  const [busy, run] = useBusy()
  const waiting = !!s.data && (s.data.status === "running" || s.data.results.some((r) => r.emailState === "pending"))

  // While Clay is working, look again every 10 seconds.
  useEffect(() => {
    if (!waiting) return
    const t = window.setInterval(() => void s.reload(), 10_000)
    return () => window.clearInterval(t)
  }, [waiting, s.reload])

  const rows = useMemo(() => (s.data?.results ?? []).filter((r) => showDismissed || r.status !== "dismissed"), [s.data, showDismissed])
  if (s.error) return <LoadError message={s.error} retry={s.reload} />
  if (!s.data) return <Loading />
  const d = s.data
  const lookable = rows.filter((r) => r.status === "new" && !r.email && r.emailState !== "pending" && r.companyDomain)
  const pickedIds = [...picked].filter((x) => lookable.some((r) => r.id === x))

  const toggle = (rid: string, on: boolean) =>
    setPicked((p) => {
      const n = new Set(p)
      if (on) n.add(rid)
      else n.delete(rid)
      return n
    })

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-col">
          <p className="truncate font-medium">{d.label}</p>
          <p className="text-xs text-muted-foreground">
            {KIND_LABEL[d.kind]} · by {d.createdByLabel.replace(/ <.*>$/, "")} · {new Date(d.createdAt).toLocaleString()}
            {waiting && " · Clay is working…"}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Checkbox checked={showDismissed} onCheckedChange={(v) => setShowDismissed(v === true)} /> Show dismissed
          </label>
          {edit && emailReady && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !pickedIds.length}
              onClick={() =>
                run(async () => {
                  await attempt(() => api.post<{ message: string }>("/enrichment/emails", { ids: pickedIds }), (r) => r.message)
                  setPicked(new Set())
                  void s.reload()
                })
              }
            >
              <Mail /> Find emails{pickedIds.length ? ` (${pickedIds.length})` : ""}
            </Button>
          )}
          {edit && d.kind === "icp" && d.hasMore && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => attempt(() => api.post<SearchDetail>(`/enrichment/searches/${id}/more`, { limit: 25 }), "More people added."))}>
              More results
            </Button>
          )}
        </div>
      </div>
      {d.status === "failed" && d.error && <p className="rounded-md border border-[#fecdca] bg-[#fef3f2] px-3 py-2 text-xs text-[#b42318]">{d.error}</p>}
      {d.kind === "icp" && d.query && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">The query sent to Clay</summary>
          <pre className="mt-1 rounded-md border bg-muted/40 p-2 whitespace-pre-wrap">{d.query}</pre>
        </details>
      )}
      {!rows.length ? (
        <EmptyList>{d.status === "running" ? "Clay is still looking. People show here when it's done." : "No people in this search."}</EmptyList>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <div className="grid min-w-[760px] items-center gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground" style={{ gridTemplateColumns: COLS }}>
            <Checkbox
              aria-label="Pick all"
              checked={lookable.length > 0 && pickedIds.length === lookable.length}
              onCheckedChange={(v) => setPicked(v === true ? new Set(lookable.map((r) => r.id)) : new Set())}
              disabled={!lookable.length || !edit}
            />
            <span>Person</span>
            <span>Company</span>
            <span>Email</span>
            <span />
          </div>
          <ul className="min-w-[760px] divide-y">
            {rows.map((r) => (
              <li key={r.id} className={`grid items-center gap-3 px-4 py-2.5 text-sm ${r.status === "dismissed" ? "opacity-50" : ""}`} style={{ gridTemplateColumns: COLS }}>
                <Checkbox aria-label={`Pick ${r.fullName}`} checked={picked.has(r.id)} onCheckedChange={(v) => toggle(r.id, v === true)} disabled={!edit || !lookable.some((x) => x.id === r.id)} />
                <div className="flex min-w-0 flex-col">
                  <span className="flex items-center gap-1 truncate font-medium">
                    {r.fullName}
                    {r.linkedinUrl && (
                      <a href={r.linkedinUrl} target="_blank" rel="noreferrer noopener" aria-label="LinkedIn profile" className="text-muted-foreground hover:text-foreground">
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{[r.title, r.location].filter(Boolean).join(" · ") || "—"}</span>
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="truncate">{r.companyName || "—"}</span>
                  <span className="truncate text-xs text-muted-foreground">{r.companyDomain ?? ""}</span>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <EmailCell r={r} />
                  {r.inCrm && <span className="truncate text-xs text-[#b54708]">Already in the CRM: {r.inCrm}</span>}
                </div>
                <div className="flex items-center justify-end gap-1">
                  {r.status === "added" ? (
                    <Chip tone={GREEN}>{r.brandId ? <Link to={`/records/brands/${r.brandId}`}>Added · {r.brandName ?? "brand"}</Link> : "Added"}</Chip>
                  ) : (
                    edit && (
                      <>
                        {r.status === "new" && (
                          <Button size="sm" variant="outline" disabled={!!r.inCrm} onClick={() => setAdding(r)}>
                            <Plus /> Add to CRM
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={r.status === "dismissed" ? "Bring back" : "Dismiss"}
                          title={r.status === "dismissed" ? "Bring back" : "Dismiss"}
                          onClick={() => void attempt(() => api.post(`/enrichment/results/${r.id}/dismiss`, { dismissed: r.status !== "dismissed" }))}
                        >
                          <X />
                        </Button>
                      </>
                    )
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {adding && <AddDialog result={adding} options={options} onClose={() => setAdding(null)} />}
    </div>
  )
}

function EmailCell({ r }: { r: Result }) {
  if (r.email)
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{r.email}</span>
        {r.emailNote && <span className="shrink-0 text-[11px] text-muted-foreground">{r.emailNote}</span>}
      </span>
    )
  if (r.emailState === "pending")
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" /> Looking up…
      </span>
    )
  if (r.emailState === "not_found") return <Chip tone={MUTED}>No email found</Chip>
  if (r.emailState === "failed")
    return (
      <span className="truncate text-xs text-[#b42318]" title={r.emailNote ?? ""}>
        Lookup failed{r.emailNote ? `: ${r.emailNote}` : ""}
      </span>
    )
  return <Chip tone={r.companyDomain ? BLUE : GREY}>{r.companyDomain ? "Not looked up" : "No website to look up"}</Chip>
}

// ---------------------------------------------------------------- Add to CRM

function AddDialog({ result, options, onClose }: { result: Result; options?: RecordOptions; onClose: () => void }) {
  const brands = useApi<BrandRow[]>("/records/brands")
  const [brandId, setBrandId] = useState(result.forBrandId ?? "")
  const [firstName, setFirst] = useState(result.firstName)
  const [lastName, setLast] = useState(result.lastName)
  const [jobTitle, setTitle] = useState(result.title)
  const [email, setEmail] = useState(result.email ?? "")
  const [newBrand, setNewBrand] = useState(false)
  const [busy, run] = useBusy()

  // A brand whose website matches the company is offered first.
  const brandOptions = useMemo(() => {
    const list = (brands.data ?? []).map((b) => ({ value: b.id, label: b.name, hint: [b.organisation.name, b.domain].filter(Boolean).join(" · ") || undefined, match: !!result.companyDomain && b.domain === result.companyDomain }))
    return [...list.filter((b) => b.match), ...list.filter((b) => !b.match)].map(({ match: _m, ...o }) => o)
  }, [brands.data, result.companyDomain])
  useEffect(() => {
    const m = (brands.data ?? []).find((b) => !!result.companyDomain && b.domain === result.companyDomain)
    if (m) setBrandId((cur) => cur || m.id)
  }, [brands.data, result.companyDomain])

  const add = async (targetBrandId: string) => {
    const r = await run(() => attempt(() => api.post<{ message: string }>(`/enrichment/results/${result.id}/add`, { brandId: targetBrandId, firstName, lastName, jobTitle, email: email.trim() || null }), (x) => x.message))
    if (r) onClose()
  }

  if (newBrand)
    return (
      <BrandDialog
        open
        options={options}
        prefill={{ name: result.companyName || null, domain: result.companyDomain, organisationName: result.companyName || null }}
        onClose={() => setNewBrand(false)}
        onSaved={(b) => void add(b.id)}
      />
    )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 p-0 sm:max-w-[560px]">
        <div className="flex flex-col gap-1 border-b px-6 py-4">
          <DialogTitle>Add {result.fullName} to the CRM</DialogTitle>
          <DialogDescription>As a new person on a brand. The usual checks apply: required fields, and one email on one brand only.</DialogDescription>
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto px-6 py-5">
          <Field label="Brand">
            <SearchPick
              options={brandOptions}
              value={brandId}
              onChange={setBrandId}
              required
              placeholder={brands.loading ? "Loading…" : "Pick the brand"}
              onCreate={() => setNewBrand(true)}
              createLabel={(t) => (t ? `New brand "${t}"…` : "New brand…")}
              aria-label="Brand"
            />
          </Field>
          <Button variant="link" size="sm" className="self-start px-0" onClick={() => setNewBrand(true)}>
            The company isn't in Records yet: add it as a new brand
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Field label="First name">
              <Input value={firstName} onChange={(e) => setFirst(e.target.value)} />
            </Field>
            <Field label="Last name">
              <Input value={lastName} onChange={(e) => setLast(e.target.value)} />
            </Field>
            <Field label="Job title" className="col-span-2">
              <Input value={jobTitle} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Work email" className="col-span-2">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Not found yet" />
            </Field>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t px-6 py-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !brandId || !firstName.trim()} onClick={() => void add(brandId)}>
            {busy && <Loader2 className="animate-spin" />} Add to CRM
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

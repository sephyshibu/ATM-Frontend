import { Building2, Check, ExternalLink, Loader2, Mail, Sparkles, X } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { Chip } from "@/components/common/chip"
import { AMBER, MUTED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { api, useApi } from "@/lib/api"
import { countryName } from "@/lib/records"

import { attempt, useBusy } from "../settings/shared"
import { Card } from "./shared"

// Enrich brands with Clay: from a brand page (one brand) or the brands list (up to 100 at once). Clay finds the people
// at each brand's website with their positions, and the company details. Emails are looked up only for the people
// ticked on the brand (at most 4 per brand), to keep credits for the contacts that matter. Nothing is saved until
// someone verifies it: verified people are added as contacts; verified company details fill only empty fields.

type ClayStatus = { configured: boolean; workEmailRoutine: boolean; peopleRoutine: boolean; companyRoutine: boolean }
type BrandPick = { id: string; name: string; domain: string | null }

// Credits per run, as Clay shows them on the functions (estimates: real use depends on what Clay finds).
const COST = { people: 2.6, email: 1.1, company: 0.5 }
const BATCHES = [15, 20, 50, 100]

/** The Enrich dialog: what to look up, and (for several brands) which ones. */
export function EnrichDialog({ brands, onClose }: { brands: BrandPick[]; onClose: () => void }) {
  const status = useApi<ClayStatus>("/enrichment/status")
  const withSite = useMemo(() => brands.filter((b) => b.domain), [brands])
  const many = brands.length > 1
  const [picked, setPicked] = useState<Set<string>>(() => new Set(withSite.slice(0, many ? 15 : 1).map((b) => b.id)))
  const [people, setPeople] = useState(true)
  const [company, setCompany] = useState(true)
  const [busy, run] = useBusy()
  const s = status.data

  const n = picked.size
  const credits = n * ((people ? COST.people : 0) + (company ? COST.company : 0))
  const missing = s ? [!s.configured && "CLAY_API_KEY", people && !s.peopleRoutine && "CLAY_PEOPLE_ROUTINE", company && !s.companyRoutine && "CLAY_COMPANY_ROUTINE"].filter(Boolean) : []

  const toggle = (id: string, on: boolean) =>
    setPicked((p) => {
      const next = new Set(p)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const go = async () => {
    const r = await run(() => attempt(() => api.post<{ message: string }>("/enrichment/brands", { brandIds: [...picked], people, emails: false, company }), (x) => x.message))
    if (r) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 p-0 sm:max-w-[620px]">
        <div className="flex flex-col gap-1 border-b px-6 py-4">
          <DialogTitle>Enrich with Clay</DialogTitle>
          <DialogDescription>
            Clay looks each brand up by its website. Results wait on each brand until you verify them; nothing is added or changed before that.
          </DialogDescription>
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto px-6 py-5 text-sm">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">Look up</p>
            <label className="flex items-start gap-2">
              <Checkbox checked={people} onCheckedChange={(v) => setPeople(v === true)} className="mt-0.5" />
              <span>
                People and positions <span className="text-muted-foreground">· about {COST.people} credits per brand</span>
              </span>
            </label>
            <p className="pl-6 text-xs text-muted-foreground">
              Emails aren't looked up now. On each brand, tick the 2–4 people you want by designation and click Find email (about {COST.email} credits each, at most 4 per brand).
            </p>
            <label className="flex items-start gap-2">
              <Checkbox checked={company} onCheckedChange={(v) => setCompany(v === true)} className="mt-0.5" />
              <span>
                Company details (industry, size, revenue, country, about, LinkedIn) <span className="text-muted-foreground">· about {COST.company} credits per brand</span>
              </span>
            </label>
          </div>

          {many && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="mr-1 text-xs font-medium text-muted-foreground">Brands ({n} of {withSite.length} with a website)</p>
                {BATCHES.map((size) => (
                  <Button key={size} size="sm" variant={n === Math.min(size, withSite.length) ? "default" : "outline"} onClick={() => setPicked(new Set(withSite.slice(0, size).map((b) => b.id)))}>
                    First {size}
                  </Button>
                ))}
                <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
                  None
                </Button>
              </div>
              <ul className="max-h-64 divide-y overflow-y-auto rounded-md border">
                {brands.map((b) => (
                  <li key={b.id} className={`flex items-center gap-2 px-3 py-1.5 ${b.domain ? "" : "opacity-50"}`}>
                    <Checkbox checked={picked.has(b.id)} disabled={!b.domain || (!picked.has(b.id) && n >= 100)} onCheckedChange={(v) => toggle(b.id, v === true)} aria-label={b.name} />
                    <span className="min-w-0 flex-1 truncate">{b.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{b.domain ?? "No website"}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Up to 100 brands at a time. Brands without a website can't be looked up. The list follows the filters on the brands page.</p>
            </div>
          )}
          {!many && !withSite.length && <p className="text-[#b54708]">This brand has no website. Add one first: Clay looks companies up by website.</p>}

          <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
            Estimated: about <span className="font-medium">{Math.round(credits * 10) / 10}</span> Clay credits for {n} brand{n === 1 ? "" : "s"}, before any emails.
          </div>
          {missing.length > 0 && (
            <p className="text-xs text-[#b54708]">
              Add to the backend .env and restart first: {missing.map((m) => <code key={String(m)} className="mr-1">{m}</code>)}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t px-6 py-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !n || (!people && !company) || missing.length > 0 || !s} onClick={go}>
            {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Enrich {n > 1 ? `${n} brands` : ""}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- On the brand page

type FoundPerson = {
  id: string
  fullName: string
  title: string
  location: string
  linkedinUrl: string | null
  email: string | null
  emailState: "none" | "pending" | "found" | "not_found" | "failed"
  emailNote: string | null
  inCrm: string | null
}
type CompanyFields = { name?: string; industry?: string; employees?: string; revenue?: string; country?: string; countryCode?: string | null; description?: string; linkedinUrl?: string; website?: string }
type BrandClay = {
  running: boolean
  emailLookups: number
  maxEmailLookups: number
  people: FoundPerson[]
  company: { id: string; status: "pending" | "found" | "failed" | "not_found"; note: string | null; fields: CompanyFields; createdAt: string } | null
}

/** The brand's Clay results waiting for Verify. Hidden when there's nothing to show. */
export function BrandClayCard({ brand, edit }: { brand: { id: string; description: string; linkedinUrl: string | null; homeCountry: string | null }; edit: boolean }) {
  const r = useApi<BrandClay>(`/enrichment/brands/${brand.id}`)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, run] = useBusy()
  const d = r.data
  const waiting = !!d && (d.running || d.company?.status === "pending" || d.people.some((p) => p.emailState === "pending"))

  // While Clay is working, look again every 10 seconds.
  useEffect(() => {
    if (!waiting) return
    const t = window.setInterval(() => void r.reload(), 10_000)
    return () => window.clearInterval(t)
  }, [waiting, r.reload])

  if (!d || (!d.running && !d.people.length && !d.company)) return null
  const addable = d.people.filter((p) => !p.inCrm)
  const pickedIds = [...picked].filter((id) => addable.some((p) => p.id === id))
  const emailIds = pickedIds.filter((id) => d.people.some((p) => p.id === id && !p.email && p.emailState !== "pending"))
  const left = Math.max(d.maxEmailLookups - d.emailLookups, 0)

  return (
    <Card
      title={waiting ? "Found with Clay · Clay is still working…" : "Found with Clay · waiting for you to verify"}
      action={
        edit &&
        addable.length > 0 && (
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !emailIds.length || emailIds.length > left}
              title={emailIds.length > left ? `Only ${left} email lookup${left === 1 ? "" : "s"} left for this brand` : "Look up the work email of the ticked people"}
              onClick={() => run(() => attempt(() => api.post<{ message: string }>("/enrichment/emails", { ids: emailIds }), (x) => x.message))}
            >
              <Mail /> Find email{emailIds.length ? ` (${emailIds.length})` : ""}
            </Button>
            <Button
              size="sm"
              disabled={busy || !pickedIds.length}
              onClick={() =>
                run(async () => {
                  await attempt(() => api.post<{ message: string }>("/enrichment/results/verify", { ids: pickedIds }), (x) => x.message)
                  setPicked(new Set())
                })
              }
            >
              <Check /> Verify and add{pickedIds.length ? ` (${pickedIds.length})` : ""}
            </Button>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {d.running && !d.people.length && <p className="text-muted-foreground">Clay is looking up the people at this company. This takes a minute or two.</p>}
        {d.company && <CompanyPanel brand={brand} company={d.company} edit={edit} />}
        {d.people.length > 0 && (
          <ul className="-my-2 divide-y">
            {d.people.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                {edit && <Checkbox checked={picked.has(p.id)} disabled={!!p.inCrm} aria-label={`Pick ${p.fullName}`} onCheckedChange={(v) => setPicked((s) => (v === true ? new Set(s).add(p.id) : new Set([...s].filter((x) => x !== p.id))))} />}
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-1.5 font-medium">
                    {p.fullName}
                    {p.linkedinUrl && (
                      <a href={p.linkedinUrl} target="_blank" rel="noreferrer noopener" aria-label="LinkedIn profile" className="text-muted-foreground hover:text-foreground">
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{[p.title, p.location].filter(Boolean).join(" · ") || "—"}</span>
                  {p.inCrm && <span className="text-xs text-[#b54708]">Already in the CRM: {p.inCrm}</span>}
                </div>
                <div className="flex min-w-0 max-w-[45%] items-center gap-1.5 text-xs">
                  {p.email ? (
                    <span className="truncate">{p.email}</span>
                  ) : p.emailState === "pending" ? (
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Loader2 className="size-3 animate-spin" /> Finding email…
                    </span>
                  ) : p.emailState === "not_found" ? (
                    <Chip tone={MUTED}>No email found</Chip>
                  ) : p.emailState === "failed" ? (
                    <span className="truncate text-[#b42318]" title={p.emailNote ?? ""}>
                      Email lookup failed
                    </span>
                  ) : (
                    <Chip tone={MUTED}>No email</Chip>
                  )}
                </div>
                {edit && (
                  <Button size="icon" variant="ghost" aria-label={`Dismiss ${p.fullName}`} title="Dismiss" onClick={() => void attempt(() => api.post(`/enrichment/results/${p.id}/dismiss`, { dismissed: true }))}>
                    <X />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {d.people.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Tick people by designation. Find email looks up only the ticked people ({d.emailLookups} of {d.maxEmailLookups} email lookups used for this brand, about {COST.email} credits each). Verify and add adds them to this brand as contacts, with the usual checks (required fields, one email on one brand).
          </p>
        )}
      </div>
    </Card>
  )
}

const FILLABLE = [
  { key: "description", label: "About", empty: (b: { description: string }) => !b.description.trim() },
  { key: "linkedinUrl", label: "LinkedIn", empty: (b: { linkedinUrl: string | null }) => !b.linkedinUrl },
  { key: "country", label: "Home country", empty: (b: { homeCountry: string | null }) => !b.homeCountry },
] as const

function CompanyPanel({ brand, company, edit }: { brand: { id: string; description: string; linkedinUrl: string | null; homeCountry: string | null }; company: NonNullable<BrandClay["company"]>; edit: boolean }) {
  const f = company.fields ?? {}
  const value = (key: (typeof FILLABLE)[number]["key"]) => (key === "country" ? (f.countryCode ? countryName(f.countryCode) : "") : (f[key] ?? ""))
  const fillable = FILLABLE.filter((x) => value(x.key) && x.empty(brand))
  const [pick, setPick] = useState<Set<string>>(() => new Set(fillable.map((x) => x.key)))
  const [busy, run] = useBusy()

  if (company.status === "pending")
    return (
      <p className="flex items-center gap-1.5 text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Looking up the company details…
      </p>
    )
  if (company.status !== "found")
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs text-muted-foreground">
        <span>Company details: {company.note ?? "nothing found."}</span>
        {edit && (
          <Button size="sm" variant="ghost" onClick={() => void attempt(() => api.post(`/enrichment/companies/${company.id}/dismiss`))}>
            Dismiss
          </Button>
        )}
      </div>
    )

  const facts = [
    ["Industry", f.industry],
    ["Employees", f.employees],
    ["Revenue", f.revenue],
    ["Country", f.country],
    ["Website", f.website],
  ].filter(([, v]) => v) as [string, string][]

  return (
    <div className="flex flex-col gap-2 rounded-md border px-3 py-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Building2 className="size-3.5" /> Company details from Clay
      </p>
      {facts.length > 0 && (
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="truncate">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {f.description && <p className="line-clamp-4 text-sm whitespace-pre-wrap">{f.description}</p>}
      {f.linkedinUrl && (
        <a href={f.linkedinUrl} target="_blank" rel="noreferrer noopener" className="flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          {f.linkedinUrl} <ExternalLink className="size-3" />
        </a>
      )}
      {edit && (
        <div className="mt-1 flex flex-wrap items-center gap-3 border-t pt-2">
          {fillable.length ? (
            <>
              <span className="text-xs text-muted-foreground">Fill the brand's empty fields:</span>
              {fillable.map((x) => (
                <label key={x.key} className="flex items-center gap-1.5 text-xs">
                  <Checkbox checked={pick.has(x.key)} onCheckedChange={(v) => setPick((s) => (v === true ? new Set(s).add(x.key) : new Set([...s].filter((k) => k !== x.key))))} />
                  {x.label}
                </label>
              ))}
            </>
          ) : (
            <Chip tone={AMBER}>The brand already has these fields; verifying changes nothing.</Chip>
          )}
          <div className="ml-auto flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => void attempt(() => api.post(`/enrichment/companies/${company.id}/dismiss`))}>
              Dismiss
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => attempt(() => api.post<{ message: string }>(`/enrichment/companies/${company.id}/apply`, { fields: [...pick] }), (x) => x.message))}>
              <Check /> Verify
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

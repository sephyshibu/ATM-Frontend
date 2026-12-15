import { Archive, ArchiveRestore, ArrowLeft, Banknote, Building2, CalendarPlus, ChevronRight, ExternalLink, Globe, Info, MapPin, Network, Pencil, Plus, Star, TextCursorInput, UserPlus, UserRound } from "lucide-react"
import { useState } from "react"
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom"

import { EmptyState } from "@/components/common/empty-state"
import { LinkedinIcon } from "@/components/brand/linkedin-icon"
import { ClayIcon } from "@/components/brand/clay-icon"
import { PersonAvatar } from "@/components/common/person-avatar"
import { cn } from "@/lib/utils"
import { CountryFlag } from "@/components/common/country-flag"
import { BrandAvatar } from "@/components/common/brand-avatar"
import { Chip } from "@/components/common/chip"
import { MoreMenu } from "@/components/common/more-menu"
import { SearchPick } from "@/components/common/search-pick"
import { AMBER, MUTED, RED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api, useApi } from "@/lib/api"
import { dateLabel, numberLabel } from "@/lib/format"
import { countryName, optionLabel, personName, siteUrl, usdRange, useRecordOptions } from "@/lib/records"
import { useSession } from "@/lib/session"
import type { AuditEntry, BrandDetail, PersonRow } from "@/lib/types"

import { attempt, LoadError, Loading } from "../settings/shared"
import { LeadCard } from "../leads/lead-card"
import { BrandDialog } from "./brand-dialog"
import { PersonActions } from "./person-actions"
import { PersonDialog } from "./person-dialog"
import { PersonDetailsDialog } from "./person-details-dialog"
import { ProductsCard } from "./products-card"
import { ArchivePanel, Card, CardSearch, EmailStatus, HistoryList, matches, Row, ShowMore, useListPaging } from "./shared"
import { CustomFieldRows, fieldsFor } from "./custom-fields"
import { BrandEmails } from "./brand-emails"
import { BrandClayCard, EnrichDialog } from "./clay-enrich"
import { KB_LABELS, KnowledgeCard } from "./knowledge-card"
import { TagChips } from "./tags"
import { ConversationTab } from "../work/conversation"

// One brand: its details and tags, its products, the people at its organisation who work on it (one can be the
// main contact), its knowledge base (dossiers and facts), and its history.

export function BrandPage() {
  const { id = "" } = useParams()
  const { can } = useSession()
  const options = useRecordOptions()
  const brand = useApi<BrandDetail>(`/records/brands/${id}`)
  // ?tab=conversation (from a notification or a task link) opens that tab.
  const [params] = useSearchParams()
  const [tab, setTab] = useState(params.get("tab") || "details")
  const history = useApi<AuditEntry[]>(tab === "history" ? `/records/brands/${id}/history` : null)
  const [editing, setEditing] = useState(false)
  const [addingPerson, setAddingPerson] = useState(false)
  const [enriching, setEnriching] = useState(false)
  const [viewing, setViewing] = useState<PersonRow | null>(null)
  const peoplePaging = useListPaging()
  // The organisation's people with their organisation and all their brands, for the details window.
  const orgPeople = useApi<PersonRow[]>(brand.data ? `/records/people?organisationId=${brand.data.organisationId}&archived=true` : null)

  if (!can("records.view")) return <Navigate to="/no-access" replace />
  if (brand.error) return <LoadError message={brand.error} retry={brand.reload} />
  if (!brand.data) return <Loading />

  const b = brand.data
  const o = options.data
  const label = (list: Parameters<typeof optionLabel>[1], code: string | null) => optionLabel(o, list, code)
  const refresh = () => {
    void brand.reload()
    if (tab === "history") void history.reload()
    void orgPeople.reload()
  }
  // Prefer the full row (all their brands); until it loads, show what this page knows.
  const fullPerson = (p: BrandDetail["people"][number]): PersonRow =>
    orgPeople.data?.find((x) => x.id === p.id) ?? { ...p, organisation: { id: b.organisation.id, name: b.organisation.name }, brands: [{ id: b.id, name: b.name, archivedAt: null, isPrimary: p.isPrimary }] }
  const editable = can("records.edit") && !b.archived
  const peopleShown = peoplePaging.apply(b.people, (p, q) => matches(q, personName(p), p.jobTitle, p.email, p.buyingRoleCode && optionLabel(o, "buying_role", p.buyingRoleCode), p.country && countryName(p.country)))

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Button variant="outline" size="icon" asChild className="size-9 shrink-0">
              <Link to="/records?tab=brands" aria-label="Back to brands" title="Back to brands">
                <ArrowLeft />
              </Link>
            </Button>
            <BrandAvatar id={b.id} size="lg" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-[-0.01em]">
                {b.name}
                {b.organisation.excluded && <Chip tone={RED}>Organisation excluded</Chip>}
                {b.archived && <Chip tone={MUTED}>Archived</Chip>}
              </h1>
              {/* One line of plain facts, separated by dots: organisation, website, category, sub-category, lane, tier, knowledge base. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
                {[
                  <Link key="org" to={`/records/organisations/${b.organisation.id}`} className="hover:text-foreground hover:underline">
                    {b.organisation.name}
                  </Link>,
                  b.domain && (
                    <a key="site" href={siteUrl(b.domain)} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-foreground hover:underline">
                      {b.domain}
                      <ExternalLink aria-hidden className="size-3" />
                    </a>
                  ),
                  b.categoryCode && <span key="cat">{label("category", b.categoryCode)}</span>,
                  b.subCategoryCode && <span key="sub">{label("sub_category", b.subCategoryCode)}</span>,
                  b.routingCode && <span key="lane">Lane: {label("routing", b.routingCode)}</span>,
                  b.tierCode && <span key="tier">{label("tier", b.tierCode)}</span>,
                  <button key="kb" type="button" onClick={() => setTab("knowledge")} className="hover:text-foreground hover:underline" title="Open the knowledge base">
                    {KB_LABELS[b.kbStatus]}
                  </button>,
                ]
                  .filter(Boolean)
                  .flatMap((item, i) => (i === 0 ? [item] : [<span key={`dot${i}`} aria-hidden className="text-muted-foreground/50">·</span>, item]))}
              </div>
              <TagChips tags={b.tags} className="mt-1" />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {editable && (
              <Button variant="outline" size="sm" onClick={() => setEnriching(true)}>
                <ClayIcon /> Enrich with Clay
              </Button>
            )}
            {editable && (
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil /> Edit
              </Button>
            )}
            {can("records.archive") && (
              <MoreMenu
                label="More options for this brand"
                actions={[
                  b.archived
                    ? {
                        label: "Restore brand",
                        icon: ArchiveRestore,
                        onSelect: async () => {
                          if (await attempt(() => api.post(`/records/brands/${b.id}/restore`), `${b.name} restored.`)) refresh()
                        },
                      }
                    : {
                        label: "Archive brand",
                        icon: Archive,
                        destructive: true,
                        panel: (close) => (
                          <ArchivePanel
                            what={b.name}
                            reasons={o?.lists.archive_reason ?? []}
                            close={close}
                            onConfirm={async (reasonCode, reason) => {
                              if (await attempt(() => api.post(`/records/brands/${b.id}/archive`, { reasonCode, reason }), `${b.name} archived.`)) refresh()
                            }}
                          />
                        ),
                      },
                ]}
              />
            )}
          </div>
        </div>
        {b.organisation.excluded && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
            <span className="font-medium">{b.organisation.name} is excluded.</span> Don't approach this brand or its people.
            {b.organisation.exclusionReason && <span className="text-muted-foreground"> Why: {b.organisation.exclusionReason}</span>}
          </p>
        )}
        {b.archived && (
          <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            This brand is archived
            {b.archivedAt ? ` since ${dateLabel(b.archivedAt)}` : ""}. Nothing was deleted; restore it to work on it again.
          </p>
        )}
      </div>

      {can("records.view") && <LeadCard brand={b} options={o} />}

      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList variant="line">
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="knowledge">Knowledge base</TabsTrigger>
          <TabsTrigger value="emails">Emails</TabsTrigger>
          <TabsTrigger value="conversation">Conversation</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="flex flex-col gap-4">
            <Card
              title="Brand details"
              action={
                editable && (
                  <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                    <Pencil /> Edit
                  </Button>
                )
              }
            >
              <dl className="text-sm">
                <Row label="Organisation" icon={Building2}>
                  <Link to={`/records/organisations/${b.organisation.id}`} className="hover:underline">
                    {b.organisation.name}
                  </Link>
                </Row>
                <Row label="Parent group" icon={Network}>
                  {b.organisation.parent && (
                    <Link to={`/records/organisations/${b.organisation.parent.id}`} className="hover:underline">
                      {b.organisation.parent.name}
                    </Link>
                  )}
                </Row>
                <Row label="Home country" icon={MapPin}>
                  {b.homeCountry && (
                    <span className="flex items-center gap-1.5">
                      <CountryFlag code={b.homeCountry} />
                      {countryName(b.homeCountry)}
                    </span>
                  )}
                </Row>
                <Row label="Home revenue" icon={Banknote}>
                  {b.homeRevenueUsd != null ? `${b.homeRevenueMaxUsd != null ? usdRange(b.homeRevenueUsd, b.homeRevenueMaxUsd) : `USD ${numberLabel(b.homeRevenueUsd)}`}${b.revenueYear ? ` (${b.revenueYear})` : ""}` : null}
                </Row>
                <Row label="Asian markets live" icon={Globe}>
                  {b.asianMarketsLive.length > 0 && (
                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                      {b.asianMarketsLive.map((c) => (
                        <span key={c} className="flex items-center gap-1.5">
                          <CountryFlag code={c} />
                          {countryName(c)}
                        </span>
                      ))}
                    </span>
                  )}
                </Row>
                <Row label="Owner at ATM" icon={UserRound}>{b.owner?.name}</Row>
                <Row label="LinkedIn" icon={LinkedinIcon}>
                  {b.linkedinUrl && (
                    <a href={b.linkedinUrl} target="_blank" rel="noreferrer" className="break-all hover:underline">
                      {b.linkedinUrl}
                    </a>
                  )}
                </Row>
                <Row label="About" icon={Info}>{b.description && <span className="whitespace-pre-wrap">{b.description}</span>}</Row>
                <CustomFieldRows fields={fieldsFor(o, "brand", b.custom)} values={b.custom} icon={TextCursorInput} />
                <Row label="Added" icon={CalendarPlus}>{`${dateLabel(b.createdAt)} · ${b.source === "manual" ? "by hand" : b.source}`}</Row>
              </dl>
            </Card>
            <ProductsCard brand={b} options={o} onChanged={refresh} />
          </div>

          <BrandClayCard brand={b} edit={editable} />

          <Card
            title="People"
            count={b.people.length}
            action={
              editable && (
                <div className="flex gap-1.5">
                  <LinkExisting brand={b} onLinked={refresh} />
                  <Button size="sm" variant="outline" onClick={() => setAddingPerson(true)}>
                    <Plus /> New person
                  </Button>
                </div>
              )
            }
          >
            {b.people.length ? (
              <>
              <CardSearch value={peoplePaging.query} onChange={peoplePaging.setQuery} placeholder="Search people by name, title, email or role" />
              {peopleShown.visible.length ? (
              <ul className="-my-2 divide-y">
                {peopleShown.visible.map((p) => (
                  <li key={p.id} className="group/person relative -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/60">
                    {/* The whole row opens the person's details; the email link and the menu sit on top of it. */}
                    <button type="button" onClick={() => setViewing(fullPerson(p))} aria-label={`Open ${personName(p)}`} className="absolute inset-0 rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" />
                    <PersonAvatar name={personName(p)} className="size-9" />
                    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,0.9fr)] items-center gap-x-6">
                      <span className="flex min-w-0 flex-col">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-semibold">{personName(p)}</span>
                          {p.isPrimary && (
                            <Chip tone={AMBER}>
                              <Star className="size-3" /> Main contact
                            </Chip>
                          )}
                        </span>
                        {p.jobTitle && <span className="truncate text-xs text-muted-foreground">{p.jobTitle}</span>}
                      </span>
                      <dl className="contents text-sm">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <dt className="text-xs text-muted-foreground">Email</dt>
                          <dd className="flex min-w-0 items-center gap-1.5">
                            {p.email ? (
                              <>
                                <a href={`mailto:${p.email}`} className="relative z-10 truncate hover:underline">
                                  {p.email}
                                </a>
                                <EmailStatus status={p.emailStatus} check={p.emailCheck} checkedAt={p.emailCheckedAt} />
                              </>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </dd>
                        </div>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <dt className="text-xs text-muted-foreground">Buying role</dt>
                          <dd className="truncate">{p.buyingRoleCode ? label("buying_role", p.buyingRoleCode) : <span className="text-muted-foreground">—</span>}</dd>
                        </div>
                      </dl>
                    </div>
                    <span className="relative z-10">
                      <PersonActions person={p} options={o} onChanged={refresh} brand={b.archived ? undefined : { id: b.id, name: b.name, isPrimary: p.isPrimary }} />
                    </span>
                    <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover/person:translate-x-0.5 group-hover/person:text-foreground motion-reduce:transition-none")} />
                  </li>
                ))}
              </ul>
              ) : (
                <EmptyState size="sm" art="search" bordered={false}>
                  No one matches “{peoplePaging.query.trim()}”.
                </EmptyState>
              )}
              <ShowMore left={peopleShown.left} onMore={peoplePaging.more} />
              </>
            ) : (
              <EmptyState size="sm" bordered={false}>
                No one linked yet. Link someone from {b.organisation.name}, or add a new person.
              </EmptyState>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="knowledge">{tab === "knowledge" && <KnowledgeCard brandId={b.id} options={o} />}</TabsContent>
        <TabsContent value="emails">{tab === "emails" && <BrandEmails brandId={b.id} />}</TabsContent>
        <TabsContent value="conversation">{tab === "conversation" && <ConversationTab brandId={b.id} brandName={b.name} />}</TabsContent>
        <TabsContent value="history">
          <Card title="History">{history.error ? <LoadError message={history.error} retry={history.reload} /> : history.data ? <HistoryList entries={history.data} /> : <Loading />}</Card>
          <p className="mt-2 text-xs text-muted-foreground">Changes to this brand, its products, its organisation and its people. Nothing here can be edited or removed.</p>
        </TabsContent>
      </Tabs>

      <PersonDetailsDialog person={viewing} options={o} onClose={() => setViewing(null)} onChanged={refresh} />
      {enriching && <EnrichDialog brands={[{ id: b.id, name: b.name, domain: b.domain }]} onClose={() => setEnriching(false)} />}
      <BrandDialog
        open={editing}
        brand={b}
        options={o}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          refresh()
        }}
      />
      <PersonDialog
        open={addingPerson}
        organisationId={b.organisationId}
        brandId={b.id}
        options={o}
        onClose={() => setAddingPerson(false)}
        onSaved={() => {
          setAddingPerson(false)
          refresh()
        }}
      />
    </div>
  )
}

/** Link someone who already works at the brand's organisation. */
function LinkExisting({ brand, onLinked }: { brand: BrandDetail; onLinked: () => void }) {
  const [open, setOpen] = useState(false)
  const people = useApi<PersonRow[]>(open ? `/records/people?organisationId=${brand.organisationId}` : null)
  const linked = new Set(brand.people.map((p) => p.id))
  const choices = (people.data ?? [])
    .filter((p) => !linked.has(p.id))
    .map((p) => ({
      value: p.id,
      label: personName(p),
      hint: p.jobTitle || p.email || undefined,
    }))
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <UserPlus /> Link person
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-2 p-3">
        <p className="text-xs text-muted-foreground">
          People at {brand.organisation.name} not yet on {brand.name}.
        </p>
        {people.loading ? (
          <p className="text-xs">Loading…</p>
        ) : choices.length ? (
          <SearchPick
            options={choices}
            value=""
            placeholder="Pick a person"
            aria-label="Person to link"
            onChange={async (personId) => {
              if (
                await attempt(
                  () =>
                    api.post(`/records/brands/${brand.id}/people`, {
                      personId,
                    }),
                  "Linked.",
                )
              ) {
                setOpen(false)
                onLinked()
              }
            }}
          />
        ) : (
          <p className="text-xs">Everyone at the organisation is already linked. Add a new person instead.</p>
        )}
      </PopoverContent>
    </Popover>
  )
}

import { Archive, ArchiveRestore, ArrowLeft, CalendarPlus, ExternalLink, Globe, Landmark, MailX, MailCheck, MapPin, Network, Pencil, Plus, StickyNote, Tags, TextCursorInput, ChevronRight } from "lucide-react"
import { useState } from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router-dom"

import { LinkedinIcon } from "@/components/brand/linkedin-icon"
import { PersonAvatar } from "@/components/common/person-avatar"
import { BrandAvatar, OrgAvatar } from "@/components/common/brand-avatar"
import { CountryFlag } from "@/components/common/country-flag"
import { EmptyState } from "@/components/common/empty-state"
import { Chip } from "@/components/common/chip"
import { MoreMenu } from "@/components/common/more-menu"
import { NotePanel } from "@/components/common/panels"
import { MUTED, RED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api, useApi } from "@/lib/api"
import { dateLabel } from "@/lib/format"
import { countryName, optionLabel, personName, siteUrl, useRecordOptions } from "@/lib/records"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import type { AuditEntry, OrganisationDetail, PersonRow } from "@/lib/types"

import { attempt, LoadError, Loading } from "../settings/shared"
import { BrandDialog } from "./brand-dialog"
import { OrganisationDialog } from "./organisation-dialog"
import { PersonActions } from "./person-actions"
import { PersonDetailsDialog } from "./person-details-dialog"
import { PersonDialog } from "./person-dialog"
import { ArchivePanel, Card, CardSearch, EmailStatus, HistoryList, matches, Row, ShowMore, useListPaging } from "./shared"
import { CustomFieldRows, fieldsFor } from "./custom-fields"
import { TagChips } from "./tags"

// One organisation (the legal entity ATM signs with): its details and tags, its brands, everyone who works there,
// and its history.

export function OrganisationPage() {
  const { id = "" } = useParams()
  const { can } = useSession()
  const navigate = useNavigate()
  const options = useRecordOptions()
  const org = useApi<OrganisationDetail>(`/records/organisations/${id}`)
  const people = useApi<PersonRow[]>(`/records/people?organisationId=${id}&archived=true`)
  const [tab, setTab] = useState("details")
  const history = useApi<AuditEntry[]>(tab === "history" ? `/records/organisations/${id}/history` : null)
  const [editing, setEditing] = useState(false)
  const [viewing, setViewing] = useState<PersonRow | null>(null)
  const [addingBrand, setAddingBrand] = useState(false)
  const [addingPerson, setAddingPerson] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const peoplePaging = useListPaging()

  if (!can("records.view")) return <Navigate to="/no-access" replace />
  if (org.error) return <LoadError message={org.error} retry={org.reload} />
  if (!org.data) return <Loading />

  const c = org.data
  const o = options.data
  const refresh = () => {
    void org.reload()
    void people.reload()
    if (tab === "history") void history.reload()
  }
  const editable = can("records.edit") && !c.archived
  const brands = c.brands.filter((b) => showArchived || !b.archivedAt)
  const staff = (people.data ?? []).filter((p) => showArchived || !p.archived)
  const staffShown = peoplePaging.apply(staff, (p, q) => matches(q, personName(p), p.jobTitle, p.email, p.buyingRoleCode && optionLabel(o, "buying_role", p.buyingRoleCode), p.country && countryName(p.country)))
  const activeBrands = c.brands.filter((b) => !b.archivedAt).length
  const activePeople = (people.data ?? []).filter((p) => !p.archived).length
  const activeMembers = c.members.filter((m) => !m.archivedAt).length
  const archivedCount = c.brands.length - activeBrands + (people.data?.length ?? 0) - activePeople + c.members.length - activeMembers

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Button variant="outline" size="icon" asChild className="size-9 shrink-0">
              <Link to="/records?tab=organisations" aria-label="Back to organisations" title="Back to organisations">
                <ArrowLeft />
              </Link>
            </Button>
            <OrgAvatar id={c.id} size="lg" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-[-0.01em]">
                {c.name}
                {c.excluded && <Chip tone={RED}>Excluded</Chip>}
                {c.archived && <Chip tone={MUTED}>Archived</Chip>}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                {[
                  c.legalEntity && c.legalEntity !== c.name && <span key="legal">{c.legalEntity}</span>,
                  c.parent && (
                    <span key="parent">
                      Part of{" "}
                      <Link to={`/records/organisations/${c.parent.id}`} className="hover:text-foreground hover:underline">
                        {c.parent.name}
                      </Link>
                    </span>
                  ),
                  c.hqCountry && (
                    <span key="hq" className="flex items-center gap-1.5">
                      <CountryFlag code={c.hqCountry} />
                      {countryName(c.hqCountry)}
                    </span>
                  ),
                  c.domain && (
                    <a key="site" href={siteUrl(c.domain)} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-foreground hover:underline">
                      {c.domain}
                      <ExternalLink aria-hidden className="size-3" />
                    </a>
                  ),
                ]
                  .filter(Boolean)
                  .flatMap((el, i) => (i ? [<span key={`dot${i}`} aria-hidden className="text-muted-foreground/50">·</span>, el] : [el]))}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {editable && (
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil /> Edit
              </Button>
            )}
            {(can("records.archive") || can("outreach.approve_batch")) && (
              <MoreMenu
                label="More options for this organisation"
                actions={[
                  can("outreach.approve_batch") &&
                    (c.outreachStoppedAt
                      ? {
                          label: "Allow outreach again",
                          icon: MailCheck,
                          onSelect: async () => {
                            if (await attempt(() => api.post(`/outreach/organisations/${c.id}/stop`, { stop: false }), "Outreach allowed again. Leads paused in lemlist stay paused until you resume them there.")) refresh()
                          },
                        }
                      : {
                          label: "Stop outreach",
                          icon: MailX,
                          destructive: true,
                          panel: (close) => (
                            <NotePanel
                              title={`Stop outreach to ${c.name}?`}
                              placeholder="Why? (e.g. they asked us to stop)"
                              confirm="Stop outreach"
                              destructive
                              required
                              close={close}
                              onConfirm={async (reason) => {
                                if (await attempt(() => api.post(`/outreach/organisations/${c.id}/stop`, { stop: true, reason }), `Outreach to ${c.name} stopped. Its leads are being paused in lemlist.`)) refresh()
                              }}
                            />
                          ),
                        }),
                  !can("records.archive")
                    ? false
                    : c.archived
                    ? {
                        label: "Restore organisation",
                        icon: ArchiveRestore,
                        onSelect: async () => {
                          if (await attempt(() => api.post(`/records/organisations/${c.id}/restore`), `${c.name} restored.`)) refresh()
                        },
                      }
                    : {
                        label: "Archive organisation",
                        icon: Archive,
                        destructive: true,
                        disabled: activeBrands + activePeople + activeMembers > 0,
                        title: activeBrands + activePeople + activeMembers > 0 ? "Archive or move its brands, people and group organisations first." : undefined,
                        panel: (close) => (
                          <ArchivePanel
                            what={c.name}
                            reasons={o?.lists.archive_reason ?? []}
                            close={close}
                            onConfirm={async (reasonCode, reason) => {
                              if (await attempt(() => api.post(`/records/organisations/${c.id}/archive`, { reasonCode, reason }), `${c.name} archived.`)) refresh()
                            }}
                          />
                        ),
                      },
                ]}
              />
            )}
          </div>
        </div>
      </div>

      {c.excluded && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
          <span className="font-medium">Excluded{c.excludedAt ? ` since ${dateLabel(c.excludedAt)}` : ""}.</span> Don't approach this organisation or its brands and people.
          {c.exclusionReason && <span className="text-muted-foreground"> Why: {c.exclusionReason}</span>}
        </p>
      )}
      {c.outreachStoppedAt && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
          <span className="font-medium">Outreach stopped since {dateLabel(c.outreachStoppedAt)}.</span> Its leads are paused in lemlist and nothing new is sent.
          {c.outreachStoppedReason && <span className="text-muted-foreground"> Why: {c.outreachStoppedReason}</span>}
        </p>
      )}
      {!c.excluded && c.parent?.excluded && (
        <p className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-sm text-[#93370d]">
          Its parent group, {c.parent.name}, is excluded. Check before approaching this organisation.
        </p>
      )}

      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <div className="flex items-center justify-between gap-3">
          <TabsList variant="line">
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          {tab === "details" && archivedCount > 0 && (
            <button type="button" onClick={() => setShowArchived((v) => !v)} className="text-xs text-primary hover:underline">
              {showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
            </button>
          )}
        </div>
        <TabsContent value="details" className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="flex flex-col gap-4">
            <Card
              title="Organisation details"
              action={
                editable && (
                  <Button variant="ghost" size="sm" className="-my-1 h-7" onClick={() => setEditing(true)}>
                    <Pencil /> Edit
                  </Button>
                )
              }
            >
              <dl className="text-sm">
                <Row label="Legal entity" icon={Landmark}>{c.legalEntity}</Row>
                <Row label="Website" icon={Globe}>
                  {c.domain && (
                    <a href={siteUrl(c.domain)} target="_blank" rel="noreferrer" className="hover:underline">
                      {c.domain}
                    </a>
                  )}
                </Row>
                <Row label="Parent group" icon={Network}>
                  {c.parent && (
                    <Link to={`/records/organisations/${c.parent.id}`} className="hover:underline">
                      {c.parent.name}
                    </Link>
                  )}
                </Row>
                <Row label="Head office" icon={MapPin}>
                  {c.hqCountry && (
                    <span className="flex items-center gap-1.5">
                      <CountryFlag code={c.hqCountry} />
                      {countryName(c.hqCountry)}
                    </span>
                  )}
                </Row>
                <Row label="LinkedIn" icon={LinkedinIcon}>
                  {c.linkedinUrl && (
                    <a href={c.linkedinUrl} target="_blank" rel="noreferrer" className="break-all hover:underline">
                      {c.linkedinUrl}
                    </a>
                  )}
                </Row>
                <Row label="Tags" icon={Tags}>
                  {c.tags?.length ? <TagChips tags={c.tags} /> : null}
                </Row>
                <Row label="Notes" icon={StickyNote}>{c.notes && <span className="whitespace-pre-wrap">{c.notes}</span>}</Row>
                <CustomFieldRows fields={fieldsFor(o, "organisation", c.custom)} values={c.custom} icon={TextCursorInput} />
                <Row label="Added" icon={CalendarPlus}>{dateLabel(c.createdAt)}</Row>
              </dl>
            </Card>
            {c.members.length > 0 && (
              <Card title="Organisations in this group" count={c.members.filter((m) => !m.archivedAt).length}>
                <ul className="-my-2 divide-y">
                  {c.members
                    .filter((m) => showArchived || !m.archivedAt)
                    .map((m) => (
                      <li key={m.id}>
                        <Link to={`/records/organisations/${m.id}`} className="flex items-center gap-2 py-2.5 hover:underline">
                          <OrgAvatar id={m.id} className="mr-1 size-7 [&_svg]:size-3.5" />
                          <span className="font-medium">{m.name}</span>
                          {m.domain && <span className="text-xs text-muted-foreground">{m.domain}</span>}
                          {m.excluded && <Chip tone={RED}>Excluded</Chip>}
                          {m.archivedAt && <Chip tone={MUTED}>Archived</Chip>}
                        </Link>
                      </li>
                    ))}
                </ul>
              </Card>
            )}
            <Card
              title="Brands" count={activeBrands}
              action={
                editable && (
                  <Button size="sm" variant="outline" onClick={() => setAddingBrand(true)}>
                    <Plus /> Add brand
                  </Button>
                )
              }
            >
              {brands.length ? (
                <ul className="-mx-2 -my-1 flex flex-col gap-1">
                  {brands.map((b) => (
                    // The whole card opens the brand (a link laid over it); the website is its own link on top.
                    <li key={b.id} className="group/brand relative flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/60">
                      <Link to={`/records/brands/${b.id}`} aria-label={`Open ${b.name}`} className="absolute inset-0 rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" />
                      <BrandAvatar id={b.id} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex items-center gap-2 font-medium">
                          {b.name} {b.archivedAt && <Chip tone={MUTED}>Archived</Chip>}
                        </span>
                        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                          {b.domain && (
                            <a href={siteUrl(b.domain)} target="_blank" rel="noreferrer" title={`Open ${b.domain} in a new tab`} className="relative z-10 inline-flex items-center gap-1 hover:text-foreground hover:underline">
                              {b.domain}
                              <ExternalLink aria-hidden className="size-3" />
                            </a>
                          )}
                          {[optionLabel(o, "category", b.categoryCode), optionLabel(o, "routing", b.routingCode)]
                            .filter(Boolean)
                            .map((t, i) => (
                              <span key={i} className="flex items-center gap-1.5">
                                {(b.domain || i > 0) && <span aria-hidden>·</span>}
                                {t}
                              </span>
                            ))}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover/brand:translate-x-0.5 group-hover/brand:text-foreground motion-reduce:transition-none" />
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState size="sm" bordered={false}>No brands yet.</EmptyState>
              )}
            </Card>
          </div>

          <Card
            title="People" count={activePeople}
            action={
              editable && (
                <Button size="sm" variant="outline" onClick={() => setAddingPerson(true)}>
                  <Plus /> Add person
                </Button>
              )
            }
          >
            {people.error ? (
              <LoadError message={people.error} retry={people.reload} />
            ) : staff.length ? (
              <>
              <CardSearch value={peoplePaging.query} onChange={peoplePaging.setQuery} placeholder="Search people by name, title, email or role" />
              {staffShown.visible.length ? (
              <ul className="-my-2 divide-y">
                {staffShown.visible.map((p) => (
                  <li key={p.id} className={cn("group/person relative -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/60", p.archived && "opacity-70")}>
                    {/* The whole row opens the person's details; the email link and the menu sit on top of it. */}
                    <button type="button" onClick={() => setViewing(p)} aria-label={`Open ${personName(p)}`} className="absolute inset-0 rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" />
                    <PersonAvatar name={personName(p)} className="size-9" />
                    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,0.9fr)] items-center gap-x-6">
                      <span className="flex min-w-0 flex-col">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-semibold">{personName(p)}</span>
                          {p.archived && <Chip tone={MUTED}>Archived</Chip>}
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
                          <dd className="truncate">{p.buyingRoleCode ? optionLabel(o, "buying_role", p.buyingRoleCode) : <span className="text-muted-foreground">—</span>}</dd>
                        </div>
                      </dl>
                    </div>
                    <span className="relative z-10">
                      <PersonActions person={p} options={o} onChanged={refresh} />
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover/person:translate-x-0.5 group-hover/person:text-foreground motion-reduce:transition-none" />
                  </li>
                ))}
              </ul>
              ) : (
                <EmptyState size="sm" art="search" bordered={false}>
                  No one matches “{peoplePaging.query.trim()}”.
                </EmptyState>
              )}
              <ShowMore left={staffShown.left} onMore={peoplePaging.more} />
              </>
            ) : (
              people.loading ? <p className="text-muted-foreground">Loading…</p> : <EmptyState size="sm" bordered={false}>No one added yet.</EmptyState>
            )}
          </Card>
        </TabsContent>
        <PersonDetailsDialog person={viewing} options={o} onClose={() => setViewing(null)} onChanged={refresh} />
        <TabsContent value="history">
          <Card title="History">{history.error ? <LoadError message={history.error} retry={history.reload} /> : history.data ? <HistoryList entries={history.data} /> : <Loading />}</Card>
          <p className="mt-2 text-xs text-muted-foreground">Changes to this organisation, its brands and its people. Nothing here can be edited or removed.</p>
        </TabsContent>
      </Tabs>

      <OrganisationDialog
        open={editing}
        org={c}
        options={o}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          refresh()
        }}
      />
      <BrandDialog open={addingBrand} organisationId={c.id} options={o} onClose={() => setAddingBrand(false)} onSaved={(b) => navigate(`/records/brands/${b.id}`)} />
      <PersonDialog
        open={addingPerson}
        organisationId={c.id}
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

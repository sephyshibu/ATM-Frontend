import { Archive, ArchiveRestore, ChevronRight, ExternalLink, FileSpreadsheet, MailCheck, MailX, Pencil, Plus } from "lucide-react"
import { ClayIcon } from "@/components/brand/clay-icon"
import { useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"

import { PersonAvatar } from "@/components/common/person-avatar"
import { BrandAvatar, OrgAvatar } from "@/components/common/brand-avatar"
import { Chip } from "@/components/common/chip"
import { MoreMenu } from "@/components/common/more-menu"
import { NotePanel } from "@/components/common/panels"
import { ListToolbar, NoMatches, useListControls } from "@/components/common/list-toolbar"
import { MUTED, RED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api, useApi } from "@/lib/api"
import { countryName, optionLabel, personName, usdRange } from "@/lib/records"
import { useSession } from "@/lib/session"
import type { BrandRow, Organisation, PersonRow, RecordOptions, TagRef } from "@/lib/types"

import { attempt, LoadError, Loading } from "../settings/shared"
import { BrandDialog } from "./brand-dialog"
import { EnrichDialog } from "./clay-enrich"
import { ImportWizard } from "./import-wizard"
import { OrganisationDialog } from "./organisation-dialog"
import { PersonActions } from "./person-actions"
import { PersonDetailsDialog } from "./person-details-dialog"
import { PersonDialog } from "./person-dialog"
import { ArchivePanel, EmailStatus, EmptyList, Table } from "./shared"
import { TagChips } from "./tags"

// The three Records lists. Each has search, filters, sorting, a "Show archived" switch and an Add button
// (for people who can edit records). Rows open the record's page.

const BRAND_COLS = "minmax(0,2fr) minmax(0,1.4fr) minmax(0,1.4fr) 100px 110px 100px 60px minmax(0,1fr) 72px 56px 28px 16px"

/** One filter option per tag found in the rows. */
const tagOptions = (tags: TagRef[]) => [...new Map(tags.map((t) => [t.code, t.label])).entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))

const uniq = (values: (string | null | undefined)[]) => [...new Set(values.filter((v): v is string => !!v))]

function ArchivedSwitch({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
      <Switch checked={on} onCheckedChange={set} aria-label="Show archived" />
      Show archived
    </label>
  )
}

const archivedChip = <Chip tone={MUTED}>Archived</Chip>
const excludedChip = <Chip tone={RED}>Excluded</Chip>

// ---------------------------------------------------------------- Brands

export function BrandsList({ options }: { options?: RecordOptions }) {
  const { can } = useSession()
  const navigate = useNavigate()
  const [archived, setArchived] = useState(false)
  const [importing, setImporting] = useState(false)
  const [adding, setAdding] = useState(false)
  const [enriching, setEnriching] = useState(false)
  const [editingBrand, setEditingBrand] = useState<BrandRow | null>(null)
  const rows = useApi<BrandRow[]>(`/records/brands${archived ? "?archived=true" : ""}`)
  const data = rows.data ?? []
  const label = (list: keyof RecordOptions["lists"], code: string | null) => optionLabel(options, list, code)
  const { shown, toolbar } = useListControls(data, {
    placeholder: "Search brands, websites, organisations",
    search: (b) => `${b.name} ${b.domain ?? ""} ${b.organisation.name} ${b.tags.map((t) => t.label).join(" ")}`,
    filters: [
      { id: "category", label: "Category", options: uniq(data.map((b) => b.categoryCode)).map((c) => ({ value: c, label: label("category", c) })), test: (b, v) => b.categoryCode === v },
      { id: "routing", label: "Lane", options: uniq(data.map((b) => b.routingCode)).map((c) => ({ value: c, label: label("routing", c) })), test: (b, v) => b.routingCode === v },
      { id: "tier", label: "Tier", options: uniq(data.map((b) => b.tierCode)).map((c) => ({ value: c, label: label("tier", c) })), test: (b, v) => b.tierCode === v },
      { id: "home", label: "Home country", options: uniq(data.map((b) => b.homeCountry)).map((c) => ({ value: c, label: countryName(c), flag: c })), test: (b, v) => b.homeCountry === v },
      { id: "owner", label: "Owner", options: [...new Map(data.filter((b) => b.owner).map((b) => [b.owner!.id, b.owner!.name])).entries()].map(([value, l]) => ({ value, label: l })), test: (b, v) => b.owner?.id === v },
      { id: "tag", label: "Tags", options: tagOptions(data.flatMap((x) => x.tags ?? [])), test: (x, v) => !!x.tags?.some((t) => t.code === v) },
    ],
    sorts: [
      { value: "name", label: "Name", key: (b) => b.name },
      { value: "revenue", label: "Home revenue", key: (b) => b.homeRevenueUsd ?? -1 },
      { value: "products", label: "Products", key: (b) => b.productCount },
      { value: "added", label: "Date added", key: (b) => b.createdAt },
    ],
    defaultSort: "name",
  })

  return (
    <div className="flex flex-col gap-3">
      <ListToolbar toolbar={toolbar}>
        <ArchivedSwitch on={archived} set={setArchived} />
        {can("kb.import") && (
          <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
            <FileSpreadsheet /> Import
          </Button>
        )}
        {can("records.edit") && !archived && shown.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setEnriching(true)}>
            <ClayIcon /> Enrich with Clay
          </Button>
        )}
        {can("records.edit") && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus /> Add brand
          </Button>
        )}
        {enriching && <EnrichDialog brands={shown.map((b) => ({ id: b.id, name: b.name, domain: b.domain }))} onClose={() => setEnriching(false)} />}
      </ListToolbar>
      {rows.error ? (
        <LoadError message={rows.error} retry={rows.reload} />
      ) : rows.loading && !rows.data ? (
        <Loading />
      ) : !data.length ? (
        <EmptyList>No brands yet. {can("records.edit") ? "Add the first one." : ""}</EmptyList>
      ) : !shown.length ? (
        <NoMatches />
      ) : (
        <Table columns={BRAND_COLS} head={["Brand", "Organisation", "Category", "Lane", "Home", "Revenue", "Tier", "Owner", "Products", "People", "", ""]}>
          {shown.map((b) => (
            <li key={b.id} className="relative">
              <Link to={`/records/brands/${b.id}`} className="group/row grid items-center gap-3 px-4 py-2.5 hover:bg-muted/40" style={{ gridTemplateColumns: BRAND_COLS }}>
                <span className="flex min-w-0 items-center gap-3">
                  <BrandAvatar id={b.id} />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2 truncate font-medium">
                      {b.name} {b.archived && archivedChip}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{b.domain}</span>
                    <TagChips tags={b.tags} className="mt-1" />
                  </span>
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate">{b.organisation.name}</span>
                  {b.organisation.excluded && excludedChip}
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate">
                    {label("category", b.categoryCode)}
                    {b.subCategoryCode && <span className="text-muted-foreground"> · {label("sub_category", b.subCategoryCode)}</span>}
                  </span>
                </span>
                <span className="truncate">{label("routing", b.routingCode)}</span>
                <span className="truncate">{countryName(b.homeCountry)}</span>
                <span className="tabular-nums">{usdRange(b.homeRevenueUsd, b.homeRevenueMaxUsd)}</span>
                <span className="truncate">{label("tier", b.tierCode)}</span>
                <span className="truncate">{b.owner?.name}</span>
                <span className="tabular-nums">{b.productCount}</span>
                <span className="tabular-nums">{b.peopleCount}</span>
                <span aria-hidden />
                <ChevronRight aria-hidden className="size-4 text-muted-foreground/60 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-foreground motion-reduce:transition-none" />
              </Link>
              {/* Outside the link, so opening the menu never opens the brand. Sits over the empty column. */}
              <span className="absolute top-1/2 right-[44px] -translate-y-1/2">
                <BrandActions brand={b} options={options} onEdit={() => setEditingBrand(b)} onChanged={() => void rows.reload()} />
              </span>
            </li>
          ))}
        </Table>
      )}
      <ImportWizard open={importing} kind="brands" onClose={() => setImporting(false)} onImported={() => void rows.reload()} />
      <BrandDialog open={adding} options={options} onClose={() => setAdding(false)} onSaved={(b) => navigate(`/records/brands/${b.id}`)} />
      <BrandDialog
        open={!!editingBrand}
        brand={editingBrand ?? undefined}
        options={options}
        onClose={() => setEditingBrand(null)}
        onSaved={() => {
          setEditingBrand(null)
          void rows.reload()
        }}
      />
    </div>
  )
}

// ---------------------------------------------------------------- Organisations

export function OrganisationsList({ options }: { options?: RecordOptions }) {
  const { can } = useSession()
  const navigate = useNavigate()
  const [archived, setArchived] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Organisation | null>(null)
  const rows = useApi<Organisation[]>(`/records/organisations${archived ? "?archived=true" : ""}`)
  const data = rows.data ?? []
  // The same brand list the Brands tab loads, grouped by organisation, for the tooltip on the Brands count.
  const brands = useApi<BrandRow[]>("/records/brands")
  const brandsByOrg = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const b of brands.data ?? []) m.set(b.organisation.id, [...(m.get(b.organisation.id) ?? []), b.name])
    m.forEach((names) => names.sort((a, b) => a.localeCompare(b)))
    return m
  }, [brands.data])
  const { shown, toolbar } = useListControls(data, {
    placeholder: "Search organisations and websites",
    search: (o) => `${o.name} ${o.domain ?? ""} ${o.legalEntity ?? ""} ${o.parent?.name ?? ""} ${(o.tags ?? []).map((t) => t.label).join(" ")}`,
    filters: [
      { id: "hq", label: "Head office", options: uniq(data.map((o) => o.hqCountry)).map((c) => ({ value: c, label: countryName(c), flag: c })), test: (o, v) => o.hqCountry === v },
      { id: "group", label: "Parent group", options: [...new Map(data.filter((o) => o.parent).map((o) => [o.parent!.id, o.parent!.name])).entries()].map(([value, l]) => ({ value, label: l })), test: (o, v) => o.parentId === v || o.id === v },
      {
        id: "excluded",
        label: "Exclusion",
        options: [
          { value: "yes", label: "Excluded" },
          { value: "no", label: "Not excluded" },
        ],
        test: (o, v) => o.excluded === (v === "yes"),
      },
      { id: "tag", label: "Tags", options: tagOptions(data.flatMap((x) => x.tags ?? [])), test: (x, v) => !!x.tags?.some((t) => t.code === v) },
    ],
    sorts: [
      { value: "name", label: "Name", key: (o) => o.name },
      { value: "brands", label: "Brands", key: (o) => o.brandCount ?? 0 },
      { value: "added", label: "Date added", key: (o) => o.createdAt },
    ],
    defaultSort: "name",
  })
  const cols = "minmax(0,2fr) minmax(0,1.3fr) minmax(0,1fr) 90px 90px 28px 16px"

  return (
    <div className="flex flex-col gap-3">
      <ListToolbar toolbar={toolbar}>
        <ArchivedSwitch on={archived} set={setArchived} />
        {can("records.edit") && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus /> Add organisation
          </Button>
        )}
      </ListToolbar>
      {rows.error ? (
        <LoadError message={rows.error} retry={rows.reload} />
      ) : rows.loading && !rows.data ? (
        <Loading />
      ) : !data.length ? (
        <EmptyList>No organisations yet. An organisation is added with its first brand, or here.</EmptyList>
      ) : !shown.length ? (
        <NoMatches />
      ) : (
        <Table columns={cols} head={["Organisation", "Parent group", "Head office", "Brands", "People", "", ""]}>
          {shown.map((o) => (
            <li key={o.id} className="relative">
              <Link to={`/records/organisations/${o.id}`} className="group/row grid items-center gap-3 px-4 py-2.5 hover:bg-muted/40" style={{ gridTemplateColumns: cols }}>
                <span className="flex min-w-0 items-center gap-3">
                  <OrgAvatar id={o.id} />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2 truncate font-medium">
                      {o.name} {o.excluded && excludedChip} {o.archived && archivedChip}
                    </span>
                    {(o.legalEntity || o.domain) && <span className="truncate text-xs text-muted-foreground">{[o.legalEntity, o.domain].filter(Boolean).join(" · ")}</span>}
                  </span>
                </span>
                <span className="truncate">{o.parent?.name}</span>
                <span className="truncate">{countryName(o.hqCountry)}</span>
                <BrandCount count={o.brandCount ?? 0} names={brandsByOrg.get(o.id)} />
                <span className="tabular-nums">{o.peopleCount ?? 0}</span>
                <span aria-hidden />
                <ChevronRight aria-hidden className="size-4 text-muted-foreground/60 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-foreground motion-reduce:transition-none" />
              </Link>
              {/* Outside the link, so opening the menu never opens the organisation. Sits over the empty column. */}
              <span className="absolute top-1/2 right-[44px] -translate-y-1/2">
                <OrganisationActions org={o} options={options} onEdit={() => setEditing(o)} onChanged={() => void rows.reload()} />
              </span>
            </li>
          ))}
        </Table>
      )}
      <OrganisationDialog
        open={!!editing}
        org={editing ?? undefined}
        options={options}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          void rows.reload()
        }}
      />
      <OrganisationDialog open={adding} options={options} onClose={() => setAdding(false)} onSaved={(o) => navigate(`/records/organisations/${o.id}`)} />
    </div>
  )
}

/** The row's "…" menu: the same actions, and the same requests, as on the brand's own page. */
function BrandActions({ brand: b, options, onEdit, onChanged }: { brand: BrandRow; options?: RecordOptions; onEdit: () => void; onChanged: () => void }) {
  const { can } = useSession()
  const navigate = useNavigate()
  return (
    <MoreMenu
      label={`More options for ${b.name}`}
      actions={[
        { label: "Open", icon: ExternalLink, onSelect: () => navigate(`/records/brands/${b.id}`) },
        can("records.edit") && !b.archived && { label: "Edit", icon: Pencil, onSelect: onEdit },
        can("records.archive") &&
          (b.archived
            ? {
                label: "Restore brand",
                icon: ArchiveRestore,
                onSelect: async () => {
                  if (await attempt(() => api.post(`/records/brands/${b.id}/restore`), `${b.name} restored.`)) onChanged()
                },
              }
            : {
                label: "Archive brand",
                icon: Archive,
                destructive: true,
                panel: (close) => (
                  <ArchivePanel
                    what={b.name}
                    reasons={options?.lists.archive_reason ?? []}
                    close={close}
                    onConfirm={async (reasonCode, reason) => {
                      if (await attempt(() => api.post(`/records/brands/${b.id}/archive`, { reasonCode, reason }), `${b.name} archived.`)) onChanged()
                    }}
                  />
                ),
              }),
      ]}
    />
  )
}

/** The row's "…" menu: the same actions, and the same requests, as on the organisation's own page. */
function OrganisationActions({ org: o, options, onEdit, onChanged }: { org: Organisation; options?: RecordOptions; onEdit: () => void; onChanged: () => void }) {
  const { can } = useSession()
  const navigate = useNavigate()
  const busy = (o.brandCount ?? 0) + (o.peopleCount ?? 0) > 0
  return (
    <MoreMenu
      label={`More options for ${o.name}`}
      actions={[
        { label: "Open", icon: ExternalLink, onSelect: () => navigate(`/records/organisations/${o.id}`) },
        can("records.edit") && !o.archived && { label: "Edit", icon: Pencil, onSelect: onEdit },
        can("outreach.approve_batch") &&
          !o.archived &&
          (o.outreachStoppedAt
            ? {
                label: "Allow outreach again",
                icon: MailCheck,
                onSelect: async () => {
                  if (await attempt(() => api.post(`/outreach/organisations/${o.id}/stop`, { stop: false }), "Outreach allowed again. Leads paused in lemlist stay paused until you resume them there.")) onChanged()
                },
              }
            : {
                label: "Stop outreach",
                icon: MailX,
                destructive: true,
                panel: (close) => (
                  <NotePanel
                    title={`Stop outreach to ${o.name}?`}
                    placeholder="Why? (e.g. they asked us to stop)"
                    confirm="Stop outreach"
                    destructive
                    required
                    close={close}
                    onConfirm={async (reason) => {
                      if (await attempt(() => api.post(`/outreach/organisations/${o.id}/stop`, { stop: true, reason }), `Outreach to ${o.name} stopped. Its leads are being paused in lemlist.`)) onChanged()
                    }}
                  />
                ),
              }),
        can("records.archive") &&
          (o.archived
            ? {
                label: "Restore organisation",
                icon: ArchiveRestore,
                onSelect: async () => {
                  if (await attempt(() => api.post(`/records/organisations/${o.id}/restore`), `${o.name} restored.`)) onChanged()
                },
              }
            : {
                label: "Archive organisation",
                icon: Archive,
                destructive: true,
                disabled: busy,
                title: busy ? "Archive or move its brands, people and group organisations first." : undefined,
                panel: (close) => (
                  <ArchivePanel
                    what={o.name}
                    reasons={options?.lists.archive_reason ?? []}
                    close={close}
                    onConfirm={async (reasonCode, reason) => {
                      if (await attempt(() => api.post(`/records/organisations/${o.id}/archive`, { reasonCode, reason }), `${o.name} archived.`)) onChanged()
                    }}
                  />
                ),
              }),
      ]}
    />
  )
}

// ---------------------------------------------------------------- People

export function PeopleList({ options }: { options?: RecordOptions }) {
  const { can } = useSession()
  const [archived, setArchived] = useState(false)
  const [adding, setAdding] = useState(false)
  const [viewing, setViewing] = useState<PersonRow | null>(null)
  const rows = useApi<PersonRow[]>(`/records/people${archived ? "?archived=true" : ""}`)
  const data = rows.data ?? []
  const { shown, toolbar } = useListControls(data, {
    placeholder: "Search people, emails, organisations",
    search: (p) => `${personName(p)} ${p.email ?? ""} ${p.jobTitle} ${p.organisation.name} ${p.brands.map((b) => b.name).join(" ")}`,
    filters: [
      { id: "role", label: "Buying role", options: uniq(data.map((p) => p.buyingRoleCode)).map((c) => ({ value: c, label: optionLabel(options, "buying_role", c) })), test: (p, v) => p.buyingRoleCode === v },
      {
        id: "email",
        label: "Email check",
        options: [
          { value: "verified", label: "Verified" },
          { value: "unknown", label: "Not checked" },
          { value: "invalid", label: "Bounced or invalid" },
          { value: "none", label: "No email" },
        ],
        test: (p, v) => (v === "none" ? !p.email : !!p.email && p.emailStatus === v),
      },
      { id: "country", label: "Country", options: uniq(data.map((p) => p.country)).map((c) => ({ value: c, label: countryName(c), flag: c })), test: (p, v) => p.country === v },
    ],
    sorts: [
      { value: "name", label: "Name", key: (p) => personName(p) },
      { value: "organisation", label: "Organisation", key: (p) => p.organisation.name },
      { value: "added", label: "Date added", key: (p) => p.createdAt },
    ],
    defaultSort: "name",
  })
  const cols = "minmax(0,1.6fr) minmax(0,1.2fr) minmax(0,1.3fr) minmax(0,1.6fr) 120px 110px 28px 16px"

  return (
    <div className="flex flex-col gap-3">
      <ListToolbar toolbar={toolbar}>
        <ArchivedSwitch on={archived} set={setArchived} />
        {can("records.edit") && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus /> Add person
          </Button>
        )}
      </ListToolbar>
      {rows.error ? (
        <LoadError message={rows.error} retry={rows.reload} />
      ) : rows.loading && !rows.data ? (
        <Loading />
      ) : !data.length ? (
        <EmptyList>No people yet. Add them from a brand or an organisation, or here.</EmptyList>
      ) : !shown.length ? (
        <NoMatches />
      ) : (
        <Table columns={cols} head={["Person", "Organisation", "Brands", "Email", "Buying role", "Country", "", ""]}>
          {shown.map((p) => {
            const brands = p.brands.filter((b) => !b.archivedAt)
            return (
              <li key={p.id} className="group/row relative grid items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40" style={{ gridTemplateColumns: cols }}>
                {/* The whole row opens the person's details; the links and the menu sit on top of it. */}
                <button type="button" onClick={() => setViewing(p)} aria-label={`Open ${personName(p)}`} className="absolute inset-0 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset" />
                <span className="flex min-w-0 items-center gap-3">
                  <PersonAvatar name={personName(p)} />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2 truncate font-medium">
                      {personName(p)} {p.archived && archivedChip}
                    </span>
                    {p.jobTitle && <span className="truncate text-xs text-muted-foreground">{p.jobTitle}</span>}
                  </span>
                </span>
                <Link to={`/records/organisations/${p.organisation.id}`} className="relative z-10 w-fit max-w-full truncate hover:underline">
                  {p.organisation.name}
                </Link>
                <span className="truncate">
                  {brands.map((b, i) => (
                    <span key={b.id}>
                      {i > 0 && ", "}
                      <Link to={`/records/brands/${b.id}`} className="relative z-10 hover:underline">
                        {b.name}
                      </Link>
                    </span>
                  ))}
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate">{p.email ?? <span className="text-muted-foreground">—</span>}</span>
                  {p.email && <EmailStatus status={p.emailStatus} check={p.emailCheck} checkedAt={p.emailCheckedAt} />}
                </span>
                <span className="truncate">{optionLabel(options, "buying_role", p.buyingRoleCode)}</span>
                <span className="truncate">{countryName(p.country)}</span>
                <span className="relative z-10">
                  <PersonActions person={p} options={options} onChanged={() => void rows.reload()} />
                </span>
                <ChevronRight aria-hidden className="size-4 text-muted-foreground/60 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-foreground motion-reduce:transition-none" />
              </li>
            )
          })}
        </Table>
      )}
      <PersonDetailsDialog person={viewing} options={options} onClose={() => setViewing(null)} onChanged={() => void rows.reload()} />
      <PersonDialog
        open={adding}
        options={options}
        onClose={() => setAdding(false)}
        onSaved={() => {
          setAdding(false)
          void rows.reload()
        }}
      />
    </div>
  )
}

/** An organisation's brand count; hovering it lists the brands. */
function BrandCount({ count, names }: { count: number; names?: string[] }) {
  if (!count || !names?.length) return <span className="tabular-nums">{count}</span>
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="w-fit cursor-default tabular-nums underline decoration-dotted decoration-muted-foreground/60 underline-offset-4">{count}</span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-64">
        <ul className="list-disc space-y-0.5 pl-4">
          {names.slice(0, 15).map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
        {names.length > 15 && <p className="mt-1 opacity-80">and {names.length - 15} more</p>}
      </TooltipContent>
    </Tooltip>
  )
}

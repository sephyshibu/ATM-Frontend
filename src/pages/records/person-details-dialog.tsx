import { CalendarPlus, Clock, Globe, Mail, MessageSquareText, Pencil, Phone, ShieldCheck, StickyNote, Store } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router-dom"

import { LinkedinIcon } from "@/components/brand/linkedin-icon"
import { BrandAvatar } from "@/components/common/brand-avatar"
import { Chip } from "@/components/common/chip"
import { CountryFlag } from "@/components/common/country-flag"
import { PersonAvatar } from "@/components/common/person-avatar"
import { PROFILE_BANNER_LIGHT } from "@/components/common/profile-banner"
import { MUTED, VIOLET } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { dateLabel } from "@/lib/format"
import { countryName, optionLabel, personName } from "@/lib/records"
import { useSession } from "@/lib/session"
import type { PersonRow, RecordOptions } from "@/lib/types"

import { CustomFieldRows, fieldsFor } from "./custom-fields"
import { PersonDialog } from "./person-dialog"
import { EmailStatus, Row } from "./shared"

/** Everything about a person, read-only, as a profile card: banner, avatar, name and role, then the details.
 *  Opened by clicking the person on an organisation page. Edit opens the usual person form. */
export function PersonDetailsDialog({ person: p, options: o, onClose, onChanged }: { person: PersonRow | null; options?: RecordOptions; onClose: () => void; onChanged: () => void }) {
  const { can } = useSession()
  const [editing, setEditing] = useState(false)
  const brands = p?.brands.filter((b) => !b.archivedAt) ?? []

  return (
    <>
      <Dialog open={!!p && !editing} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[480px]">
          {p && (
            <>
              <div aria-hidden className="h-20 shrink-0" style={{ background: PROFILE_BANNER_LIGHT }} />
              <div className="-mt-8 flex items-end justify-between gap-3 px-5">
                <PersonAvatar name={personName(p)} className="size-16 ring-4 ring-background [&_[data-slot=avatar-fallback]]:text-base" />
              </div>
              <div className="flex items-start justify-between gap-3 px-5 pt-2 pb-4">
                <div className="flex min-w-0 flex-col">
                  <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                    <span className="truncate">{personName(p)}</span>
                    {p.archived && <Chip tone={MUTED}>Archived</Chip>}
                  </DialogTitle>
                  <DialogDescription className="truncate text-sm">{[p.jobTitle, p.organisation.name].filter(Boolean).join(" · ")}</DialogDescription>
                </div>
                {p.buyingRoleCode && (
                  <Chip tone={VIOLET} className="mt-1 shrink-0">
                    {optionLabel(o, "buying_role", p.buyingRoleCode)}
                  </Chip>
                )}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto border-t px-5 py-3">
                <dl className="text-sm">
                  <Row label="Email" icon={Mail}>
                    {p.email && (
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <a href={`mailto:${p.email}`} className="break-all hover:underline">
                          {p.email}
                        </a>
                        <EmailStatus status={p.emailStatus} check={p.emailCheck} checkedAt={p.emailCheckedAt} />
                      </span>
                    )}
                  </Row>
                  <Row label="Phone" icon={Phone}>
                    {p.phone && (
                      <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="hover:underline">
                        {p.phone}
                      </a>
                    )}
                  </Row>
                  <Row label="LinkedIn" icon={LinkedinIcon}>
                    {p.linkedinUrl && (
                      <a href={p.linkedinUrl} target="_blank" rel="noreferrer" className="break-all hover:underline">
                        {p.linkedinUrl.replace(/^https?:\/\/(www\.)?/, "")}
                      </a>
                    )}
                  </Row>
                  <Row label="Country" icon={Globe}>
                    {p.country && (
                      <span className="flex items-center gap-1.5">
                        <CountryFlag code={p.country} />
                        {countryName(p.country)}
                      </span>
                    )}
                  </Row>
                  <Row label="Time zone" icon={Clock}>
                    {p.timezone ?? (p.country ? <span className="text-muted-foreground">The country's</span> : null)}
                  </Row>
                  <Row label="Consent" icon={ShieldCheck}>
                    {p.consentCode && optionLabel(o, "consent_basis", p.consentCode)}
                  </Row>
                  <Row label="Brands" icon={Store}>
                    {brands.length > 0 && (
                      <span className="flex flex-wrap gap-1.5">
                        {brands.map((b) => (
                          <Link key={b.id} to={`/records/brands/${b.id}`} onClick={onClose} className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 py-0.5 pr-2 pl-0.5 text-xs hover:bg-muted">
                            <BrandAvatar id={b.id} className="size-5 rounded [&_svg]:size-3" />
                            {b.name}
                            {b.isPrimary && <span className="text-muted-foreground">· main contact</span>}
                          </Link>
                        ))}
                      </span>
                    )}
                  </Row>
                  <Row label="Notes" icon={StickyNote}>
                    {p.notes && <span className="whitespace-pre-wrap">{p.notes}</span>}
                  </Row>
                  <CustomFieldRows fields={fieldsFor(o, "person", p.custom)} values={p.custom} icon={MessageSquareText} />
                  <Row label="Added" icon={CalendarPlus}>
                    {dateLabel(p.createdAt)}
                  </Row>
                </dl>
              </div>

              <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3">
                <Button variant="ghost" size="sm" onClick={onClose}>
                  Close
                </Button>
                {can("records.edit") && !p.archived && (
                  <Button size="sm" onClick={() => setEditing(true)}>
                    <Pencil /> Edit
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      {p && (
        <PersonDialog
          open={editing}
          person={p}
          options={o}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            onClose()
            onChanged()
          }}
        />
      )}
    </>
  )
}

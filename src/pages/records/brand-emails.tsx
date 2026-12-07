import { Send, TriangleAlert } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router-dom"

import { ContentCheckPanel } from "@/components/common/content-check"
import { EmailPreview } from "@/components/common/email-preview"
import { Chip } from "@/components/common/chip"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import type { BrandOutreach, BrandTemplates, TemplateKind } from "@/lib/types"
import { cn } from "@/lib/utils"

import { attempt, LoadError, Loading, useBusy } from "../settings/shared"
import { Card } from "./shared"

// What this brand would get: which outreach and booking templates (and why, from the template matrix), and every
// email filled with its details. Facts are used only when verified; empty fields are highlighted.

const TITLE: Record<TemplateKind, string> = { sequence: "Outreach sequence", booking: "Booking emails" }

export function BrandEmails({ brandId }: { brandId: string }) {
  const { can } = useSession()
  const data = useApi<BrandTemplates>(`/templates/brands/${brandId}`)
  const [kind, setKind] = useState<TemplateKind>("sequence")
  const outreach = useApi<BrandOutreach>(`/outreach/brands/${brandId}`)
  const [busy, run] = useBusy()
  // "Send" while lemlist checks the email: it goes by itself once the check passes; the card says so meanwhile.
  const [waiting, setWaiting] = useState<string | null>(null)
  if (data.error) return <LoadError message={data.error} retry={data.reload} />
  if (!data.data) return <Loading />
  const d = data.data
  const r = d.results.find((x) => x.kind === kind)!
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {(["sequence", "booking"] as TemplateKind[]).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={cn("rounded-md border px-2.5 py-1 text-sm", k === kind ? "border-primary bg-primary/10 font-semibold text-primary" : "hover:bg-muted")}>
            {TITLE[k]}
          </button>
        ))}
      </div>
      {outreach.data && (
        <OutreachCard
          key={kind}
          kind={kind}
          o={outreach.data}
          canSend={can("outreach.approve_batch")}
          busy={busy}
          waiting={waiting}
          onSend={async (leadId) => {
            const r = await run(() => attempt(() => api.post<{ waiting?: boolean; message?: string }>(`/outreach/leads/${leadId}/push`, { kind }), (x) => (x?.waiting ? (x.message ?? "Checking the email first.") : "Queued for lemlist. It's added in a few seconds.")))
            if (!r) return
            if (r.waiting) {
              setWaiting(r.message ?? "Checking the email with lemlist first; it's sent by itself once the check passes.")
              // Look again once the check has had time to finish and the send to go.
              window.setTimeout(() => {
                setWaiting(null)
                void outreach.reload()
              }, 120_000)
            }
            void outreach.reload()
          }}
        />
      )}
      <Card title={r.template ? `${TITLE[kind]}: ${r.template.name} · version ${r.version}` : `${TITLE[kind]}: no template`}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            {r.template ? <>Chosen by the template matrix for <span className="font-medium text-foreground">{r.matchedBy}</span>.</> : "No cell of the template matrix fits this brand."}{" "}
            {d.contact ? <>Sent to {d.contact.name}{d.contact.email ? ` <${d.contact.email}>` : " (no email yet)"}, the {d.contact.why}.</> : "The brand has no contact yet."}
          </p>
          {r.warnings.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-xs text-[#b54708]">
              {r.warnings.map((w) => (
                <li key={w} className="flex items-start gap-1.5">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {w}
                </li>
              ))}
            </ul>
          )}
          {r.check && r.steps.length > 0 && <ContentCheckPanel check={r.check} />}
          {r.steps.length > 0 && <EmailPreview steps={r.steps} />}
          {can("settings.view") && (
            <p className="text-xs text-muted-foreground">
              Change the wording in <Link to="/settings?section=templates" className="text-primary hover:underline">Settings → Email templates</Link>, and which template brands get in <Link to="/settings?section=matrix" className="text-primary hover:underline">Settings → Template matrix</Link>.
            </p>
          )}
        </div>
      </Card>
    </div>
  )
}

const SEND_STATUS = {
  queued: { tone: TONES.BLUE, label: "Queued" },
  pushed: { tone: TONES.GREEN, label: "In lemlist" },
  failed: { tone: TONES.RED, label: "Not sent" },
  paused: { tone: TONES.AMBER, label: "Paused" },
} as const

/** What was sent to lemlist for this brand, and every event lemlist sent back: the brand's outreach timeline. */
function OutreachCard({ kind, o, canSend, busy, waiting, onSend }: { kind: TemplateKind; o: BrandOutreach; canSend: boolean; busy: boolean; waiting: string | null; onSend: (leadId: string) => void }) {
  const current = o.sends.find((s) => (s.kind ?? "sequence") === kind)
  const booking = kind === "booking"
  const atTarget = o.openLead?.stage === (booking ? "warm" : "target") && !o.openLead.lane
  const canPush = canSend && atTarget && o.openLead && (!current || current.status === "failed") && !waiting
  return (
    <Card title={booking ? "Booking emails (lemlist)" : "Outreach (lemlist)"}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {current ? (
              <>
                <Chip tone={SEND_STATUS[current.status].tone}>{SEND_STATUS[current.status].label}</Chip> {current.template} to {current.email}
                {current.pushedAt ? ` · ${new Date(current.pushedAt).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}
                {current.error && <span className="block text-destructive">{current.error}</span>}
              </>
            ) : waiting && atTarget ? (
              waiting
            ) : atTarget ? (
              booking ? "Not sent yet. The reply was marked Interested: sending adds the contact to the booking campaign with the wording below." : "Not sent yet. Sending adds the main contact to lemlist with the wording below."
            ) : booking ? (
              "The booking emails go once a reply is marked Interested (the lead is at Warm)."
            ) : (
              "Only a lead at Target can be sent to lemlist."
            )}
          </p>
          {canPush && o.openLead && (
            <Button size="sm" disabled={busy} onClick={() => onSend(o.openLead!.id)}>
              <Send /> {current?.status === "failed" ? "Try again" : booking ? "Send the booking emails" : "Send to lemlist"}
            </Button>
          )}
        </div>
        {o.events.length > 0 && (
          <ol className="flex flex-col gap-1.5 border-l pl-4">
            {o.events.map((e) => (
              <li key={e.id} className="relative text-sm">
                <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-primary/60" />
                <span className="font-medium">{e.label}</span>
                {e.step ? <span className="text-muted-foreground"> · email {e.step}</span> : null}
                <span className="text-muted-foreground"> · {new Date(e.at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                {e.outcome && <span className="block text-xs text-muted-foreground">{e.outcome}</span>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  )
}

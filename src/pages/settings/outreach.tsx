import { CircleAlert, CircleCheck, CircleHelp, CirclePause, CirclePlay, CircleX, ShieldCheck, Webhook } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router-dom"

import { EmptyState } from "@/components/common/empty-state"
import { Chip } from "@/components/common/chip"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { dateLabel } from "@/lib/format"
import { useSession } from "@/lib/session"
import type { DeliverabilityCheck, DeliverabilityReport, OutreachStatus } from "@/lib/types"

import { attempt, Group, LoadError, Loading, SectionCard, useBusy } from "./shared"

// Settings → Outreach: the lemlist connection (key, sender, webhook), the global pause, the campaigns the CRM made
// and the latest events lemlist sent back.

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-[#17b26a]" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" />}
      <span>{children}</span>
    </li>
  )
}

const STATUS_ICON = {
  ok: <CircleCheck className="mt-0.5 size-4 shrink-0 text-[#17b26a]" />,
  warn: <CircleAlert className="mt-0.5 size-4 shrink-0 text-[#f79009]" />,
  fail: <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" />,
  unknown: <CircleHelp className="mt-0.5 size-4 shrink-0 text-muted-foreground" />,
}

function HealthRows({ checks }: { checks: DeliverabilityCheck[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {checks.map((c) => (
        <li key={c.key} className="flex items-start gap-2">
          {STATUS_ICON[c.status]}
          <div className="flex min-w-0 flex-col">
            <span>
              <span className="font-medium">{c.label}</span> <span className="break-all text-muted-foreground">{c.detail}</span>
            </span>
            {c.fix && <span className="text-xs text-[#93370d]">Fix: {c.fix}</span>}
          </div>
        </li>
      ))}
    </ul>
  )
}

/**
 * Sending domain health: the sender's lemlist mailboxes (connected, warm-up score, daily limit) and the sending
 * domain's SPF, DKIM, DMARC and MX. Checked on request (it asks lemlist and DNS), never stored.
 */
function DomainHealth() {
  const [report, setReport] = useState<DeliverabilityReport | null>(null)
  const [extra, setExtra] = useState("")
  const [busy, setBusy] = useState(false)
  const check = async () => {
    setBusy(true)
    try {
      const r = await attempt(() => api.get<DeliverabilityReport>(`/outreach/deliverability${extra.trim() ? `?domain=${encodeURIComponent(extra.trim())}` : ""}`))
      if (r) setReport(r)
    } finally {
      setBusy(false)
    }
  }
  const all = report ? [...report.mailboxes.flatMap((m) => m.checks), ...report.domains.flatMap((d) => d.checks)] : []
  const fails = all.filter((c) => c.status === "fail").length
  const warns = all.filter((c) => c.status === "warn").length
  return (
    <Group
      title="Sending domain health"
      hint="What decides inbox or spam that the CRM can check: the sending domain's DNS records (SPF, DKIM, DMARC, MX) and the sending mailbox in lemlist (connected, warm-up). Read-only checks."
      action={
        <div className="flex items-center gap-2">
          <Input className="h-8 w-48" placeholder="Another domain (optional)" value={extra} onChange={(e) => setExtra(e.target.value)} aria-label="Another domain to check" />
          <Button size="sm" variant="outline" disabled={busy} onClick={check}>
            <ShieldCheck /> {report ? "Check again" : "Check now"}
          </Button>
        </div>
      }
    >
      {!report ? (
        <p className="text-sm text-muted-foreground">Not checked yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            {fails ? `${fails} problem${fails === 1 ? "" : "s"} to fix` : warns ? "No blocking problems" : "All good"}
            {warns ? `, ${warns} to improve` : ""} · checked {new Date(report.checkedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </p>
          {report.lemlistError && <p className="text-xs text-destructive">lemlist: {report.lemlistError}</p>}
          {report.extraInvalid && <p className="text-xs text-destructive">That isn't a domain name (for example: atm-asia.com).</p>}
          {report.mailboxes.map((m) => (
            <div key={m.email} className="flex flex-col gap-1.5 rounded-lg border px-3 py-2">
              <span className="text-xs font-medium">
                Mailbox {m.email}
                {m.provider ? ` · ${m.provider}` : ""}
              </span>
              <HealthRows checks={m.checks} />
            </div>
          ))}
          {!report.mailboxes.length && !report.lemlistError && <p className="text-xs text-muted-foreground">{report.sender ? "lemlist listed no mailboxes for the sender." : "Pick the lemlist sender above to check its mailboxes."}</p>}
          {report.domains.map((d) => (
            <div key={d.domain} className="flex flex-col gap-1.5 rounded-lg border px-3 py-2">
              <span className="text-xs font-medium">Domain {d.domain}</span>
              <HealthRows checks={d.checks} />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Also decides the inbox (not checkable here): plain, short emails with one link at most and no images or attachments; no open or click tracking without your own tracking domain; a mailbox warmed up for 2–3 weeks before cold sending; and replies and few bounces. Gmail's Promotions tab mostly follows marketing-style HTML.
          </p>
        </div>
      )}
    </Group>
  )
}

/**
 * Which LinkedIn account does LinkedIn steps (visit, invite, message) by default: one of the lemlist team members with
 * LinkedIn connected. A review can pick another one per brand.
 */
function LinkedinDefault({ d, canEdit, reload }: { d: OutreachStatus; canEdit: boolean; reload: () => void }) {
  const [busy, run] = useBusy()
  const accounts = d.linkedinAccounts ?? []
  const current = d.linkedinSender?.userId ?? ""
  return (
    <Group title="LinkedIn account" hint="Who does the LinkedIn steps (profile visit, invitation, message). The list is the lemlist team members with LinkedIn connected. Each review can pick another one for its brand.">
      {d.linkedinError ? (
        <p className="text-sm text-destructive">lemlist couldn't list the LinkedIn accounts: {d.linkedinError}</p>
      ) : !accounts.length ? (
        <p className="text-sm text-muted-foreground">No one in the lemlist team has LinkedIn connected. Connect it in lemlist (Settings → LinkedIn), then come back.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <Select
            value={current || "__sender__"}
            disabled={!canEdit || busy}
            onValueChange={async (v) => {
              const userId = v === "__sender__" ? null : v
              if ((userId ?? "") === current) return
              if (await run(() => attempt(() => api.post("/outreach/linkedin-sender", { userId }), userId ? "Saved. New campaigns use this LinkedIn account." : "Saved. LinkedIn steps use the sender's own LinkedIn."))) reload()
            }}
          >
            <SelectTrigger className="w-full max-w-md" aria-label="Default LinkedIn account">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__sender__">The sender's own LinkedIn{d.sender ? ` (${d.sender.name})` : ""}</SelectItem>
              {accounts.map((a) => (
                <SelectItem key={a.userId} value={a.userId}>
                  {a.name}
                  {a.email ? ` · ${a.email}` : ""}
                  {a.problem ? ` · ${a.blocking ? "not working" : "warning"}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {accounts
            .filter((a) => a.problem)
            .map((a) => (
              <p key={a.userId} className={a.blocking ? "text-xs text-destructive" : "text-xs text-[#93370d]"}>
                {a.name}'s LinkedIn: {a.problem}
              </p>
            ))}
          <p className="text-xs text-muted-foreground">Choosing an account per step needs lemlist's Email Pro plan or higher, and LinkedIn steps need the Multichannel plan.</p>
        </div>
      )}
    </Group>
  )
}

export function OutreachSection() {
  const { can } = useSession()
  const s = useApi<OutreachStatus>("/outreach/status")
  const [sender, setSender] = useState("")
  const [mailbox, setMailbox] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const [busy, run] = useBusy()
  const d = s.data
  const canEdit = can("settings.edit")
  const canControl = can("outreach.approve_batch")

  return (
    <SectionCard value="outreach" title="Outreach (lemlist)" description="How the CRM sends its emails through lemlist." canEdit={canEdit || canControl} lock={false}>
      {s.error ? (
        <LoadError message={s.error} retry={s.reload} />
      ) : !d ? (
        <Loading />
      ) : (
        <>
          <Group title="Connection" hint="The key and the webhook secret live in the backend .env (or your secrets manager), never in the database.">
            <ul className="flex flex-col gap-1.5 text-sm">
              <Check ok={d.configured.apiKey && !d.connectionError}>
                {d.configured.apiKey ? (d.connectionError ? `API key ${d.keyHint} set, but lemlist refused it: ${d.connectionError}` : `Connected to lemlist team "${d.team?.name}" (key ${d.keyHint}).`) : "LEMLIST_API_KEY isn't set in the backend .env."}
              </Check>
              <Check ok={d.configured.webhookSecret}>{d.configured.webhookSecret ? "Webhook secret set." : "LEMLIST_WEBHOOK_SECRET isn't set (openssl rand -hex 32)."}</Check>
              <Check ok={!!d.configured.webhookUrl?.startsWith("https://")}>{d.configured.webhookUrl ? `Webhook address: ${d.configured.webhookUrl}` : "LEMLIST_WEBHOOK_URL isn't set (the public https address of <backend>/api/v1/webhooks/lemlist)."}</Check>
              <Check ok={!!d.hook}>{d.hook ? `Webhook registered in lemlist on ${dateLabel(d.hook.createdAt)}.` : "The webhook isn't registered in lemlist yet."}</Check>
              <Check ok={!!d.sender}>{d.sender ? (d.sender.mailboxEmail ? `Sender: ${d.sender.name}, sending from ${d.sender.mailboxEmail}.` : `Sender: ${d.sender.name} (lemlist login ${d.sender.email}), from any of their mailboxes: pick one below.`) : "No sender picked yet."}</Check>
            </ul>
            {canEdit && d.team && (
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={sender || d.sender?.userId || ""}
                  onValueChange={(v) => {
                    setSender(v)
                    setMailbox(null)
                  }}
                >
                  <SelectTrigger className="h-8 w-72">
                    <SelectValue placeholder="Pick the sender (lemlist user)" />
                  </SelectTrigger>
                  <SelectContent>
                    {d.team.users.map((u) => (
                      <SelectItem key={u.userId} value={u.userId}>
                        {u.name} {u.email && `(${u.email})`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {(() => {
                  // The mailbox the CRM's campaigns send from: one of the picked user's connected mailboxes.
                  const userId = sender || d.sender?.userId || ""
                  const boxes = d.team.users.find((u) => u.userId === userId)?.mailboxes ?? []
                  const current = mailbox ?? (userId === d.sender?.userId ? (d.sender?.mailboxId ?? "") : "")
                  const changed = !!userId && (userId !== d.sender?.userId || current !== (d.sender?.mailboxId ?? ""))
                  return (
                    <>
                      {boxes.length > 0 && (
                        <Select value={current || "any"} onValueChange={(v) => setMailbox(v === "any" ? "" : v)}>
                          <SelectTrigger className="h-8 w-80" aria-label="Send from mailbox">
                            <SelectValue placeholder="Send from mailbox" />
                          </SelectTrigger>
                          <SelectContent>
                            {boxes.map((b) => (
                              <SelectItem key={b.id} value={b.id}>
                                Send from {b.email}
                                {b.status && !/^(ok|connected)$/i.test(b.status) ? ` (${b.status.toLowerCase()})` : ""}
                              </SelectItem>
                            ))}
                            <SelectItem value="any">Any of their mailboxes (lemlist picks)</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !changed}
                        onClick={async () => {
                          const r = await run(() => attempt(() => api.post<{ switched: number; failed: string[] }>("/outreach/sender", { userId, mailboxId: current || null }), (x) => (x.failed.length ? `Saved. ${x.switched} CRM campaign${x.switched === 1 ? "" : "s"} switched; not switched: ${x.failed.join("; ")}` : `Saved. The CRM's campaigns (${x.switched}) now send from ${boxes.find((b) => b.id === current)?.email ?? "any of their mailboxes"}.`)))
                          if (r) {
                            setSender("")
                            setMailbox(null)
                            s.reload()
                          }
                        }}
                      >
                        Save sender
                      </Button>
                    </>
                  )
                })()}
                <Button size="sm" variant="outline" disabled={busy || !d.configured.webhookSecret || !d.configured.webhookUrl} onClick={async () => (await run(() => attempt(() => api.post("/outreach/webhook"), "Webhook registered in lemlist."))) && s.reload()}>
                  <Webhook /> {d.hook ? "Register the webhook again" : "Register the webhook"}
                </Button>
              </div>
            )}
          </Group>

          <LinkedinDefault d={d} canEdit={canEdit} reload={s.reload} />

          <DomainHealth />

          <Group title="Sending automatically" hint="What goes out when is now set per pipeline stage: the email sequence on Target, the booking emails (with reminders) on Warm.">
            <p className="text-sm">
              <Link className="text-primary underline-offset-2 hover:underline" to="/settings?section=pipelines">
                Settings → Pipelines
              </Link>{" "}
              · {d.paused ? "All outreach is paused, so nothing goes out until it's resumed." : "Pause all outreach below stops every pipeline's sends at once."}
            </p>
          </Group>

          <Group title="Pause all outreach" hint="Pauses every ATM campaign in lemlist and stops new leads going out. To stop one company, use ⋯ → Stop outreach on the organisation.">
            {d.paused ? (
              <div className="flex flex-wrap items-center gap-3">
                <Chip tone={TONES.RED}>Paused</Chip>
                <span className="text-sm text-muted-foreground">
                  By {d.paused.by} on {dateLabel(d.paused.at)}
                  {d.paused.reason ? `: ${d.paused.reason}` : ""}
                </span>
                {canControl && (
                  <Button size="sm" disabled={busy} onClick={async () => (await run(() => attempt(() => api.post("/outreach/pause", { paused: false }), "Outreach resumed."))) && s.reload()}>
                    <CirclePlay /> Resume
                  </Button>
                )}
              </div>
            ) : canControl ? (
              <div className="flex flex-wrap items-end gap-2">
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? (required)" className="min-h-10 w-80 text-foreground" />
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busy || !reason.trim()}
                  onClick={async () => {
                    if (await run(() => attempt(() => api.post("/outreach/pause", { paused: true, reason: reason.trim() }), "All outreach paused."))) {
                      setReason("")
                      void s.reload()
                    }
                  }}
                >
                  <CirclePause /> Pause all outreach
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Running.</p>
            )}
          </Group>

          <Group title="Campaigns" hint={`One per approved template version. Leads: ${Object.entries(d.sends).map(([k, n]) => `${n} ${k}`).join(", ") || "none yet"}.`}>
            {d.campaigns.length === 0 ? (
              <EmptyState>None yet. The first lead sent makes the first campaign.</EmptyState>
            ) : (
              <ul className="divide-y overflow-hidden rounded-lg border">
                {d.campaigns.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span>{c.name}</span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      {c.lemlistCampaignId} <Chip tone={c.state === "ready" ? TONES.GREEN : c.state === "paused" || c.state === "needs_launch" ? TONES.AMBER : TONES.MUTED}>{c.state === "ready" ? "Ready" : c.state === "paused" ? "Paused" : c.state === "needs_launch" ? "Launch it in lemlist" : c.state === "deleted" ? "Deleted in lemlist: replaced" : c.state === "archived" ? "Archived in lemlist: replaced" : "Setting up"}</Chip>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Group>

          <Group title="Latest events from lemlist">
            {d.recentEvents.length === 0 ? (
              <EmptyState>Nothing received yet.</EmptyState>
            ) : (
              <ul className="divide-y overflow-hidden rounded-lg border text-sm">
                {d.recentEvents.map((e) => (
                  <li key={e.id} className="grid grid-cols-[150px_1fr_1.4fr] gap-3 px-4 py-2">
                    <span className="text-muted-foreground">{new Date(e.receivedAt).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                    <span>
                      {e.label}
                      {e.brand ? (
                        <>
                          {" · "}
                          <Link to={`/records/brands/${e.brand.id}`} className="text-primary hover:underline">
                            {e.brand.name}
                          </Link>
                        </>
                      ) : e.email ? ` · ${e.email}` : ""}
                    </span>
                    <span className="text-muted-foreground">{e.outcome ?? (e.status === "received" ? "Waiting to be handled…" : e.status)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Group>
        </>
      )}
    </SectionCard>
  )
}

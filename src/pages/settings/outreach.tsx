import { CircleCheck, CirclePause, CirclePlay, CircleX, Webhook } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router-dom"

import { Chip } from "@/components/common/chip"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { dateLabel } from "@/lib/format"
import { useSession } from "@/lib/session"
import type { OutreachStatus } from "@/lib/types"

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

export function OutreachSection() {
  const { can } = useSession()
  const s = useApi<OutreachStatus>("/outreach/status")
  const [sender, setSender] = useState("")
  const [reason, setReason] = useState("")
  const [busy, run] = useBusy()
  const d = s.data
  const canEdit = can("settings.edit")
  const canControl = can("outreach.approve_batch")

  return (
    <SectionCard value="outreach" title="Outreach (lemlist)" description="lemlist sends the emails; the CRM keeps the contacts, the wording and the journey. Each approved template version becomes one lemlist campaign, and lemlist's events move the leads." canEdit={canEdit || canControl} lock={false}>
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
              <Check ok={!!d.sender}>{d.sender ? `Sender: ${d.sender.name} (${d.sender.email}).` : "No sender picked yet."}</Check>
            </ul>
            {canEdit && d.team && (
              <div className="flex flex-wrap items-center gap-2">
                <Select value={sender || d.sender?.userId || ""} onValueChange={setSender}>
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
                <Button size="sm" variant="outline" disabled={busy || !sender || sender === d.sender?.userId} onClick={async () => (await run(() => attempt(() => api.post("/outreach/sender", { userId: sender }), "Sender saved. New campaigns send from this person's mailbox."))) && s.reload()}>
                  Save sender
                </Button>
                <Button size="sm" variant="outline" disabled={busy || !d.configured.webhookSecret || !d.configured.webhookUrl} onClick={async () => (await run(() => attempt(() => api.post("/outreach/webhook"), "Webhook registered in lemlist."))) && s.reload()}>
                  <Webhook /> {d.hook ? "Register the webhook again" : "Register the webhook"}
                </Button>
              </div>
            )}
          </Group>

          <Group title="Send automatically" hint="When it's on, a lead that reaches Target goes to lemlist by itself, 5 minutes after the move (so a move made by mistake can be taken back). Leads already at Target aren't sent: use Leads → Target → tick → Send to lemlist for those.">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Switch
                checked={d.auto.on}
                disabled={busy || !canControl}
                aria-label="Send automatically"
                onCheckedChange={async (on) => (await run(() => attempt(() => api.post("/outreach/auto", { on }), on ? "Leads reaching Target will now be sent to lemlist automatically." : "Sending automatically is off."))) && s.reload()}
              />
              <span>{d.auto.on ? "On" : "Off"}</span>
              {d.auto.by && d.auto.at && (
                <span className="text-muted-foreground">
                  · turned {d.auto.on ? "on" : "off"} by {d.auto.by} on {dateLabel(d.auto.at)}
                </span>
              )}
            </div>
            {d.auto.on && d.paused && <p className="text-sm text-[#b54708]">All outreach is paused, so nothing goes out until it's resumed.</p>}
          </Group>

          <Group title="After a reply" hint="lemlist stops a lead's sequence as soon as they reply. Mark the reply on the lead (Reply: Interested / Not now / Not interested) or in lemlist (Interested / Not interested): lemlist's marks come back through the webhook. Interested moves the lead to Warm; any other outcome, and a call booked on the booking page, stops the lead's lemlist emails.">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Switch
                checked={d.bookingAuto.on}
                disabled={busy || !canControl}
                aria-label="Send the booking emails"
                onCheckedChange={async (on) => (await run(() => attempt(() => api.post("/outreach/auto", { on, which: "booking" }), on ? "Interested replies will now get the booking emails through lemlist." : "Booking emails won't go out by themselves."))) && s.reload()}
              />
              <span>Send the booking emails when a reply is marked Interested: {d.bookingAuto.on ? "On" : "Off"}</span>
              {d.bookingAuto.by && d.bookingAuto.at && (
                <span className="text-muted-foreground">
                  · turned {d.bookingAuto.on ? "on" : "off"} by {d.bookingAuto.by} on {dateLabel(d.bookingAuto.at)}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">They go 5 minutes after the lead reaches Warm, from a separate campaign per booking template ("[ATM CRM] Booking · …"): the booking email, then the reminder. The booking template comes from Template matrix → Booking emails.</p>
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
              <p className="rounded-lg border border-dashed px-4 py-3 text-muted-foreground">None yet. The first lead sent makes the first campaign.</p>
            ) : (
              <ul className="divide-y overflow-hidden rounded-lg border">
                {d.campaigns.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span>{c.name}</span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      {c.lemlistCampaignId} <Chip tone={c.state === "ready" ? TONES.GREEN : c.state === "paused" || c.state === "needs_launch" ? TONES.AMBER : TONES.MUTED}>{c.state === "ready" ? "Ready" : c.state === "paused" ? "Paused" : c.state === "needs_launch" ? "Launch it in lemlist" : "Setting up"}</Chip>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Group>

          <Group title="Latest events from lemlist">
            {d.recentEvents.length === 0 ? (
              <p className="rounded-lg border border-dashed px-4 py-3 text-muted-foreground">Nothing received yet.</p>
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

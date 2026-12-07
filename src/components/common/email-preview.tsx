import { Clock } from "lucide-react"

import type { RenderedStep } from "@/lib/types"

// Filled-in emails, one card per step. Empty merge fields come back as ⟦Label⟧ and are highlighted.

function Highlight({ text }: { text: string }) {
  const parts = text.split(/(⟦[^⟧]*⟧)/g)
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("⟦") ? (
          <mark key={i} className="rounded bg-[#fffaeb] px-0.5 text-[#b54708]">
            {p.slice(1, -1)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}

export function EmailPreview({ steps }: { steps: RenderedStep[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {steps.map((s, i) => (
        <li key={s.step} className="overflow-hidden rounded-lg border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs">
            <span className="flex items-center gap-1.5 font-semibold">
              {s.channel && s.channel !== "email" && <span aria-label="LinkedIn" className="inline-flex size-4 items-center justify-center rounded-[3px] bg-[#0a66c2] text-[9px] leading-none font-bold text-white">in</span>}
              {s.name}
            </span>
            <span className="flex items-center gap-1 text-muted-foreground">
              <Clock className="size-3" />
              {i === 0 ? "On the release day" : `${s.delayDays} ${s.delayUnit ?? "days"} after the previous step`}
            </span>
          </div>
          <div className="flex flex-col gap-2 px-3 py-2.5">
            {(!s.channel || s.channel === "email") && (
              <p className="font-medium">
                <span className="text-muted-foreground">Subject: </span>
                <Highlight text={s.subject} />
              </p>
            )}
            {s.channel === "linkedin_visit" ? (
              <p className="text-sm text-muted-foreground">Visits their LinkedIn profile from the sender's LinkedIn.</p>
            ) : (
              <p className="text-sm whitespace-pre-wrap">
                {s.channel === "linkedin_invite" && !s.body ? <span className="text-muted-foreground">Connection request without a note.</span> : <Highlight text={s.body} />}
                {s.channel === "linkedin_invite" && s.body && <span className={`mt-1 block text-xs ${s.body.length > 200 ? "text-destructive" : "text-muted-foreground"}`}>{s.body.length}/200 characters</span>}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

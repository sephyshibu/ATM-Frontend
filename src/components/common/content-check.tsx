import { CircleAlert, CircleCheck, CircleX, Code } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import type { ContentCheck } from "@/lib/types"

// The email content check: a score out of 100 for what's about to be sent, what lowers it and how to fix it, and
// the exact HTML lemlist is given. Rule-based, in the CRM; the inbox also depends on the sending domain and mailbox
// (Settings → Outreach → Sending domain health).

const tone = (score: number) => (score >= 85 ? "text-[#067647] bg-[#ecfdf3] border-[#abefc6]" : score >= 60 ? "text-[#b54708] bg-[#fffaeb] border-[#fedf89]" : "text-[#b42318] bg-[#fef3f2] border-[#fecdca]")

function Findings({ items }: { items: ContentCheck["findings"] }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((f) => (
        <li key={f.what} className="flex items-start gap-1.5 text-xs">
          {f.level === "fail" ? <CircleX className="mt-0.5 size-3.5 shrink-0 text-destructive" /> : <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-[#f79009]" />}
          <span>
            {f.what} <span className="text-muted-foreground">{f.fix}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function ContentCheckPanel({ check }: { check: ContentCheck }) {
  const [html, setHtml] = useState<number | null>(null)
  return (
    <div className="flex flex-col gap-2 rounded-lg border px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Content check</span>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${tone(check.score)}`}>{check.score}/100</span>
        <span className="text-xs text-muted-foreground">{check.score >= 85 ? "Reads as a personal email." : check.score >= 60 ? "Some things to improve before sending." : "Likely to land in spam or Promotions: fix the red items."}</span>
      </div>
      {check.findings.length > 0 && <Findings items={check.findings} />}
      <ul className="flex flex-col gap-1.5">
        {check.emails.map((e, i) => (
          <li key={e.name} className="flex flex-col gap-1 border-t pt-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium">{e.name}</span>
              <span className={`rounded-full border px-1.5 text-[11px] ${tone(e.score)}`}>{e.score}</span>
              <span className="text-muted-foreground">
                {e.words} words · {e.links} link{e.links === 1 ? "" : "s"}
              </span>
              {!e.findings.length && <CircleCheck className="size-3.5 text-[#17b26a]" aria-label="Nothing to fix" />}
              <Button size="xs" variant="ghost" className="ml-auto" onClick={() => setHtml(html === i ? null : i)}>
                <Code /> {html === i ? "Hide HTML" : "HTML"}
              </Button>
            </div>
            {e.findings.length > 0 && <Findings items={e.findings} />}
            {html === i && <pre className="max-h-48 overflow-auto rounded bg-muted px-2 py-1.5 text-[11px] whitespace-pre-wrap break-all">{e.html}</pre>}
          </li>
        ))}
      </ul>
    </div>
  )
}

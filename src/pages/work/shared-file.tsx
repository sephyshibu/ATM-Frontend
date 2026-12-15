import { Download, Loader2 } from "lucide-react"
import { useEffect } from "react"
import { useParams } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { useApi } from "@/lib/api"
import { PublicShell } from "@/pages/booking/book-page"

// A file link from a reply ATM sent (no sign-in). The token in the address is the key; the server checks it and
// answers with a 5-minute download link, which starts the download straight away.

export function SharedFilePage() {
  const { token = "" } = useParams()
  const f = useApi<{ fileName: string; url: string }>(`/work/shared-files/${encodeURIComponent(token)}`)

  useEffect(() => {
    if (f.data) {
      document.title = f.data.fileName
      window.location.href = f.data.url
    }
  }, [f.data])

  return (
    <PublicShell>
      <div className="flex flex-col items-center gap-3 p-10 text-center">
        {f.error ? (
          <>
            <h1 className="text-lg font-semibold">This file isn't available</h1>
            <p className="text-sm text-muted-foreground">{f.error}</p>
          </>
        ) : !f.data ? (
          <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : (
          <>
            <h1 className="text-lg font-semibold">{f.data.fileName}</h1>
            <p className="text-sm text-muted-foreground">Your download should start. If it doesn't, use the button.</p>
            <Button asChild>
              <a href={f.data.url}>
                <Download /> Download
              </a>
            </Button>
            <p className="text-xs text-muted-foreground">Each time you open the link, the button works for 5 minutes.</p>
          </>
        )}
      </div>
    </PublicShell>
  )
}

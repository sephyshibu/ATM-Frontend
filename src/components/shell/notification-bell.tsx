import { Bell, CheckCheck } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { api } from "@/lib/api"
import { whenLabel, type AppNotification } from "@/lib/work"
import { cn } from "@/lib/utils"

// The bell in the header: how many notifications are unread (checked every minute), and the latest ones.

export function NotificationBell() {
  const navigate = useNavigate()
  const [unread, setUnread] = useState(0)
  const [items, setItems] = useState<AppNotification[] | null>(null)
  const [open, setOpen] = useState(false)

  const count = useCallback(async () => {
    const r = await api.get<{ unread: number }>("/work/notifications/unread").catch(() => null)
    if (r) setUnread(r.unread)
  }, [])
  useEffect(() => {
    void count()
    const t = window.setInterval(() => void count(), 60_000)
    return () => window.clearInterval(t)
  }, [count])

  const load = async () => {
    const r = await api.get<{ unread: number; items: AppNotification[] }>("/work/notifications").catch(() => null)
    if (r) {
      setItems(r.items.slice(0, 12))
      setUnread(r.unread)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) void load()
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `${unread} unread notifications` : "Notifications"}>
          <Bell />
          {unread > 0 && <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d92d20] px-1 text-[10px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          {unread > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await api.post("/work/notifications/read").catch(() => null)
                void load()
              }}
            >
              <CheckCheck /> Mark all read
            </Button>
          )}
        </div>
        {!items ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">Loading…</p>
        ) : !items.length ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="max-h-96 divide-y overflow-auto">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={cn("flex w-full flex-col gap-0.5 px-3 py-2 text-left hover:bg-muted/60", !n.readAt && "bg-primary/5")}
                  onClick={async () => {
                    await api.post(`/work/notifications/${n.id}/read`).catch(() => null)
                    setOpen(false)
                    void count()
                    navigate(n.link ?? "/my-day")
                  }}
                >
                  <span className="flex items-start gap-2 text-sm font-medium">
                    {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden />}
                    {n.title}
                  </span>
                  <span className="text-xs text-muted-foreground">{whenLabel(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t px-3 py-2">
          <Button
            size="sm"
            variant="ghost"
            className="w-full"
            onClick={() => {
              setOpen(false)
              navigate("/my-day")
            }}
          >
            Open My day
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

import { CheckCheck } from "lucide-react"
import { Link, Navigate } from "react-router-dom"

import { EmptyState } from "@/components/common/empty-state"
import { Button } from "@/components/ui/button"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import { whenLabel, type AppNotification, type MyDay } from "@/lib/work"
import { cn } from "@/lib/utils"

import { Card } from "../records/shared"
import { LoadError, Loading } from "../settings/shared"
import { DraftRow, TaskRow } from "./parts"

// My day: the tasks given to me, the replies waiting for my approval, my own reply drafts, the tasks I set, and my
// notifications.

export function MyDayPage() {
  const { can } = useSession()
  const allowed = can("records.view") || can("work.tasks") || can("outreach.handle_replies")
  const day = useApi<MyDay>(allowed ? "/work/my-day" : null)
  const notes = useApi<{ unread: number; items: AppNotification[] }>("/work/notifications")
  if (!allowed) return <Navigate to="/no-access" replace />
  if (day.error) return <LoadError message={day.error} retry={day.reload} />
  if (!day.data) return <Loading />
  const d = day.data
  const reload = () => {
    void day.reload()
    void notes.reload()
  }
  const openMine = d.myTasks.filter((t) => t.status === "open")
  const doneMine = d.myTasks.filter((t) => t.status !== "open")

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">My day</h1>
        <p className="text-sm text-muted-foreground">Your tasks, the replies waiting for you, and what's changed.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          {d.canApprove && (
            <Card title="Replies to approve" count={d.toApprove.length}>
              {!d.toApprove.length ? (
                <EmptyState size="sm" bordered={false}>Nothing waiting. Replies written in the CRM come here before lemlist sends them.</EmptyState>
              ) : (
                <ul className="divide-y">
                  {d.toApprove.map((x) => (
                    <DraftRow key={x.id} draft={x} brandLink review onChanged={reload} />
                  ))}
                </ul>
              )}
            </Card>
          )}
          <Card title="My tasks" count={openMine.length}>
            {!d.myTasks.length ? (
              <EmptyState size="sm" bordered={false}>No tasks for you.</EmptyState>
            ) : (
              <ul className="divide-y">
                {[...openMine, ...doneMine].map((t) => (
                  <TaskRow key={t.id} task={t} brandLink onChanged={reload} />
                ))}
              </ul>
            )}
          </Card>
          {d.myDrafts.length > 0 && (
            <Card title="My replies" count={d.myDrafts.length}>
              <ul className="divide-y">
                {d.myDrafts.map((x) => (
                  <DraftRow key={x.id} draft={x} brandLink onChanged={reload} />
                ))}
              </ul>
            </Card>
          )}
          {d.setByMe.length > 0 && (
            <Card title="Tasks I set" count={d.setByMe.filter((t) => t.status === "open").length}>
              <ul className="divide-y">
                {d.setByMe.map((t) => (
                  <TaskRow key={t.id} task={t} brandLink onChanged={reload} />
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Card
          title="Notifications"
          count={notes.data?.unread}
          action={
            notes.data?.unread ? (
              <Button size="sm" variant="ghost" onClick={async () => (await api.post("/work/notifications/read").catch(() => null)) && void notes.reload()}>
                <CheckCheck /> Mark all read
              </Button>
            ) : undefined
          }
        >
          {notes.error ? (
            <LoadError message={notes.error} retry={notes.reload} />
          ) : !notes.data ? (
            <Loading />
          ) : !notes.data.items.length ? (
            <EmptyState size="sm" bordered={false}>Nothing yet.</EmptyState>
          ) : (
            <ul className="divide-y">
              {notes.data.items.map((n) => (
                <li key={n.id} className={cn("flex flex-col gap-0.5 px-4 py-3", !n.readAt && "bg-primary/5")}>
                  <span className="flex items-start gap-2 text-sm font-medium">
                    {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                    {n.link ? (
                      <Link to={n.link} className="hover:underline" onClick={() => void api.post(`/work/notifications/${n.id}/read`).catch(() => null)}>
                        {n.title}
                      </Link>
                    ) : (
                      n.title
                    )}
                  </span>
                  {n.body && <span className="text-xs whitespace-pre-wrap text-muted-foreground">{n.body}</span>}
                  <span className="text-xs text-muted-foreground">{whenLabel(n.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}

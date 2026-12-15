import { ArrowDownLeft, ArrowUpRight, ListPlus, RefreshCw, Reply } from "lucide-react"
import { useState } from "react"

import { EmptyState } from "@/components/common/empty-state"
import { Button } from "@/components/ui/button"
import { useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import { whenLabel, type Conversation, type ThreadMessage, type WorkTask } from "@/lib/work"
import { cn } from "@/lib/utils"

import { Card } from "../records/shared"
import { LoadError, Loading } from "../settings/shared"
import { DraftDialog, DraftRow, TaskDialog, TaskRow } from "./parts"

// A brand's Conversation tab: every email sent to its contact and every reply, as in lemlist, with the tasks found in
// the replies and the replies written in the CRM. A reply with no task needs nothing here: the reply buttons on the
// Lead card work as before.

const excerpt = (t: string) => (t.length > 400 ? `${t.slice(0, 400)}…` : t)

export function ConversationTab({ brandId, brandName }: { brandId: string; brandName: string }) {
  const c = useApi<Conversation>(`/work/brands/${brandId}/conversation`)
  const { can } = useSession()
  const [taskFrom, setTaskFrom] = useState<ThreadMessage | "new" | null>(null)
  const [draftFor, setDraftFor] = useState<{ message?: ThreadMessage; task?: WorkTask } | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  if (c.error) return <LoadError message={c.error} retry={c.reload} />
  if (!c.data) return <Loading />
  const d = c.data
  const tasksFor = (m: ThreadMessage) => d.tasks.filter((t) => t.sourceActivityId === m.id)
  const openTasks = d.tasks.filter((t) => t.status === "open").length
  const canTask = can("outreach.handle_replies")

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card
        title="Conversation"
        count={d.messages.length}
        action={
          <Button size="sm" variant="ghost" onClick={() => void c.reload()}>
            <RefreshCw /> Refresh
          </Button>
        }
      >
        {!d.lemlistConnected ? (
          <EmptyState size="sm" bordered={false}>lemlist isn't connected, so the conversation can't be shown.</EmptyState>
        ) : d.error ? (
          <p className="px-4 py-3 text-sm text-[#b42318]">lemlist couldn't be read: {d.error}</p>
        ) : !d.messages.length ? (
          <EmptyState size="sm" bordered={false}>No emails with {brandName} yet. They show here once the outreach goes to lemlist.</EmptyState>
        ) : (
          <ol className="flex flex-col gap-3 p-4">
            {d.messages.map((m) => {
              const reply = m.kind === "reply"
              const long = m.text.length > 400
              const shown = open.has(m.id) || !long ? m.text : excerpt(m.text)
              const linked = tasksFor(m)
              return (
                <li key={m.id} className={cn("flex flex-col gap-1.5 rounded-lg border px-3 py-2.5", reply ? "mr-6 border-[#b2ddff] bg-[#eff8ff]/60 dark:bg-[#175cd3]/10" : "ml-6 bg-card")}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                    {reply ? <ArrowDownLeft className="size-3.5 text-[#175cd3]" aria-hidden /> : <ArrowUpRight className="size-3.5" aria-hidden />}
                    <span className="font-medium text-foreground">{reply ? `Reply from ${m.from}` : `Sent by ${m.fromName ?? m.from}`}</span>
                    {!reply && m.step && <span>· email {m.step}</span>}
                    <span className="ml-auto">{whenLabel(m.at)}</span>
                  </div>
                  {m.subject && <p className="text-sm font-medium">{m.subject}</p>}
                  <p className="text-sm whitespace-pre-wrap">{shown}</p>
                  {long && (
                    <button type="button" className="self-start text-xs text-primary hover:underline" onClick={() => setOpen((s) => new Set(s.has(m.id) ? [...s].filter((x) => x !== m.id) : [...s, m.id]))}>
                      {open.has(m.id) ? "Show less" : "Show the whole email"}
                    </button>
                  )}
                  {(reply || canTask || linked.length > 0) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {linked.length > 0 && <span className="text-xs text-muted-foreground">{linked.length === 1 ? `1 task from this ${reply ? "reply" : "email"}` : `${linked.length} tasks from this ${reply ? "reply" : "email"}`}</span>}
                      <span className="ml-auto flex gap-1.5">
                        {canTask && (
                          <Button size="sm" variant="outline" onClick={() => setTaskFrom(m)}>
                            <ListPlus /> Add a task
                          </Button>
                        )}
                        {canTask && (
                          <Button size="sm" variant="outline" onClick={() => setDraftFor({ message: m })}>
                            <Reply /> {reply ? "Draft a reply" : "Write a follow-up"}
                          </Button>
                        )}
                      </span>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </Card>

      <div className="flex flex-col gap-4">
        <Card
          title="Tasks"
          count={openTasks}
          action={
            canTask ? (
              <Button size="sm" variant="ghost" onClick={() => setTaskFrom("new")}>
                <ListPlus /> Add a task
              </Button>
            ) : undefined
          }
        >
          {!d.tasks.length ? (
            <EmptyState size="sm" bordered={false}>
              No tasks. If a reply asks for something, add a task from it; otherwise the reply buttons on the Lead card are all that's needed.
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {d.tasks.map((t) => (
                <TaskRow key={t.id} task={t} onChanged={() => void c.reload()} onDraft={(task) => setDraftFor({ task })} />
              ))}
            </ul>
          )}
        </Card>
        <Card title="Replies written here" count={d.drafts.length}>
          {!d.drafts.length ? (
            <EmptyState size="sm" bordered={false}>None yet. A reply written here is checked by an approver, then sent in the lemlist thread.</EmptyState>
          ) : (
            <ul className="divide-y">
              {d.drafts.map((x) => (
                <DraftRow key={x.id} draft={x} review={can("outreach.approve_batch")} onChanged={() => void c.reload()} />
              ))}
            </ul>
          )}
        </Card>
      </div>

      {taskFrom && (
        <TaskDialog
          brandId={brandId}
          source={taskFrom === "new" ? null : { activityId: taskFrom.id, excerpt: excerpt(taskFrom.text) }}
          onClose={() => setTaskFrom(null)}
          onSaved={() => {
            setTaskFrom(null)
            void c.reload()
          }}
        />
      )}
      {draftFor && (
        <DraftDialog
          brandId={brandId}
          brandName={brandName}
          task={draftFor.task ? { id: draftFor.task.id, title: draftFor.task.title } : null}
          replyTo={
            draftFor.message
              ? { activityId: draftFor.message.id, excerpt: excerpt(draftFor.message.text) }
              : draftFor.task?.sourceActivityId
                ? { activityId: draftFor.task.sourceActivityId, excerpt: draftFor.task.sourceExcerpt ?? "" }
                : null
          }
          onClose={() => setDraftFor(null)}
          onSaved={() => {
            setDraftFor(null)
            void c.reload()
          }}
        />
      )}
    </div>
  )
}

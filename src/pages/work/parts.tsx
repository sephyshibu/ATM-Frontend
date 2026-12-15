import { Check, CircleAlert, Download, Loader2, Paperclip, Pencil, RotateCcw, Send, Trash2, X } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router-dom"

import { Chip } from "@/components/common/chip"
import { Field } from "@/components/common/form"
import { SearchPick } from "@/components/common/search-pick"
import { AMBER, BLUE, GREEN, MUTED, RED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { useSession } from "@/lib/session"
import { Checkbox } from "@/components/ui/checkbox"
import { DRAFT_STATUS, todayIso, whenLabel, type DraftFile, type ReplyDraft, type WorkPerson, type WorkTask } from "@/lib/work"

import { attempt } from "../settings/shared"

// The pieces shared by a brand's Conversation tab and My day: a task row, a draft row and their dialogs.

const DRAFT_TONE = { draft: MUTED, pending: AMBER, sent: GREEN, rejected: RED, failed: RED } as const

// ---------------------------------------------------------------- Task dialog (new or edit)

export function TaskDialog({
  brandId,
  task,
  source,
  onClose,
  onSaved,
}: {
  brandId: string
  task?: WorkTask | null
  /** The reply it comes from (new tasks only). */
  source?: { activityId: string; excerpt: string } | null
  onClose: () => void
  onSaved: () => void
}) {
  const people = useApi<WorkPerson[]>("/work/people")
  const { me } = useSession()
  const [title, setTitle] = useState(task?.title ?? "")
  const [details, setDetails] = useState(task?.details ?? (source ? `From the reply: "${source.excerpt}"` : ""))
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? me?.id ?? "")
  const [dueDate, setDueDate] = useState(task?.dueDate ?? "")
  const [busy, setBusy] = useState(false)
  const options = (people.data ?? []).map((p) => ({ value: p.id, label: p.name, hint: p.email }))
  const save = async () => {
    setBusy(true)
    const body = { title, details, assigneeId: assigneeId || null, dueDate: dueDate || null }
    const ok = await attempt(
      () => (task ? api.post(`/work/tasks/${task.id}/update`, body) : api.post("/work/tasks", { ...body, brandId, sourceActivityId: source?.activityId ?? null, sourceExcerpt: source?.excerpt ?? null })),
      task ? "Task saved." : "Task added. The assignee has been notified.",
    )
    setBusy(false)
    if (ok) onSaved()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogTitle>{task ? "Change the task" : "Add a task"}</DialogTitle>
        <DialogDescription>{task ? "Changing who it's for notifies them." : "The person it's for is notified here and by email. You're notified when it's done."}</DialogDescription>
        <div className="flex flex-col gap-3">
          <Field label="What needs doing">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Send the Singapore distributor list" autoFocus />
          </Field>
          <Field label="Details">
            <Textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={4} maxLength={5000} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="For">
              <SearchPick options={options} value={assigneeId} onChange={setAssigneeId} placeholder="Pick a person" aria-label="Assignee" />
            </Field>
            <Field label="Due">
              <Input type="date" min={todayIso()} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || title.trim().length < 2} onClick={() => void save()}>
            {busy && <Loader2 className="animate-spin" />}
            {task ? "Save" : "Add the task"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Note dialog (done, cancel, send back)

export function NoteDialog({ title, description, confirm, placeholder, destructive, onClose, onConfirm }: { title: string; description: string; confirm: string; placeholder: string; destructive?: boolean; onClose: () => void; onConfirm: (note: string) => Promise<unknown> }) {
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder={placeholder} autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await onConfirm(note.trim())
              setBusy(false)
            }}
          >
            {busy && <Loader2 className="animate-spin" />}
            {confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Task row

export function TaskRow({ task: t, brandLink, onChanged, onDraft, onPage }: { task: WorkTask; brandLink?: boolean; onChanged: () => void; onDraft?: (t: WorkTask) => void; onPage?: boolean }) {
  const { me, can } = useSession()
  const [editing, setEditing] = useState(false)
  const [closing, setClosing] = useState<"done" | "cancel" | null>(null)
  const mine = t.assigneeId === me?.id
  const canDone = t.status === "open" && (mine || t.createdBy?.id === me?.id || can("outreach.handle_replies"))
  const overdue = t.status === "open" && t.dueDate && t.dueDate < todayIso()
  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
          {onPage ? (
            <span className={t.status === "done" ? "font-medium text-muted-foreground line-through" : "font-medium"}>{t.title}</span>
          ) : (
            <Link to={`/tasks/${t.id}`} className={t.status === "done" ? "font-medium text-muted-foreground line-through hover:underline" : "font-medium hover:underline"}>
              {t.title}
            </Link>
          )}
          <span className="text-xs text-muted-foreground">
            {brandLink && t.brand && (
              <>
                {can("records.view") ? (
                  <Link to={`/records/brands/${t.brand.id}?tab=conversation`} className="text-primary hover:underline">
                    {t.brand.name}
                  </Link>
                ) : (
                  <span className="text-foreground">{t.brand.name}</span>
                )}
                {" · "}
              </>
            )}
            For {t.assignee ? (mine ? "you" : t.assignee.name) : "nobody yet"} · set by {t.createdBy?.id === me?.id ? "you" : (t.createdBy?.name ?? "someone")}
            {t.dueDate && ` · due ${t.dueDate}`}
          </span>
          {t.details && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{t.details}</p>}
          {t.status === "done" && (
            <span className="text-xs text-muted-foreground">
              Done by {t.doneBy?.id === me?.id ? "you" : (t.doneBy?.name ?? "someone")} {whenLabel(t.doneAt)}
              {t.doneNote ? `: ${t.doneNote}` : ""}
            </span>
          )}
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          {t.status === "done" ? <Chip tone={GREEN}>Done</Chip> : overdue ? <Chip tone={RED}>Overdue</Chip> : <Chip tone={BLUE}>Open</Chip>}
          {!onPage && t.status === "open" && (mine || can("outreach.handle_replies")) && (
            <Button size="sm" variant="outline" asChild>
              <Link to={`/tasks/${t.id}`}>Open the task</Link>
            </Button>
          )}
          {t.status === "open" && onDraft && (mine || can("outreach.handle_replies")) && t.brandId && (
            <Button size="sm" variant="outline" onClick={() => onDraft(t)}>
              <Send /> Draft the reply
            </Button>
          )}
          {canDone && (
            <Button size="sm" onClick={() => setClosing("done")}>
              <Check /> Mark done
            </Button>
          )}
          {t.status === "open" && can("outreach.handle_replies") && (
            <>
              <Button size="icon" variant="ghost" className="size-8" aria-label="Change the task" onClick={() => setEditing(true)}>
                <Pencil />
              </Button>
              <Button size="icon" variant="ghost" className="size-8" aria-label="Cancel the task" onClick={() => setClosing("cancel")}>
                <X />
              </Button>
            </>
          )}
          {t.status === "done" && can("outreach.handle_replies") && (
            <Button size="sm" variant="ghost" onClick={async () => (await attempt(() => api.post(`/work/tasks/${t.id}/reopen`), "Task reopened.")) && onChanged()}>
              <RotateCcw /> Reopen
            </Button>
          )}
        </span>
      </div>
      {editing && t.brandId && (
        <TaskDialog
          brandId={t.brandId}
          task={t}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            onChanged()
          }}
        />
      )}
      {closing === "done" && (
        <NoteDialog
          title={`Mark "${t.title}" done?`}
          description="Whoever set it is notified, here and by email."
          confirm="Mark done"
          placeholder="What was done (optional)"
          onClose={() => setClosing(null)}
          onConfirm={async (note) => {
            if (await attempt(() => api.post(`/work/tasks/${t.id}/done`, { note: note || undefined }), "Done. They've been notified.")) {
              setClosing(null)
              onChanged()
            }
          }}
        />
      )}
      {closing === "cancel" && (
        <NoteDialog
          title={`Cancel "${t.title}"?`}
          description="The person it's for is told it's no longer needed."
          confirm="Cancel the task"
          placeholder="Why (optional)"
          destructive
          onClose={() => setClosing(null)}
          onConfirm={async (note) => {
            if (await attempt(() => api.post(`/work/tasks/${t.id}/cancel`, { note: note || undefined }), "Task cancelled.")) {
              setClosing(null)
              onChanged()
            }
          }}
        />
      )}
    </li>
  )
}

// ---------------------------------------------------------------- Draft dialog (write or change)

export function DraftDialog({
  brandId,
  brandName,
  draft,
  task,
  replyTo,
  files,
  onClose,
  onSaved,
}: {
  brandId: string
  brandName: string
  draft?: ReplyDraft | null
  task?: { id: string; title: string } | null
  /** The task's files to choose from (a new reply starts with all of them). */
  files?: DraftFile[]
  /** The email it answers; none = the latest in the thread. */
  replyTo?: { activityId: string; excerpt: string } | null
  onClose: () => void
  onSaved: () => void
}) {
  const [message, setMessage] = useState(draft?.message ?? "")
  const choices = draft ? draft.taskFiles : (files ?? [])
  const [chosen, setChosen] = useState<string[]>(draft ? draft.fileIds.filter((x) => choices.some((f) => f.id === x)) : choices.map((f) => f.id))
  const [busy, setBusy] = useState(false)
  const save = async (submit: boolean) => {
    setBusy(true)
    const saved = await attempt(() =>
      draft
        ? api.post<ReplyDraft>(`/work/drafts/${draft.id}/update`, { message, fileIds: chosen })
        : api.post<ReplyDraft>("/work/drafts", { brandId, taskId: task?.id ?? null, replyToActivityId: replyTo?.activityId ?? null, message, fileIds: chosen }),
    )
    if (saved && submit) {
      const ok = await attempt(() => api.post(`/work/drafts/${saved.id}/submit`), "Sent for approval. Approvers have been notified.")
      setBusy(false)
      if (ok) onSaved()
      return
    }
    setBusy(false)
    if (saved) onSaved()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogTitle>Reply to {brandName}</DialogTitle>
        <DialogDescription>
          It goes in the same lemlist thread, from the mailbox that sent the outreach, once someone who approves sends it.
          {task && ` For the task "${task.title}".`}
        </DialogDescription>
        {replyTo && <p className="rounded-md border-l-2 bg-muted/40 px-3 py-2 text-xs whitespace-pre-wrap text-muted-foreground">{replyTo.excerpt}</p>}
        {draft?.status === "rejected" && draft.reviewNote && (
          <p className="flex items-start gap-1.5 rounded-md border border-[#fecdca] bg-[#fef3f2] px-3 py-2 text-sm text-[#b42318]">
            <CircleAlert className="mt-0.5 size-4 shrink-0" /> Sent back: {draft.reviewNote}
          </p>
        )}
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={10} maxLength={20000} placeholder="Write the reply. A blank line starts a new paragraph." autoFocus />
        {choices.length > 0 && (
          <fieldset className="flex flex-col gap-1.5 rounded-md border px-3 py-2">
            <legend className="px-1 text-xs font-medium text-muted-foreground">Files to send with it</legend>
            {choices.map((f) => (
              <label key={f.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={chosen.includes(f.id)} onCheckedChange={(v) => setChosen((c) => (v ? [...c, f.id] : c.filter((x) => x !== f.id)))} />
                <Paperclip className="size-3.5 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{f.fileName}</span>
                <span className="text-xs text-muted-foreground">{f.label}</span>
              </label>
            ))}
            <p className="text-xs text-muted-foreground">lemlist can't attach files, so each one goes in the email as a private download link (works for 30 days).</p>
          </fieldset>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="outline" disabled={busy || message.trim().length < 2} onClick={() => void save(false)}>
            Save the draft
          </Button>
          <Button disabled={busy || message.trim().length < 2} onClick={() => void save(true)}>
            {busy ? <Loader2 className="animate-spin" /> : <Send />} Send for approval
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Draft row

export function DraftRow({ draft: d, brandLink, review, onChanged }: { draft: ReplyDraft; brandLink?: boolean; review?: boolean; onChanged: () => void }) {
  const { me, can } = useSession()
  const [editing, setEditing] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const mine = d.author?.id === me?.id
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium">
            Reply{brandLink && d.brand ? " to " : ""}
            {brandLink && d.brand && (
              <Link to={d.taskId ? `/tasks/${d.taskId}` : can("records.view") ? `/records/brands/${d.brand.id}?tab=conversation` : "/my-day"} className="text-primary hover:underline">
                {d.brand.name}
              </Link>
            )}
            {d.task && <span className="font-normal text-muted-foreground"> · for "{d.task.title}"</span>}
          </span>
          <span className="text-xs text-muted-foreground">
            By {mine ? "you" : (d.author?.name ?? "someone")} · {whenLabel(d.updatedAt)}
            {d.status === "sent" && ` · sent ${whenLabel(d.sentAt)}${d.sentTo ? ` to ${d.sentTo}` : ""}${d.reviewedBy ? `, approved by ${d.reviewedBy.id === me?.id ? "you" : d.reviewedBy.name}` : ""}`}
          </span>
        </div>
        <Chip tone={DRAFT_TONE[d.status]}>{DRAFT_STATUS[d.status]}</Chip>
      </div>
      <p className="max-h-60 overflow-auto rounded-md bg-muted/40 px-3 py-2 text-sm whitespace-pre-wrap">{d.message}</p>
      {d.files.length > 0 && (
        <ul className="flex flex-col gap-1">
          {d.files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 text-sm">
              <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left hover:underline"
                onClick={async () => {
                  const r = await attempt(() => api.get<{ url: string }>(`/work/files/${f.id}/download`))
                  if (r) window.location.href = r.url
                }}
              >
                {f.fileName}
              </button>
              <span className="text-xs text-muted-foreground">{f.label}</span>
              <Download className="size-3.5 text-muted-foreground" aria-hidden />
            </li>
          ))}
        </ul>
      )}
      {d.status !== "sent" && d.taskFiles.length > d.files.length && (
        <p className="text-xs text-[#93370d]">
          {d.taskFiles.length - d.files.length === 1 ? "1 file on the task isn't going with this reply" : `${d.taskFiles.length - d.files.length} files on the task aren't going with this reply`}
          {d.status === "pending" ? " (it was attached after the reply, or left unticked). To add it, send the reply back; its author ticks it and sends it again." : ". Edit the reply to tick it."}
        </p>
      )}
      {d.missingFiles > 0 && <p className="text-xs text-[#b42318]">{d.missingFiles === 1 ? "A file chosen for this reply was removed from the task." : `${d.missingFiles} files chosen for this reply were removed from the task.`} {d.status === "pending" ? "Send it back so the files can be chosen again." : "Edit it to choose the files again."}</p>}
      {d.status === "rejected" && d.reviewNote && <p className="text-xs text-[#b42318]">Sent back by {d.reviewedBy?.name ?? "an approver"}: {d.reviewNote}</p>}
      {d.status === "failed" && d.error && <p className="text-xs text-[#b42318]">{d.error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {mine && ["draft", "rejected", "failed"].includes(d.status) && (
          <>
            <Button size="sm" variant="ghost" onClick={async () => (await attempt(() => api.post(`/work/drafts/${d.id}/discard`), "Draft discarded.")) && onChanged()}>
              <Trash2 /> Discard
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
            <Button size="sm" onClick={async () => (await attempt(() => api.post(`/work/drafts/${d.id}/submit`), "Sent for approval.")) && onChanged()}>
              <Send /> Send for approval
            </Button>
          </>
        )}
        {review && d.status === "pending" && (
          <>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setRejecting(true)}>
              Send back
            </Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                const ok = await attempt(() => api.post(`/work/drafts/${d.id}/approve`), "Approved and sent in the lemlist thread.")
                setBusy(false)
                if (ok) onChanged()
              }}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Send />} Approve and send
            </Button>
          </>
        )}
      </div>
      {editing && d.brand && (
        <DraftDialog
          brandId={d.brandId}
          brandName={d.brand.name}
          draft={d}
          task={d.task}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            onChanged()
          }}
        />
      )}
      {rejecting && (
        <NoteDialog
          title="Send the reply back?"
          description="Its author is told why, and can change it and send it again."
          confirm="Send back"
          placeholder="What to change"
          onClose={() => setRejecting(false)}
          onConfirm={async (note) => {
            if (await attempt(() => api.post(`/work/drafts/${d.id}/reject`, { note: note || undefined }), "Sent back to its author.")) {
              setRejecting(false)
              onChanged()
            }
          }}
        />
      )}
    </li>
  )
}

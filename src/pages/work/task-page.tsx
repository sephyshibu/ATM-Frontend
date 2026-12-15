import { ArrowDownLeft, ArrowLeft, ArrowUpRight, Download, ExternalLink, FileText, Paperclip, RefreshCw, Trash2, Upload } from "lucide-react"
import { useRef, useState } from "react"
import { Link, useParams } from "react-router-dom"

import { Chip } from "@/components/common/chip"
import { EmptyState } from "@/components/common/empty-state"
import { showToast } from "@/components/common/toast"
import { BLUE, MUTED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { api, useApi } from "@/lib/api"
import { whenLabel, type TaskFile, type TaskPageData, type ThreadMessage } from "@/lib/work"
import { cn } from "@/lib/utils"

import { Card } from "../records/shared"
import { attempt, LoadError, Loading } from "../settings/shared"
import { DraftDialog, DraftRow, TaskRow } from "./parts"

// One task on one page: what to do, the brand in brief (read only), the lemlist conversation, the reply written for
// it and its files. Nothing to scroll past: the task and its actions are at the top, the conversation beside them.
// Someone who can only do tasks sees this page and My day, nothing else.

const words = (s: string | null) => (s ? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "")
const size = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

export function TaskPage() {
  const { id = "" } = useParams()
  const p = useApi<TaskPageData>(`/work/tasks/${id}`)
  const [drafting, setDrafting] = useState(false)
  if (p.error) return <LoadError message={p.error} retry={p.reload} />
  if (!p.data) return <Loading />
  const d = p.data
  const t = d.task
  const reload = () => void p.reload()
  const source = t.sourceActivityId ? d.conversation.messages.find((m) => m.id === t.sourceActivityId) : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" asChild>
          <Link to="/my-day">
            <ArrowLeft /> My day
          </Link>
        </Button>
        {d.brand && (
          <span className="text-sm text-muted-foreground">
            Task for <span className="font-medium text-foreground">{d.brand.name}</span>
          </span>
        )}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Left: the task, the reply for it, its files. */}
        <div className="flex flex-col gap-4">
          <Card title="Task">
            <ul className="-m-4">
              <TaskRow task={t} onPage onChanged={reload} onDraft={d.can.draft ? () => setDrafting(true) : undefined} />
            </ul>
            {t.sourceExcerpt && (
              <div className="mt-4 rounded-md border-l-2 border-[#175cd3] bg-muted/40 px-3 py-2">
                <p className="text-xs font-medium text-muted-foreground">From the reply{source ? ` of ${whenLabel(source.at)}` : ""}</p>
                <p className="line-clamp-6 text-sm whitespace-pre-wrap">{t.sourceExcerpt}</p>
              </div>
            )}
          </Card>

          <Card title="Reply for this task" count={d.drafts.length}>
            {!d.drafts.length ? (
              <EmptyState size="sm" bordered={false}>
                {d.can.draft ? "Write the reply here. An approver checks it, then lemlist sends it in the same email thread." : "No reply written yet."}
              </EmptyState>
            ) : (
              <ul className="-m-4 divide-y">
                {d.drafts.map((x) => (
                  <DraftRow key={x.id} draft={x} review={d.can.approve} onChanged={reload} />
                ))}
              </ul>
            )}
          </Card>

          <FilesCard taskId={t.id} files={d.files} types={d.fileTypes} maxMb={d.maxFileMb} canAttach={d.can.attach} onChanged={reload} />
        </div>

        {/* Right: the brand in brief and the conversation. */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-4">
          {d.brand && (
            <Card
              title="Brand"
              action={
                d.brand.canOpen ? (
                  <Button size="sm" variant="ghost" asChild>
                    <Link to={`/records/brands/${d.brand.id}`}>
                      <ExternalLink /> Open the brand
                    </Link>
                  </Button>
                ) : undefined
              }
            >
              <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Brand</dt>
                <dd className="font-medium">{d.brand.name}</dd>
                {d.brand.domain && (
                  <>
                    <dt className="text-muted-foreground">Website</dt>
                    <dd className="break-all">{d.brand.domain}</dd>
                  </>
                )}
                <dt className="text-muted-foreground">Stage</dt>
                <dd className="flex flex-wrap items-center gap-1.5">
                  {d.brand.stage ? <Chip tone={BLUE}>{words(d.brand.stage)}</Chip> : <Chip tone={MUTED}>No open lead</Chip>}
                  {d.brand.lane && <Chip tone={MUTED}>{words(d.brand.lane)}</Chip>}
                  {d.brand.pipeline && <span className="text-xs text-muted-foreground">{d.brand.pipeline}</span>}
                </dd>
                {d.brand.contact && (
                  <>
                    <dt className="text-muted-foreground">Contact</dt>
                    <dd>
                      {d.brand.contact.name}
                      {d.brand.contact.jobTitle && <span className="text-muted-foreground"> · {d.brand.contact.jobTitle}</span>}
                      {d.brand.contact.email && <span className="block text-xs break-all text-muted-foreground">{d.brand.contact.email}</span>}
                    </dd>
                  </>
                )}
              </dl>
            </Card>
          )}
          <Card
            title="Conversation"
            count={d.conversation.messages.length}
            action={
              <Button size="sm" variant="ghost" onClick={reload}>
                <RefreshCw /> Refresh
              </Button>
            }
          >
            {d.conversation.error ? (
              <p className="text-sm text-[#b42318]">lemlist couldn't be read: {d.conversation.error}</p>
            ) : !d.conversation.messages.length ? (
              <EmptyState size="sm" bordered={false}>No emails with this brand yet.</EmptyState>
            ) : (
              <Thread messages={d.conversation.messages} highlight={t.sourceActivityId} />
            )}
          </Card>
        </div>
      </div>

      {drafting && d.brand && (
        <DraftDialog
          brandId={d.brand.id}
          brandName={d.brand.name}
          task={{ id: t.id, title: t.title }}
          replyTo={t.sourceActivityId ? { activityId: t.sourceActivityId, excerpt: t.sourceExcerpt ?? "" } : null}
          files={d.files.map((f) => ({ id: f.id, fileName: f.fileName, label: f.label, sizeBytes: f.sizeBytes }))}
          onClose={() => setDrafting(false)}
          onSaved={() => {
            setDrafting(false)
            reload()
          }}
        />
      )}
    </div>
  )
}

/** The emails, newest at the bottom, in a box of its own height; the reply the task came from is marked. */
function Thread({ messages, highlight }: { messages: ThreadMessage[]; highlight: string | null }) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  return (
    <ol className="-m-4 flex max-h-[70vh] flex-col gap-3 overflow-y-auto p-4">
      {messages.map((m) => {
        const reply = m.kind === "reply"
        const long = m.text.length > 400
        const shown = open.has(m.id) || !long ? m.text : `${m.text.slice(0, 400)}…`
        return (
          <li key={m.id} className={cn("flex flex-col gap-1.5 rounded-lg border px-3 py-2.5", reply ? "mr-6 border-[#b2ddff] bg-[#eff8ff]/60 dark:bg-[#175cd3]/10" : "ml-6 bg-card", m.id === highlight && "ring-2 ring-[#175cd3]/40")}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              {reply ? <ArrowDownLeft className="size-3.5 text-[#175cd3]" aria-hidden /> : <ArrowUpRight className="size-3.5" aria-hidden />}
              <span className="font-medium text-foreground">{reply ? `Reply from ${m.from}` : `Sent by ${m.fromName ?? m.from}`}</span>
              {m.id === highlight && <span className="text-[#175cd3]">· this task's reply</span>}
              <span className="ml-auto">{whenLabel(m.at)}</span>
            </div>
            {m.subject && <p className="text-sm font-medium">{m.subject}</p>}
            <p className="text-sm whitespace-pre-wrap">{shown}</p>
            {long && (
              <button type="button" className="self-start text-xs text-primary hover:underline" onClick={() => setOpen((s) => new Set(s.has(m.id) ? [...s].filter((x) => x !== m.id) : [...s, m.id]))}>
                {open.has(m.id) ? "Show less" : "Show the whole email"}
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function FilesCard({ taskId, files, types, maxMb, canAttach, onChanged }: { taskId: string; files: TaskFile[]; types: string[]; maxMb: number; canAttach: boolean; onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<{ name: string; share: number } | null>(null)
  const [dragging, setDragging] = useState(false)

  const send = async (list: FileList | File[]) => {
    for (const file of Array.from(list)) {
      const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? ""
      if (!types.includes(ext)) {
        showToast(`${file.name}: this type can't be attached (PDF, Word, Excel, PowerPoint, CSV, text, PNG or JPEG).`, "warning")
        continue
      }
      if (file.size > maxMb * 1024 * 1024) {
        showToast(`${file.name} is ${size(file.size)}; the limit is ${maxMb} MB.`, "warning")
        continue
      }
      const form = new FormData()
      form.append("file", file, file.name)
      setProgress({ name: file.name, share: 0 })
      try {
        const r = await attempt(() => api.upload(`/work/tasks/${taskId}/files`, form, (share) => setProgress({ name: file.name, share })), `${file.name} attached.`)
        if (r) onChanged()
      } finally {
        setProgress(null)
      }
    }
  }
  const download = async (f: TaskFile) => {
    const r = await attempt(() => api.get<{ url: string }>(`/work/files/${f.id}/download`))
    if (r) window.location.href = r.url
  }
  const remove = async (f: TaskFile) => {
    if (await attempt(() => api.post(`/work/files/${f.id}/remove`), `${f.fileName} removed.`)) onChanged()
  }

  return (
    <Card
      title="Files"
      count={files.length}
      className={cn(dragging && "ring-2 ring-primary/40")}
      action={
        canAttach ? (
          <Button size="sm" variant="ghost" disabled={!!progress} onClick={() => input.current?.click()}>
            <Upload /> Attach a file
          </Button>
        ) : undefined
      }
    >
      <div
        onDragOver={(e) => {
          if (!canAttach) return
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (!canAttach) return
          e.preventDefault()
          setDragging(false)
          void send(e.dataTransfer.files)
        }}
        className="flex flex-col gap-2"
      >
        <input ref={input} type="file" multiple hidden accept={types.map((x) => `.${x}`).join(",")} onChange={(e) => e.target.files && void send(e.target.files).finally(() => (e.target.value = ""))} />
        {progress && (
          <p className="text-xs text-muted-foreground">
            Uploading {progress.name}… {Math.round(progress.share * 100)}%
          </p>
        )}
        {!files.length ? (
          <EmptyState size="sm" bordered={false}>
            {canAttach ? `Drop files here or use Attach a file: PDF, Word, Excel, PowerPoint, CSV, text or images, up to ${maxMb} MB each.` : "No files."}
          </EmptyState>
        ) : (
          <ul className="-mx-4 divide-y">
            {files.map((f) => (
              <li key={f.id} className="flex items-center gap-2 px-4 py-2">
                {f.fileType === "png" || f.fileType === "jpg" ? <Paperclip className="size-4 shrink-0 text-muted-foreground" /> : <FileText className="size-4 shrink-0 text-muted-foreground" />}
                <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline" onClick={() => void download(f)}>
                  {f.fileName}
                </button>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {f.label} · {size(f.sizeBytes)} · {f.uploadedBy?.name ?? "someone"}, {whenLabel(f.createdAt)}
                </span>
                <Button size="icon" variant="ghost" className="size-7" aria-label={`Download ${f.fileName}`} onClick={() => void download(f)}>
                  <Download />
                </Button>
                {f.canRemove && (
                  <Button size="icon" variant="ghost" className="size-7" aria-label={`Remove ${f.fileName}`} onClick={() => void remove(f)}>
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}

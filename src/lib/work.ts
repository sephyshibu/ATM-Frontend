// Replies, tasks, reply drafts and notifications (the backend's /work routes).

export type WorkPerson = { id: string; name: string; email: string }

export type ThreadMessage = {
  id: string
  kind: "sent" | "reply"
  at: string | null
  subject: string
  text: string
  from: string
  fromName: string | null
  to: string
  step: number | null
  fromCampaign: boolean
}

export type WorkTask = {
  id: string
  brandId: string | null
  leadId: string | null
  title: string
  details: string
  status: "open" | "done" | "cancelled"
  dueDate: string | null
  assigneeId: string | null
  sourceActivityId: string | null
  sourceExcerpt: string | null
  createdAt: string
  doneAt: string | null
  doneNote: string | null
  assignee: WorkPerson | null
  createdBy: WorkPerson | null
  doneBy: WorkPerson | null
  brand: { id: string; name: string } | null
}

export type ReplyDraft = {
  id: string
  brandId: string
  taskId: string | null
  replyToActivityId: string | null
  message: string
  status: "draft" | "pending" | "sent" | "rejected" | "failed"
  submittedAt: string | null
  reviewedAt: string | null
  reviewNote: string | null
  sentAt: string | null
  sentTo: string | null
  error: string | null
  createdAt: string
  updatedAt: string
  author: WorkPerson | null
  reviewedBy: WorkPerson | null
  brand: { id: string; name: string } | null
  task: { id: string; title: string } | null
  fileIds: string[]
  /** The files going with it (as download links in the email), and every file of its task. */
  files: DraftFile[]
  taskFiles: DraftFile[]
  /** Chosen files that were removed from the task since. */
  missingFiles: number
}

export type DraftFile = { id: string; fileName: string; label: string; sizeBytes: number }

export type Conversation = {
  brand: { id: string; name: string }
  lemlistConnected: boolean
  error: string | null
  messages: ThreadMessage[]
  tasks: WorkTask[]
  drafts: ReplyDraft[]
}

export type MyDay = {
  myTasks: WorkTask[]
  setByMe: WorkTask[]
  myDrafts: ReplyDraft[]
  toApprove: ReplyDraft[]
  canApprove: boolean
}

export type TaskFile = { id: string; fileName: string; fileType: string; label: string; sizeBytes: number; createdAt: string; uploadedBy: WorkPerson | null; canRemove: boolean }

/** One task with everything needed to do it (GET /work/tasks/:id). */
export type TaskPageData = {
  task: WorkTask
  brand: {
    id: string
    name: string
    domain: string | null
    categoryCode: string | null
    subCategoryCode: string | null
    stage: string | null
    lane: string | null
    pipeline: string | null
    contact: { name: string; jobTitle: string; email: string | null } | null
    canOpen: boolean
  } | null
  conversation: { error: string | null; messages: ThreadMessage[] }
  drafts: ReplyDraft[]
  files: TaskFile[]
  fileTypes: string[]
  maxFileMb: number
  can: { draft: boolean; done: boolean; edit: boolean; attach: boolean; approve: boolean }
}

export type AppNotification = { id: string; kind: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string }

export const DRAFT_STATUS: Record<ReplyDraft["status"], string> = {
  draft: "Draft",
  pending: "Waiting for approval",
  sent: "Sent",
  rejected: "Sent back",
  failed: "Not sent",
}

/** "10 Dec, 14:05" in the viewer's time. */
export const whenLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "")

/** Today as YYYY-MM-DD (viewer's time). */
export const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

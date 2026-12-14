import { AlignLeft, CircleDot, GripVertical, Hash, ListChecks, Mail, Phone, Plus, SquareCheck, Trash2, Type, X, Globe } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { Field } from "@/components/common/form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import type { FormField, FormFieldType } from "@/lib/types"

import { FieldInput } from "../forms/public-form"

// The form builder: the form drawn as people will see it. Click a question to change it in a small panel;
// the floating Add field button lists the kinds of question, to click (adds at the end) or drag into place.

export type EditField = FormField & { optionsRaw?: string }

export const TYPE_LABELS: Record<FormFieldType, string> = { text: "Short text", textarea: "Long text", email: "Email", phone: "Phone", url: "Web address", number: "Number", select: "One choice", multiselect: "Several choices", checkbox: "Tick box" }
const TYPE_ICONS: Record<FormFieldType, LucideIcon> = { text: Type, textarea: AlignLeft, email: Mail, phone: Phone, url: Globe, number: Hash, select: CircleDot, multiselect: ListChecks, checkbox: SquareCheck }

/** Choices are edited as lines: "Label" or "Label = 10" (points). */
export const optionsText = (f: FormField) => (f.options ?? []).map((o) => (o.points !== undefined ? `${o.label} = ${o.points}` : o.label)).join("\n")
export const parseOptions = (text: string) =>
  text
    .split("\n")
    .map((line) => {
      const m = /^(.*?)\s*=\s*(-?\d+)\s*$/.exec(line)
      return m ? { label: m[1].trim(), points: Number(m[2]) } : { label: line.trim() }
    })
    .filter((o) => o.label)

const hasChoices = (t: FormFieldType) => t === "select" || t === "multiselect"

type Drag = { kind: "new"; type: FormFieldType } | { kind: "move"; key: string }

export function FormCanvas({
  title,
  intro,
  purpose,
  fields,
  setFields,
  types,
  maps,
  editable,
}: {
  title: string
  intro: string
  purpose: "inbound" | "stage"
  fields: EditField[]
  /** Every change goes through here (the page marks itself unsaved). */
  setFields: (fn: (list: EditField[]) => EditField[]) => void
  types: FormFieldType[]
  maps: { key: string; label: string }[]
  editable: boolean
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  /** While dragging: where it would land, how far each question slides to make room, and the dashed slot for a new one. */
  const [preview, setPreview] = useState<{ at: number; shift: Record<string, number>; slot: { top: number; h: number } | null } | null>(null)
  const dropAt = preview?.at ?? null
  const listRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastRects = useRef(new Map<string, DOMRect>())
  const orderKey = fields.map((x) => x.key).join("|")
  useLayoutEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const first = lastRects.current.size === 0
    listRef.current?.querySelectorAll<HTMLElement>("[data-field]").forEach((el) => {
      const was = lastRects.current.get(el.dataset.field!)
      if (reduce || first) return
      if (!was) {
        el.animate([{ opacity: 0, transform: "translateY(-6px) scale(0.98)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" })
        return
      }
      const dy = was.top - el.getBoundingClientRect().top
      if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(0.2, 0, 0, 1)" })
    })
  }, [orderKey])
  // Remember where every question is after each render, for the next reorder.
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>()
    listRef.current?.querySelectorAll<HTMLElement>("[data-field]").forEach((el) => next.set(el.dataset.field!, el.getBoundingClientRect()))
    lastRects.current = next
  })

  // Esc closes the list of field kinds.
  useEffect(() => {
    if (!paletteOpen) return
    const key = (e: KeyboardEvent) => e.key === "Escape" && setPaletteOpen(false)
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [paletteOpen])

  const newKey = (list: EditField[]) => {
    let n = list.length + 1
    while (list.some((x) => x.key === `q${n}`)) n++
    return `q${n}`
  }
  const insert = (type: FormFieldType, at: number) => {
    let key = ""
    setFields((list) => {
      key = newKey(list)
      const next = [...list]
      next.splice(at, 0, { key, label: "", type, required: false, optionsRaw: hasChoices(type) ? "Option 1\nOption 2" : undefined })
      return next
    })
    // Open the new question's panel once it is drawn.
    requestAnimationFrame(() => {
      setSelected(key)
      listRef.current?.querySelector(`[data-field="${key}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    })
  }
  const moveTo = (key: string, at: number) =>
    setFields((list) => {
      const from = list.findIndex((x) => x.key === key)
      if (from < 0) return list
      const to = at > from ? at - 1 : at
      if (to === from) return list
      const next = [...list]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item)
      return next
    })
  const change = (key: string, patch: Partial<EditField>) => setFields((list) => list.map((x) => (x.key === key ? { ...x, ...patch } : x)))
  const remove = (key: string) => {
    setSelected(null)
    setFields((list) => list.filter((x) => x.key !== key))
  }

  const NEW_H = 72
  const GAP = 4
  // Where a drop would land (before the first question whose middle is below the pointer), and how the others slide.
  const updatePreview = (clientY: number) => {
    const list = listRef.current
    if (!list || !drag) return
    const blocks = [...list.querySelectorAll<HTMLElement>("[data-field]")]
    const y = clientY - list.getBoundingClientRect().top
    let at = blocks.findIndex((b) => y < b.offsetTop + b.offsetHeight / 2)
    if (at < 0) at = blocks.length
    if (preview?.at === at) return
    const shift: Record<string, number> = {}
    let slot: { top: number; h: number } | null = null
    if (drag.kind === "move") {
      const from = blocks.findIndex((b) => b.dataset.field === drag.key)
      const to = at > from ? at - 1 : at
      const h = blocks[from].offsetHeight + GAP
      let travel = 0
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
        if (i === from) continue
        shift[blocks[i].dataset.field!] = to > from ? -h : h
        travel += blocks[i].offsetHeight + GAP
      }
      shift[drag.key] = to > from ? travel : -travel
    } else {
      blocks.forEach((b, i) => i >= at && (shift[b.dataset.field!] = NEW_H + GAP))
      const last = blocks.at(-1)
      slot = { top: at < blocks.length ? blocks[at].offsetTop : last ? last.offsetTop + last.offsetHeight + GAP : 0, h: NEW_H }
    }
    setPreview({ at, shift, slot })
  }
  const endDrag = () => {
    setDrag(null)
    setPreview(null)
  }

  return (
    <div className="relative flex h-[calc(100dvh-12rem)] min-h-96 flex-col">
      <div
        ref={scrollRef}
        className="flex-1 overflow-auto rounded-xl border bg-muted/30 px-4 py-10 [scrollbar-width:thin]"
        style={{ backgroundImage: "radial-gradient(circle, var(--color-border) 1px, transparent 1px)", backgroundSize: "16px 16px" }}
        onClick={(e) => e.target === e.currentTarget && setSelected(null)}
      >
        <div
          className="mx-auto flex max-w-xl flex-col gap-5 rounded-xl border bg-card p-8 shadow-sm"
          onDragOver={(e) => {
            if (!drag) return
            e.preventDefault()
            e.dataTransfer.dropEffect = drag.kind === "new" ? "copy" : "move"
            updatePreview(e.clientY)
          }}
          onDrop={(e) => {
            if (!drag) return
            e.preventDefault()
            const at = preview?.at ?? fields.length
            if (drag.kind === "new") {
              insert(drag.type, at)
              setPaletteOpen(false)
            } else moveTo(drag.key, at)
            endDrag()
          }}
        >
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold">{title}</h1>
            {purpose === "stage" && <p className="text-sm">Hi {"{first name}"},</p>}
            {intro && <p className="text-sm whitespace-pre-line text-muted-foreground">{intro}</p>}
          </div>

          <div ref={listRef} className="relative flex flex-col gap-1">
            {preview?.slot && <div className="pointer-events-none absolute -inset-x-3 rounded-lg border-2 border-dashed border-primary/40 bg-primary/5 transition-[top] duration-200 ease-out" style={{ top: preview.slot.top, height: preview.slot.h }} />}
            {fields.length === 0 && (
              <div className={cn("rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground", dropAt === 0 && "border-primary bg-primary/5 text-primary")}>
                {editable ? "No questions yet. Use Add field, or drag one here." : "No questions."}
              </div>
            )}
            {fields.map((x, i) => {
              const Icon = TYPE_ICONS[x.type]
              const isSel = selected === x.key
              return (
                <Popover key={x.key} open={isSel} onOpenChange={(o) => !o && setSelected((k) => (k === x.key ? null : k))}>
                  <PopoverAnchor asChild>
                    <div
                      data-field={x.key}
                      role="button"
                      tabIndex={0}
                      aria-label={`Edit ${x.label || "untitled question"}`}
                      draggable={editable}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move"
                        e.dataTransfer.setData("text/plain", x.key)
                        setSelected(null)
                        setDrag({ kind: "move", key: x.key })
                      }}
                      onDragEnd={endDrag}
                      onClick={() => setSelected(x.key)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault()
                          setSelected(x.key)
                        }
                      }}
                      style={{ transform: preview?.shift[x.key] ? `translateY(${preview.shift[x.key]}px)` : undefined, transition: drag ? "transform 200ms cubic-bezier(0.2, 0, 0, 1), opacity 150ms" : "none" }}
                      className={cn(
                        "group/q relative -mx-3 cursor-pointer rounded-lg border border-transparent px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                        isSel ? "border-primary/60 bg-primary/5" : !drag && "hover:border-border hover:bg-muted/40",
                        drag?.kind === "move" && drag.key === x.key && "border-dashed border-primary/40 bg-primary/5 opacity-50",
                      )}
                    >
                      {editable && <GripVertical aria-hidden className="absolute top-3 -left-5 size-4 text-muted-foreground opacity-0 transition-opacity group-hover/q:opacity-100" />}
                      <span className="pointer-events-none absolute top-2 right-2 flex items-center gap-1 rounded-md bg-card/90 px-1.5 py-0.5 text-[11px] text-muted-foreground opacity-0 shadow-xs transition-opacity group-hover/q:opacity-100 group-focus-visible/q:opacity-100">
                        <Icon className="size-3" />
                        {TYPE_LABELS[x.type]}
                      </span>
                      {/* The question exactly as people see it; inert, so clicks select it instead. */}
                      <div inert className="pointer-events-none">
                        <FieldInput field={{ ...x, label: x.label || "Untitled question", options: hasChoices(x.type) ? parseOptions(x.optionsRaw ?? "") : x.options }} value={undefined} onChange={() => {}} />
                      </div>
                    </div>
                  </PopoverAnchor>
                  <PopoverContent side="right" align="start" sideOffset={16} className="w-80 p-0" onOpenAutoFocus={(e) => e.preventDefault()}>
                    <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                      <span className="flex items-center gap-1.5 text-sm font-semibold">
                        <Icon className="size-4 text-muted-foreground" />
                        Question {i + 1}
                      </span>
                      <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={() => setSelected(null)}>
                        <X />
                      </Button>
                    </div>
                    <div className="flex flex-col gap-3 p-3">
                      <Field label="Question">
                        <Input autoFocus value={x.label} disabled={!editable} placeholder="e.g. Your work email" maxLength={200} onChange={(e) => change(x.key, { label: e.target.value })} />
                      </Field>
                      <Field label="Type">
                        <Select value={x.type} disabled={!editable} onValueChange={(v) => change(x.key, { type: v as FormFieldType, optionsRaw: hasChoices(v as FormFieldType) && !x.optionsRaw ? "Option 1\nOption 2" : x.optionsRaw })}>
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {types.map((t) => {
                              const TIcon = TYPE_ICONS[t]
                              return (
                                <SelectItem key={t} value={t}>
                                  <TIcon className="text-muted-foreground" />
                                  {TYPE_LABELS[t]}
                                </SelectItem>
                              )
                            })}
                          </SelectContent>
                        </Select>
                      </Field>
                      {hasChoices(x.type) && (
                        <Field label="Choices">
                          <Textarea rows={Math.max(3, (x.optionsRaw ?? "").split("\n").length + 1)} disabled={!editable} value={x.optionsRaw ?? ""} placeholder={"One per line, with optional points:\nYes, appointed = 10\nNot yet = 0"} onChange={(e) => change(x.key, { optionsRaw: e.target.value })} className="text-sm" />
                          <span className="text-xs text-muted-foreground">One per line. Add points like “Yes = 10”.</span>
                        </Field>
                      )}
                      {x.type === "checkbox" && (
                        <Field label="Points when ticked (optional)">
                          <Input type="number" value={x.points ?? ""} disabled={!editable} onChange={(e) => change(x.key, { points: e.target.value === "" ? undefined : Number(e.target.value) })} className="w-28" />
                        </Field>
                      )}
                      <Field label="Help text (optional)">
                        <Input value={x.help ?? ""} disabled={!editable} placeholder="Shown under the question" maxLength={300} onChange={(e) => change(x.key, { help: e.target.value })} />
                      </Field>
                      {purpose === "inbound" && (
                        <Field label="When accepted, fills">
                          <Select value={x.maps || "none"} disabled={!editable} onValueChange={(v) => change(x.key, { maps: v === "none" ? null : v })}>
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">Nothing: only kept with the answers</SelectItem>
                              {maps.map((m) => (
                                <SelectItem key={m.key} value={m.key}>
                                  {m.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                      )}
                      <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                        Required
                        <Switch checked={x.required} disabled={!editable} onCheckedChange={(v) => change(x.key, { required: v })} />
                      </label>
                    </div>
                    {editable && (
                      <div className="flex justify-end border-t px-3 py-2">
                        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => remove(x.key)}>
                          <Trash2 /> Remove question
                        </Button>
                      </div>
                    )}
                  </PopoverContent>
                </Popover>
              )
            })}
          </div>

          <Button type="button" disabled className="w-fit">
            Send
          </Button>
        </div>
      </div>

      {editable && (
        <div className="absolute right-3 bottom-3 flex flex-col items-end gap-2">
          {paletteOpen && (
            <div className="w-64 overflow-hidden rounded-lg border bg-popover shadow-lg">
              <p className="border-b px-3 py-2 text-xs text-muted-foreground">Click to add at the end, or drag into place.</p>
              <ul className="max-h-80 overflow-auto p-1">
                {types.map((t) => {
                  const TIcon = TYPE_ICONS[t]
                  return (
                    <li key={t}>
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "copy"
                          e.dataTransfer.setData("text/plain", t)
                          setSelected(null)
                          setDrag({ kind: "new", type: t })
                        }}
                        onDragEnd={endDrag}
                        onClick={() => {
                          insert(t, fields.length)
                          setPaletteOpen(false)
                        }}
                        className="flex w-full cursor-grab items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted active:cursor-grabbing"
                      >
                        <GripVertical className="size-3.5 text-muted-foreground/60" />
                        <TIcon className="size-4 text-muted-foreground" />
                        {TYPE_LABELS[t]}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          <Button className="rounded-full shadow-lg" aria-expanded={paletteOpen} onClick={() => setPaletteOpen((o) => !o)}>
            {paletteOpen ? <X /> : <Plus />} {paletteOpen ? "Close" : "Add field"}
          </Button>
        </div>
      )}
    </div>
  )
}

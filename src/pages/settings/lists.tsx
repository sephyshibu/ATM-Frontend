import { ArchiveRestore, Archive, Pencil, Plus, Search, X } from "lucide-react"
import { useMemo, useState } from "react"

import { EmptyState } from "@/components/common/empty-state"
import { Chip } from "@/components/common/chip"
import { MoreMenu } from "@/components/common/more-menu"
import { NotePanel } from "@/components/common/panels"
import { TONES } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import { plural } from "@/lib/format"
import { useSession } from "@/lib/session"
import type { ListValue, PickList } from "@/lib/types"
import { cn } from "@/lib/utils"

import { attempt, LoadError, Loading, SectionCard, useBusy } from "./shared"

// Lists: the pick-lists people choose from (categories, sub-categories, lanes, reason codes). A value's code
// never changes; its name can. Values are retired, never deleted, so records that used them still read right.

const ROW = "grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_110px_28px] items-center gap-3 px-4"

export function ListsSection() {
  const { can } = useSession()
  const [retired, setRetired] = useState(false)
  const lists = useApi<PickList[]>(`/settings/lists?retired=${retired}`)
  const [picked, setPicked] = useState<string>("")
  const canEdit = can("settings.edit")
  const all = lists.data ?? []
  const current = all.find((l) => l.key === picked) ?? all[0]
  const parent = current?.parentListKey ? all.find((l) => l.key === current.parentListKey) : undefined
  // Search the open list by name, code or description. Only the screen filters: nothing is sent to the server.
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () => (current && q ? { ...current, values: current.values.filter((v) => [v.label, v.code, v.description ?? ""].some((s) => s.toLowerCase().includes(q))) } : current),
    [current, q],
  )
  const pick = (key: string) => {
    setPicked(key)
    setQuery("")
  }

  return (
    <SectionCard value="lists" title="Lists" description="The choices people pick from across the CRM." canEdit={canEdit} lock={false}>
      {lists.error ? (
        <LoadError message={lists.error} retry={lists.reload} />
      ) : !current ? (
        <Loading />
      ) : (
        <div className="grid flex-1 grid-cols-[200px_minmax(0,1fr)] gap-5">
          <nav aria-label="Lists" className="-my-5 flex flex-col gap-0.5 border-r py-5 pr-3">
            {all.map((l) => {
              const live = l.values.filter((v) => !v.retired).length
              return (
                <button
                  key={l.key}
                  type="button"
                  onClick={() => pick(l.key)}
                  className={cn("flex items-center justify-between gap-2 rounded-md px-3 py-2 text-left hover:bg-muted/60", l.key === current.key && "bg-primary/10 font-semibold text-primary hover:bg-primary/10")}
                >
                  <span className="truncate">{l.label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{live}</span>
                </button>
              )
            })}
          </nav>
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="min-w-0 truncate font-semibold">{current.label}</h3>
              <div className="flex shrink-0 items-center gap-4">
                <div className="relative w-56">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${current.label.toLowerCase()}`} aria-label={`Search ${current.label}`} className="h-8 pr-8 pl-8" />
                  {query && (
                    <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Switch checked={retired} onCheckedChange={setRetired} aria-label="Show retired values" />
                  Show retired
                </label>
              </div>
            </div>
            {q && !shown.values.length ? (
              <EmptyState art="search">Nothing in {current.label.toLowerCase()} matches “{query.trim()}”.</EmptyState>
            ) : (
              <ValuesTable key={`table-${current.key}`} list={shown} fullList={current} parent={parent} searching={!!q} canEdit={canEdit} onChanged={lists.reload} />
            )}
            {canEdit && !parent && <AddValue key={`add-${current.key}`} list={current} onAdded={lists.reload} />}
          </div>
        </div>
      )}
    </SectionCard>
  )
}

function ValuesTable({ list, fullList, parent, searching, canEdit, onChanged }: { list: PickList; fullList: PickList; parent?: PickList; searching: boolean; canEdit: boolean; onChanged: () => void }) {
  // A child list (sub-categories) shows its values under each parent value (category), one table each.
  // Every category gets its own Add row, so a new value lands under it without picking the category.
  const sections = useMemo(() => {
    if (!parent) return [{ title: "", owner: undefined as ListValue | undefined, values: list.values }]
    return parent.values
      .map((p) => ({ title: p.label + (p.retired ? " (retired)" : ""), owner: p as ListValue | undefined, values: list.values.filter((v) => v.parentId === p.id) }))
      .filter((s) => s.values.length || (!searching && !s.owner?.retired))
  }, [list, parent, searching])

  if (!parent && !list.values.length) return <EmptyState>Nothing in this list yet.</EmptyState>
  // A grouped list (sub-categories) gets one table per group, with space between them.
  return (
    <div className="flex flex-col gap-9">
      {sections.map((s) => (
        <section key={s.title || "all"} className="flex flex-col gap-2">
          {s.title && (
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              {s.title}
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium text-muted-foreground tabular-nums">{s.values.length}</span>
            </h4>
          )}
          {s.values.length > 0 ? (
            <div className="overflow-hidden rounded-lg border">
              <div className={cn(ROW, "border-b bg-muted/40 py-2 text-xs font-medium text-muted-foreground")}>
                <span>Name</span>
                <span>Code</span>
                <span>Status</span>
                <span />
              </div>
              <ul className="divide-y">
                {s.values.map((v) => (
                  <ValueRow key={v.id} value={v} listLabel={list.label} canEdit={canEdit} onChanged={onChanged} />
                ))}
              </ul>
            </div>
          ) : (
            <p className="rounded-lg border border-dashed px-4 py-3 text-xs text-muted-foreground">Nothing under {s.owner?.label ?? "this"} yet.</p>
          )}
          {canEdit && s.owner && !s.owner.retired && <AddValue list={fullList} under={s.owner} onAdded={onChanged} />}
        </section>
      ))}
    </div>
  )
}

function ValueRow({ value: v, listLabel, canEdit, onChanged }: { value: ListValue; listLabel: string; canEdit: boolean; onChanged: () => void }) {
  return (
    <li className={cn(ROW, "py-2", v.retired && "opacity-60")}>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">{v.label}</span>
        {v.description && <span className="truncate text-xs text-muted-foreground">{v.description}</span>}
      </span>
      <span className="truncate font-mono text-xs text-muted-foreground">{v.code}</span>
      <span>{v.retired ? <Chip tone={TONES.MUTED}>Retired</Chip> : <Chip tone={TONES.GREEN}>In use</Chip>}</span>
      {canEdit ? (
        <MoreMenu
          label={`More options for ${v.label}`}
          actions={[
            !v.retired && { label: "Rename", icon: Pencil, panel: (close) => <RenamePanel value={v} close={close} onDone={onChanged} /> },
            v.retired
              ? {
                  label: "Restore",
                  icon: ArchiveRestore,
                  onSelect: async () => {
                    if (await attempt(() => api.post(`/settings/list-values/${v.id}/restore`), `${v.label} is back in ${listLabel}.`)) onChanged()
                  },
                }
              : {
                  label: "Retire",
                  icon: Archive,
                  destructive: true,
                  separator: true,
                  panel: (close) => (
                    <NotePanel
                      title={`Retire ${v.label}?`}
                      placeholder="Why (optional). Records that use it keep showing it."
                      confirm="Retire"
                      destructive
                      close={close}
                      onConfirm={async (reason) => {
                        if (await attempt(() => api.post(`/settings/list-values/${v.id}/retire`, { reason }), `${v.label} retired. It can't be picked any more.`)) onChanged()
                      }}
                    />
                  ),
                },
          ]}
        />
      ) : (
        <span />
      )}
    </li>
  )
}

function RenamePanel({ value, close, onDone }: { value: ListValue; close: () => void; onDone: () => void }) {
  const [label, setLabel] = useState(value.label)
  const [description, setDescription] = useState(value.description)
  const [busy, run] = useBusy()
  return (
    <>
      <p className="font-medium">Rename {value.label}</p>
      <Input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Name" className="h-8" />
      <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" aria-label="Description" className="min-h-14" />
      <p className="text-xs text-muted-foreground">The code {value.code} stays the same.</p>
      <div className="flex justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={close}>
          Back
        </Button>
        <Button
          size="sm"
          disabled={!label.trim() || busy}
          onClick={async () => {
            const r = await run(() => attempt(() => api.patch(`/settings/list-values/${value.id}`, { label: label.trim(), description: description.trim() }), "Saved."))
            if (r) {
              onDone()
              close()
            }
          }}
        >
          Save
        </Button>
      </div>
    </>
  )
}

function AddValue({ list, under, onAdded }: { list: PickList; under?: ListValue; onAdded: () => void }) {
  const [label, setLabel] = useState("")
  const [busy, run] = useBusy()
  const ok = !!label.trim()
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!ok) return
        const where = under ? `${under.label} (${list.label})` : list.label
        const r = await run(() => attempt(() => api.post(`/settings/lists/${list.key}/values`, { label: label.trim(), ...(under ? { parentId: under.id } : {}) }), `${label.trim()} added to ${where}.`))
        if (r) {
          setLabel("")
          onAdded()
        }
      }}
    >
      <Input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder={under ? `Add to ${under.label}` : `Add to ${list.label.toLowerCase()}`}
        aria-label={under ? `New value under ${under.label}` : `New value for ${list.label}`}
        className="h-8 max-w-xs"
      />
      <Button type="submit" size="sm" variant="outline" className="bg-card" disabled={!ok || busy}>
        <Plus />
        Add
      </Button>
      {!under && <span className="ml-auto text-xs text-muted-foreground">{plural(list.values.filter((v) => !v.retired).length, "value")} in use</span>}
    </form>
  )
}

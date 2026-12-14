import { CircleCheck } from "lucide-react"
import { useEffect, useState } from "react"
import { useParams, useSearchParams } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api, useApi } from "@/lib/api"
import type { FormField, PublicForm } from "@/lib/types"

import { PublicShell } from "../booking/book-page"

// A public form: /f/<address>. No sign-in. Enquiry forms are open to anyone; stage forms open only from the
// personal link in their email (?t=…). With ?embed=1 it drops the page frame, for an iframe on the website.

type Value = string | string[] | boolean

export function PublicFormPage() {
  const { slug = "" } = useParams()
  const [params] = useSearchParams()
  const token = params.get("t") ?? ""
  const embed = params.get("embed") === "1"
  const form = useApi<PublicForm>(`/public/forms/${encodeURIComponent(slug)}${token ? `?t=${encodeURIComponent(token)}` : ""}`)
  const [values, setValues] = useState<Record<string, Value>>({})
  const [hp, setHp] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    if (form.data) document.title = form.data.name
  }, [form.data])

  // A plain function, not a component: the frame must keep its identity between renders, or inputs lose focus.
  const frame = (children: React.ReactNode) => (embed ? <div className="bg-card p-6">{children}</div> : <PublicShell>{children}</PublicShell>)

  if (form.error)
    return (
      frame(
        <div className="p-10 text-center">
          <h1 className="text-lg font-semibold">This form isn't available</h1>
          <p className="mt-1 text-sm text-muted-foreground">The link may be closed or mistyped.</p>
        </div>,
      )
    )
  if (!form.data) return frame(<p className="p-10 text-center text-sm text-muted-foreground">Loading…</p>)
  const f = form.data

  if (done !== null || f.answered)
    return (
      frame(
        <div className="flex flex-col items-center gap-2 p-10 text-center">
          <CircleCheck className="size-8 text-[#17b26a]" />
          <h1 className="text-lg font-semibold">{f.answered && done === null ? "Already answered" : "Sent"}</h1>
          <p className="max-w-md text-sm whitespace-pre-line text-muted-foreground">{f.answered && done === null ? "This form was already answered. Thank you." : done || "Thank you."}</p>
        </div>,
      )
    )

  const submit = async () => {
    setError("")
    setBusy(true)
    try {
      const r = await api.post<{ thankYou: string | null }>(`/public/forms/${encodeURIComponent(slug)}`, { answers: values, ...(token ? { token } : {}), ...(hp ? { hp } : {}) })
      setDone(r.thankYou ?? "")
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return frame(
      <form
        className="mx-auto flex max-w-xl flex-col gap-5 p-6 sm:p-10"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">{f.name}</h1>
          {f.firstName && <p className="text-sm">Hi {f.firstName},</p>}
          {f.intro && <p className="text-sm whitespace-pre-line text-muted-foreground">{f.intro}</p>}
        </div>
        {f.fields.map((x) => (
          <FieldInput key={x.key} field={x} value={values[x.key]} onChange={(v) => setValues((s) => ({ ...s, [x.key]: v }))} />
        ))}
        {/* A trap for bots: hidden from people, so only a bot fills it in. */}
        <input type="text" name="company_website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} className="absolute -left-[9999px] h-px w-px opacity-0" aria-hidden="true" />
        {error && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="w-fit">
          {busy ? "Sending…" : "Send"}
        </Button>
      </form>,
  )
}

export function FieldInput({ field: f, value, onChange }: { field: FormField; value: Value | undefined; onChange: (v: Value) => void }) {
  const label = (
    <span className="text-sm font-medium">
      {f.label}
      {f.required && <span className="text-destructive"> *</span>}
    </span>
  )
  const help = f.help ? <span className="text-xs text-muted-foreground">{f.help}</span> : null
  if (f.type === "checkbox")
    return (
      <label className="flex items-start gap-2">
        <Checkbox className="mt-0.5" checked={value === true} onCheckedChange={(v) => onChange(v === true)} />
        <span className="flex flex-col gap-0.5">
          {label}
          {help}
        </span>
      </label>
    )
  if (f.type === "multiselect") {
    const list = Array.isArray(value) ? value : []
    return (
      <fieldset className="flex flex-col gap-1.5">
        {label}
        {help}
        {(f.options ?? []).map((o) => (
          <label key={o.label} className="flex items-center gap-2 text-sm">
            <Checkbox checked={list.includes(o.label)} onCheckedChange={(v) => onChange(v === true ? [...list, o.label] : list.filter((x) => x !== o.label))} />
            {o.label}
          </label>
        ))}
      </fieldset>
    )
  }
  return (
    <label className="flex flex-col gap-1.5">
      {label}
      {help}
      {f.type === "textarea" ? (
        <Textarea value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} rows={4} required={f.required} />
      ) : f.type === "select" ? (
        <Select value={typeof value === "string" ? value : ""} onValueChange={onChange}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Choose" />
          </SelectTrigger>
          <SelectContent>
            {(f.options ?? []).map((o) => (
              <SelectItem key={o.label} value={o.label}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          type={f.type === "email" ? "email" : f.type === "number" ? "number" : f.type === "phone" ? "tel" : f.type === "url" ? "text" : "text"}
          inputMode={f.type === "url" ? "url" : undefined}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          required={f.required}
        />
      )}
    </label>
  )
}

import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

/** A textarea that stops at `max` characters, with a live "used / max" count under it. Keep `max` at or below the
 *  backend's own limit for the field, so a save never fails on length. Text that is already longer (from an import or
 *  Clay) is kept as it is: typing more is blocked, deleting works, and the count shows how much to cut. */
export function LimitedTextarea({ value, max, className, ...props }: React.ComponentProps<typeof Textarea> & { value: string; max: number }) {
  const used = value.length
  const near = used >= max * 0.9
  return (
    <div className="flex flex-col gap-1">
      <Textarea value={value} maxLength={max} className={className} {...props} />
      <span aria-live="polite" className={cn("self-end text-xs tabular-nums", near ? "text-destructive" : "text-muted-foreground")}>
        {used > max ? `${(used - max).toLocaleString()} over the limit · ` : ""}
        {used.toLocaleString()} / {max.toLocaleString()}
      </span>
    </div>
  )
}

import { cn } from "@/lib/utils"

// SVG flags from country-flag-icons (MIT), keyed by two-letter country code. Only the address of each file is
// bundled here; a flag's file is downloaded the first time it is shown.
const FLAGS = import.meta.glob<string>("/node_modules/country-flag-icons/3x2/*.svg", { query: "?url", import: "default", eager: true })

const byCode = new Map(Object.entries(FLAGS).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1, -4), url]))

/** A small flag for a two-letter country code. Renders an empty slot of the same size for an unknown code. */
export function CountryFlag({ code, className }: { code?: string | null; className?: string }) {
  const url = code ? byCode.get(code.toUpperCase()) : undefined
  const box = cn("inline-block h-3 w-[18px] shrink-0 rounded-[2px]", className)
  if (!url) return <span aria-hidden className={cn(box, "bg-muted")} />
  return <img src={url} alt="" aria-hidden loading="lazy" className={cn(box, "object-cover shadow-[0_0_0_1px_rgb(0_0_0/0.08)]")} />
}

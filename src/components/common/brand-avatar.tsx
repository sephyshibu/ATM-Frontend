import { Building2, Package, Store } from "lucide-react"

import { cn } from "@/lib/utils"

// One icon for every brand (and one for every organisation), on a coloured tile. The colour comes from the brand's id, so a brand keeps its
// colour everywhere it appears. Display only.

const COLOURS = [
  "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
  "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300",
  "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300",
  "bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
]

function colourOf(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return COLOURS[h % COLOURS.length]
}

const SIZES = { sm: "size-8 rounded-lg [&_svg]:size-4", md: "size-9 rounded-lg [&_svg]:size-[18px]", lg: "size-11 rounded-xl [&_svg]:size-5" }

export function BrandAvatar({ id, size = "sm", className }: { id: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center", SIZES[size], colourOf(id), className)}>
      <Store />
    </span>
  )
}

/** The same tile for an organisation, with a building icon. */
export function OrgAvatar({ id, size = "sm", className }: { id: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center", SIZES[size], colourOf(id), className)}>
      <Building2 />
    </span>
  )
}

/** The same tile for a product, with a box icon. */
export function ProductAvatar({ id, size = "sm", className }: { id: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center", SIZES[size], colourOf(id), className)}>
      <Package />
    </span>
  )
}

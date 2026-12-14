import clayPng from "@/assets/brand/clay.png"
import { cn } from "@/lib/utils"

/** Clay's own icon (from clay.com), for buttons that send data to Clay. */
export function ClayIcon({ className }: { className?: string }) {
  return <img src={clayPng} alt="" aria-hidden className={cn("size-4 shrink-0 rounded-[3px]", className)} />
}

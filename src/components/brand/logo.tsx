import logoNavy from "@/assets/brand/atm-logo-navy.svg"
import logoWhite from "@/assets/brand/atm-logo-white.svg"
import { cn } from "@/lib/utils"

// ATM's logo: the supplied artwork from Branding/Logo/SVG, never redrawn. The brand guidelines say: always the full
// logo (the A mark and the name together), navy on light, white on dark, at least 100px wide on screen. The SVG
// carries its own clear space (the height of the A mark) around the artwork, so no extra padding is needed.

/** The full Asia Trade Management logo. Size it by height: h-10 (40px) is the smallest that keeps it 100px wide. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-10 shrink-0", className)}>
      <img src={logoNavy} alt="Asia Trade Management" className="h-full w-auto dark:hidden" />
      <img src={logoWhite} alt="Asia Trade Management" className="hidden h-full w-auto dark:block" />
    </span>
  )
}

/** The header's lockup: the logo, a divider, then the area's name (Records, Settings…). */
export function Logo({ area }: { area?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {/* 48px tall (about 122px wide) in the 56px header; the artwork's own clear space keeps it off the edges. */}
      <BrandLogo className="-ml-3 h-12" />
      {area && (
        <>
          <span aria-hidden className="h-5 w-px bg-border" />
          <span className="truncate pl-1.5 text-lg font-semibold tracking-[-0.02em] text-foreground">{area}</span>
        </>
      )}
    </span>
  )
}

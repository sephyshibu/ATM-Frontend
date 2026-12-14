import { cn } from "@/lib/utils"

// The empty state for every list and section: a small generic illustration over the message. Drawn with the brand
// colour tokens, so it follows light and dark mode by itself. "search" is for a search or filter that matched nothing.

type Art = "empty" | "search"

function Illustration({ art, className }: { art: Art; className?: string }) {
  return (
    <svg viewBox="0 0 120 88" aria-hidden className={cn("shrink-0", className)}>
      {/* Soft ground and two sparkles, shared by both. */}
      <ellipse cx="60" cy="80" rx="40" ry="5" className="fill-brand-100/70" />
      <path d="M17 22v8M13 26h8" className="stroke-brand-300" strokeWidth="2" strokeLinecap="round" />
      <circle cx="104" cy="16" r="2.5" className="fill-brand-200" />
      {art === "empty" ? (
        <>
          {/* A stack of two cards: the back one tilted, the front one with blank lines. */}
          <rect x="34" y="14" width="50" height="58" rx="7" transform="rotate(-8 59 43)" className="fill-brand-50 stroke-brand-200" strokeWidth="1.5" />
          <rect x="38" y="16" width="50" height="58" rx="7" className="fill-card stroke-brand-300" strokeWidth="1.5" />
          <rect x="46" y="26" width="22" height="5" rx="2.5" className="fill-brand-300" />
          <rect x="46" y="37" width="34" height="4" rx="2" className="fill-brand-100" />
          <rect x="46" y="46" width="28" height="4" rx="2" className="fill-brand-100" />
          <rect x="46" y="55" width="31" height="4" rx="2" className="fill-brand-100" />
          <circle cx="94" cy="62" r="10" className="fill-brand-500" />
          <path d="M94 57.5v9M89.5 62h9" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : (
        <>
          {/* A card with blank lines, and a magnifier over it. */}
          <rect x="30" y="14" width="50" height="58" rx="7" className="fill-card stroke-brand-200" strokeWidth="1.5" />
          <rect x="38" y="25" width="22" height="5" rx="2.5" className="fill-brand-200" />
          <rect x="38" y="36" width="32" height="4" rx="2" className="fill-brand-100" />
          <rect x="38" y="45" width="26" height="4" rx="2" className="fill-brand-100" />
          <circle cx="78" cy="48" r="15" className="fill-brand-50/80 stroke-brand-500" strokeWidth="4" />
          <path d="m89 59 10 10" className="stroke-brand-500" strokeWidth="5" strokeLinecap="round" />
          <path d="M73 43l10 10M83 43 73 53" className="stroke-brand-300" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

/**
 * An empty list or section. size "md" for a whole list (Records, Leads, Settings lists), "sm" for a line inside a
 * card (a brand's people, products, history). bordered draws the dashed outline the lists use.
 */
export function EmptyState({
  children,
  art = "empty",
  size = "md",
  bordered = true,
  action,
  className,
}: {
  children: React.ReactNode
  /** A button under the message, e.g. "New sequence". */
  action?: React.ReactNode
  art?: Art
  size?: "md" | "sm"
  bordered?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center text-center text-muted-foreground",
        size === "md" ? "gap-3 px-6 py-8" : "gap-2 px-4 py-4",
        bordered && "rounded-lg border border-dashed",
        className,
      )}
    >
      <Illustration art={art} className={size === "md" ? "h-20 w-[110px]" : "h-14 w-[76px]"} />
      <div className={cn("max-w-md text-balance", size === "sm" && "text-sm")}>{children}</div>
      {action}
    </div>
  )
}

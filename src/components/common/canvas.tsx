import { LocateFixed, Minus, Plus } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 1.5

/**
 * Smooth zoom for a canvas: the element inside it marked data-zoom is scaled, easing towards the target,
 * and the point under the mouse (or the middle, for the buttons) stays where it is.
 */
export function useSmoothZoom(el: HTMLDivElement | null) {
  const [zoom, setZoom] = useState(1)
  const elRef = useRef(el)
  elRef.current = el
  const cur = useRef(1)
  const target = useRef(1)
  const anchor = useRef<{ x: number; y: number } | null>(null)
  const frame = useRef(0)

  const apply = (z: number) => {
    const box = elRef.current
    const inner = box?.querySelector<HTMLElement>("[data-zoom]")
    if (box && inner) {
      const b = box.getBoundingClientRect()
      const a = anchor.current ?? { x: b.left + b.width / 2, y: b.top + b.height / 2 }
      const r = inner.getBoundingClientRect()
      const padX = r.left - b.left + box.scrollLeft
      const padY = r.top - b.top + box.scrollTop
      // The point under the anchor, in unzoomed canvas units.
      const px = (a.x - r.left) / cur.current
      const py = (a.y - r.top) / cur.current
      inner.style.zoom = String(z)
      box.scrollLeft = padX + px * z - (a.x - b.left)
      box.scrollTop = padY + py * z - (a.y - b.top)
    }
    cur.current = z
    setZoom(z)
  }
  const tick = () => {
    const t = target.current
    const c = cur.current
    const next = Math.abs(t - c) < 0.002 ? t : c + (t - c) * 0.22
    apply(next)
    frame.current = next === t ? 0 : requestAnimationFrame(tick)
  }
  const zoomTo = (to: number, at?: { x: number; y: number }) => {
    target.current = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, to))
    anchor.current = at ?? null
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cancelAnimationFrame(frame.current)
      frame.current = 0
      apply(target.current)
      return
    }
    if (!frame.current) frame.current = requestAnimationFrame(tick)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  return {
    zoom,
    /** Ctrl + scroll or a trackpad pinch: zooms around the mouse, by how far the wheel moved. */
    wheel: (e: WheelEvent) => {
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      zoomTo(target.current * Math.exp(-dy * 0.0025), { x: e.clientX, y: e.clientY })
    },
    step: (by: number) => zoomTo(Math.round((target.current + by) * 10) / 10),
    reset: () => zoomTo(1),
  }
}
export type SmoothZoom = ReturnType<typeof useSmoothZoom>

/** Canvas navigation: Ctrl (or ⌘) + scroll zooms around the mouse; holding Space while over the canvas and dragging moves it. */
export function useCanvasNav(el: HTMLDivElement | null, zoom: Pick<SmoothZoom, "wheel">) {
  const [spaceDown, setSpaceDown] = useState(false)
  const [panning, setPanning] = useState(false)
  const over = useRef(false)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom

  // Ctrl + scroll: a non-passive listener, so the browser's own page zoom doesn't also happen.
  useEffect(() => {
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      zoomRef.current.wheel(e)
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [el])

  // Space: only while the pointer is over the canvas and nobody is typing in a field.
  useEffect(() => {
    if (!el) return
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !over.current || typing(e.target)) return
      e.preventDefault()
      if (!e.repeat) setSpaceDown(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false)
    }
    const blur = () => setSpaceDown(false)
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", blur)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", blur)
    }
  }, [el])

  const handlers = {
    onMouseEnter: () => {
      over.current = true
    },
    onMouseLeave: () => {
      over.current = false
    },
    onMouseDownCapture: (e: React.MouseEvent) => {
      if (!spaceDown || !el || e.button !== 0) return
      e.stopPropagation()
      pan(e)
    },
    // A plain drag on empty canvas (not on a card) also moves it.
    onMouseDown: (e: React.MouseEvent) => {
      const t = e.target as HTMLElement
      if (!el || e.button !== 0 || (t !== el && t.dataset.pan === undefined)) return
      pan(e)
    },
  }
  function pan(e: React.MouseEvent) {
    if (!el) return
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }
    setPanning(true)
    const move = (m: MouseEvent) => {
      el.scrollLeft = start.left - (m.clientX - start.x)
      el.scrollTop = start.top - (m.clientY - start.y)
    }
    const end = () => {
      setPanning(false)
      window.removeEventListener("mousemove", move)
      window.removeEventListener("mouseup", end)
    }
    window.addEventListener("mousemove", move)
    window.addEventListener("mouseup", end)
  }
  return { spaceDown, panning, handlers }
}

const DOTS = { backgroundImage: "radial-gradient(circle, var(--color-border) 1px, transparent 1px)", backgroundSize: "16px 16px" }

/** A dotted canvas that scrolls both ways, with a pinned title bar, zoom controls, Ctrl + scroll zoom and Space + drag. */
export function Canvas({
  title,
  className,
  fab,
  home,
  children,
}: {
  title?: React.ReactNode
  className?: string
  /** A floating button for the bottom-right corner (zoom moves to the left). */
  fab?: React.ReactNode
  /** Change it to bring the element marked data-canvas-home back into view (it is also shown on open). */
  home?: number
  children: React.ReactNode
}) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const z = useSmoothZoom(el)
  const nav = useCanvasNav(el, z)
  const goHome = () => {
    const target = el?.querySelector("[data-canvas-home]")
    if (!el || !target) return
    const box = el.getBoundingClientRect()
    const at = target.getBoundingClientRect()
    el.scrollLeft += at.left - box.left - 24
    el.scrollTop += at.top - box.top - 24
  }
  const hasHome = !!el?.querySelector("[data-canvas-home]")
  useEffect(() => {
    const frame = requestAnimationFrame(goHome)
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el, home])
  return (
    <div className={cn("relative flex flex-col", className)}>
      <div
        ref={setEl}
        {...nav.handlers}
        className={cn("flex-1 overflow-auto rounded-xl border bg-muted/30 p-4 pb-14 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", title ? "pt-16" : "pt-4", (nav.spaceDown || nav.panning) && (nav.panning ? "cursor-grabbing [&_*]:cursor-grabbing" : "cursor-grab [&_*]:cursor-grab"))}
        style={DOTS}
      >
        <div data-pan data-zoom className="flex w-max items-start" style={{ zoom: z.zoom }}>
          {children}
        </div>
      </div>
      {title && (
        <div className="pointer-events-none absolute inset-x-px top-px flex items-center justify-between gap-3 rounded-t-xl border-b bg-card/90 px-4 py-2.5 backdrop-blur-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold">{title}</h3>
          <span className="hidden text-xs text-muted-foreground md:inline">Ctrl + scroll to zoom · Space + drag to move</span>
        </div>
      )}
      <div className={cn("absolute bottom-3 flex items-center gap-0.5 rounded-lg border bg-card p-0.5 shadow-sm", fab ? "left-3" : "right-3")}>
        <Button variant="ghost" size="icon-xs" aria-label="Zoom out" title="Zoom out" disabled={z.zoom <= ZOOM_MIN + 0.001} onClick={() => z.step(-0.1)}>
          <Minus />
        </Button>
        <button type="button" onClick={z.reset} title="Reset to 100%" className="w-11 rounded px-1 text-center text-xs tabular-nums text-muted-foreground hover:bg-muted hover:text-foreground">
          {Math.round(z.zoom * 100)}%
        </button>
        <Button variant="ghost" size="icon-xs" aria-label="Zoom in" title="Zoom in" disabled={z.zoom >= ZOOM_MAX - 0.001} onClick={() => z.step(0.1)}>
          <Plus />
        </Button>
        {hasHome && (
          <Button variant="ghost" size="icon-xs" aria-label="Back to the start" title="Back to the start" onClick={goHome}>
            <LocateFixed />
          </Button>
        )}
      </div>
      {fab && <div className="absolute right-3 bottom-3">{fab}</div>}
    </div>
  )
}

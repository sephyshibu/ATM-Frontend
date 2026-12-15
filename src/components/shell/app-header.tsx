import { LogOut, Monitor, Moon, Settings, Sun } from "lucide-react"
import { useState } from "react"
import { Link, NavLink, useNavigate } from "react-router-dom"

import { Logo } from "@/components/brand/logo"
import { PersonAvatar } from "@/components/common/person-avatar"
import { showToast } from "@/components/common/toast"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useSession } from "@/lib/session"
import { useThemeMode, type ThemeMode } from "@/lib/theme"
import type { Me } from "@/lib/types"
import { cn } from "@/lib/utils"
import { PROFILE_BANNER } from "@/components/common/profile-banner"

import { NotificationBell } from "./notification-bell"

// The app's header: ATM's mark with the area's name, the areas this person can open, and the account menu.

const AREAS = [
  { to: "/my-day", label: "My day", permission: "records.view", or: "work.tasks" },
  { to: "/leads", label: "Leads", permission: "records.view" },
  { to: "/review", label: "Review & launch", permission: "records.view" },
  { to: "/records", label: "Records", permission: "records.view" },
  { to: "/enquiries", label: "Enquiries", permission: "outreach.triage" },
  { to: "/meetings", label: "Meetings", permission: "records.view" },
  // Settings lives in the account menu, not here.
]

function AreaNav() {
  const { can } = useSession()
  const shown = AREAS.filter((a) => can(a.permission) || ("or" in a && !!a.or && can(a.or)))
  if (shown.length < 2) return null
  return (
    <nav aria-label="Areas" className="flex items-center gap-1">
      {shown.map((a) => (
        <NavLink
          key={a.to}
          to={a.to}
          className={({ isActive }) => cn("rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground", isActive && "bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary")}
        >
          {a.label}
        </NavLink>
      ))}
    </nav>
  )
}

const THEMES: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Match the system", icon: Monitor },
]

// The account menu's banner: a soft mesh in the brand blues (the brand tokens adapt in dark mode).
function UserMenu({ me }: { me: Me }) {
  const navigate = useNavigate()
  const { can, signOut } = useSession()
  const [confirm, setConfirm] = useState(false)
  const [mode, setMode] = useThemeMode()
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Account" className="ml-1 rounded-full">
            <PersonAvatar name={me.name} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          {/* Profile card: a gradient banner, the avatar overlapping its edge, name and email left, roles right. */}
          <DropdownMenuLabel className="p-0 font-normal">
            <div aria-hidden className="h-16 rounded-sm" style={{ background: PROFILE_BANNER }} />
            <div className="-mt-7 px-3">
              <PersonAvatar name={me.name} className="size-12 ring-4 ring-popover [&_[data-slot=avatar-fallback]]:text-sm" />
            </div>
            <div className="flex items-start justify-between gap-3 px-3 pt-2 pb-3">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold text-foreground">{me.name}</span>
                <span className="truncate text-xs text-muted-foreground" title={me.email}>
                  {me.email}
                </span>
              </span>
              <span className="flex max-w-[45%] shrink-0 flex-wrap justify-end gap-1 pt-0.5">
                {me.roles.length ? (
                  me.roles.map((r) => (
                    <Badge key={r.id} variant="secondary" className="bg-accent text-accent-foreground">
                      {r.name}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-muted-foreground">No role yet</span>
                )}
              </span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {can("settings.view") && (
            <DropdownMenuItem onSelect={() => navigate("/settings")}>
              <Settings />
              Settings
            </DropdownMenuItem>
          )}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Sun />
              Appearance
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={mode} onValueChange={(v) => setMode(v as ThemeMode)}>
                {THEMES.map((t) => (
                  <DropdownMenuRadioItem key={t.value} value={t.value}>
                    <t.icon />
                    {t.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(true)}>
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out of ATM?</AlertDialogTitle>
            <AlertDialogDescription>You'll sign in with your Google account again next time.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                try {
                  await signOut()
                } catch {
                  showToast("Signed out on this browser. The server didn't answer.", "warning")
                }
                navigate("/login", { replace: true })
              }}
            >
              Sign out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function AppHeader({ me, area, home }: { me: Me; area: string; home: string }) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-6">
        <Link to={home} aria-label={`${area} home`} className="flex min-w-0 items-center rounded-md">
          <Logo area={area} />
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <AreaNav />
          <NotificationBell />
          <UserMenu me={me} />
        </div>
      </div>
    </header>
  )
}

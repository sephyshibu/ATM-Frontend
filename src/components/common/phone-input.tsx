import { type CountryCode, getCountries, getCountryCallingCode, parsePhoneNumberFromString } from "libphonenumber-js"
import { useMemo, useState } from "react"

import { SearchPick } from "@/components/common/search-pick"
import { Input } from "@/components/ui/input"
import { countryName } from "@/lib/records"

// A phone number as a country dial code plus the number. It is still saved as one plain text value, e.g.
// "+91 98765 43210" (the backend takes any text up to 40 characters), so nothing about saving changes.

const MAX = 40

function dialOf(code: string) {
  try {
    return getCountryCallingCode(code as CountryCode)
  } catch {
    return ""
  }
}

/** Splits a saved value into its country and the rest. Text without a known "+code" stays as it is. */
function split(value: string, fallback: string): { country: string; number: string } {
  const v = value.trim()
  if (!v) return { country: fallback, number: "" }
  const parsed = parsePhoneNumberFromString(v)
  if (parsed?.country) return { country: parsed.country, number: parsed.formatNational() }
  // A "+code" the library can't tie to one country (shared codes like +1): keep the fallback if it matches.
  const m = /^\+(\d{1,4})\s*(.*)$/.exec(v)
  if (m) {
    const country = dialOf(fallback) === m[1] ? fallback : (getCountries().find((c) => dialOf(c) === m[1]) ?? fallback)
    return { country, number: m[2] }
  }
  return { country: fallback, number: v }
}

export function PhoneInput({ value, onChange, defaultCountry = "IN" }: { value: string; onChange: (v: string) => void; defaultCountry?: string }) {
  // Read once when the form opens; after that this field owns the value.
  const [start] = useState(() => split(value, defaultCountry))
  const [country, setCountry] = useState(start.country)
  const [number, setNumber] = useState(start.number)
  const options = useMemo(
    () =>
      getCountries()
        .map((c) => ({ value: c, label: countryName(c), hint: `+${dialOf(c)}`, flag: c }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [],
  )
  const emit = (c: string, n: string) => onChange(n.trim() ? `+${dialOf(c)} ${n.trim()}` : "")
  const room = MAX - `+${dialOf(country)} `.length

  return (
    <div className="flex">
      <SearchPick
        options={options}
        value={country}
        onChange={(c) => {
          setCountry(c)
          emit(c, number)
        }}
        required
        triggerLabel={(o) => o.hint ?? ""}
        aria-label="Country code"
        className="w-[104px] shrink-0 rounded-r-none border-r-0"
      />
      <Input
        type="tel"
        inputMode="tel"
        value={number}
        maxLength={room}
        onChange={(e) => {
          const n = e.target.value.replace(/[^\d\s()-]/g, "")
          setNumber(n)
          emit(country, n)
        }}
        placeholder="Phone number"
        aria-label="Phone number"
        className="h-8 min-w-0 flex-1 rounded-l-none text-foreground"
      />
    </div>
  )
}

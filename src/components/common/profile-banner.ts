// The gradient behind profile cards (the account menu, a person's details). Brand blues with a touch of cyan.
export const PROFILE_BANNER = [
  "radial-gradient(120% 140% at 0% 0%, var(--color-brand-300) 0%, transparent 55%)",
  "radial-gradient(90% 120% at 100% 100%, #8fe3f5 0%, transparent 60%)",
  "radial-gradient(70% 90% at 75% 10%, var(--color-brand-400) 0%, transparent 65%)",
  "linear-gradient(135deg, var(--color-brand-600), var(--color-brand-500))",
].join(", ")

/** A lighter, softer version, for larger surfaces such as a person's details. */
export const PROFILE_BANNER_LIGHT = [
  "radial-gradient(120% 140% at 0% 0%, var(--color-brand-100) 0%, transparent 55%)",
  "radial-gradient(90% 120% at 100% 100%, #d4f4fb 0%, transparent 60%)",
  "radial-gradient(70% 90% at 75% 10%, var(--color-brand-200) 0%, transparent 65%)",
  "linear-gradient(135deg, var(--color-brand-200), var(--color-brand-100))",
].join(", ")

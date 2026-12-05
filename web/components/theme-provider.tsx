"use client"

import { ThemeProvider as NextThemesProvider } from "next-themes"
import { usePathname } from "next/navigation"

const LIGHT_ONLY = new Set(["/city"])

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      forcedTheme={LIGHT_ONLY.has(pathname) ? "light" : undefined}
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  )
}

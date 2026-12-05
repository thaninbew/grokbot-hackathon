import type { Metadata } from "next"

import { FtScreen } from "@/components/app/ft-screen"

export const metadata: Metadata = {
  title: "Hindsight · Bridges",
  description: "Every inspection recommendation, tracked until it's fixed.",
}

export default function BridgesPage() {
  return <FtScreen />
}

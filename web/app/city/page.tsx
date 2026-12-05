import type { Metadata } from "next"

import { CityScreen } from "@/components/app/city-screen"

export const metadata: Metadata = {
  title: "Follow-Through · City",
  description: "Every Massachusetts bridge in 3D, urgent ones first.",
}

export default function CityPage() {
  return <CityScreen />
}

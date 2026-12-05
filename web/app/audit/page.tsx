import type { Metadata } from "next"

import { AuditScreen } from "@/components/app/audit-screen"

export const metadata: Metadata = {
  title: "Follow-Through · Audit trail",
  description: "Every LLM call behind the AI-written text, with its prompt, sources, answer and decision.",
}

export default function AuditPage() {
  return <AuditScreen />
}

import type { Metadata } from "next";
import { Landing } from "@/components/landing/landing";

export const metadata: Metadata = {
  title: "AI Sales Platform — the funnel that runs itself, supervised by you",
  description:
    "Lead generation, outreach, AI voice calls, and CRM sync on one durable pipeline — with human approval gates, per-channel consent records, and a full audit trail.",
};

export default function LandingPage() {
  return <Landing />;
}

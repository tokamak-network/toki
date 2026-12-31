"use client";

import dynamic from "next/dynamic";
import ServiceNotice from "@/components/common/ServiceNotice";
import { FEATURES } from "@/lib/features";

// Internal visual-QA route for the AI agent workspace (mirrors /hub-preview).
// Renders AgentWorkspace with preview=true so the auth gate is skipped; seed a
// key in localStorage to view the gallery/connect screens.
const AgentWorkspace = dynamic(() => import("@/components/agent/AgentWorkspace"), {
  ssr: false,
  loading: () => <div className="min-h-screen bg-[#070b14]" />,
});

export default function AgentPreviewPage() {
  if (!FEATURES.aiAccess) {
    return (
      <main className="min-h-screen bg-[#070b14]">
        <ServiceNotice kind="unavailable" />
      </main>
    );
  }
  return <AgentWorkspace preview />;
}

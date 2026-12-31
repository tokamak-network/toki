"use client";

import dynamic from "next/dynamic";
import Header from "@/components/layout/Header";
import ServiceNotice from "@/components/common/ServiceNotice";
import { FEATURES } from "@/lib/features";

// Agent Workspace — the user's stake-powered AI, separate from the TokiChat
// consultation assistant. See docs/ai-agent-workspace.md.
const AgentWorkspace = dynamic(() => import("@/components/agent/AgentWorkspace"), {
  ssr: false,
  loading: () => <div className="min-h-screen bg-[#070b14]" />,
});

export default function AgentPage() {
  return (
    <>
      <Header />
      {/* AI Access is switched off (src/lib/features.ts) */}
      {FEATURES.aiAccess ? (
        <AgentWorkspace />
      ) : (
        <main className="min-h-screen bg-[#070b14] pt-16">
          <ServiceNotice kind="unavailable" />
        </main>
      )}
    </>
  );
}

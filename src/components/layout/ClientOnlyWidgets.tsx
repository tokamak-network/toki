"use client";

// Next 15 no longer allows `next/dynamic(..., { ssr: false })` inside Server
// Components, so the browser-only widgets mounted by the root layout are
// declared here, in a Client Component.
import dynamic from "next/dynamic";

export const TokiChat = dynamic(() => import("@/components/chat/TokiChat"), { ssr: false });
export const NetworkGuard = dynamic(() => import("@/components/layout/NetworkGuard"), { ssr: false });
export const AchievementToast = dynamic(() => import("@/components/achievements/AchievementToast"), { ssr: false });
export const AnalyticsTracker = dynamic(() => import("@/components/analytics/AnalyticsTracker"), { ssr: false });

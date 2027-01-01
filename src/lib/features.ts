// ─── Feature switches (single source of truth) ──────────────────────
//
// toki is being moved to Cloudflare Workers with a reduced feature set.
// Every server-backed feature that is not carried over is switched off HERE —
// the implementation stays in the tree so it can be revived by flipping a flag
// (plus restoring its env vars, see README "Environment variables").
//
// "ended"       → the event/feature is over. API answers 410 Gone, UI shows an
//                 "ended" notice. (gas sponsorship, TON drop, lottery, admin writes)
// "unavailable" → temporarily off. API answers 503, UI shows "not available
//                 right now" and does NOT poll or retry. (AI chat/agent/key vault,
//                 profile rank, first-party analytics)
//
// These are plain constants (not env vars) so Vercel and Cloudflare builds
// behave identically during the cut-over.

export const FEATURES = {
  /** ERC-4337 paymaster gas sponsorship (/api/paymaster, EIP-7702 smart account, session keys). */
  gasSponsorship: false,
  /** Offline-event TON drop (/api/event/ton-drop). */
  tonDrop: false,
  /** Scratch-card lottery (/api/lottery/*). */
  lottery: false,
  /** Admin write endpoints (/api/admin/services PUT). Admin UI is also blocked by middleware. */
  adminWrite: false,
  /** Toki AI chat (/api/chat). Scripted (non-AI) dialogue keeps working. */
  aiChat: false,
  /** AI Access key vault + agent proxy (/api/aikey, /api/agent, /api/agent/usage) and key issuance. */
  aiAccess: false,
  /** Passport leaderboard rank (/api/profile). */
  profileRank: false,
  /** First-party analytics events (/api/analytics/track). GA / Clarity are separate. */
  analytics: false,
} as const;

export type FeatureName = keyof typeof FEATURES;

// Standard JSON responses for switched-off features (see src/lib/features.ts).
import { NextResponse } from "next/server";

const NO_STORE = { "Cache-Control": "no-store" };

/** 410 Gone — the feature/event has ended and will not come back on this deployment. */
export function featureEnded(feature: string): NextResponse {
  return NextResponse.json(
    {
      error: "This feature has ended.",
      reason: "ended",
      feature,
    },
    { status: 410, headers: NO_STORE },
  );
}

/** 503 — temporarily unavailable. Clients must not auto-retry. */
export function featureUnavailable(feature: string): NextResponse {
  return NextResponse.json(
    {
      error: "This feature is not available right now.",
      reason: "unavailable",
      feature,
    },
    // No Retry-After on purpose: there is no ETA, clients should not poll.
    { status: 503, headers: NO_STORE },
  );
}

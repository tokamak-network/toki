"use client";

import Link from "next/link";
import { useTranslation } from "@/components/providers/LanguageProvider";

/**
 * Notice shown in place of a feature that is switched off in src/lib/features.ts.
 *  - kind="ended"       → event/feature is over (server answers 410)
 *  - kind="unavailable" → temporarily off (server answers 503)
 * Purely presentational: never fetches or retries anything.
 */
export default function ServiceNotice({
  kind,
  variant = "page",
  tone = "dark",
  showStakingLink = true,
}: {
  kind: "ended" | "unavailable";
  variant?: "page" | "inline";
  tone?: "dark" | "light";
  showStakingLink?: boolean;
}) {
  const { t } = useTranslation();
  const n = t.serviceNotice;
  const title = kind === "ended" ? n.endedTitle : n.unavailableTitle;
  const body = kind === "ended" ? n.endedBody : n.unavailableBody;
  const light = tone === "light";

  const card = (
    <div
      role="status"
      data-testid={`service-notice-${kind}`}
      className={`w-full max-w-md rounded-2xl border p-6 text-center ${
        light ? "bg-white/80 border-pink-200 text-gray-800" : "bg-white/5 border-white/10 text-gray-100"
      }`}
    >
      <div className="text-3xl mb-3" aria-hidden>
        {kind === "ended" ? "🎉" : "🛠️"}
      </div>
      <h2 className="text-lg font-bold mb-2">{title}</h2>
      <p className={`text-sm leading-relaxed ${light ? "text-gray-600" : "text-gray-400"}`}>{body}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link
          href="/"
          className={`px-4 py-2 rounded-lg text-sm font-medium ${
            light ? "bg-pink-500/10 text-pink-600 hover:bg-pink-500/20" : "bg-white/10 text-white hover:bg-white/15"
          }`}
        >
          {n.backHome}
        </Link>
        {showStakingLink && (
          <Link
            href="/staking"
            className="px-4 py-2 rounded-lg text-sm font-medium bg-accent-blue/80 text-white hover:bg-accent-blue"
          >
            {n.goStaking}
          </Link>
        )}
      </div>
    </div>
  );

  if (variant === "inline") return card;
  return <div className="min-h-[60vh] flex items-center justify-center px-4 py-24">{card}</div>;
}

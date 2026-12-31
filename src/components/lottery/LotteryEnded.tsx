"use client";

import ServiceNotice from "@/components/common/ServiceNotice";

/** Full-page "event ended" screen in the lottery's pink theme. */
export default function LotteryEnded() {
  return (
    <main
      className="min-h-screen flex items-center justify-center"
      style={{
        background: "linear-gradient(180deg, #fff5f7 0%, #ffe4ec 30%, #ffd6e0 50%, #fce8ef 70%, #f5e6f0 100%)",
      }}
    >
      <ServiceNotice kind="ended" tone="light" />
    </main>
  );
}

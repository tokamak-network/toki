import { NextResponse } from "next/server";

// Upbit KRW-tokamak ticker. Same source as tokamak-landing-page's /api/price.
//
// Rendered per request (not ISR) so it works the same on Vercel and on
// Cloudflare Workers without an incremental-cache store. Upstream calls are
// limited by a small per-instance 60s memo plus a 60s CDN/browser cache header.
export const dynamic = "force-dynamic";

const TTL_MS = 60_000;

interface UpbitTicker {
  trade_price: number;
  opening_price: number;
  prev_closing_price: number;
}

interface PriceBody {
  krw: number;
  opening: number;
  closing: number;
  fetchedAt: number;
}

let memo: PriceBody | null = null;

const CACHE_HEADERS = { "Cache-Control": "public, max-age=60, s-maxage=60" };

export async function GET() {
  if (memo && Date.now() - memo.fetchedAt < TTL_MS) {
    return NextResponse.json(memo, { headers: CACHE_HEADERS });
  }
  try {
    const res = await fetch("https://api.upbit.com/v1/ticker?markets=KRW-tokamak", {
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Upbit ${res.status}`);
    }
    const data = (await res.json()) as UpbitTicker[];
    const ticker = data[0];
    if (!ticker) {
      throw new Error("Empty Upbit response");
    }
    memo = {
      krw: ticker.trade_price,
      opening: ticker.opening_price,
      closing: ticker.prev_closing_price,
      fetchedAt: Date.now(),
    };
    return NextResponse.json(memo, { headers: CACHE_HEADERS });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

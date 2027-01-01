import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Default-deny for the admin surface (pages + APIs).
//
// NOTE: this file must live in src/ — with the `src/app` layout Next.js only
// picks up `src/middleware.ts` (a root-level middleware.ts is silently ignored).
// tests/e2e/smoke.spec.ts asserts that these paths return 404.
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/api/admin" ||
    pathname.startsWith("/api/admin/")
  ) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/api/admin", "/api/admin/:path*"],
};

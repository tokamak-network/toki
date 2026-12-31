/**
 * Post-migration smoke test. Run against a LOCAL server only:
 *
 *   npm run cf:preview                       # or: npx wrangler dev --port 8787
 *   BASE_URL=http://localhost:8787 npm run test:smoke
 *
 * Covers: admin default-deny (middleware), 410 for ended features, 503 for
 * unavailable features, the read-only APIs, every page (desktop + mobile,
 * console errors, "ended"/"unavailable" notices) and the staking screen with a
 * MOCK wallet that refuses to sign or send anything.
 *
 * Never point this at production: it sends POST requests.
 */
import { test, expect, type Page, type ConsoleMessage } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL ?? "http://localhost:8787").replace(/\/$/, "");
const SHOTS = process.env.SHOTS_DIR ?? "test-results/smoke-shots";

if (/toki\.tokamak\.network/.test(BASE)) {
  throw new Error("smoke.spec.ts must not run against production");
}

const PAGES = [
  "/", "/agent", "/agent-preview", "/collection", "/dashboard", "/event", "/explore",
  "/get-ton", "/hub-preview", "/lobby-preview", "/lottery", "/lottery/claim?code=TK01-ABCDEF",
  "/lottery/redeem?card=TK01-ABCDEF", "/onboarding", "/private-transfer", "/profile",
  "/profile-preview", "/staking", "/toast-test", "/transitions", "/wallet",
];

// Console noise that is not caused by this app (third-party scripts / local env).
const IGNORED_CONSOLE = [
  /privy|datadoghq/i, // Privy rejects localhost origins for the production app id (+ its CSP reporter)
  /walletconnect|reown|appkit/i,
  /Failed to load resource: the server responded with a status of 40[13]/i,
  /eth\.llamarpc\.com|publicnode|alchemy|thegraph|gateway-arbitrum/i, // public RPC / subgraph without keys locally
  /ERR_NAME_NOT_RESOLVED|ERR_CONNECTION/i,
  /clarity|googletagmanager|gtag/i,
  /Download the React DevTools/i,
];

// Pre-existing on production (Vercel, Next 14) before this migration — tracked
// separately, not regressions: a hydration text mismatch on the home/wallet
// hub (prod logs React #425/#418/#423 there) and a missing onboarding
// background image (404 on prod too).
const KNOWN_PREEXISTING = [
  /Minified React error #418/,
  /\/vn-bg-default\.png/,
];

function collectConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (m: ConsoleMessage) => {
    if (m.type() !== "error") return;
    // Include the source URL so "Failed to load resource" lines can be attributed.
    const text = `${m.text()} @ ${m.location()?.url ?? ""}`;
    if (IGNORED_CONSOLE.some((r) => r.test(text))) return;
    if (KNOWN_PREEXISTING.some((r) => r.test(text))) return;
    errors.push(text.slice(0, 300));
  });
  page.on("pageerror", (e) => {
    if (KNOWN_PREEXISTING.some((r) => r.test(e.message))) return;
    errors.push(`pageerror: ${e.message.slice(0, 300)}`);
  });
  return errors;
}

/** Requests the page makes to switched-off endpoints (must be none). */
function collectDisabledApiCalls(page: Page) {
  const hits: string[] = [];
  const disabled = /\/api\/(paymaster|event\/ton-drop|lottery\/|chat$|agent|aikey|profile$|analytics\/track|admin\/)/;
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin && disabled.test(u.pathname)) hits.push(`${r.method()} ${u.pathname}`);
  });
  return hits;
}

test.describe("server responses", () => {
  test("admin surface is default-deny (middleware)", async ({ request }) => {
    for (const p of ["/admin", "/admin/analytics", "/admin/services", "/api/admin/analytics", "/api/admin/services"]) {
      const r = await request.get(BASE + p);
      expect(r.status(), p).toBe(404);
    }
    const put = await request.put(BASE + "/api/admin/services", { data: [] });
    expect(put.status()).toBe(404);
  });

  test("ended features answer 410", async ({ request }) => {
    const posts = [
      "/api/paymaster", "/api/event/ton-drop", "/api/lottery/choose", "/api/lottery/claim",
      "/api/lottery/mission", "/api/lottery/redeem", "/api/lottery/verify",
    ];
    for (const p of posts) {
      const r = await request.post(BASE + p, { data: { probe: true } });
      expect(r.status(), p).toBe(410);
      expect((await r.json()).reason, p).toBe("ended");
    }
    const g = await request.get(BASE + "/api/lottery/redeem?card=TK01-ABCDEF");
    expect(g.status()).toBe(410);
  });

  test("unavailable features answer 503 without Retry-After", async ({ request }) => {
    const calls: Array<[string, string]> = [
      ["POST", "/api/chat"], ["POST", "/api/agent"], ["POST", "/api/agent/usage"],
      ["GET", "/api/aikey"], ["POST", "/api/aikey"], ["DELETE", "/api/aikey"],
      ["POST", "/api/profile"], ["POST", "/api/analytics/track"],
    ];
    for (const [method, p] of calls) {
      const r = await request.fetch(BASE + p, { method, data: method === "GET" ? undefined : { probe: true } });
      expect(r.status(), `${method} ${p}`).toBe(503);
      expect(r.headers()["retry-after"], p).toBeUndefined();
      expect((await r.json()).reason, p).toBe("unavailable");
    }
  });

  test("read-only APIs keep working", async ({ request }) => {
    const price = await request.get(BASE + "/api/price/tokamak");
    // 502 only if Upbit itself is unreachable from the test machine.
    expect([200, 502]).toContain(price.status());
    if (price.status() === 200) expect(typeof (await price.json()).krw).toBe("number");

    const mcp = await request.post(BASE + "/api/mcp", {
      headers: { accept: "application/json, text/event-stream", "content-type": "application/json" },
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(mcp.status()).toBe(200);
    const text = await mcp.text();
    for (const tool of ["toki_get_apr", "toki_list_operators", "toki_staking_status"]) {
      expect(text).toContain(tool);
    }
    expect((await request.get(BASE + "/api/sse")).status()).not.toBe(200);
  });
});

for (const viewport of [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test.describe(`pages (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.name === "mobile" });

    for (const p of PAGES) {
      test(`${p} renders without console errors`, async ({ page }) => {
        const errors = collectConsole(page);
        const disabledCalls = collectDisabledApiCalls(page);
        const res = await page.goto(BASE + p, { waitUntil: "domcontentloaded" });
        expect(res?.status(), p).toBe(200);
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
        await page.waitForTimeout(1500);

        if (p.startsWith("/lottery") || p === "/event") {
          await expect(page.getByTestId("service-notice-ended").first(), p).toBeVisible();
        }
        if (p === "/agent" || p === "/agent-preview") {
          await expect(page.getByTestId("service-notice-unavailable").first(), p).toBeVisible();
        }

        fs.mkdirSync(SHOTS, { recursive: true });
        const name = `${viewport.name}${p.replace(/[/?=&]+/g, "_") || "_home"}.png`;
        await page.screenshot({ path: path.join(SHOTS, name), fullPage: false });

        expect(disabledCalls, `${p} must not call switched-off APIs`).toEqual([]);
        expect(errors, `${p} console errors`).toEqual([]);
      });
    }
  });
}

test("staking screen with a mock wallet never signs or sends", async ({ page }) => {
  // Minimal EIP-1193 provider: exposes an address, refuses every signing /
  // sending method and records what the app asked for.
  await page.addInitScript(() => {
    const ADDRESS = "0x000000000000000000000000000000000000dEaD";
    const calls: string[] = [];
    const deny = new Set([
      "eth_sendTransaction", "eth_sendRawTransaction", "eth_sign", "personal_sign",
      "eth_signTypedData", "eth_signTypedData_v3", "eth_signTypedData_v4", "wallet_sendCalls",
    ]);
    const listeners: Record<string, Array<(...a: unknown[]) => void>> = {};
    const provider = {
      isMetaMask: true,
      request: async ({ method }: { method: string }) => {
        calls.push(method);
        if (deny.has(method)) {
          const err = new Error("User rejected the request (mock wallet)") as Error & { code: number };
          err.code = 4001;
          throw err;
        }
        switch (method) {
          case "eth_chainId": return "0x1";
          case "net_version": return "1";
          case "eth_accounts":
          case "eth_requestAccounts": return [ADDRESS];
          case "wallet_getCapabilities": return {};
          case "eth_getBalance": return "0x0";
          default: return null;
        }
      },
      on: (ev: string, fn: (...a: unknown[]) => void) => { (listeners[ev] ||= []).push(fn); },
      removeListener: () => {},
    };
    (window as unknown as { ethereum: unknown; __mockWalletCalls: string[] }).ethereum = provider;
    (window as unknown as { __mockWalletCalls: string[] }).__mockWalletCalls = calls;
    window.dispatchEvent(new Event("ethereum#initialized"));
  });

  const errors = collectConsole(page);
  const disabledCalls = collectDisabledApiCalls(page);
  await page.goto(BASE + "/staking", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(2000);
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, "mock-wallet_staking.png") });

  const walletCalls = await page.evaluate(() => (window as unknown as { __mockWalletCalls: string[] }).__mockWalletCalls);
  const signing = walletCalls.filter((m) => /send|sign/i.test(m));
  expect(signing, "no signing/sending requests").toEqual([]);
  expect(disabledCalls).toEqual([]);
  expect(errors).toEqual([]);
});

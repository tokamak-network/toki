/**
 * Staking calldata regression test (no browser, no network, no signing).
 *
 * Builds the exact transaction payloads the live staking UI produces
 * (StakingScreen / DashboardContent / chat staking flow / Get TON) from the
 * shared builders + ABIs + contract addresses, and compares them byte-for-byte
 * with a golden snapshot recorded BEFORE the Next 15 / Cloudflare migration.
 *
 *   npm run test:calldata            # mainnet + sepolia
 *   UPDATE_GOLDEN=1 npm run test:calldata   # re-record (only on purpose!)
 */
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { encodeAbiParameters, encodeFunctionData, parseUnits, type Address } from "viem";
import { buildStakingCalls } from "@/lib/staking-calls";
import { CONTRACTS } from "@/constants/contracts";
import { tonTokenAbi, wtonTokenAbi, depositManagerAbi } from "@/lib/abi";
import { chain } from "@/lib/chain";

const network = process.env.NEXT_PUBLIC_NETWORK === "sepolia" ? "sepolia" : "mainnet";
const GOLDEN = path.join(__dirname, "__golden__", `staking-calldata.${network}.json`);

// Fixed, made-up inputs (no real user data).
const OPERATOR = "0x1111111111111111111111111111111111111111" as Address;
const RAY = BigInt("1000000000"); // 1e9: 18dp -> 27dp

function snapshot() {
  const ton = CONTRACTS.TON as Address;
  const wton = CONTRACTS.WTON as Address;
  const dm = CONTRACTS.DEPOSIT_MANAGER_PROXY as Address;
  const cases: Record<string, unknown> = {};

  const amounts = ["0.000000000000000001", "1", "100", "1234.5678"];
  for (const a of amounts) {
    const v = parseUnits(a, 18);
    cases[`stake:${a}:wton=0`] = buildStakingCalls(ton, wton, dm, OPERATOR, v);
    cases[`stake:${a}:wton=half`] = buildStakingCalls(ton, wton, dm, OPERATOR, v, (v / BigInt(2)) * RAY);
    cases[`stake:${a}:wton=all+dust`] = buildStakingCalls(ton, wton, dm, OPERATOR, v, v * RAY + BigInt(123));
  }

  // Chat staking flow (src/lib/staking-service.ts executeStaking).
  const stakingData = encodeAbiParameters([{ type: "address" }, { type: "address" }], [dm, OPERATOR]);
  cases["chat:approveAndCall:10"] = encodeFunctionData({
    abi: tonTokenAbi,
    functionName: "approveAndCall",
    args: [wton, parseUnits("10", 18), stakingData],
  });

  // Unstake (StakingScreen) and withdraw (DashboardContent).
  cases["unstake:requestWithdrawal:5"] = encodeFunctionData({
    abi: depositManagerAbi,
    functionName: "requestWithdrawal",
    args: [OPERATOR, parseUnits("5", 27)],
  });
  cases["withdraw:processRequests:3"] = encodeFunctionData({
    abi: depositManagerAbi,
    functionName: "processRequests",
    args: [OPERATOR, BigInt(3), true],
  });

  // Get TON: WTON -> TON.
  cases["getton:swapToTON:2"] = encodeFunctionData({
    abi: wtonTokenAbi,
    functionName: "swapToTON",
    args: [parseUnits("2", 27)],
  });

  return {
    network,
    chainId: chain.id,
    contracts: { TON: ton, WTON: wton, DEPOSIT_MANAGER_PROXY: dm, SEIG_MANAGER_PROXY: CONTRACTS.SEIG_MANAGER_PROXY },
    cases,
  };
}

test(`staking calldata is unchanged (${network})`, () => {
  const current = JSON.parse(JSON.stringify(snapshot(), (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  if (process.env.UPDATE_GOLDEN === "1" || !fs.existsSync(GOLDEN)) {
    fs.writeFileSync(GOLDEN, JSON.stringify(current, null, 2) + "\n");
    test.info().annotations.push({ type: "golden", description: `recorded ${GOLDEN}` });
    return;
  }
  const golden = JSON.parse(fs.readFileSync(GOLDEN, "utf8"));
  expect(current).toEqual(golden);
});

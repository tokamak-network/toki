"use client";

import { usePrivy, useWallets } from "@privy-io/react-auth";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useRef } from "react";
import { formatUnits, encodeFunctionData, createWalletClient, custom } from "viem";
import Header from "@/components/layout/Header";
import CardCollection from "./CardCollection";
import StakingSummaryCard from "./StakingSummaryCard";
import AppLauncher from "./AppLauncher";
import AiAccessCard from "./AiAccessCard";
import { FEATURES } from "@/lib/features";
import ReceiveModal from "./ReceiveModal";
import { useEip7702 } from "@/hooks/useEip7702";
import { useStakingSubgraph } from "@/hooks/useStakingSubgraph";
import { useWithdrawalStatus } from "@/hooks/useWithdrawalStatus";
import { usePushNotification } from "@/hooks/usePushNotification";
import { useTranslation } from "@/components/providers/LanguageProvider";
import { publicClient as client, isTestnet, chain } from "@/lib/chain";
import { CONTRACTS } from "@/constants/contracts";
import { depositManagerAbi } from "@/lib/abi";

const TON_ADDRESS = CONTRACTS.TON;
const WTON_ADDRESS = CONTRACTS.WTON;
const DEPOSIT_MANAGER = CONTRACTS.DEPOSIT_MANAGER_PROXY;

const erc20Abi = [
  {
    inputs: [{ name: "account", type: "address" }],
    name: "balanceOf",
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
    type: "function",
  },
] as const;

const accStakedAccountAbi = [
  {
    inputs: [{ name: "account", type: "address" }],
    name: "accStakedAccount",
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [{ name: "account", type: "address" }],
    name: "pendingUnstakedAccount",
    outputs: [{ name: "wtonAmount", type: "uint256" }],
    stateMutability: "view",
    type: "function",
  },
] as const;

interface Balances {
  eth: string;
  ton: string;
  wton: string;
  staked: string;
}

export default function DashboardContent() {
  const { ready, authenticated, user } = usePrivy();
  const { wallets } = useWallets();
  const { smartAccountClient, walletType, paymasterMode } = useEip7702();
  const router = useRouter();
  const [balances, setBalances] = useState<Balances | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [showReceive, setShowReceive] = useState(false);
  const { t } = useTranslation();

  const embeddedWallet = wallets.find((w) => w.walletClientType === "privy");
  const externalWallet = wallets.find((w) => w.walletClientType !== "privy");

  // Check if user explicitly linked an external wallet (e.g. MetaMask).
  // MetaMask injects into useWallets() even after logout/re-login with Privy,
  // so we only use it if the user actually linked it in their account.
  const hasLinkedExternalWallet = user?.linkedAccounts?.some(
    (a) => a.type === "wallet"
  );
  const primaryWallet = (hasLinkedExternalWallet && externalWallet) || embeddedWallet;

  // EIP-7702: EOA === Smart Account, so balance address is always the EOA
  const balanceAddress = primaryWallet?.address;

  // Subgraph: seigniorage earnings breakdown
  const { data: subgraphData, refresh: refreshSubgraph } = useStakingSubgraph(balanceAddress);

  // Withdrawal status (shared between mobile dashboard + lobby)
  const withdrawalStatus = useWithdrawalStatus(balanceAddress);

  // Push notifications for withdrawal readiness
  const { notify, permission: notifPermission, requestPermission, isSupported: notifSupported } = usePushNotification();
  const prevWithdrawableCount = useRef(0);

  useEffect(() => {
    if (
      withdrawalStatus.hasWithdrawable &&
      withdrawalStatus.withdrawableRequests.length > prevWithdrawableCount.current
    ) {
      notify(
        t.dashboard.notificationWithdrawTitle,
        {
          body: t.dashboard.notificationWithdrawBody.replace(
            "{amount}",
            withdrawalStatus.totalWithdrawableFormatted
          ),
          tag: "withdrawal-ready",
        }
      );
    }
    prevWithdrawableCount.current = withdrawalStatus.withdrawableRequests.length;
  }, [withdrawalStatus.hasWithdrawable, withdrawalStatus.withdrawableRequests.length, withdrawalStatus.totalWithdrawableFormatted, notify, t]);

  const fetchBalances = useCallback(async () => {
    if (!balanceAddress) return;
    setLoading(true);
    try {
      const addr = balanceAddress as `0x${string}`;
      // Use multicall to fetch all balances in a single RPC call
      const results = await client.multicall({
        contracts: [
          {
            address: TON_ADDRESS as `0x${string}`,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [addr],
          },
          {
            address: WTON_ADDRESS as `0x${string}`,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [addr],
          },
          {
            address: DEPOSIT_MANAGER as `0x${string}`,
            abi: accStakedAccountAbi,
            functionName: "accStakedAccount",
            args: [addr],
          },
          {
            address: DEPOSIT_MANAGER as `0x${string}`,
            abi: accStakedAccountAbi,
            functionName: "pendingUnstakedAccount",
            args: [addr],
          },
        ],
      });
      // ETH balance is native, fetch separately
      let ethBal = BigInt(0);
      try {
        ethBal = await client.getBalance({ address: addr });
      } catch {
        // ETH balance fetch failed, use 0
      }

      const tonBal = results[0].status === "success" ? (results[0].result as bigint) : BigInt(0);
      const wtonBal = results[1].status === "success" ? (results[1].result as bigint) : BigInt(0);
      const stakedBal = results[2].status === "success" ? (results[2].result as bigint) : BigInt(0);
      const pendingBal = results[3].status === "success" ? (results[3].result as bigint) : BigInt(0);

      // Subtract pending unstaked from total staked to show actual active staking
      const netStaked = stakedBal > pendingBal ? stakedBal - pendingBal : BigInt(0);
      setBalances({
        eth: Number(formatUnits(ethBal, 18)).toFixed(6),
        ton: Number(formatUnits(tonBal, 18)).toLocaleString("en-US", {
          maximumFractionDigits: 2,
        }),
        wton: Number(formatUnits(wtonBal, 27)).toLocaleString("en-US", {
          maximumFractionDigits: 2,
        }),
        staked: Number(formatUnits(netStaked, 27)).toLocaleString("en-US", {
          maximumFractionDigits: 2,
        }),
      });
    } catch (e) {
      // On error (e.g. 429 rate limit), preserve existing data if available
      console.error("Failed to fetch balances:", e);
      setBalances((prev) => prev ?? { eth: "\u2014", ton: "\u2014", wton: "\u2014", staked: "\u2014" });
    }
    setLoading(false);
  }, [balanceAddress]);

  useEffect(() => {
    if (ready && !authenticated) {
      router.push("/");
    }
  }, [ready, authenticated, router]);

  useEffect(() => {
    if (balanceAddress) {
      fetchBalances();
    }
  }, [balanceAddress, fetchBalances]);

  // Auto-refresh balances periodically (30s) to reflect new stakes/withdrawals
  useEffect(() => {
    if (!balanceAddress) return;
    const id = setInterval(() => { fetchBalances(); }, 30_000);
    return () => clearInterval(id);
  }, [balanceAddress, fetchBalances]);

  const handleRefresh = useCallback(() => {
    fetchBalances();
    refreshSubgraph();
  }, [fetchBalances, refreshSubgraph]);

  // Mobile withdrawal execution
  const [mobileWithdrawProcessing, setMobileWithdrawProcessing] = useState<string | null>(null);
  const [mobileWithdrawTxHash, setMobileWithdrawTxHash] = useState<string | null>(null);
  const [mobileWithdrawError, setMobileWithdrawError] = useState<string | null>(null);

  const handleMobileWithdraw = useCallback(async (operatorAddr: string, count: number) => {
    if (!balanceAddress) return;
    setMobileWithdrawProcessing(operatorAddr);
    setMobileWithdrawError(null);
    setMobileWithdrawTxHash(null);
    const depositManagerAddr = DEPOSIT_MANAGER as `0x${string}`;
    const addr = balanceAddress as `0x${string}`;

    try {
      let hash: `0x${string}`;

      if (smartAccountClient) {
        hash = await smartAccountClient.sendTransaction({
          calls: [{
            to: depositManagerAddr,
            data: encodeFunctionData({
              abi: depositManagerAbi,
              functionName: "processRequests",
              args: [operatorAddr as `0x${string}`, BigInt(count), true],
            }),
          }],
        });
      } else if (primaryWallet) {
        const provider = await primaryWallet.getEthereumProvider();
        const walletClient = createWalletClient({ chain, transport: custom(provider), account: addr });
        hash = await walletClient.writeContract({
          address: depositManagerAddr,
          abi: depositManagerAbi,
          functionName: "processRequests",
          args: [operatorAddr as `0x${string}`, BigInt(count), true],
        });
      } else {
        throw new Error("No wallet available");
      }

      setMobileWithdrawTxHash(hash);
      await client.waitForTransactionReceipt({ hash });
      withdrawalStatus.refresh();
      handleRefresh();
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : String(e);
      console.error("Withdraw failed:", errMsg);
      if (errMsg.includes("User rejected")) {
        setMobileWithdrawError(t.dashboard.txRejected);
      } else {
        setMobileWithdrawError(errMsg.slice(0, 200));
      }
    }
    setMobileWithdrawProcessing(null);
  }, [balanceAddress, smartAccountClient, primaryWallet, withdrawalStatus, handleRefresh, t]);

  if (!ready || !authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-gray-400">{t.dashboard.loading}</div>
      </div>
    );
  }

  const addr = balanceAddress || "";
  const shortAddr = addr ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : "\u2014";

  const googleAccount = user?.linkedAccounts?.find(
    (a) => a.type === "google_oauth"
  );
  const emailAccount = user?.linkedAccounts?.find(
    (a) => a.type === "email"
  );
  const displayName =
    (googleAccount as { name?: string })?.name ||
    (emailAccount as { address?: string })?.address ||
    shortAddr ||
    "User";

  const copyAddress = () => {
    navigator.clipboard.writeText(addr);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const stakedNum = parseFloat((balances?.staked || "0").replace(/,/g, "")) || 0;
  const tonNum = parseFloat((balances?.ton || "0").replace(/,/g, "")) || 0;
  const greeting =
    stakedNum > 0
      ? t.hub.greetingStaked.replace("{name}", displayName)
      : tonNum > 0
        ? t.hub.greetingHasTon.replace("{name}", displayName)
        : t.hub.greetingNew.replace("{name}", displayName);
  // Gateway nudge: has TON but isn't staking yet → "don't let it sit, stake it".
  const showStakingNudge = !loading && tonNum > 0 && stakedNum === 0;

  return (
    <div className="min-h-screen bg-grid">
      <Header />
      {showReceive && addr && (
        <ReceiveModal address={addr} onClose={() => setShowReceive(false)} />
      )}

      <main className="max-w-4xl mx-auto px-4 py-12">
          {/* Greeting (non-blocking) */}
          <div className="flex items-center gap-3 mb-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/characters/toki-welcome.png"
              alt="Toki"
              className="w-14 h-14 object-contain shrink-0"
            />
            <p className="text-sm text-gray-200 leading-snug">{greeting}</p>
          </div>

          {/* Profile */}
          <div className="mb-8">
            <h1 className="text-2xl font-bold mb-1">
              {displayName}
            </h1>
            <p className="text-gray-500 text-sm">
              {isTestnet ? "Sepolia Testnet" : "Ethereum Mainnet"}
            </p>
          </div>

          {/* Wallet Card */}
          <div className="card p-6 mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">{t.hub.myWallet}</h2>
              <div className="flex items-center gap-2">
                {smartAccountClient && paymasterMode === "sponsor" && (
                  <span className="px-2 py-0.5 rounded text-xs bg-green-500/20 text-green-400">
                    {t.dashboard.gasless}
                    {walletType === "external" ? " (MetaMask)" : walletType === "embedded" ? " (Embedded)" : ""}
                  </span>
                )}
                {smartAccountClient && paymasterMode === "none" && walletType === "external" && (
                  <span className="px-2 py-0.5 rounded text-xs bg-yellow-500/20 text-yellow-400">
                    EIP-7702
                  </span>
                )}
                {embeddedWallet && (
                  <span className="px-2 py-0.5 rounded text-xs bg-accent-purple/20 text-accent-purple">
                    {t.dashboard.embedded}
                  </span>
                )}
                {externalWallet && (
                  <span className="px-2 py-0.5 rounded text-xs bg-accent-cyan/20 text-accent-cyan">
                    {t.dashboard.external}
                  </span>
                )}
              </div>
            </div>

            {/* Wallet Address */}
            <div className="mb-6">
              <div className="flex items-center gap-3">
                <div className="flex-1 p-3 rounded-lg bg-white/5 font-mono text-sm text-gray-300 truncate">
                  {primaryWallet?.address || "\u2014"}
                </div>
                <button
                  onClick={copyAddress}
                  className="px-4 py-3 rounded-lg bg-white/10 text-sm hover:bg-white/15 transition-colors shrink-0"
                >
                  {copied ? t.dashboard.copied : t.dashboard.copy}
                </button>
              </div>
            </div>

            {/* Balances */}
            <h3 className="text-sm text-gray-400 mb-3">{t.dashboard.balances}</h3>
            <div className="grid sm:grid-cols-3 gap-4 mb-6">
              <BalanceItem
                label="ETH"
                value={loading ? "..." : balances?.eth || "\u2014"}
                color="text-gray-300"
              />
              <BalanceItem
                label="TON"
                value={loading ? "..." : balances?.ton || "\u2014"}
                color="text-accent-cyan"
              />
              <BalanceItem
                label="TON (staked)"
                value={loading ? "..." : balances?.staked || "\u2014"}
                color="text-accent-gold"
              />
            </div>

            {/* Staking Summary with Withdrawal Status */}
            <div className="mt-4 mb-6">
              <StakingSummaryCard
                subgraphData={subgraphData}
                stakedBalance={balances?.staked}
                withdrawalStatus={withdrawalStatus}
                loading={loading}
              />
            </div>

            {/* Mobile Withdrawal Execution */}
            {withdrawalStatus.withdrawableRequests.length > 0 && (
              <div className="card p-4 mb-6">
                <h3 className="text-sm text-gray-400 mb-3 flex items-center gap-2">
                  <span>🔐</span>
                  <span>{t.dashboard.vaultWithdrawalTitle}</span>
                </h3>
                <div className="space-y-3">
                  {!mobileWithdrawProcessing && (
                    <div className="flex items-center gap-2 p-2 rounded-md bg-blue-500/5 border border-blue-500/10">
                      <span className="text-blue-400 text-xs shrink-0">✍️</span>
                      <span className="text-[11px] text-blue-400/80">{t.dashboard.signatureNotice}</span>
                    </div>
                  )}
                  {withdrawalStatus.withdrawableRequests.map((req) => {
                    const formatted = Number(formatUnits(req.amount, 27)).toLocaleString("en-US", { maximumFractionDigits: 2 });
                    return (
                      <div key={`${req.operatorAddress}-${req.index}`} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                        <div>
                          <div className="text-sm font-mono-num text-green-400">{formatted} TON</div>
                          <div className="text-[10px] text-gray-500 font-mono">{req.operatorAddress.slice(0, 10)}...{req.operatorAddress.slice(-4)}</div>
                        </div>
                        <button
                          onClick={() => handleMobileWithdraw(req.operatorAddress, 1)}
                          disabled={mobileWithdrawProcessing === req.operatorAddress}
                          className="px-4 py-2 rounded-lg bg-green-600/80 text-white text-xs font-medium disabled:opacity-40 hover:bg-green-600 transition-colors whitespace-nowrap"
                        >
                          {mobileWithdrawProcessing === req.operatorAddress ? t.dashboard.vaultWithdrawProcessing : t.dashboard.withdrawAsTon}
                        </button>
                      </div>
                    );
                  })}
                  {mobileWithdrawTxHash && (
                    <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                      <div className="text-sm text-green-400">{t.dashboard.txSubmitted}</div>
                      <a
                        href={`https://${isTestnet ? "sepolia." : ""}etherscan.io/tx/${mobileWithdrawTxHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-green-500 hover:text-green-300 font-mono break-all"
                      >
                        {mobileWithdrawTxHash}
                      </a>
                    </div>
                  )}
                  {mobileWithdrawError && (
                    <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
                      <div className="text-sm text-red-400 break-all">{mobileWithdrawError}</div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => setShowReceive(true)}
                className="px-4 py-2 rounded-lg bg-accent-cyan/15 border border-accent-cyan/30 text-sm text-accent-cyan hover:bg-accent-cyan/25 transition-colors"
              >
                {t.hub.receive}
              </button>
              <button
                onClick={handleRefresh}
                className="px-4 py-2 rounded-lg bg-white/10 text-sm text-gray-300 hover:bg-white/15 transition-colors"
              >
                {t.dashboard.refreshBalances}
              </button>
              <a
                href={`https://${isTestnet ? "sepolia." : ""}etherscan.io/address/${addr}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg bg-white/10 text-sm text-gray-300 hover:bg-white/15 transition-colors"
              >
                {t.dashboard.viewOnEtherscan}
              </a>
              {notifSupported && notifPermission !== "granted" && (
                <button
                  onClick={requestPermission}
                  className="px-4 py-2 rounded-lg bg-accent-cyan/10 text-sm text-accent-cyan hover:bg-accent-cyan/20 transition-colors"
                >
                  {t.dashboard.enableNotifications}
                </button>
              )}
              {notifSupported && notifPermission === "granted" && (
                <span className="px-4 py-2 rounded-lg bg-green-500/10 text-sm text-green-400/80">
                  {t.dashboard.notificationsEnabled}
                </span>
              )}
            </div>
          </div>

          {/* Gateway nudge */}
          {showStakingNudge && (
            <a
              href="/staking"
              className="block mb-4 p-3 rounded-xl bg-gradient-to-r from-accent-amber/15 to-accent-cyan/15 border border-accent-amber/30 text-center text-sm font-semibold text-accent-amber hover:scale-[1.01] transition-transform"
            >
              {t.hub.stakingNudge} →
            </a>
          )}

          {/* App Launcher (ecosystem gateway) */}
          <AppLauncher />

          {/* AI Access (stake TON → unlock the Tokamak AI server) */}
          {/* AI Access is switched off (src/lib/features.ts) */}
          {FEATURES.aiAccess && <AiAccessCard stakedTon={stakedNum} loading={loading} />}

          {/* Card Collection */}
          <CardCollection />

          {/* Connected Accounts */}
          <div className="card p-6 mb-6">
            <h2 className="text-lg font-semibold mb-4">{t.dashboard.connectedAccounts}</h2>
            <div className="space-y-3">
              {user?.linkedAccounts?.map((account, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between p-3 rounded-lg bg-white/5 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <AccountIcon type={account.type} />
                    <div>
                      <div className="text-gray-300 capitalize">
                        {account.type.replace(/_/g, " ")}
                      </div>
                      <div className="text-gray-500 text-xs">
                        {getAccountDetail(account)}
                      </div>
                    </div>
                  </div>
                  {"verifiedAt" in account ? (
                    <span className="text-green-400 text-xs">{t.dashboard.verified}</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {/* All Wallets */}
          {wallets.length > 1 && (
            <div className="card p-6">
              <h2 className="text-lg font-semibold mb-4">
                {t.dashboard.allWallets} ({wallets.length})
              </h2>
              <div className="space-y-3">
                {wallets.map((w) => (
                  <div
                    key={w.address}
                    className="flex items-center justify-between p-3 rounded-lg bg-white/5 text-sm"
                  >
                    <div className="font-mono text-gray-300 truncate mr-3">
                      {w.address}
                    </div>
                    <span className="text-gray-500 text-xs shrink-0">
                      {w.walletClientType === "privy"
                        ? t.dashboard.embedded
                        : w.walletClientType}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
    </div>
  );
}

function BalanceItem({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="p-4 rounded-lg bg-white/5">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className={`text-lg font-mono-num font-semibold ${color}`}>
        {value}
      </div>
    </div>
  );
}

function AccountIcon({ type }: { type: string }) {
  const icons: Record<string, string> = {
    google_oauth: "G",
    email: "@",
    wallet: "W",
    phone: "#",
  };
  return (
    <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-sm font-bold text-gray-400">
      {icons[type] || "?"}
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getAccountDetail(account: any): string {
  if (account.email) return account.email as string;
  if (account.address) return account.address as string;
  if (account.name) return account.name as string;
  if (account.phoneNumber) return account.phoneNumber as string;
  return "";
}

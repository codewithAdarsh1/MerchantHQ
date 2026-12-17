import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import ChatSidebar from "@/components/ChatSidebar";
import WhatsAppConnectDialog from "@/components/WhatsAppConnectDialog";
import SocialChannelsDialog from "@/components/SocialChannelsDialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
    accountingApi,
    businessProfileApi,
    ordersApi,
    socialApi,
    whatsappConnectorApi,
    whatsappOrdersApi,
    type AccountingSummary,
    type BusinessIntelligenceSnapshot,
    type BusinessProfile,
    type InventoryItem,
    type OrderItem,
    type SocialAccount,
} from "@/lib/api";
import {
    buildActionableRecommendations,
    buildTimeframeChartData,
    computeDashboardMetrics,
    filterRecommendations,
    selectTopRecommendations,
    type ActionableRecommendation,
    type RecommendationBucket,
    type TimeframeWindow,
} from "@/lib/growth-recommendations";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
    ArrowRight,
    ArrowUpRight,
    Check,
    Copy,
    CreditCard,
    ExternalLink,
    Loader2,
    Megaphone,
    MessageSquare,
    PackagePlus,
    Percent,
    RefreshCw,
    Share2,
    Sparkles,
    Store,
} from "lucide-react";
import {
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

const BUCKET_TABS: Array<{ key: RecommendationBucket; label: string }> = [
    { key: "all", label: "Top Priorities" },
    { key: "restock", label: "Buy Stock" },
    { key: "marketing", label: "Marketing" },
    { key: "clearance", label: "Clearance" },
    { key: "payments", label: "Payments" },
];

const TIMEFRAME_OPTIONS: Array<{ key: TimeframeWindow; label: string }> = [
    { key: "4w", label: "4 Weeks" },
    { key: "2w", label: "14 Days" },
    { key: "1w", label: "This Week" },
];

export default function Dashboard() {
    const navigate = useNavigate();
    const { toast } = useToast();

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [snapshot, setSnapshot] =
        useState<BusinessIntelligenceSnapshot | null>(null);
    const [orders, setOrders] = useState<OrderItem[]>([]);
    const [inventory, setInventory] = useState<InventoryItem[]>([]);
    const [accountingSummary, setAccountingSummary] =
        useState<AccountingSummary | null>(null);
    const [whatsappConnected, setWhatsappConnected] = useState<boolean | null>(
        null
    );
    const [autoReplyEnabled, setAutoReplyEnabled] = useState<boolean>(true);
    const [storeSlug, setStoreSlug] = useState<string>("");
    const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
    const [copiedStorefront, setCopiedStorefront] = useState(false);
    const [businessProfile, setBusinessProfile] =
        useState<BusinessProfile | null>(null);
    const [whatsappDialogOpen, setWhatsappDialogOpen] = useState(false);
    const [socialDialogOpen, setSocialDialogOpen] = useState(false);

    const [timeframe, setTimeframe] = useState<TimeframeWindow>("4w");
    const [bucketFilter, setBucketFilter] =
        useState<RecommendationBucket>("all");
    const [showAllRecommendations, setShowAllRecommendations] = useState(false);
    const [executingId, setExecutingId] = useState<string | null>(null);

    const currency = businessProfile?.currency || "NPR";

    const loadDashboard = useCallback(async (isRefresh = false) => {
        try {
            if (isRefresh) setRefreshing(true);
            setError(null);
            const [
                workspaceRes,
                ordersRes,
                accRes,
                waStatusRes,
                profileRes,
                socialRes,
            ] = await Promise.allSettled([
                whatsappOrdersApi.getWorkspace(),
                ordersApi.list(),
                accountingApi.getSummary(),
                whatsappConnectorApi.getStatus(),
                businessProfileApi.get(),
                socialApi.listAccounts(),
            ]);

            if (workspaceRes.status !== "fulfilled") {
                throw workspaceRes.reason;
            }
            if (ordersRes.status !== "fulfilled") {
                throw ordersRes.reason;
            }

            setSnapshot(workspaceRes.value.intelligence);
            setInventory(workspaceRes.value.inventory);
            setStoreSlug(workspaceRes.value.store_slug || "");
            setAutoReplyEnabled(workspaceRes.value.auto_reply_enabled !== false);
            setOrders(ordersRes.value.orders);
            if (accRes.status === "fulfilled") {
                setAccountingSummary(accRes.value.summary);
            }
            if (waStatusRes.status === "fulfilled") {
                setWhatsappConnected(Boolean(waStatusRes.value.is_connected));
            }
            if (profileRes.status === "fulfilled") {
                setBusinessProfile(profileRes.value.profile);
            }
            if (socialRes.status === "fulfilled") {
                setSocialAccounts(socialRes.value.accounts || []);
                if (!workspaceRes.value.store_slug && socialRes.value.store_slug) {
                    setStoreSlug(socialRes.value.store_slug);
                }
            }
        } catch (err) {
            console.error("Failed to load dashboard:", err);
            setError("Could not load store overview. Please try again.");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        loadDashboard();
        const handler = () => loadDashboard(true);
        window.addEventListener("merchanthq:workspace-updated", handler);
        return () =>
            window.removeEventListener("merchanthq:workspace-updated", handler);
    }, [loadDashboard]);

    const metrics = useMemo(
        () =>
            computeDashboardMetrics({
                snapshot,
                orders,
                inventory,
                timeframe,
            }),
        [snapshot, orders, inventory, timeframe]
    );

    const allRecommendations = useMemo(
        () =>
            buildActionableRecommendations({
                snapshot,
                inventory,
                orders,
                currency,
            }),
        [snapshot, inventory, orders, currency]
    );

    const filteredRecommendations = useMemo(
        () => filterRecommendations(allRecommendations, bucketFilter),
        [allRecommendations, bucketFilter]
    );

    const displayedRecommendations = useMemo(() => {
        if (bucketFilter !== "all" || showAllRecommendations) {
            return filteredRecommendations;
        }
        return selectTopRecommendations(filteredRecommendations, 3);
    }, [bucketFilter, showAllRecommendations, filteredRecommendations]);

    const chartSeries = useMemo(
        () => buildTimeframeChartData(snapshot, timeframe),
        [snapshot, timeframe]
    );

    const skuChartData = useMemo(() => {
        if (!snapshot) return [];
        return snapshot.sku_scorecards.slice(0, 6).map((sku) => ({
            name: sku.name.length > 12 ? `${sku.name.slice(0, 10)}…` : sku.name,
            onHand: sku.current_stock,
            target: sku.suggested_target_stock,
        }));
    }, [snapshot]);

    const handleExecuteRecommendation = async (
        rec: ActionableRecommendation
    ) => {
        if (rec.actionType === "restock" && rec.targetItemId) {
            const qty = rec.suggestedQty || 20;
            setExecutingId(rec.id);
            try {
                const res = await whatsappOrdersApi.adjustStock(
                    rec.targetItemId,
                    {
                        delta: qty,
                        stock_policy: "keep_more",
                    }
                );
                setInventory((prev) =>
                    prev.map((item) =>
                        item.id === res.item.id ? res.item : item
                    )
                );
                if (res.intelligence) setSnapshot(res.intelligence);
                window.dispatchEvent(
                    new CustomEvent("merchanthq:workspace-updated")
                );
                toast({
                    title: `Restocked ${res.item.name}`,
                    description: `Added +${qty} ${res.item.unit}. Now ${res.item.stock_qty} ${res.item.unit} in stock.`,
                });
            } catch {
                toast({
                    title: "Restock failed",
                    description: "Could not update inventory right now.",
                    variant: "destructive",
                });
            } finally {
                setExecutingId(null);
            }
            return;
        }

        if (rec.actionType === "create_campaign") {
            const params = new URLSearchParams();
            if (rec.targetItemName) {
                params.set("product", rec.targetItemName);
            }
            if (rec.targetItemPrice) {
                params.set("price", `${currency} ${rec.targetItemPrice}`);
            }
            params.set(
                "offer",
                rec.bucket === "clearance"
                    ? "15% Clearance Offer · Limited Stock"
                    : "Fresh in stock · Order on WhatsApp"
            );
            params.set("channel", "Instagram & WhatsApp");
            navigate(`/campaigns?${params.toString()}`);
            return;
        }

        if (rec.actionType === "create_automation") {
            navigate("/chat/payments?status=pending");
        }
    };

    const renderActionIcon = (bucket: ActionableRecommendation["bucket"]) => {
        switch (bucket) {
            case "restock":
                return (
                    <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200/70 flex items-center justify-center shrink-0">
                        <PackagePlus className="w-4 h-4 text-amber-700" />
                    </div>
                );
            case "marketing":
                return (
                    <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200/70 flex items-center justify-center shrink-0">
                        <Megaphone className="w-4 h-4 text-emerald-700" />
                    </div>
                );
            case "clearance":
                return (
                    <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                        <Percent className="w-4 h-4 text-slate-700" />
                    </div>
                );
            case "payments":
                return (
                    <div className="w-9 h-9 rounded-lg bg-sky-50 border border-sky-200/70 flex items-center justify-center shrink-0">
                        <CreditCard className="w-4 h-4 text-sky-700" />
                    </div>
                );
        }
    };

    const renderActionLabel = (rec: ActionableRecommendation) => {
        if (rec.actionType === "restock") {
            return `Buy +${rec.suggestedQty || 20} ${rec.unit || "units"}`;
        }
        if (rec.bucket === "clearance") return "Create Promo";
        if (rec.actionType === "create_campaign") return "Boost Campaign";
        return "Review Pending";
    };

    return (
        <div className="flex h-screen w-full bg-[#FAFAFA]">
            <ChatSidebar currentPath="/dashboard" />

            <main className="flex-1 overflow-y-auto p-6 pt-16 md:p-10">
                <div className="max-w-5xl mx-auto space-y-8">
                    {/* Crisp Editorial Header */}
                    <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div>
                            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                                Dashboard
                            </h1>
                            <p className="text-sm text-slate-500 mt-1">
                                {businessProfile?.business_name
                                    ? `${businessProfile.business_name} · ${currency}${businessProfile.location ? ` · ${businessProfile.location}` : ""}`
                                    : "Sales performance, stock health, and what to do next."}
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            <div
                                role="tablist"
                                aria-label="Analytics timeframe"
                                className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
                            >
                                {TIMEFRAME_OPTIONS.map((opt) => (
                                    <button
                                        key={opt.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={timeframe === opt.key}
                                        onClick={() => setTimeframe(opt.key)}
                                        className={cn(
                                            "px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                                            timeframe === opt.key
                                                ? "bg-white text-slate-900 shadow-sm"
                                                : "text-slate-600 hover:text-slate-900"
                                        )}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>

                            <Button
                                variant="outline"
                                size="icon"
                                onClick={() => loadDashboard(true)}
                                disabled={refreshing}
                                aria-label="Refresh dashboard"
                                className="bg-white border-slate-200 h-9 w-9 shrink-0"
                            >
                                <RefreshCw
                                    className={cn(
                                        "w-4 h-4 text-slate-600",
                                        refreshing && "animate-spin"
                                    )}
                                />
                            </Button>

                            <Button
                                size="sm"
                                onClick={() =>
                                    navigate(
                                        `/chat?prompt=${encodeURIComponent(
                                            "What should I focus on this week based on my sales and inventory?"
                                        )}`
                                    )
                                }
                                className="h-9 px-4 whitespace-nowrap shrink-0 gap-1.5"
                            >
                                <Sparkles className="w-3.5 h-3.5" />
                                Ask AI Advisor
                            </Button>
                        </div>
                    </header>

                    {error && (
                        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 flex items-center justify-between gap-4">
                            <p className="text-sm text-red-700">{error}</p>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => loadDashboard(true)}
                            >
                                Retry
                            </Button>
                        </div>
                    )}

                    {!loading && businessProfile?.onboarding_status === "skipped" && (
                        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <p className="text-sm text-slate-700">
                                <span className="font-medium text-slate-900">
                                    Finish customizing your workspace
                                </span>{" "}
                                · Connect your website URL, business category, currency, and delivery rules so the AI understands your store.
                            </p>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                    window.dispatchEvent(
                                        new CustomEvent("merchanthq:open-business-setup")
                                    )
                                }
                                className="h-8 text-xs whitespace-nowrap shrink-0 bg-white border-emerald-200 text-emerald-900 hover:bg-emerald-50 self-start sm:self-auto"
                            >
                                Complete Setup
                            </Button>
                        </div>
                    )}

                    {!loading && (
                        <section
                            aria-label="Storefront and channel readiness"
                            className="rounded-xl border border-slate-200/80 bg-white p-4 grid grid-cols-1 md:grid-cols-3 gap-3"
                        >
                            {/* Storefront AI Chat */}
                            <div className="flex items-center justify-between gap-3 rounded-lg bg-[#FAFAFA] border border-slate-200/70 px-3.5 py-2.5 min-w-0">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <Store className="w-4 h-4 text-emerald-700 shrink-0" />
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-900 truncate">
                                            Live Storefront AI
                                        </p>
                                        <p className="text-[11px] text-slate-500 truncate">
                                            {storeSlug
                                                ? `/store/${storeSlug}`
                                                : "Ready to share"}
                                        </p>
                                    </div>
                                </div>
                                {storeSlug && (
                                    <div className="flex items-center gap-1 shrink-0">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            aria-label="Copy storefront link"
                                            onClick={async () => {
                                                const url = `${window.location.origin}/store/${storeSlug}`;
                                                await navigator.clipboard
                                                    .writeText(url)
                                                    .catch(() => {});
                                                setCopiedStorefront(true);
                                                setTimeout(
                                                    () =>
                                                        setCopiedStorefront(
                                                            false
                                                        ),
                                                    1500
                                                );
                                            }}
                                            className="h-7 w-7 text-slate-600"
                                        >
                                            {copiedStorefront ? (
                                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                            ) : (
                                                <Copy className="w-3.5 h-3.5" />
                                            )}
                                        </Button>
                                        <a
                                            href={`/store/${storeSlug}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                                        >
                                            Open
                                            <ExternalLink className="w-3 h-3" />
                                        </a>
                                    </div>
                                )}
                            </div>

                            {/* WhatsApp Auto-Reply */}
                            <div className="flex items-center justify-between gap-3 rounded-lg bg-[#FAFAFA] border border-slate-200/70 px-3.5 py-2.5 min-w-0">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <MessageSquare
                                        className={cn(
                                            "w-4 h-4 shrink-0",
                                            whatsappConnected
                                                ? "text-emerald-700"
                                                : "text-slate-500"
                                        )}
                                    />
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-900 truncate">
                                            WhatsApp Agent
                                        </p>
                                        <p className="text-[11px] text-slate-500 truncate">
                                            {whatsappConnected
                                                ? autoReplyEnabled
                                                    ? "Connected · AI Auto-Reply ON"
                                                    : "Connected · Auto-Reply Paused"
                                                : "Not connected yet"}
                                        </p>
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setWhatsappDialogOpen(true)}
                                    className="h-7 px-2.5 text-[11px] bg-white border-slate-200 whitespace-nowrap shrink-0"
                                >
                                    {whatsappConnected ? "Manage" : "Connect"}
                                </Button>
                            </div>

                            {/* Social Auto-Publishing */}
                            <div className="flex items-center justify-between gap-3 rounded-lg bg-[#FAFAFA] border border-slate-200/70 px-3.5 py-2.5 min-w-0">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <Share2
                                        className={cn(
                                            "w-4 h-4 shrink-0",
                                            socialAccounts.length > 0
                                                ? "text-emerald-700"
                                                : "text-slate-500"
                                        )}
                                    />
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-900 truncate">
                                            Social Auto-Post
                                        </p>
                                        <p className="text-[11px] text-slate-500 truncate">
                                            {socialAccounts.length > 0
                                                ? `${socialAccounts.length} page${socialAccounts.length === 1 ? "" : "s"} ready`
                                                : "Facebook, Instagram, Telegram"}
                                        </p>
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setSocialDialogOpen(true)}
                                    className="h-7 px-2.5 text-[11px] bg-white border-slate-200 whitespace-nowrap shrink-0"
                                >
                                    {socialAccounts.length > 0
                                        ? "Manage"
                                        : "Connect"}
                                </Button>
                            </div>
                        </section>
                    )}

                    {/* 4 Clean Clickable Summary KPIs */}
                    {loading ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            {[...Array(4)].map((_, idx) => (
                                <div
                                    key={idx}
                                    className="rounded-xl bg-white border border-slate-200/80 p-5 space-y-2.5"
                                >
                                    <Skeleton className="h-3.5 w-28" />
                                    <Skeleton className="h-8 w-36" />
                                    <Skeleton className="h-3.5 w-40" />
                                </div>
                            ))}
                        </div>
                    ) : (
                        <section
                            aria-label="Key store metrics"
                            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
                        >
                            <button
                                type="button"
                                onClick={() => navigate("/chat/payments")}
                                className="rounded-xl bg-white border border-slate-200/80 p-5 text-left hover:border-emerald-300 transition-colors"
                            >
                                <p className="text-xs font-medium text-slate-500">
                                    Total Sales
                                </p>
                                <p className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
                                    {currency}{" "}
                                    {metrics.totalRevenueNpr.toLocaleString()}
                                </p>
                                <p className="text-xs text-slate-500 mt-2 tabular-nums">
                                    {metrics.completedOrdersCount} settled ·{" "}
                                    {metrics.pendingOrdersCount} pending
                                </p>
                            </button>

                            <button
                                type="button"
                                onClick={() =>
                                    navigate("/chat/payments?view=accounting")
                                }
                                className="rounded-xl bg-white border border-slate-200/80 p-5 text-left hover:border-emerald-300 transition-colors"
                            >
                                <p className="text-xs font-medium text-slate-500">
                                    Net Profit
                                </p>
                                <p
                                    className={cn(
                                        "text-2xl font-bold mt-2 font-mono tabular-nums",
                                        (accountingSummary?.net_profit_npr ??
                                            0) >= 0
                                            ? "text-emerald-700"
                                            : "text-rose-700"
                                    )}
                                >
                                    {currency}{" "}
                                    {(
                                        accountingSummary?.net_profit_npr ?? 0
                                    ).toLocaleString()}
                                </p>
                                <p className="text-xs text-slate-500 mt-2 tabular-nums">
                                    {accountingSummary?.profit_margin_pct ?? 0}%
                                    margin · {currency}{" "}
                                    {(
                                        accountingSummary?.total_expenses_npr ??
                                        0
                                    ).toLocaleString()}{" "}
                                    costs
                                </p>
                            </button>

                            <button
                                type="button"
                                onClick={() => navigate("/inventory")}
                                className="rounded-xl bg-white border border-slate-200/80 p-5 text-left hover:border-emerald-300 transition-colors"
                            >
                                <p className="text-xs font-medium text-slate-500">
                                    Inventory Health
                                </p>
                                <p className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
                                    {metrics.inventoryHealthPct}%
                                </p>
                                <p className="text-xs text-slate-500 mt-2 tabular-nums">
                                    {metrics.lowOrOutSkuCount > 0 ? (
                                        <span className="text-amber-700 font-medium">
                                            {metrics.lowOrOutSkuCount} restock
                                        </span>
                                    ) : (
                                        <span className="text-emerald-700 font-medium">
                                            All stocked
                                        </span>
                                    )}{" "}
                                    · {currency}{" "}
                                    {metrics.inventoryValuationNpr.toLocaleString()}
                                </p>
                            </button>

                            <button
                                type="button"
                                onClick={() => navigate("/whatsapp-orders")}
                                className="rounded-xl bg-white border border-slate-200/80 p-5 text-left hover:border-emerald-300 transition-colors"
                            >
                                <p className="text-xs font-medium text-slate-500">
                                    Missed Stock Demand
                                </p>
                                <p className="text-2xl font-bold text-amber-700 mt-2 font-mono tabular-nums">
                                    {currency}{" "}
                                    {metrics.recoverableMissedNpr.toLocaleString()}
                                </p>
                                <p className="text-xs text-slate-500 mt-2 tabular-nums">
                                    {metrics.conversionRatePct}% WhatsApp fill
                                    rate
                                </p>
                            </button>
                        </section>
                    )}

                    {/* Focused Recommended Next Steps */}
                    <section
                        aria-labelledby="growth-recs-heading"
                        className="rounded-xl bg-white border border-slate-200/80 overflow-hidden"
                    >
                        <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                                <h2
                                    id="growth-recs-heading"
                                    className="text-base font-semibold text-slate-900"
                                >
                                    Recommended Next Steps
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Clear actions based on your historical sales
                                    and current stock.
                                </p>
                            </div>

                            <div
                                role="tablist"
                                aria-label="Recommendation categories"
                                className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto"
                            >
                                {BUCKET_TABS.map((tab) => (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={bucketFilter === tab.key}
                                        onClick={() => {
                                            setBucketFilter(tab.key);
                                            setShowAllRecommendations(false);
                                        }}
                                        className={cn(
                                            "px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                                            bucketFilter === tab.key
                                                ? "bg-white text-slate-900 shadow-sm"
                                                : "text-slate-600 hover:text-slate-900"
                                        )}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {loading ? (
                            <div className="p-6 space-y-4">
                                {[...Array(3)].map((_, i) => (
                                    <Skeleton
                                        key={i}
                                        className="h-16 rounded-lg"
                                    />
                                ))}
                            </div>
                        ) : displayedRecommendations.length === 0 ? (
                            <div className="p-10 text-center space-y-2">
                                <p className="text-sm text-slate-600">
                                    No recommendations in this category right
                                    now.
                                </p>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setBucketFilter("all")}
                                >
                                    View top priorities
                                </Button>
                            </div>
                        ) : (
                            <>
                                <div className="divide-y divide-slate-100">
                                    {displayedRecommendations.map((rec) => {
                                        const isBusy = executingId === rec.id;
                                        return (
                                            <div
                                                key={rec.id}
                                                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                                            >
                                                <div className="flex items-start gap-3.5 min-w-0">
                                                    {renderActionIcon(
                                                        rec.bucket
                                                    )}
                                                    <div className="min-w-0">
                                                        <h3 className="text-sm font-semibold text-slate-900">
                                                            {rec.title}
                                                        </h3>
                                                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                                            {rec.evidence}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-12 sm:pl-0">
                                                    <span className="text-xs font-mono font-medium text-emerald-700 tabular-nums whitespace-nowrap">
                                                        {rec.impactLabel}
                                                    </span>
                                                    <Button
                                                        size="sm"
                                                        variant={
                                                            rec.actionType ===
                                                            "restock"
                                                                ? "default"
                                                                : "outline"
                                                        }
                                                        disabled={isBusy}
                                                        onClick={() =>
                                                            handleExecuteRecommendation(
                                                                rec
                                                            )
                                                        }
                                                        className={cn(
                                                            "h-8 text-xs whitespace-nowrap shrink-0 gap-1.5",
                                                            rec.actionType !==
                                                                "restock" &&
                                                                "bg-white border-slate-200 text-slate-800 hover:bg-emerald-50 hover:text-emerald-900 hover:border-emerald-200"
                                                        )}
                                                    >
                                                        {isBusy ? (
                                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                        ) : null}
                                                        {renderActionLabel(rec)}
                                                        <ArrowRight className="w-3.5 h-3.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {bucketFilter === "all" &&
                                    filteredRecommendations.length > 3 && (
                                        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/50 flex justify-center">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setShowAllRecommendations(
                                                        (v) => !v
                                                    )
                                                }
                                                className="text-xs font-medium text-slate-600 hover:text-emerald-700 transition-colors"
                                            >
                                                {showAllRecommendations
                                                    ? "Show fewer recommendations"
                                                    : `Show all ${filteredRecommendations.length} recommendations`}
                                            </button>
                                        </div>
                                    )}
                            </>
                        )}
                    </section>

                    {/* Clean 2-Chart Row */}
                    <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="rounded-xl bg-white border border-slate-200/80 p-6">
                            <div className="flex items-start justify-between gap-3 mb-5">
                                <div>
                                    <h2 className="text-sm font-semibold text-slate-900">
                                        Sales vs Missed Demand
                                    </h2>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Captured revenue compared to stockout
                                        losses
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => navigate("/chat/payments")}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900 whitespace-nowrap shrink-0"
                                >
                                    Orders Ledger
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                </button>
                            </div>

                            {loading ? (
                                <Skeleton className="h-56 w-full rounded-lg" />
                            ) : (
                                <div className="h-56 w-full">
                                    <ResponsiveContainer
                                        width="100%"
                                        height="100%"
                                    >
                                        <BarChart
                                            data={chartSeries}
                                            margin={{
                                                top: 4,
                                                right: 4,
                                                left: -8,
                                                bottom: 0,
                                            }}
                                        >
                                            <CartesianGrid
                                                strokeDasharray="3 3"
                                                vertical={false}
                                                stroke="#e2e8f0"
                                            />
                                            <XAxis
                                                dataKey="label"
                                                tick={{
                                                    fontSize: 12,
                                                    fill: "#64748b",
                                                }}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <YAxis
                                                tick={{
                                                    fontSize: 11,
                                                    fill: "#64748b",
                                                }}
                                                axisLine={false}
                                                tickLine={false}
                                                tickFormatter={(v) =>
                                                    v >= 1000
                                                        ? `${Math.round(v / 1000)}k`
                                                        : String(v)
                                                }
                                            />
                                            <Tooltip
                                                formatter={(value: unknown) =>
                                                    `${currency} ${Number(value).toLocaleString()}`
                                                }
                                                contentStyle={{
                                                    borderRadius: "10px",
                                                    border: "1px solid #e2e8f0",
                                                    fontSize: "12px",
                                                }}
                                            />
                                            <Bar
                                                dataKey="captured_npr"
                                                name="Sales"
                                                fill="#059669"
                                                radius={[4, 4, 0, 0]}
                                                maxBarSize={36}
                                            />
                                            <Bar
                                                dataKey="missed_npr"
                                                name="Missed"
                                                fill="#f59e0b"
                                                radius={[4, 4, 0, 0]}
                                                maxBarSize={36}
                                            />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            )}
                        </div>

                        <div className="rounded-xl bg-white border border-slate-200/80 p-6">
                            <div className="flex items-start justify-between gap-3 mb-5">
                                <div>
                                    <h2 className="text-sm font-semibold text-slate-900">
                                        Stock vs Recommended Level
                                    </h2>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Current units on hand compared to target
                                        stock
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => navigate("/inventory")}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900 whitespace-nowrap shrink-0"
                                >
                                    Inventory
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                </button>
                            </div>

                            {loading ? (
                                <Skeleton className="h-56 w-full rounded-lg" />
                            ) : skuChartData.length === 0 ? (
                                <div className="h-56 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-lg bg-[#FAFAFA] px-6 space-y-2">
                                    <p className="text-sm font-medium text-slate-700">
                                        No catalog items added yet
                                    </p>
                                    <p className="text-xs text-slate-500 max-w-xs">
                                        Add your first product or scan your website to populate inventory benchmarks.
                                    </p>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => navigate("/inventory")}
                                        className="h-8 text-xs bg-white"
                                    >
                                        Go to Inventory
                                    </Button>
                                </div>
                            ) : (
                                <div className="h-56 w-full">
                                    <ResponsiveContainer
                                        width="100%"
                                        height="100%"
                                    >
                                        <BarChart
                                            data={skuChartData}
                                            margin={{
                                                top: 4,
                                                right: 4,
                                                left: -14,
                                                bottom: 0,
                                            }}
                                        >
                                            <CartesianGrid
                                                strokeDasharray="3 3"
                                                vertical={false}
                                                stroke="#e2e8f0"
                                            />
                                            <XAxis
                                                dataKey="name"
                                                interval={0}
                                                tick={{
                                                    fontSize: 10,
                                                    fill: "#64748b",
                                                }}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <YAxis
                                                tick={{
                                                    fontSize: 11,
                                                    fill: "#64748b",
                                                }}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <Tooltip
                                                contentStyle={{
                                                    borderRadius: "10px",
                                                    border: "1px solid #e2e8f0",
                                                    fontSize: "12px",
                                                }}
                                            />
                                            <Bar
                                                dataKey="onHand"
                                                name="On Hand"
                                                fill="#10b981"
                                                radius={[4, 4, 0, 0]}
                                                maxBarSize={26}
                                            />
                                            <Bar
                                                dataKey="target"
                                                name="Recommended"
                                                fill="#cbd5e1"
                                                radius={[4, 4, 0, 0]}
                                                maxBarSize={26}
                                            />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            )}
                        </div>
                    </section>
                </div>
            </main>

            <WhatsAppConnectDialog
                open={whatsappDialogOpen}
                onOpenChange={setWhatsappDialogOpen}
                onStatusChange={setWhatsappConnected}
            />

            <SocialChannelsDialog
                open={socialDialogOpen}
                onOpenChange={setSocialDialogOpen}
                onAccountsUpdated={setSocialAccounts}
            />
        </div>
    );
}

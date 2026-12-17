import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import ChatSidebar from "@/components/ChatSidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import CombosSection from "@/components/inventory/CombosSection";
import {
    businessProfileApi,
    whatsappOrdersApi,
    type ComboBundleRecord,
    type InventoryItem,
    type InventorySellMode,
    type StockDemandSuggestion,
    type StockPolicy,
} from "@/lib/api";
import { estimateStockCoverDays } from "@/lib/growth-recommendations";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
    Check,
    Download,
    Loader2,
    Megaphone,
    Package,
    Pencil,
    Plus,
    RefreshCw,
    Search,
    Trash2,
} from "lucide-react";

type InventoryStatusFilter =
    | "all"
    | "out_of_stock"
    | "restock"
    | "healthy"
    | "slow";

export default function Inventory() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { toast } = useToast();

    const activeSection: "products" | "combos" =
        searchParams.get("tab") === "combos" ? "combos" : "products";
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [currency, setCurrency] = useState("NPR");
    const [inventory, setInventory] = useState<InventoryItem[]>([]);
    const [combos, setCombos] = useState<ComboBundleRecord[]>([]);
    const [createComboRequested, setCreateComboRequested] = useState(false);
    const [suggestions, setSuggestions] = useState<StockDemandSuggestion[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] =
        useState<InventoryStatusFilter>("all");
    const [busyId, setBusyId] = useState<string | null>(null);
    const [inlineEditId, setInlineEditId] = useState<string | null>(null);
    const [inlineQtyDraft, setInlineQtyDraft] = useState("");

    // Add / Edit Product Modal
    const [modalOpen, setModalOpen] = useState(false);
    const [editingItemId, setEditingItemId] = useState<string | null>(null);
    const [skuName, setSkuName] = useState("");
    const [skuUnit, setSkuUnit] = useState("kg");
    const [skuPrice, setSkuPrice] = useState("");
    const [skuStock, setSkuStock] = useState("");
    const [skuThreshold, setSkuThreshold] = useState("6");
    const [skuSellMode, setSkuSellMode] = useState<InventorySellMode>("loose");
    const [skuPackSizes, setSkuPackSizes] = useState("");
    const [savingSku, setSavingSku] = useState(false);

    // Delete Confirmation Modal
    const [itemToDelete, setItemToDelete] = useState<InventoryItem | null>(
        null
    );
    const [deletingSku, setDeletingSku] = useState(false);

    const loadInventory = useCallback(
        async (isRefresh = false) => {
            try {
                if (isRefresh) setRefreshing(true);
                const [data, profileRes] = await Promise.all([
                    whatsappOrdersApi.getWorkspace(),
                    businessProfileApi.get().catch(() => null),
                ]);
                setInventory(data.inventory);
                setCombos(data.combos ?? []);
                setSuggestions(data.suggestions);
                if (profileRes?.profile?.currency) {
                    setCurrency(profileRes.profile.currency);
                }
            } catch {
                toast({
                    title: "Could not load inventory",
                    description: "Please refresh and try again.",
                    variant: "destructive",
                });
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [toast]
    );

    useEffect(() => {
        loadInventory();
        const refreshHandler = () => {
            void loadInventory(false);
        };
        window.addEventListener("merchanthq:workspace-updated", refreshHandler);
        return () => {
            window.removeEventListener(
                "merchanthq:workspace-updated",
                refreshHandler
            );
        };
    }, [loadInventory]);

    const suggestionMap = useMemo(
        () => new Map(suggestions.map((s) => [s.item_id, s])),
        [suggestions]
    );

    const summary = useMemo(() => {
        const totalValue = inventory.reduce(
            (s, i) => s + Math.max(0, i.stock_qty) * Math.max(0, i.price),
            0
        );
        const outOfStock = inventory.filter(
            (i) => i.stock_policy !== "discontinue" && i.stock_qty <= 0
        ).length;
        const restockNeeded = inventory.filter(
            (i) =>
                i.stock_policy !== "discontinue" &&
                i.stock_qty <= i.low_stock_threshold
        ).length;
        const slowOrStopped = inventory.filter((i) => {
            const tag = suggestionMap.get(i.id)?.decision_tag;
            return tag === "reduce_or_drop" || tag === "discontinued";
        }).length;
        return {
            totalValue,
            totalSkus: inventory.length,
            outOfStock,
            restockNeeded,
            slowOrStopped,
        };
    }, [inventory, suggestionMap]);

    const filteredItems = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return inventory.filter((item) => {
            const sug = suggestionMap.get(item.id);
            const tag = sug?.decision_tag;
            const isOutOfStock =
                item.stock_policy !== "discontinue" && item.stock_qty <= 0;
            const needsRestock =
                item.stock_policy !== "discontinue" &&
                item.stock_qty <= item.low_stock_threshold;
            const isSlow = tag === "reduce_or_drop" || tag === "discontinued";

            if (statusFilter === "out_of_stock" && !isOutOfStock) return false;
            if (statusFilter === "restock" && !needsRestock) return false;
            if (statusFilter === "slow" && !isSlow) return false;
            if (statusFilter === "healthy" && (needsRestock || isSlow))
                return false;

            if (!q) return true;
            return (
                item.name.toLowerCase().includes(q) ||
                item.unit.toLowerCase().includes(q) ||
                (item.pack_sizes ?? []).some((p) =>
                    p.toLowerCase().includes(q)
                )
            );
        });
    }, [inventory, suggestionMap, statusFilter, searchQuery]);

    const handleAdjustStock = async (
        item: InventoryItem,
        opts: { delta?: number; stock_qty?: number; stock_policy?: StockPolicy }
    ) => {
        setBusyId(item.id);
        try {
            const res = await whatsappOrdersApi.adjustStock(item.id, opts);
            setInventory((prev) =>
                prev.map((i) => (i.id === res.item.id ? res.item : i))
            );
            setSuggestions(res.suggestions);
            window.dispatchEvent(new CustomEvent("merchanthq:workspace-updated"));
            toast({
                title: `${res.item.name} updated`,
                description: opts.stock_policy
                    ? `Policy set to ${opts.stock_policy.replace("_", " ")}`
                    : `Stock is now ${res.item.stock_qty} ${res.item.unit}`,
            });
        } catch {
            toast({
                title: "Update failed",
                variant: "destructive",
            });
        } finally {
            setBusyId(null);
        }
    };

    const commitInlineStockEdit = async (item: InventoryItem) => {
        const parsed = Number(inlineQtyDraft);
        setInlineEditId(null);
        if (!Number.isFinite(parsed) || parsed < 0) return;
        const rounded = Math.round(parsed * 1000) / 1000;
        if (Math.abs(rounded - item.stock_qty) < 0.0001) return;
        await handleAdjustStock(item, { stock_qty: rounded });
    };

    const handleExportInventoryCsv = () => {
        if (filteredItems.length === 0) {
            toast({
                title: "Nothing to export",
                description: "No matching products in the current view.",
            });
            return;
        }
        const escapeCell = (v: string | number) => {
            const s = String(v ?? "");
            return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const header = [
            "Product",
            "Unit",
            `Price (${currency})`,
            "On Hand",
            "Low Stock Alert",
            "Selling Mode",
            "Pack Sizes",
            "Stock Policy",
        ];
        const lines = [
            header.join(","),
            ...filteredItems.map((i) =>
                [
                    i.name,
                    i.unit,
                    i.price,
                    i.stock_qty,
                    i.low_stock_threshold,
                    i.sell_mode === "fixed_packs" ? "Fixed Packets" : "Loose",
                    (i.pack_sizes ?? []).join(" / "),
                    i.stock_policy || "auto",
                ]
                    .map(escapeCell)
                    .join(",")
            ),
        ];
        const blob = new Blob([lines.join("\n")], {
            type: "text/csv;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `merchanthq-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
        toast({
            title: "Inventory CSV downloaded",
            description: `Exported ${filteredItems.length} SKUs.`,
        });
    };

    const openEditModal = useCallback((item?: InventoryItem) => {
        if (item) {
            setEditingItemId(item.id);
            setSkuName(item.name);
            setSkuUnit(item.unit);
            setSkuPrice(String(item.price));
            setSkuStock(String(item.stock_qty));
            setSkuThreshold(String(item.low_stock_threshold));
            setSkuSellMode(
                item.sell_mode === "fixed_packs" ? "fixed_packs" : "loose"
            );
            setSkuPackSizes((item.pack_sizes ?? []).join(", "));
        } else {
            setEditingItemId(null);
            setSkuName("");
            setSkuUnit("kg");
            setSkuPrice("");
            setSkuStock("");
            setSkuThreshold("6");
            setSkuSellMode("loose");
            setSkuPackSizes("");
        }
        setModalOpen(true);
    }, []);

    useEffect(() => {
        if (searchParams.get("action") === "new-sku") {
            openEditModal();
            const next = new URLSearchParams(searchParams);
            next.delete("action");
            setSearchParams(next, { replace: true });
            return;
        }
        const editId = searchParams.get("edit");
        if (editId && inventory.length > 0) {
            const matched = inventory.find((i) => i.id === editId);
            if (matched) {
                openEditModal(matched);
            }
            const next = new URLSearchParams(searchParams);
            next.delete("edit");
            setSearchParams(next, { replace: true });
        }
    }, [searchParams, setSearchParams, openEditModal, inventory]);

    const handleSaveProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        const priceNum = Number(skuPrice);
        const stockNum = Number(skuStock);
        const thresholdNum = Number(skuThreshold);
        if (!skuName.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
            toast({
                title: "Check product details",
                description: `Enter a product or service name and positive ${currency} price.`,
                variant: "destructive",
            });
            return;
        }
        const parsedPacks =
            skuSellMode === "fixed_packs"
                ? skuPackSizes
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                : [];
        setSavingSku(true);
        try {
            const res = await whatsappOrdersApi.upsertInventoryItem({
                id: editingItemId ?? undefined,
                name: skuName.trim(),
                unit: skuUnit.trim() || "kg",
                price: priceNum,
                stock_qty: Number.isFinite(stockNum) ? Math.max(0, stockNum) : 0,
                low_stock_threshold: Number.isFinite(thresholdNum)
                    ? Math.max(0, thresholdNum)
                    : 6,
                sell_mode: skuSellMode,
                pack_sizes: parsedPacks,
            });
            setInventory((prev) => {
                const exists = prev.some((i) => i.id === res.item.id);
                return exists
                    ? prev.map((i) => (i.id === res.item.id ? res.item : i))
                    : [res.item, ...prev];
            });
            setSuggestions(res.suggestions);
            setModalOpen(false);
            setEditingItemId(null);
            window.dispatchEvent(new CustomEvent("merchanthq:workspace-updated"));
            toast({
                title: editingItemId ? "Product updated" : "Product saved",
                description: `${res.item.name} · ${currency} ${res.item.price}/${res.item.unit}`,
            });
        } catch {
            toast({
                title: "Could not save product",
                variant: "destructive",
            });
        } finally {
            setSavingSku(false);
        }
    };

    const confirmDeleteItem = async () => {
        if (!itemToDelete) return;
        setDeletingSku(true);
        try {
            const res = await whatsappOrdersApi.deleteInventoryItem(
                itemToDelete.id
            );
            setInventory((prev) =>
                prev.filter((i) => i.id !== itemToDelete.id)
            );
            setSuggestions(res.suggestions);
            window.dispatchEvent(new CustomEvent("merchanthq:workspace-updated"));
            toast({
                title: `${itemToDelete.name} removed`,
                description: "Catalog and demand signals updated.",
            });
            setItemToDelete(null);
        } catch {
            toast({
                title: "Delete failed",
                description: "Could not delete inventory SKU.",
                variant: "destructive",
            });
        } finally {
            setDeletingSku(false);
        }
    };

    return (
        <div className="flex h-screen w-full bg-[#FAFAFA]">
            <ChatSidebar currentPath="/inventory" />

            <main className="flex-1 overflow-y-auto p-5 pt-16 md:p-8">
                <div className="max-w-6xl mx-auto space-y-6">
                    <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div>
                            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                                Inventory &amp; Stock Catalog
                            </h1>
                            <p className="text-sm text-slate-500 mt-0.5">
                                Every SKU listed here sells independently on WhatsApp Order Desk. Adjust fractional or unit stock, reorder alerts, and promotions below.
                            </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            {activeSection === "products" && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={handleExportInventoryCsv}
                                    className="bg-white border-slate-200 whitespace-nowrap"
                                >
                                    <Download className="w-3.5 h-3.5 mr-1.5" />
                                    Export CSV
                                </Button>
                            )}
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => loadInventory(true)}
                                disabled={refreshing}
                                className="bg-white border-slate-200 whitespace-nowrap"
                            >
                                <RefreshCw
                                    className={cn(
                                        "w-3.5 h-3.5 mr-1.5",
                                        refreshing && "animate-spin"
                                    )}
                                />
                                Refresh
                            </Button>
                            {activeSection === "products" ? (
                                <Button
                                    size="sm"
                                    onClick={() => openEditModal()}
                                    className="whitespace-nowrap gap-1.5"
                                >
                                    <Plus className="w-4 h-4" />
                                    Add Product
                                </Button>
                            ) : (
                                <Button
                                    size="sm"
                                    onClick={() => setCreateComboRequested(true)}
                                    disabled={inventory.length < 2}
                                    className="whitespace-nowrap gap-1.5"
                                >
                                    <Plus className="w-4 h-4" />
                                    Create Combo
                                </Button>
                            )}
                        </div>
                    </header>

                    {/* Primary Catalog Section Switcher */}
                    <div
                        role="tablist"
                        aria-label="Catalog sections"
                        className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeSection === "products"}
                            onClick={() => setSearchParams({})}
                            className={cn(
                                "px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap",
                                activeSection === "products"
                                    ? "bg-white text-slate-900 shadow-sm"
                                    : "text-slate-600 hover:text-slate-900"
                            )}
                        >
                            Products ({summary.totalSkus})
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeSection === "combos"}
                            onClick={() => setSearchParams({ tab: "combos" })}
                            className={cn(
                                "px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap",
                                activeSection === "combos"
                                    ? "bg-white text-slate-900 shadow-sm"
                                    : "text-slate-600 hover:text-slate-900"
                            )}
                        >
                            Combos &amp; Bundles ({combos.length})
                        </button>
                    </div>

                    {activeSection === "combos" ? (
                        <CombosSection
                            combos={combos}
                            inventory={inventory}
                            currency={currency}
                            onCombosChange={setCombos}
                            createModalOpen={createComboRequested}
                            onCreateModalOpenChange={setCreateComboRequested}
                        />
                    ) : (
                        <>
                    {/* 4-Card Summary */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="rounded-xl bg-white border border-slate-200/80 px-5 py-4">
                            <p className="text-xs font-medium text-slate-500">
                                Stock Valuation
                            </p>
                            <p className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
                                {currency} {summary.totalValue.toLocaleString()}
                            </p>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/80 px-5 py-4">
                            <p className="text-xs font-medium text-slate-500">
                                Active Catalog SKUs
                            </p>
                            <p className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
                                {summary.totalSkus}
                            </p>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/80 px-5 py-4">
                            <p className="text-xs font-medium text-slate-500">
                                Restock Needed
                            </p>
                            <p className="text-2xl font-bold text-amber-700 mt-1 font-mono tabular-nums">
                                {summary.restockNeeded}
                            </p>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/80 px-5 py-4">
                            <p className="text-xs font-medium text-slate-500">
                                Slow / Discontinued
                            </p>
                            <p className="text-2xl font-bold text-slate-700 mt-1 font-mono tabular-nums">
                                {summary.slowOrStopped}
                            </p>
                        </div>
                    </div>

                    {/* Filters & Table */}
                    <div className="rounded-xl bg-white border border-slate-200/80 overflow-hidden">
                        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div
                                role="tablist"
                                aria-label="Inventory status filter"
                                className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start"
                            >
                                {(
                                    [
                                        {
                                            key: "all",
                                            label: `All SKUs (${summary.totalSkus})`,
                                        },
                                        {
                                            key: "out_of_stock",
                                            label: `Out of Stock (${summary.outOfStock})`,
                                        },
                                        {
                                            key: "restock",
                                            label: `Restock Needed (${summary.restockNeeded})`,
                                        },
                                        { key: "healthy", label: "Healthy" },
                                        { key: "slow", label: "Slow Moving" },
                                    ] as const
                                ).map((tab) => (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={statusFilter === tab.key}
                                        onClick={() => setStatusFilter(tab.key)}
                                        className={cn(
                                            "px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                                            statusFilter === tab.key
                                                ? "bg-white text-slate-900 shadow-sm"
                                                : "text-slate-600 hover:text-slate-900"
                                        )}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <div className="relative w-full sm:w-64">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <Input
                                    value={searchQuery}
                                    onChange={(e) =>
                                        setSearchQuery(e.target.value)
                                    }
                                    placeholder="Search SKU name..."
                                    aria-label="Search inventory SKUs"
                                    className="pl-9 h-9 bg-slate-50 border-slate-200"
                                />
                            </div>
                        </div>

                        {loading ? (
                            <div className="p-12 flex items-center justify-center gap-2 text-slate-500">
                                <Loader2 className="w-5 h-5 animate-spin text-primary" />
                                <span className="text-sm">
                                    Loading inventory...
                                </span>
                            </div>
                        ) : inventory.length === 0 ? (
                            <div className="p-12 text-center space-y-3">
                                <Package className="w-10 h-10 text-slate-300 mx-auto" />
                                <div className="space-y-1">
                                    <p className="text-sm font-semibold text-slate-800">
                                        Your catalog is empty
                                    </p>
                                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                                        Add your own products or services, scan your business website with AI, or load a starter kit for your industry.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                    <Button
                                        size="sm"
                                        onClick={() => openEditModal()}
                                        className="gap-1.5"
                                    >
                                        <Plus className="w-4 h-4" />
                                        Add First Product
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                            window.dispatchEvent(
                                                new CustomEvent(
                                                    "merchanthq:open-business-setup"
                                                )
                                            )
                                        }
                                    >
                                        Import from Website / Setup
                                    </Button>
                                </div>
                            </div>
                        ) : filteredItems.length === 0 ? (
                            <div className="p-12 text-center space-y-3">
                                <Package className="w-10 h-10 text-slate-300 mx-auto" />
                                <p className="text-sm font-medium text-slate-700">
                                    No matching products found
                                </p>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        setStatusFilter("all");
                                        setSearchQuery("");
                                    }}
                                >
                                    Reset filters
                                </Button>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                                            <TableHead className="text-xs font-semibold text-slate-500">
                                                Product
                                            </TableHead>
                                            <TableHead className="text-right text-xs font-semibold text-slate-500">
                                                Unit Price
                                            </TableHead>
                                            <TableHead className="text-right text-xs font-semibold text-slate-500">
                                                On Hand
                                            </TableHead>
                                            <TableHead className="text-right text-xs font-semibold text-slate-500">
                                                Cover
                                            </TableHead>
                                            <TableHead className="text-xs font-semibold text-slate-500">
                                                Stock Policy
                                            </TableHead>
                                            <TableHead className="text-right text-xs font-semibold text-slate-500">
                                                Adjust &amp; Promote
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredItems.map((item) => {
                                            const isBusy = busyId === item.id;
                                            const cover =
                                                estimateStockCoverDays(item);
                                            const isLow =
                                                item.stock_policy !==
                                                    "discontinue" &&
                                                item.stock_qty <=
                                                    item.low_stock_threshold;
                                            return (
                                                <TableRow
                                                    key={item.id}
                                                    className="hover:bg-slate-50/60"
                                                >
                                                    <TableCell>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                openEditModal(
                                                                    item
                                                                )
                                                            }
                                                            className="text-left font-medium text-slate-900 hover:text-emerald-700"
                                                        >
                                                            <span>{item.name}</span>
                                                            <span className="block text-xs font-normal text-slate-500">
                                                                {item.sell_mode === "fixed_packs"
                                                                    ? `Fixed packs: ${item.pack_sizes?.length ? item.pack_sizes.join(", ") : `1 ${item.unit}`}`
                                                                    : "Loose / weighable"}{" "}
                                                                ·{" "}
                                                                {
                                                                    item.chat_request_count
                                                                }{" "}
                                                                requests · alert{" "}
                                                                {
                                                                    item.low_stock_threshold
                                                                }{" "}
                                                                {item.unit}
                                                            </span>
                                                        </button>
                                                    </TableCell>
                                                    <TableCell className="text-right font-mono text-sm tabular-nums text-slate-800">
                                                        {currency}{" "}
                                                        {item.price.toLocaleString()}
                                                        /{item.unit}
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        {inlineEditId === item.id ? (
                                                            <div className="inline-flex items-center justify-end gap-1">
                                                                <Input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    autoFocus
                                                                    aria-label={`Set stock quantity for ${item.name}`}
                                                                    value={inlineQtyDraft}
                                                                    onChange={(e) =>
                                                                        setInlineQtyDraft(
                                                                            e.target.value
                                                                        )
                                                                    }
                                                                    onKeyDown={(e) => {
                                                                        if (
                                                                            e.key ===
                                                                            "Enter"
                                                                        ) {
                                                                            e.preventDefault();
                                                                            void commitInlineStockEdit(
                                                                                item
                                                                            );
                                                                        } else if (
                                                                            e.key ===
                                                                            "Escape"
                                                                        ) {
                                                                            setInlineEditId(
                                                                                null
                                                                            );
                                                                        }
                                                                    }}
                                                                    className="h-7 w-20 text-right font-mono text-xs bg-white"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        void commitInlineStockEdit(
                                                                            item
                                                                        )
                                                                    }
                                                                    aria-label={`Save stock for ${item.name}`}
                                                                    className="h-7 w-7 inline-flex items-center justify-center rounded border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                                                >
                                                                    <Check className="w-3.5 h-3.5" />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                title="Click to set exact stock"
                                                                onClick={() => {
                                                                    setInlineEditId(
                                                                        item.id
                                                                    );
                                                                    setInlineQtyDraft(
                                                                        String(
                                                                            item.stock_qty
                                                                        )
                                                                    );
                                                                }}
                                                                className={cn(
                                                                    "inline-flex items-center gap-1 font-mono text-sm font-semibold tabular-nums hover:underline",
                                                                    item.stock_qty <=
                                                                        0
                                                                        ? "text-red-600"
                                                                        : isLow
                                                                          ? "text-amber-700"
                                                                          : "text-emerald-700"
                                                                )}
                                                            >
                                                                {item.stock_qty}{" "}
                                                                {item.unit}
                                                            </button>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-right font-mono text-xs text-slate-500 tabular-nums">
                                                        {cover === null
                                                            ? "Idle"
                                                            : `${cover}d`}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Select
                                                            value={
                                                                item.stock_policy ||
                                                                "auto"
                                                            }
                                                            disabled={isBusy}
                                                            onValueChange={(
                                                                val
                                                            ) =>
                                                                handleAdjustStock(
                                                                    item,
                                                                    {
                                                                        stock_policy:
                                                                            val as StockPolicy,
                                                                    }
                                                                )
                                                            }
                                                        >
                                                            <SelectTrigger className="h-8 w-36 text-xs bg-white">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="auto">
                                                                    Auto
                                                                </SelectItem>
                                                                <SelectItem value="keep_more">
                                                                    Keep More
                                                                </SelectItem>
                                                                <SelectItem value="keep_steady">
                                                                    Keep Steady
                                                                </SelectItem>
                                                                <SelectItem value="reduce_stock">
                                                                    Reduce Stock
                                                                </SelectItem>
                                                                <SelectItem value="discontinue">
                                                                    Discontinue
                                                                </SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <div className="inline-flex items-center gap-1">
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={
                                                                    isBusy ||
                                                                    item.stock_qty <=
                                                                        0
                                                                }
                                                                onClick={() =>
                                                                    handleAdjustStock(
                                                                        item,
                                                                        {
                                                                            delta: -1,
                                                                        }
                                                                    )
                                                                }
                                                                className="h-7 px-2 text-xs font-mono"
                                                            >
                                                                {isBusy ? (
                                                                    <Loader2 className="w-3 h-3 animate-spin" />
                                                                ) : (
                                                                    "-1"
                                                                )}
                                                            </Button>
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={
                                                                    isBusy
                                                                }
                                                                onClick={() =>
                                                                    handleAdjustStock(
                                                                        item,
                                                                        {
                                                                            delta: 1,
                                                                        }
                                                                    )
                                                                }
                                                                className="h-7 px-2 text-xs font-mono"
                                                            >
                                                                +1
                                                            </Button>
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={
                                                                    isBusy
                                                                }
                                                                onClick={() =>
                                                                    handleAdjustStock(
                                                                        item,
                                                                        {
                                                                            delta: 10,
                                                                        }
                                                                    )
                                                                }
                                                                className="h-7 px-2 text-xs font-mono"
                                                            >
                                                                +10
                                                            </Button>
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                onClick={() =>
                                                                    navigate(
                                                                        `/campaigns?product=${encodeURIComponent(
                                                                            item.name
                                                                        )}&price=${encodeURIComponent(
                                                                            `${currency} ${item.price}`
                                                                        )}`
                                                                    )
                                                                }
                                                                className="h-7 px-2 text-xs text-emerald-700 hover:text-emerald-900 gap-1"
                                                            >
                                                                <Megaphone className="w-3 h-3" />
                                                                Promote
                                                            </Button>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                aria-label={`Edit ${item.name}`}
                                                                onClick={() =>
                                                                    openEditModal(
                                                                        item
                                                                    )
                                                                }
                                                                className="h-7 w-7 text-slate-500 hover:text-slate-900"
                                                            >
                                                                <Pencil className="w-3.5 h-3.5" />
                                                            </Button>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                aria-label={`Delete ${item.name}`}
                                                                onClick={() =>
                                                                    setItemToDelete(
                                                                        item
                                                                    )
                                                                }
                                                                className="h-7 w-7 text-slate-400 hover:text-rose-600"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </Button>
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </div>
                        </>
                    )}
                </div>
            </main>

            <Dialog
                open={modalOpen}
                onOpenChange={(open) => {
                    setModalOpen(open);
                    if (!open) setEditingItemId(null);
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {editingItemId
                                ? "Edit Inventory SKU"
                                : "Add Inventory SKU"}
                        </DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={handleSaveProduct}
                        className="space-y-4 mt-2"
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="inv-name">Product / Service Name</Label>
                            <Input
                                id="inv-name"
                                value={skuName}
                                onChange={(e) => setSkuName(e.target.value)}
                                placeholder="e.g., Classic Tee or Signature Espresso"
                                required
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="inv-price">Price ({currency})</Label>
                                <Input
                                    id="inv-price"
                                    type="number"
                                    min="1"
                                    value={skuPrice}
                                    onChange={(e) =>
                                        setSkuPrice(e.target.value)
                                    }
                                    placeholder="140"
                                    required
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="inv-unit">Unit</Label>
                                <Input
                                    id="inv-unit"
                                    value={skuUnit}
                                    onChange={(e) => setSkuUnit(e.target.value)}
                                    placeholder="pcs / kg / box / session"
                                    required
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="inv-stock">Stock Qty</Label>
                                <Input
                                    id="inv-stock"
                                    type="number"
                                    step="any"
                                    min="0"
                                    value={skuStock}
                                    onChange={(e) =>
                                        setSkuStock(e.target.value)
                                    }
                                    placeholder="20"
                                    required
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="inv-threshold">
                                    Low Stock Alert
                                </Label>
                                <Input
                                    id="inv-threshold"
                                    type="number"
                                    step="any"
                                    min="0"
                                    value={skuThreshold}
                                    onChange={(e) =>
                                        setSkuThreshold(e.target.value)
                                    }
                                    placeholder="6"
                                />
                            </div>
                        </div>
                        <div className="space-y-2 pt-1">
                            <Label>Selling Mode</Label>
                            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                                <button
                                    type="button"
                                    onClick={() => setSkuSellMode("loose")}
                                    className={cn(
                                        "py-1.5 text-xs font-medium rounded-md transition-colors",
                                        skuSellMode === "loose"
                                            ? "bg-white text-slate-900 shadow-sm"
                                            : "text-slate-600 hover:text-slate-900"
                                    )}
                                >
                                    Loose / Weighable
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSkuSellMode("fixed_packs")
                                    }
                                    className={cn(
                                        "py-1.5 text-xs font-medium rounded-md transition-colors",
                                        skuSellMode === "fixed_packs"
                                            ? "bg-white text-slate-900 shadow-sm"
                                            : "text-slate-600 hover:text-slate-900"
                                    )}
                                >
                                    Fixed Packets
                                </button>
                            </div>
                        </div>
                        {skuSellMode === "fixed_packs" && (
                            <div className="space-y-1.5">
                                <Label htmlFor="inv-pack-sizes">
                                    Available Pack Sizes (comma-separated)
                                </Label>
                                <Input
                                    id="inv-pack-sizes"
                                    value={skuPackSizes}
                                    onChange={(e) =>
                                        setSkuPackSizes(e.target.value)
                                    }
                                    placeholder="e.g., 500ml, 1L"
                                />
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {[
                                        "500ml, 1L",
                                        "250g, 500g, 1kg",
                                        "1 pack",
                                    ].map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() =>
                                                setSkuPackSizes(preset)
                                            }
                                            className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] text-slate-600"
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        <DialogFooter className="pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setModalOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={savingSku}>
                                {savingSku && (
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                )}
                                Save Product
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog
                open={Boolean(itemToDelete)}
                onOpenChange={(open) => {
                    if (!open && !deletingSku) setItemToDelete(null);
                }}
            >
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>
                            Delete {itemToDelete?.name}?
                        </DialogTitle>
                        <DialogDescription>
                            This permanently removes this SKU from your live
                            catalog and WhatsApp AI stock checks.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setItemToDelete(null)}
                            disabled={deletingSku}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={confirmDeleteItem}
                            disabled={deletingSku}
                        >
                            {deletingSku && (
                                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                            )}
                            {deletingSku ? "Deleting..." : "Delete SKU"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

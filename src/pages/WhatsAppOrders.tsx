import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import ChatSidebar from "@/components/ChatSidebar";
import WhatsAppConnectDialog from "@/components/WhatsAppConnectDialog";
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
import OrderChatStream, {
    type ComposerMode,
} from "@/components/whatsapp/OrderChatStream";
import {
    businessProfileApi,
    whatsappConnectorApi,
    whatsappOrdersApi,
    type WhatsAppConnectionStatus,
    type WhatsAppOrderThread,
} from "@/lib/api";
import { normalizeCurrency } from "@/lib/currency";
import { stripWhatsAppFormatting } from "@/lib/whatsapp-format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
    Plus,
    Loader2,
    Search,
    RefreshCw,
    X,
    QrCode,
} from "lucide-react";

type ThreadStatusFilter = "all" | "active" | "completed";
type MobileDeskPane = "chats" | "conversation";

function formatRelativeTime(iso: string): string {
    const ms = new Date(iso).getTime();
    if (!Number.isFinite(ms)) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return `${diffDay}d ago`;
    return new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
    });
}

export default function WhatsAppOrders() {
    const [searchParams, setSearchParams] = useSearchParams();
    const { toast } = useToast();
    const [mobilePane, setMobilePane] = useState<MobileDeskPane>("conversation");
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const [threads, setThreads] = useState<WhatsAppOrderThread[]>([]);
    const [currency, setCurrency] = useState("NPR");
    const [waStatus, setWaStatus] = useState<WhatsAppConnectionStatus | null>(
        null
    );
    const [waDialogOpen, setWaDialogOpen] = useState(false);
    const [dismissWaPrompt, setDismissWaPrompt] = useState(false);

    const [selectedThreadId, setSelectedThreadId] = useState<string | null>(
        null
    );
    const [threadSearch, setThreadSearch] = useState("");
    const [threadFilter, setThreadFilter] = useState<ThreadStatusFilter>("all");
    const [livePoll, setLivePoll] = useState(true);
    const [copiedPhone, setCopiedPhone] = useState(false);

    // Chat composer
    const [composerMode, setComposerMode] = useState<ComposerMode>("owner");
    const [messageText, setMessageText] = useState("");
    const [sendingMessage, setSendingMessage] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // New Chat modal
    const [newChatOpen, setNewChatOpen] = useState(false);
    const [newCustomerName, setNewCustomerName] = useState("");
    const [newCustomerPhone, setNewCustomerPhone] = useState("");
    const [newCustomerLocation, setNewCustomerLocation] = useState("");
    const [creatingThread, setCreatingThread] = useState(false);

    const loadWorkspace = useCallback(
        async (silent = false) => {
            try {
                if (!silent) setRefreshing(true);
                const [data, waRes, bpRes] = await Promise.all([
                    whatsappOrdersApi.getWorkspace(),
                    whatsappConnectorApi.getStatus().catch(() => null),
                    businessProfileApi.get().catch(() => null),
                ]);
                setThreads(data.threads);
                if (waRes) setWaStatus(waRes);
                if (bpRes) setCurrency(normalizeCurrency(bpRes.profile.currency));
                setSelectedThreadId((prev) => {
                    if (prev && data.threads.some((t) => t.id === prev))
                        return prev;
                    return data.threads[0]?.id ?? null;
                });
            } catch {
                if (!silent) {
                    toast({
                        title: "Could not load WhatsApp chats",
                        description: "Please refresh and try again.",
                        variant: "destructive",
                    });
                }
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [toast]
    );

    useEffect(() => {
        loadWorkspace();
        const handleUpdated = () => {
            businessProfileApi
                .get()
                .then((bp) => setCurrency(normalizeCurrency(bp.profile.currency)))
                .catch(() => {});
        };
        window.addEventListener("merchanthq:workspace-updated", handleUpdated);
        return () =>
            window.removeEventListener("merchanthq:workspace-updated", handleUpdated);
    }, [loadWorkspace]);

    useEffect(() => {
        if (searchParams.get("action") === "new-chat") {
            setNewChatOpen(true);
            const next = new URLSearchParams(searchParams);
            next.delete("action");
            setSearchParams(next, { replace: true });
        }
    }, [searchParams, setSearchParams]);

    useEffect(() => {
        if (!livePoll || sendingMessage) return;
        const id = window.setInterval(() => {
            void loadWorkspace(true);
        }, 8000);
        return () => window.clearInterval(id);
    }, [livePoll, sendingMessage, loadWorkspace]);

    const selectedThread = useMemo(
        () =>
            threads.find((t) => t.id === selectedThreadId) || threads[0] || null,
        [threads, selectedThreadId]
    );

    const threadCounts = useMemo(() => {
        let active = 0;
        let completed = 0;
        for (const t of threads) {
            if (t.status === "completed") completed += 1;
            else active += 1;
        }
        return { all: threads.length, active, completed };
    }, [threads]);

    const filteredThreads = useMemo(() => {
        const q = threadSearch.trim().toLowerCase();
        return threads.filter((t) => {
            if (threadFilter === "active" && t.status === "completed") {
                return false;
            }
            if (threadFilter === "completed" && t.status !== "completed") {
                return false;
            }
            if (!q) return true;
            return (
                t.customer_name.toLowerCase().includes(q) ||
                (t.phone || "").toLowerCase().includes(q) ||
                (t.location || "").toLowerCase().includes(q)
            );
        });
    }, [threads, threadSearch, threadFilter]);

    const handleSendMessage = async (
        overrideText?: string,
        image?: { data: string; mimeType: string }
    ) => {
        if (!selectedThread || sendingMessage) return;
        const textToSend = (overrideText ?? messageText).trim();
        if (!textToSend && !image) return;

        setSendingMessage(true);
        try {
            const res = await whatsappOrdersApi.sendMessage(selectedThread.id, {
                sender: composerMode,
                text: textToSend || "Sent payment screenshot",
                image,
            });
            setThreads((prev) =>
                prev.map((t) => (t.id === res.thread.id ? res.thread : t))
            );
            if (!overrideText) setMessageText("");
            window.dispatchEvent(new CustomEvent("merchanthq:workspace-updated"));

            if (res.payment_verification) {
                toast({
                    title: res.payment_verification.verified
                        ? `Payment Verified (${res.payment_verification.method})`
                        : "Payment Screenshot Not Verified",
                    description: res.payment_verification.reason,
                    variant: res.payment_verification.verified
                        ? "default"
                        : "destructive",
                });
            } else if (res.finalized_invoice) {
                toast({
                    title: `Order Confirmed (${res.finalized_invoice.id})`,
                    description: `${res.finalized_invoice.total_display} recorded in Orders & Bookkeeping.`,
                });
            }
        } catch {
            toast({
                title: "Message failed",
                description: "Could not send message. Please try again.",
                variant: "destructive",
            });
        } finally {
            setSendingMessage(false);
        }
    };

    const handleCreateThread = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newCustomerName.trim()) return;
        setCreatingThread(true);
        try {
            const created = await whatsappOrdersApi.createThread({
                customer_name: newCustomerName.trim(),
                phone: newCustomerPhone.trim(),
                location: newCustomerLocation.trim(),
            });
            setThreads((prev) => [created, ...prev]);
            setSelectedThreadId(created.id);
            setMobilePane("conversation");
            setNewCustomerName("");
            setNewCustomerPhone("");
            setNewCustomerLocation("");
            setNewChatOpen(false);
            window.dispatchEvent(new CustomEvent("merchanthq:workspace-updated"));
        } catch {
            toast({
                title: "Could not start chat",
                description: "Please check customer details.",
                variant: "destructive",
            });
        } finally {
            setCreatingThread(false);
        }
    };

    return (
        <div className="flex h-screen w-full bg-[#FAFAFA]">
            <ChatSidebar currentPath="/whatsapp-orders" />

            <main className="flex-1 overflow-y-auto p-5 pt-16 md:p-7">
                <div className="max-w-7xl mx-auto space-y-4">
                    {/* Clean Chat Monitor Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div>
                            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                                WhatsApp Chats
                            </h1>
                            <p className="text-sm text-slate-500 mt-0.5">
                                Watch AI customer conversations in real time and reply manually when needed.
                            </p>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setWaDialogOpen(true)}
                                className="bg-white border-slate-200 whitespace-nowrap"
                            >
                                <QrCode className="w-4 h-4 mr-1.5 text-emerald-700" />
                                {waStatus?.is_connected
                                    ? "WhatsApp Connected"
                                    : "Connect WhatsApp"}
                            </Button>
                        </div>
                    </div>

                    {waStatus && !waStatus.is_connected && !dismissWaPrompt && (
                        <div className="rounded-xl bg-white border border-slate-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <p className="text-xs text-slate-600">
                                <span className="font-semibold text-slate-900">
                                    WhatsApp Business not linked
                                </span>{" "}
                                · Scan QR with your store phone to receive real customer messages automatically.
                            </p>
                            <div className="flex items-center gap-2 shrink-0">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setWaDialogOpen(true)}
                                    className="h-8 text-xs bg-white"
                                >
                                    <QrCode className="w-3.5 h-3.5 mr-1.5 text-emerald-700" />
                                    Connect QR
                                </Button>
                                <button
                                    type="button"
                                    onClick={() => setDismissWaPrompt(true)}
                                    aria-label="Dismiss connection notice"
                                    className="p-1 text-slate-400 hover:text-slate-600"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    )}

                    {loading ? (
                        <div className="flex items-center justify-center py-24 text-slate-500 gap-2">
                            <Loader2 className="w-5 h-5 animate-spin text-primary" />
                            <span>Loading WhatsApp chats...</span>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {/* Mobile Pane Switcher (< lg) */}
                            <div
                                className="lg:hidden grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg"
                                role="tablist"
                                aria-label="WhatsApp chats mobile panes"
                            >
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={mobilePane === "chats"}
                                    onClick={() => setMobilePane("chats")}
                                    className={cn(
                                        "py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                                        mobilePane === "chats"
                                            ? "bg-white text-slate-900 shadow-sm"
                                            : "text-slate-600"
                                    )}
                                >
                                    Chats ({threads.length})
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={mobilePane === "conversation"}
                                    onClick={() => setMobilePane("conversation")}
                                    className={cn(
                                        "py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                                        mobilePane === "conversation"
                                            ? "bg-white text-slate-900 shadow-sm"
                                            : "text-slate-600"
                                    )}
                                >
                                    Chat View
                                </button>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 items-stretch lg:h-[calc(100vh-11.5rem)] lg:min-h-[540px] lg:max-h-[720px]">
                                {/* Left Rail: Customer Chats */}
                                <section
                                    className={cn(
                                        "rounded-xl bg-white border border-slate-200/80 flex flex-col overflow-hidden min-h-[480px] lg:min-h-0",
                                        mobilePane !== "chats" && "hidden lg:flex"
                                    )}
                                >
                                    <div className="p-3.5 border-b border-slate-100 space-y-2.5 shrink-0">
                                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                                            <h2 className="text-[13px] font-semibold text-slate-900 truncate">
                                                Customer Chats
                                            </h2>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setLivePoll((v) => !v)
                                                    }
                                                    className={cn(
                                                        "text-[11px] font-medium px-2 py-1 rounded border whitespace-nowrap shrink-0",
                                                        livePoll
                                                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                                            : "border-slate-200 bg-slate-50 text-slate-500"
                                                    )}
                                                    title="Auto-refresh every 8 seconds"
                                                >
                                                    {livePoll ? "Auto On" : "Auto Off"}
                                                </button>
                                                <Button
                                                    type="button"
                                                    size="icon"
                                                    variant="ghost"
                                                    onClick={() =>
                                                        loadWorkspace(false)
                                                    }
                                                    disabled={refreshing}
                                                    aria-label="Refresh chats"
                                                    className="h-7 w-7 text-slate-500 shrink-0"
                                                >
                                                    <RefreshCw
                                                        className={cn(
                                                            "w-3.5 h-3.5",
                                                            refreshing &&
                                                                "animate-spin"
                                                        )}
                                                    />
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() =>
                                                        setNewChatOpen(true)
                                                    }
                                                    className="h-7 text-xs px-2 whitespace-nowrap shrink-0"
                                                >
                                                    <Plus className="w-3.5 h-3.5 mr-1" />
                                                    New Chat
                                                </Button>
                                            </div>
                                        </div>

                                        <div className="relative">
                                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                            <Input
                                                value={threadSearch}
                                                onChange={(e) =>
                                                    setThreadSearch(e.target.value)
                                                }
                                                placeholder="Search customer or phone..."
                                                aria-label="Search customer chats"
                                                className="pl-8 h-8 text-xs bg-slate-50 border-slate-200"
                                            />
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1">
                                            {(
                                                [
                                                    {
                                                        key: "all",
                                                        label: `All (${threadCounts.all})`,
                                                    },
                                                    {
                                                        key: "active",
                                                        label: `Active (${threadCounts.active})`,
                                                    },
                                                    {
                                                        key: "completed",
                                                        label: `Confirmed (${threadCounts.completed})`,
                                                    },
                                                ] as const
                                            ).map((f) => (
                                                <button
                                                    key={f.key}
                                                    type="button"
                                                    onClick={() =>
                                                        setThreadFilter(f.key)
                                                    }
                                                    className={cn(
                                                        "px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums",
                                                        threadFilter === f.key
                                                            ? "bg-emerald-50 text-emerald-800"
                                                            : "text-slate-500 hover:text-slate-800"
                                                    )}
                                                >
                                                    {f.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
                                        {filteredThreads.length === 0 ? (
                                            <div className="p-6 text-center space-y-2">
                                                <p className="text-xs text-slate-500">
                                                    No matching customer chats.
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setThreadFilter("all");
                                                        setThreadSearch("");
                                                    }}
                                                    className="text-xs font-medium text-emerald-700 hover:underline"
                                                >
                                                    Reset filter
                                                </button>
                                            </div>
                                        ) : (
                                            filteredThreads.map((thread) => {
                                                const isSelected =
                                                    selectedThread?.id ===
                                                    thread.id;
                                                const lastMsg =
                                                    thread.messages[
                                                        thread.messages.length - 1
                                                    ];
                                                const isAwaitingShot =
                                                    thread.status !==
                                                        "completed" &&
                                                    thread.payment_status ===
                                                        "awaiting_screenshot";

                                                const rowStatusLabel =
                                                    thread.status === "completed"
                                                        ? "Confirmed"
                                                        : isAwaitingShot
                                                          ? "Awaiting Payment"
                                                          : thread.status ===
                                                              "awaiting_details"
                                                            ? "Needs Info"
                                                            : "AI Active";

                                                const rowStatusTone =
                                                    thread.status === "completed"
                                                        ? "text-emerald-700"
                                                        : isAwaitingShot ||
                                                            thread.status ===
                                                                "awaiting_details"
                                                          ? "text-amber-700"
                                                          : "text-slate-500";

                                                return (
                                                    <button
                                                        key={thread.id}
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedThreadId(
                                                                thread.id
                                                            );
                                                            setMobilePane(
                                                                "conversation"
                                                            );
                                                        }}
                                                        className={cn(
                                                            "w-full text-left p-3.5 transition-colors space-y-1",
                                                            isSelected
                                                                ? "bg-emerald-50/70"
                                                                : "hover:bg-slate-50"
                                                        )}
                                                    >
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="font-medium text-sm text-slate-900 truncate">
                                                                {
                                                                    thread.customer_name
                                                                }
                                                            </span>
                                                            <div className="flex items-center gap-1.5 shrink-0">
                                                                <span className="text-[10px] text-slate-400 tabular-nums">
                                                                    {formatRelativeTime(
                                                                        thread.updated_at
                                                                    )}
                                                                </span>
                                                                <span
                                                                    className={cn(
                                                                        "text-[11px] font-medium",
                                                                        rowStatusTone
                                                                    )}
                                                                >
                                                                    {rowStatusLabel}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div className="text-xs text-slate-500 truncate">
                                                            {[
                                                                thread.phone,
                                                                thread.location,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(" · ") ||
                                                                "Contact details pending"}
                                                        </div>
                                                        {lastMsg && (
                                                            <p className="text-xs text-slate-400 truncate">
                                                                {stripWhatsAppFormatting(
                                                                    lastMsg.text
                                                                )}
                                                            </p>
                                                        )}
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                </section>

                                {/* Right Pane: Pure Chat Stream & Manual Reply */}
                                <OrderChatStream
                                    selectedThread={selectedThread}
                                    currency={currency}
                                    mobileVisible={mobilePane === "conversation"}
                                    copiedPhone={copiedPhone}
                                    onBackMobile={() => setMobilePane("chats")}
                                    onCopyPhone={() => {
                                        if (!selectedThread?.phone) return;
                                        navigator.clipboard
                                            .writeText(selectedThread.phone)
                                            .then(() => {
                                                setCopiedPhone(true);
                                                window.setTimeout(
                                                    () => setCopiedPhone(false),
                                                    1500
                                                );
                                            })
                                            .catch(() => {});
                                    }}
                                    onStartNewChat={() => setNewChatOpen(true)}
                                    composerMode={composerMode}
                                    onChangeComposerMode={setComposerMode}
                                    messageText={messageText}
                                    onChangeMessageText={setMessageText}
                                    sendingMessage={sendingMessage}
                                    onSendMessage={handleSendMessage}
                                    messagesEndRef={messagesEndRef}
                                />
                            </div>
                        </div>
                    )}
                </div>
            </main>

            {/* WhatsApp Connect Modal */}
            <WhatsAppConnectDialog
                open={waDialogOpen}
                onOpenChange={setWaDialogOpen}
                onStatusChange={(connected) => {
                    if (Boolean(waStatus?.is_connected) !== connected) {
                        void loadWorkspace(true);
                    }
                }}
            />

            {/* New Customer Chat Modal */}
            <Dialog open={newChatOpen} onOpenChange={setNewChatOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>New Customer Chat</DialogTitle>
                        <DialogDescription>
                            Start a WhatsApp conversation thread for a customer.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleCreateThread} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="wa-cust-name">Customer Name</Label>
                            <Input
                                id="wa-cust-name"
                                value={newCustomerName}
                                onChange={(e) =>
                                    setNewCustomerName(e.target.value)
                                }
                                placeholder="e.g., Sita Rai"
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="wa-cust-phone">
                                Phone Number (optional)
                            </Label>
                            <Input
                                id="wa-cust-phone"
                                value={newCustomerPhone}
                                onChange={(e) =>
                                    setNewCustomerPhone(e.target.value)
                                }
                                placeholder="+977 98..."
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="wa-cust-loc">
                                Delivery Area (optional)
                            </Label>
                            <Input
                                id="wa-cust-loc"
                                value={newCustomerLocation}
                                onChange={(e) =>
                                    setNewCustomerLocation(e.target.value)
                                }
                                placeholder="e.g., Patan, Lalitpur"
                            />
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setNewChatOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={creatingThread}>
                                {creatingThread && (
                                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                )}
                                Start Chat
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}

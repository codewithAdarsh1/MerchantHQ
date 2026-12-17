import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
    Bot,
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    ImageIcon,
    LayoutDashboard,
    Loader2,
    LogOut,
    Menu,
    MessageSquare,
    Package,
    Receipt,
    Search,
    Settings,
    Store,
    Zap,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import ConversationHistory from "@/components/ConversationHistory";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { authApi, ordersApi, whatsappOrdersApi } from "@/lib/api";

interface ChatSidebarProps {
    currentPath?: string;
}

export default function ChatSidebar({ currentPath }: ChatSidebarProps) {
    const location = useLocation();
    const activePath = currentPath ?? location.pathname;
    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [merchantName, setMerchantName] = useState<string>("");
    const [merchantEmail, setMerchantEmail] = useState<string>("");
    const [signingOut, setSigningOut] = useState(false);
    const [counts, setCounts] = useState<{
        whatsapp: number;
        inventory: number;
        orders: number;
    }>({ whatsapp: 0, inventory: 0, orders: 0 });
    const [storeSlug, setStoreSlug] = useState<string>("");
    const navigate = useNavigate();

    const loadSidebarState = useCallback(async () => {
        try {
            const [userRes, waRes, ordersRes] = await Promise.allSettled([
                authApi.getCurrentUser(),
                whatsappOrdersApi.getWorkspace(),
                ordersApi.list(),
            ]);

            if (userRes.status === "fulfilled") {
                const user = userRes.value as {
                    name?: string | null;
                    email?: string;
                };
                setMerchantName(user.name || "Merchant Store");
                setMerchantEmail(user.email || "");
            }

            const openThreads =
                waRes.status === "fulfilled"
                    ? waRes.value.threads.filter(
                          (t) => t.status !== "completed"
                      ).length
                    : 0;
            const lowStock =
                waRes.status === "fulfilled"
                    ? waRes.value.inventory.filter(
                          (i) =>
                              i.stock_policy !== "discontinue" &&
                              i.stock_qty <= i.low_stock_threshold
                      ).length
                    : 0;
            const pendingOrders =
                ordersRes.status === "fulfilled"
                    ? ordersRes.value.stats.pending_count
                    : 0;

            if (waRes.status === "fulfilled" && waRes.value.store_slug) {
                setStoreSlug(waRes.value.store_slug);
            }

            setCounts({
                whatsapp: openThreads,
                inventory: lowStock,
                orders: pendingOrders,
            });
        } catch {
            // Ignore sidebar background fetch errors
        }
    }, []);

    useEffect(() => {
        loadSidebarState();
        const onWorkspaceUpdated = () => {
            void loadSidebarState();
        };
        window.addEventListener(
            "merchanthq:workspace-updated",
            onWorkspaceUpdated
        );
        return () => {
            window.removeEventListener(
                "merchanthq:workspace-updated",
                onWorkspaceUpdated
            );
        };
    }, [loadSidebarState]);

    const handleSignOut = async () => {
        if (signingOut) return;
        setSigningOut(true);
        try {
            await authApi.logout();
        } catch {
            localStorage.removeItem("access_token");
            localStorage.removeItem("refresh_token");
        } finally {
            setSigningOut(false);
        }
        navigate("/");
    };

    const openQuickJump = (isMobile: boolean) => {
        if (isMobile) setMobileOpen(false);
        window.dispatchEvent(
            new CustomEvent("merchanthq:open-command-palette")
        );
    };

    const mainItems = [
        {
            icon: LayoutDashboard,
            label: "Dashboard",
            path: "/dashboard",
            count: 0,
        },
        {
            icon: MessageSquare,
            label: "WhatsApp & Web",
            path: "/whatsapp-orders",
            count: counts.whatsapp,
        },
        {
            icon: Receipt,
            label: "Orders & Ledger",
            path: "/chat/payments",
            count: counts.orders,
        },
        {
            icon: Package,
            label: "Inventory",
            path: "/inventory",
            count: counts.inventory,
        },
        {
            icon: MessageSquare,
            label: "AI Advisor",
            path: "/chat",
            count: 0,
        },
        {
            icon: ImageIcon,
            label: "Marketing",
            path: "/campaigns",
            count: 0,
        },
        {
            icon: Zap,
            label: "Automations",
            path: "/automations",
            count: 0,
        },
    ];

    const SidebarContent = ({ isMobile = false }: { isMobile?: boolean }) => (
        <div className="flex flex-col h-full">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/80">
                {(!collapsed || isMobile) && (
                    <button
                        type="button"
                        onClick={() => {
                            navigate("/dashboard");
                            if (isMobile) setMobileOpen(false);
                        }}
                        className="flex items-center gap-2 font-bold text-base tracking-tight text-slate-900 whitespace-nowrap hover:text-emerald-700 transition-colors"
                    >
                        <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                            <Bot className="w-4 h-4" />
                        </span>
                        <span>MerchantHQ</span>
                    </button>
                )}
                {!isMobile && (
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label={
                            collapsed ? "Expand sidebar" : "Collapse sidebar"
                        }
                        onClick={() => setCollapsed(!collapsed)}
                        className={cn(
                            "h-8 w-8 text-slate-500 hover:text-slate-900",
                            collapsed ? "mx-auto" : "ml-auto"
                        )}
                    >
                        {collapsed ? (
                            <ChevronRight className="w-4 h-4" />
                        ) : (
                            <ChevronLeft className="w-4 h-4" />
                        )}
                    </Button>
                )}
            </div>

            <nav
                aria-label="Workspace navigation"
                className="flex-1 p-3 space-y-1 overflow-y-auto"
            >
                <button
                    type="button"
                    onClick={() => openQuickJump(isMobile)}
                    title={collapsed && !isMobile ? "Quick Jump (Cmd+K)" : undefined}
                    className={cn(
                        "w-full flex items-center justify-between gap-2 h-8 px-2.5 mb-2 rounded-md border border-slate-200/80 bg-slate-50/70 text-xs text-slate-500 hover:text-slate-900 hover:bg-slate-100/80 transition-colors whitespace-nowrap",
                        collapsed && !isMobile && "justify-center px-2"
                    )}
                >
                    <span className="flex items-center gap-2 min-w-0">
                        <Search className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                        {(!collapsed || isMobile) && (
                            <span className="truncate">Quick Jump</span>
                        )}
                    </span>
                    {(!collapsed || isMobile) && (
                        <kbd className="text-[10px] font-mono text-slate-400 shrink-0">
                            ⌘K
                        </kbd>
                    )}
                </button>

                {mainItems.map((item) => {
                    const isActive =
                        activePath === item.path ||
                        (item.path === "/chat" &&
                            activePath.startsWith("/chat/") &&
                            !activePath.startsWith("/chat/payments") &&
                            !activePath.startsWith("/chat/settings"));

                    return (
                        <Button
                            key={item.path}
                            variant="ghost"
                            title={collapsed && !isMobile ? item.label : undefined}
                            className={cn(
                                "w-full justify-start whitespace-nowrap font-medium h-9 transition-colors",
                                isActive
                                    ? "bg-emerald-50 text-emerald-900 border border-emerald-200/80 hover:bg-emerald-100/70 font-semibold"
                                    : "text-slate-700 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent",
                                collapsed && !isMobile && "justify-center px-2"
                            )}
                            onClick={() => {
                                navigate(item.path);
                                if (isMobile) setMobileOpen(false);
                            }}
                        >
                            <item.icon
                                className={cn(
                                    "w-4 h-4 shrink-0",
                                    isActive
                                        ? "text-emerald-700"
                                        : "text-slate-500",
                                    (!collapsed || isMobile) && "mr-3"
                                )}
                            />
                            {(!collapsed || isMobile) && (
                                <span className="flex-1 text-left truncate">
                                    {item.label}
                                </span>
                            )}
                            {(!collapsed || isMobile) && item.count > 0 && (
                                <span
                                    className={cn(
                                        "ml-2 text-[11px] font-mono tabular-nums shrink-0",
                                        isActive
                                            ? "text-emerald-800"
                                            : "text-slate-400"
                                    )}
                                >
                                    {item.count}
                                </span>
                            )}
                        </Button>
                    );
                })}

                <div className="pt-2 border-t border-slate-100 mt-2">
                    <ConversationHistory collapsed={collapsed && !isMobile} />
                </div>
            </nav>

            <div className="p-3 border-t border-slate-200/80 space-y-1.5">
                {storeSlug && (
                    <a
                        href={`/store/${storeSlug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={collapsed && !isMobile ? "Open Storefront" : undefined}
                        className={cn(
                            "flex items-center h-9 px-3 rounded-md text-sm font-medium text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50/70 transition-colors whitespace-nowrap",
                            collapsed && !isMobile && "justify-center px-2"
                        )}
                    >
                        <Store
                            className={cn(
                                "w-4 h-4 shrink-0 text-emerald-700",
                                (!collapsed || isMobile) && "mr-3"
                            )}
                        />
                        {(!collapsed || isMobile) && (
                            <span className="flex-1 truncate">Storefront</span>
                        )}
                        {(!collapsed || isMobile) && (
                            <ExternalLink className="w-3.5 h-3.5 text-emerald-600/70 shrink-0" />
                        )}
                    </a>
                )}

                <Button
                    variant="ghost"
                    title={
                        collapsed && !isMobile
                            ? "Settings"
                            : undefined
                    }
                    className={cn(
                        "w-full justify-start whitespace-nowrap font-medium h-9",
                        activePath === "/chat/settings"
                            ? "bg-emerald-50 text-emerald-900 border border-emerald-200/80 font-semibold"
                            : "text-slate-700 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent",
                        collapsed && !isMobile && "justify-center px-2"
                    )}
                    onClick={() => {
                        navigate("/chat/settings");
                        if (isMobile) setMobileOpen(false);
                    }}
                >
                    <Settings
                        className={cn(
                            "w-4 h-4 shrink-0 text-slate-500",
                            (!collapsed || isMobile) && "mr-3"
                        )}
                    />
                    {(!collapsed || isMobile) && (
                        <span>Settings</span>
                    )}
                </Button>

                {(!collapsed || isMobile) && merchantEmail && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/70">
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 truncate">
                                {merchantName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                                {merchantEmail}
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={signingOut}
                            onClick={handleSignOut}
                            aria-label="Sign out"
                            title="Sign out"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-white transition-colors shrink-0 disabled:opacity-50"
                        >
                            {signingOut ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <LogOut className="w-3.5 h-3.5" />
                            )}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );

    return (
        <>
            {/* Mobile Trigger */}
            <div className="md:hidden fixed top-3.5 left-4 z-50 print:hidden">
                <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                    <SheetTrigger asChild>
                        <Button
                            variant="outline"
                            size="icon"
                            aria-label="Open navigation menu"
                            className="bg-white/95 backdrop-blur-sm border-slate-200 shadow-sm h-9 w-9"
                        >
                            <Menu className="w-4 h-4 text-slate-700" />
                        </Button>
                    </SheetTrigger>
                    <SheetContent side="left" className="p-0 w-72 bg-white">
                        <SidebarContent isMobile={true} />
                    </SheetContent>
                </Sheet>
            </div>

            {/* Desktop Sidebar */}
            <aside
                className={cn(
                    "hidden md:flex bg-white border-r border-slate-200/90 transition-all duration-200 flex-col shrink-0 print:hidden",
                    collapsed ? "w-16" : "w-[260px]"
                )}
            >
                <SidebarContent />
            </aside>
        </>
    );
}

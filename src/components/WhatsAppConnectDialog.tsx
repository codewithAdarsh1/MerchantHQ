import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { whatsappConnectorApi, type WhatsAppConnectionStatus } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import {
    CheckCircle2,
    AlertCircle,
    Loader2,
    QrCode,
    Copy,
    Check,
    RefreshCw,
    ArrowUpRight,
    Unplug,
    Link2,
    ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface WhatsAppConnectDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onStatusChange?: (connected: boolean) => void;
}

type ConnectTab = "free_link" | "cloud_api" | "evolution_qr";

export default function WhatsAppConnectDialog({
    open,
    onOpenChange,
    onStatusChange,
}: WhatsAppConnectDialogProps) {
    const navigate = useNavigate();
    const { toast } = useToast();

    const [status, setStatus] = useState<WhatsAppConnectionStatus | null>(null);
    const [activeTab, setActiveTab] = useState<ConnectTab>("free_link");
    const [loadingStatus, setLoadingStatus] = useState(false);

    // Free wa.me Store Link state
    const [businessPhone, setBusinessPhone] = useState("");
    const [savingFreeLink, setSavingFreeLink] = useState(false);

    // Official Meta WhatsApp Cloud API state
    const [phoneNumberId, setPhoneNumberId] = useState("");
    const [cloudToken, setCloudToken] = useState("");
    const [verifyToken, setVerifyToken] = useState("");
    const [connectingCloud, setConnectingCloud] = useState(false);

    // Evolution QR state
    const [startingPair, setStartingPair] = useState(false);
    const [disconnecting, setDisconnecting] = useState(false);
    const [qrCode, setQrCode] = useState<string | null>(null);
    const [pairingCode, setPairingCode] = useState<string | null>(null);
    const [setupMessage, setSetupMessage] = useState<string | null>(null);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    const pollTimerRef = useRef<number | null>(null);
    const onStatusChangeRef = useRef(onStatusChange);
    onStatusChangeRef.current = onStatusChange;

    const stopPolling = useCallback(() => {
        if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
        }
    }, []);

    const refreshStatus = useCallback(async () => {
        try {
            const data = await whatsappConnectorApi.getStatus();
            setStatus(data);
            if (data.business_phone) {
                setBusinessPhone(data.business_phone);
            }
            if (data.cloud_phone_number_id) {
                setPhoneNumberId(data.cloud_phone_number_id);
            }
            if (data.cloud_verify_token) {
                setVerifyToken(data.cloud_verify_token);
            }
            if (data.mode === "cloud_api") {
                setActiveTab("cloud_api");
            } else if (data.mode === "evolution_qr") {
                setActiveTab("evolution_qr");
            } else if (data.mode === "free_link") {
                setActiveTab("free_link");
            }
            onStatusChangeRef.current?.(Boolean(data.is_connected));
            if (data.is_connected) {
                setQrCode(null);
                setPairingCode(null);
                setSetupMessage(null);
                stopPolling();
            }
            return data;
        } catch {
            return null;
        }
    }, [stopPolling]);

    useEffect(() => {
        if (!open) {
            stopPolling();
            return;
        }
        let cancelled = false;
        setLoadingStatus(true);
        setSetupMessage(null);
        refreshStatus().finally(() => {
            if (!cancelled) setLoadingStatus(false);
        });
        return () => {
            cancelled = true;
            stopPolling();
        };
    }, [open, refreshStatus, stopPolling]);

    const copyValue = async (key: string, value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedKey(key);
            window.setTimeout(() => setCopiedKey(null), 1800);
        } catch {
            toast({
                title: "Copy failed",
                description: "Select and copy the value manually.",
            });
        }
    };

    const handleSaveFreeLink = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!businessPhone.trim() || savingFreeLink) return;
        setSavingFreeLink(true);
        setSetupMessage(null);
        try {
            const data = await whatsappConnectorApi.saveFreeLink(
                businessPhone.trim()
            );
            setStatus(data);
            onStatusChangeRef.current?.(Boolean(data.is_connected));
            toast({
                title: "Free WhatsApp Store Link ready",
                description: `Campaigns and orders now link to ${data.business_phone}.`,
            });
        } catch (err: unknown) {
            const detail = (
                err as { response?: { data?: { detail?: string } } }
            )?.response?.data?.detail;
            toast({
                title: "Invalid phone number",
                description:
                    detail || "Include country code, e.g. +9779841000000.",
                variant: "destructive",
            });
        } finally {
            setSavingFreeLink(false);
        }
    };

    const handleConnectCloudApi = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!phoneNumberId.trim() || !cloudToken.trim() || connectingCloud) {
            return;
        }
        setConnectingCloud(true);
        setSetupMessage(null);
        try {
            const data = await whatsappConnectorApi.connectCloudApi({
                phone_number_id: phoneNumberId.trim(),
                access_token: cloudToken.trim(),
                verify_token: verifyToken.trim() || undefined,
            });
            setStatus(data);
            setCloudToken("");
            onStatusChangeRef.current?.(Boolean(data.is_connected));
            toast({
                title: "Official WhatsApp Cloud API connected",
                description: `${data.cloud_verified_name || "WhatsApp"} (${data.cloud_display_phone}) is live.`,
            });
        } catch (err: unknown) {
            const detail = (
                err as { response?: { data?: { detail?: string } } }
            )?.response?.data?.detail;
            setSetupMessage(
                detail ||
                    "Could not verify Phone Number ID and Access Token with Meta Graph API."
            );
        } finally {
            setConnectingCloud(false);
        }
    };

    const handleStartPairing = async () => {
        setStartingPair(true);
        setSetupMessage(null);
        setQrCode(null);
        setPairingCode(null);
        stopPolling();

        try {
            const data = await whatsappConnectorApi.createOrConnect();
            setStatus(data);
            onStatusChangeRef.current?.(Boolean(data.is_connected));

            if (data.is_connected) {
                toast({
                    title: "WhatsApp connected",
                    description: "Your WhatsApp Sales Agent is live.",
                });
                return;
            }

            if (data.qrcode) {
                setQrCode(data.qrcode);
                if (data.pairingCode) setPairingCode(data.pairingCode);
                pollTimerRef.current = window.setInterval(() => {
                    void refreshStatus();
                }, 3000);
            } else {
                setSetupMessage(
                    "Evolution instance created, waiting for QR code. Click Refresh QR Code in a moment."
                );
            }
        } catch (err: unknown) {
            const respData = (
                err as {
                    response?: {
                        data?: {
                            detail?: string;
                            webhook_url?: string;
                            instance_name?: string;
                            code?: string;
                        };
                    };
                }
            )?.response?.data;

            if (respData?.webhook_url || respData?.instance_name) {
                setStatus((prev) => ({
                    instance_exists: prev?.instance_exists ?? false,
                    is_connected: prev?.is_connected ?? false,
                    state: prev?.state ?? "not_found",
                    mode: prev?.mode,
                    business_phone: prev?.business_phone,
                    instance_name: respData.instance_name ?? prev?.instance_name,
                    webhook_url: respData.webhook_url ?? prev?.webhook_url,
                    configured: respData.code !== "EVOLUTION_NOT_CONFIGURED",
                }));
            }
            setSetupMessage(
                respData?.detail ||
                    "Self-hosted Evolution API is not configured. Use the Free wa.me Link or Official Cloud API tab instead."
            );
        } finally {
            setStartingPair(false);
        }
    };

    const handleDisconnect = async () => {
        setDisconnecting(true);
        try {
            await whatsappConnectorApi.disconnect();
            setQrCode(null);
            setPairingCode(null);
            setBusinessPhone("");
            setCloudToken("");
            await refreshStatus();
            toast({
                title: "WhatsApp disconnected",
                description: "WhatsApp connection settings cleared.",
            });
        } catch {
            toast({
                title: "Disconnect failed",
                description: "Could not remove the WhatsApp connection.",
                variant: "destructive",
            });
        } finally {
            setDisconnecting(false);
        }
    };

    const isConnected = Boolean(status?.is_connected);
    const activePhoneDigits = (
        status?.business_phone ||
        status?.cloud_display_phone ||
        businessPhone
    ).replace(/\D/g, "");
    const storeWaLink = activePhoneDigits
        ? `https://wa.me/${activePhoneDigits}?text=${encodeURIComponent("Hi! I'd like to place an order.")}`
        : null;

    const statusText = isConnected
        ? status?.mode === "cloud_api"
            ? `Official Cloud API · ${status.cloud_display_phone}`
            : status?.mode === "evolution_qr"
              ? "QR Sync Active"
              : `Free Store Link · ${status?.business_phone}`
        : qrCode
          ? "Scan QR"
          : "Not connected";

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-xl w-[calc(100vw-2rem)] overflow-hidden">
                <DialogHeader className="min-w-0">
                    <div className="flex items-center justify-between gap-2 pr-6 min-w-0">
                        <DialogTitle className="truncate">
                            Connect WhatsApp (Free Options)
                        </DialogTitle>
                        <span
                            className={cn(
                                "text-xs font-medium shrink-0",
                                isConnected
                                    ? "text-emerald-700"
                                    : "text-slate-500"
                            )}
                        >
                            {statusText}
                        </span>
                    </div>
                    <DialogDescription>
                        Connect WhatsApp for $0/month using a free Store Order
                        Link, Meta&apos;s Official Cloud API (free 24h customer
                        replies), or self-hosted QR sync.
                    </DialogDescription>
                </DialogHeader>

                {loadingStatus ? (
                    <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                        <span>Checking WhatsApp connection...</span>
                    </div>
                ) : (
                    <div className="space-y-4 py-1 min-w-0 w-full">
                        {/* Segmented mode selector */}
                        <div
                            role="tablist"
                            aria-label="WhatsApp connection method"
                            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
                        >
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "free_link"}
                                onClick={() => {
                                    setActiveTab("free_link");
                                    setSetupMessage(null);
                                }}
                                className={cn(
                                    "px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate",
                                    activeTab === "free_link"
                                        ? "bg-white text-slate-900 shadow-sm"
                                        : "text-slate-600 hover:text-slate-900"
                                )}
                            >
                                Free wa.me Link
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "cloud_api"}
                                onClick={() => {
                                    setActiveTab("cloud_api");
                                    setSetupMessage(null);
                                }}
                                className={cn(
                                    "px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate",
                                    activeTab === "cloud_api"
                                        ? "bg-white text-slate-900 shadow-sm"
                                        : "text-slate-600 hover:text-slate-900"
                                )}
                            >
                                Official Cloud API
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === "evolution_qr"}
                                onClick={() => {
                                    setActiveTab("evolution_qr");
                                    setSetupMessage(null);
                                }}
                                className={cn(
                                    "px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate",
                                    activeTab === "evolution_qr"
                                        ? "bg-white text-slate-900 shadow-sm"
                                        : "text-slate-600 hover:text-slate-900"
                                )}
                            >
                                QR Sync (Self-Host)
                            </button>
                        </div>

                        {activeTab === "free_link" && (
                            <form
                                onSubmit={handleSaveFreeLink}
                                className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                            >
                                <div className="space-y-1">
                                    <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                                        <Link2 className="w-4 h-4 text-emerald-700" />
                                        Zero-Setup Free WhatsApp Order Link
                                    </p>
                                    <p className="text-xs text-slate-600 leading-relaxed">
                                        100% free forever with no API approval.
                                        Save your store&apos;s WhatsApp number
                                        to auto-attach direct &ldquo;Order on
                                        WhatsApp&rdquo; buttons to every
                                        Facebook, Instagram, LinkedIn, and
                                        Telegram campaign.
                                    </p>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="wa-free-phone">
                                        Store WhatsApp Number (with country code)
                                    </Label>
                                    <div className="flex gap-2">
                                        <Input
                                            id="wa-free-phone"
                                            value={businessPhone}
                                            onChange={(e) =>
                                                setBusinessPhone(e.target.value)
                                            }
                                            placeholder="+9779841000000"
                                            className="bg-white"
                                        />
                                        <Button
                                            type="submit"
                                            disabled={
                                                savingFreeLink ||
                                                !businessPhone.trim()
                                            }
                                            className="shrink-0 whitespace-nowrap"
                                        >
                                            {savingFreeLink && (
                                                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                            )}
                                            Save Number
                                        </Button>
                                    </div>
                                </div>

                                {storeWaLink && status?.is_connected && (
                                    <div className="rounded-lg border border-emerald-200 bg-white p-3 space-y-2">
                                        <p className="text-xs font-medium text-emerald-800 flex items-center gap-1.5">
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            Active Store Order Link
                                        </p>
                                        <div className="flex items-center gap-2">
                                            <code className="min-w-0 flex-1 truncate text-xs font-mono bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-700">
                                                {storeWaLink}
                                            </code>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                aria-label="Copy WhatsApp store link"
                                                onClick={() =>
                                                    copyValue(
                                                        "wa_link",
                                                        storeWaLink
                                                    )
                                                }
                                                className="h-8 w-8 shrink-0"
                                            >
                                                {copiedKey === "wa_link" ? (
                                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                ) : (
                                                    <Copy className="w-3.5 h-3.5" />
                                                )}
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </form>
                        )}

                        {activeTab === "cloud_api" && (
                            <form
                                onSubmit={handleConnectCloudApi}
                                className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                            >
                                <div className="space-y-1">
                                    <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                                        <ShieldCheck className="w-4 h-4 text-emerald-700" />
                                        Official Meta WhatsApp Cloud API
                                    </p>
                                    <p className="text-xs text-slate-600 leading-relaxed">
                                        Direct from Meta ($0 middleware fee).
                                        Customer-initiated replies within 24
                                        hours are free. Get your Phone Number ID
                                        &amp; Token from{" "}
                                        <a
                                            href="https://developers.facebook.com/apps/"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-emerald-700 underline underline-offset-2"
                                        >
                                            Meta Developer Portal
                                        </a>
                                        .
                                    </p>
                                </div>

                                {status?.mode === "cloud_api" && isConnected && (
                                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 p-3 flex items-center gap-2.5 text-xs text-emerald-900">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                                        <span>
                                            Connected as{" "}
                                            <strong>
                                                {status.cloud_verified_name}
                                            </strong>{" "}
                                            ({status.cloud_display_phone})
                                        </span>
                                    </div>
                                )}

                                <div className="grid sm:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="wa-cloud-phone-id">
                                            Phone Number ID
                                        </Label>
                                        <Input
                                            id="wa-cloud-phone-id"
                                            value={phoneNumberId}
                                            onChange={(e) =>
                                                setPhoneNumberId(e.target.value)
                                            }
                                            placeholder="e.g. 109283746501928"
                                            className="bg-white font-mono text-xs"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="wa-cloud-verify-token">
                                            Webhook Verify Token (optional)
                                        </Label>
                                        <Input
                                            id="wa-cloud-verify-token"
                                            value={verifyToken}
                                            onChange={(e) =>
                                                setVerifyToken(e.target.value)
                                            }
                                            placeholder="merchanthq-verify"
                                            className="bg-white font-mono text-xs"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="wa-cloud-token">
                                        Meta System User / Cloud Access Token
                                    </Label>
                                    <Input
                                        id="wa-cloud-token"
                                        type="password"
                                        value={cloudToken}
                                        onChange={(e) =>
                                            setCloudToken(e.target.value)
                                        }
                                        placeholder="EAA..."
                                        className="bg-white font-mono text-xs"
                                    />
                                </div>

                                {status?.cloud_webhook_url && (
                                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
                                        <p className="text-[11px] font-medium text-slate-600">
                                            Webhook Callback URL (paste in Meta App → WhatsApp → Configuration)
                                        </p>
                                        <div className="flex items-center gap-2">
                                            <code className="min-w-0 flex-1 truncate text-[11px] font-mono text-slate-700 bg-slate-50 px-2 py-1 rounded border border-slate-200">
                                                {status.cloud_webhook_url}
                                            </code>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                aria-label="Copy Cloud API webhook URL"
                                                onClick={() =>
                                                    copyValue(
                                                        "cloud_wh",
                                                        status.cloud_webhook_url!
                                                    )
                                                }
                                                className="h-7 w-7 shrink-0"
                                            >
                                                {copiedKey === "cloud_wh" ? (
                                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                ) : (
                                                    <Copy className="w-3.5 h-3.5" />
                                                )}
                                            </Button>
                                        </div>
                                    </div>
                                )}

                                {setupMessage && (
                                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 flex items-start gap-2 text-xs text-amber-900">
                                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                        <span>{setupMessage}</span>
                                    </div>
                                )}

                                <Button
                                    type="submit"
                                    disabled={
                                        connectingCloud ||
                                        !phoneNumberId.trim() ||
                                        !cloudToken.trim()
                                    }
                                    className="w-full"
                                >
                                    {connectingCloud && (
                                        <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                    )}
                                    Verify &amp; Connect Official Cloud API
                                </Button>
                            </form>
                        )}

                        {activeTab === "evolution_qr" && (
                            <div className="space-y-3">
                                {isConnected &&
                                status?.mode === "evolution_qr" ? (
                                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-3">
                                        <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                                        <div className="text-sm space-y-1 min-w-0">
                                            <p className="font-semibold text-emerald-900">
                                                WhatsApp QR Sync is active
                                            </p>
                                            <p className="text-xs text-emerald-800 leading-relaxed">
                                                Customer orders, payment
                                                screenshots, and automated
                                                invoices sync live.
                                            </p>
                                        </div>
                                    </div>
                                ) : qrCode ? (
                                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 flex flex-col items-center text-center space-y-3">
                                        <div className="p-3 bg-white rounded-xl border border-slate-200">
                                            <img
                                                src={`data:image/png;base64,${qrCode}`}
                                                alt="WhatsApp Link QR Code"
                                                className="w-48 h-48 object-contain"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <p className="text-sm font-semibold text-slate-900">
                                                Scan with WhatsApp on your phone
                                            </p>
                                            <p className="text-xs text-slate-500">
                                                Open WhatsApp → Settings →
                                                Linked Devices → Link a Device.
                                            </p>
                                            {pairingCode && (
                                                <p className="text-xs font-mono text-slate-700 pt-1">
                                                    Pairing code: {pairingCode}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
                                        <p className="text-xs text-slate-700 leading-relaxed">
                                            Self-hosted open-source{" "}
                                            <strong>Evolution API</strong>{" "}
                                            connects your existing WhatsApp
                                            phone via QR code with zero
                                            per-message fees. Requires{" "}
                                            <code className="font-mono bg-white px-1 rounded border border-slate-200">
                                                EVOLUTION_API_URL
                                            </code>{" "}
                                            and{" "}
                                            <code className="font-mono bg-white px-1 rounded border border-slate-200">
                                                EVOLUTION_API_KEY
                                            </code>{" "}
                                            in server Secrets.
                                        </p>

                                        {setupMessage && (
                                            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 flex items-start gap-2 text-xs text-amber-900">
                                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                                <span>{setupMessage}</span>
                                            </div>
                                        )}

                                        <Button
                                            type="button"
                                            onClick={handleStartPairing}
                                            disabled={
                                                startingPair || loadingStatus
                                            }
                                            className="gap-1.5 w-full"
                                        >
                                            {startingPair ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : qrCode ? (
                                                <RefreshCw className="w-4 h-4" />
                                            ) : (
                                                <QrCode className="w-4 h-4" />
                                            )}
                                            {startingPair
                                                ? "Generating QR..."
                                                : "Show QR Code"}
                                        </Button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                <DialogFooter className="gap-2 sm:gap-2 min-w-0">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                    >
                        Close
                    </Button>

                    {isConnected && (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    onOpenChange(false);
                                    navigate("/whatsapp-orders");
                                }}
                                className="gap-1.5"
                            >
                                Open Orders &amp; Chats
                                <ArrowUpRight className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                                type="button"
                                variant="destructive"
                                onClick={handleDisconnect}
                                disabled={disconnecting}
                                className="gap-1.5"
                            >
                                {disconnecting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <Unplug className="w-3.5 h-3.5" />
                                )}
                                {disconnecting
                                    ? "Disconnecting..."
                                    : "Disconnect"}
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

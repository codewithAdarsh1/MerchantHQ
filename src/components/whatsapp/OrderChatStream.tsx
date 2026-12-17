import {
    useEffect,
    useRef,
    useState,
    type ChangeEvent,
    type KeyboardEvent,
    type RefObject,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/currency";
import WhatsAppFormattedText from "@/components/whatsapp/WhatsAppFormattedText";
import {
    applyWhatsAppInlineShortcut,
    applyWhatsAppLinePrefix,
    type WhatsAppInlineFormatType,
    type WhatsAppLinePrefixType,
} from "@/lib/whatsapp-format";
import type {
    PaymentMethodSettings,
    WhatsAppChatMessage,
    WhatsAppOrderThread,
} from "@/lib/api";
import {
    AlertCircle,
    Bold,
    Check,
    CheckCircle2,
    ChevronLeft,
    Copy,
    ImagePlus,
    Italic,
    List,
    ListOrdered,
    Loader2,
    MapPin,
    MessageSquare,
    Pencil,
    QrCode,
    Send,
    Sparkles,
    Strikethrough,
    X,
} from "lucide-react";

export type ComposerMode = "owner" | "customer";

export interface AttachedChatImage {
    data: string;
    mimeType: string;
    previewUrl: string;
    fileName: string;
}

function formatMessageTime(iso: string): string {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    return dt.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
    });
}

export function WhatsAppMessageList({
    messages,
    customerName,
    currency = "NPR",
    perspective = "merchant",
}: {
    messages: WhatsAppChatMessage[];
    customerName: string;
    currency?: string;
    perspective?: "merchant" | "customer";
}) {
    return (
        <div className="space-y-3">
            {messages.map((msg) => {
                const isCustomer = msg.sender === "customer";
                const alignRight =
                    perspective === "customer" ? isCustomer : !isCustomer;

                return (
                    <div
                        key={msg.id}
                        className={cn(
                            "flex flex-col max-w-[85%] space-y-1",
                            alignRight
                                ? "ml-auto items-end"
                                : "mr-auto items-start"
                        )}
                    >
                        <span className="text-[11px] text-slate-400 px-1 tabular-nums">
                            {isCustomer
                                ? perspective === "customer"
                                    ? "You"
                                    : customerName
                                : msg.sender === "owner"
                                  ? "Store Owner"
                                  : "AI Assistant"}{" "}
                            · {formatMessageTime(msg.created_at)}
                        </span>

                        <div
                            className={cn(
                                "rounded-2xl px-4 py-2.5 text-sm leading-relaxed space-y-2.5",
                                alignRight
                                    ? msg.sender === "owner"
                                        ? "bg-slate-900 text-white rounded-tr-sm"
                                        : isCustomer
                                          ? "bg-slate-900 text-white rounded-tr-sm"
                                          : "bg-emerald-50 border border-emerald-200/70 text-slate-800 rounded-tr-sm"
                                    : isCustomer
                                      ? "bg-white border border-slate-200/80 text-slate-800 rounded-tl-sm"
                                      : "bg-white border border-emerald-200/80 text-slate-800 rounded-tl-sm"
                            )}
                        >
                            {msg.attachment_kind === "payment_qr" &&
                                msg.image_url && (
                                    <div className="rounded-xl bg-white border border-emerald-200 p-3 space-y-2 max-w-[220px]">
                                        <div className="flex items-center justify-between gap-2 text-xs">
                                            <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                                                <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                                                {msg.payment_method || "Online"}{" "}
                                                QR
                                            </span>
                                            {msg.order_total_npr &&
                                                msg.order_total_npr > 0 && (
                                                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                                                        {formatMoney(
                                                            msg.order_total_npr,
                                                            currency
                                                        )}
                                                    </span>
                                                )}
                                        </div>
                                        <img
                                            src={msg.image_url}
                                            alt={`${msg.payment_method || "Payment"} QR code`}
                                            className="w-40 h-40 object-contain mx-auto rounded-lg border border-slate-100 bg-white p-1"
                                        />
                                    </div>
                                )}

                            {msg.attachment_kind === "payment_screenshot" &&
                                msg.image_url && (
                                    <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50 max-w-[240px]">
                                        <img
                                            src={msg.image_url}
                                            alt="Customer payment screenshot"
                                            className="max-h-52 w-auto object-contain mx-auto"
                                        />
                                    </div>
                                )}

                            {msg.attachment_kind === "product_image" &&
                                msg.image_url && (
                                    <div className="rounded-lg overflow-hidden border border-emerald-200 bg-white max-w-[220px]">
                                        <img
                                            src={msg.image_url}
                                            alt="Product preview"
                                            className="max-h-48 w-full object-cover"
                                        />
                                    </div>
                                )}

                            <WhatsAppFormattedText
                                text={msg.text}
                                variant={
                                    perspective === "customer" && isCustomer
                                        ? "owner"
                                        : msg.sender
                                }
                            />

                            {msg.payment_verification && (
                                <div
                                    className={cn(
                                        "rounded-lg px-2.5 py-2 text-xs border flex items-start gap-2",
                                        msg.payment_verification.verified
                                            ? "bg-emerald-100/70 border-emerald-300 text-emerald-900"
                                            : "bg-amber-50 border-amber-200 text-amber-900"
                                    )}
                                >
                                    {msg.payment_verification.verified ? (
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                                    ) : (
                                        <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                                    )}
                                    <div className="space-y-0.5 min-w-0">
                                        <p className="font-semibold">
                                            {msg.payment_verification.verified
                                                ? `Payment Verified · ${msg.payment_verification.method}${
                                                      msg.payment_verification
                                                          .detected_amount_npr
                                                          ? ` · ${formatMoney(msg.payment_verification.detected_amount_npr, currency)}`
                                                          : ""
                                                  }`
                                                : "Payment Verification Failed"}
                                        </p>
                                        <p className="text-[11px] opacity-90">
                                            {msg.payment_verification
                                                .reference_id
                                                ? `Ref: ${msg.payment_verification.reference_id} · `
                                                : ""}
                                            {msg.payment_verification.reason}
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {!isCustomer && msg.delivery_status && (
                            <span
                                className={cn(
                                    "text-[11px] px-1 max-w-full",
                                    msg.delivery_status === "failed"
                                        ? "text-red-600"
                                        : msg.delivery_status === "local_only"
                                          ? "text-amber-700"
                                          : "text-emerald-700"
                                )}
                            >
                                {msg.delivery_status === "read"
                                    ? "Read on WhatsApp"
                                    : msg.delivery_status === "delivered"
                                      ? "Delivered on WhatsApp"
                                      : msg.delivery_status === "sent"
                                        ? "Sent to WhatsApp"
                                        : msg.delivery_status === "failed"
                                          ? `WhatsApp delivery failed${msg.delivery_error ? `: ${msg.delivery_error}` : ""}`
                                          : `Saved in inbox only${msg.delivery_error ? ` · ${msg.delivery_error}` : ""}`}
                            </span>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

interface OrderChatStreamProps {
    selectedThread: WhatsAppOrderThread | null;
    currency?: string;
    waConnected?: boolean;
    waMode?: string | null;
    paymentMethods?: PaymentMethodSettings | null;
    mobileVisible: boolean;
    copiedPhone: boolean;
    onBackMobile: () => void;
    onCopyPhone: () => void;
    onStartNewChat: () => void;
    composerMode: ComposerMode;
    onChangeComposerMode: (mode: ComposerMode) => void;
    messageText: string;
    onChangeMessageText: (text: string) => void;
    sendingMessage: boolean;
    suggestingReply?: boolean;
    onSuggestReply?: () => void;
    onSendMessage: (
        override?: string,
        image?: { data: string; mimeType: string },
        templateName?: string,
        qrProvider?: "eSewa" | "Khalti"
    ) => void;
    onUpdateLocation?: (threadId: string, location: string) => Promise<void> | void;
    messagesEndRef: RefObject<HTMLDivElement | null>;
}

export default function OrderChatStream({
    selectedThread,
    currency = "NPR",
    waConnected = false,
    waMode = null,
    paymentMethods = null,
    mobileVisible,
    copiedPhone,
    onBackMobile,
    onCopyPhone,
    onStartNewChat,
    composerMode,
    onChangeComposerMode,
    messageText,
    onChangeMessageText,
    sendingMessage,
    suggestingReply = false,
    onSuggestReply,
    onSendMessage,
    onUpdateLocation,
    messagesEndRef,
}: OrderChatStreamProps) {
    const [attachedImage, setAttachedImage] =
        useState<AttachedChatImage | null>(null);
    const [editingLocation, setEditingLocation] = useState(false);
    const [locationDraft, setLocationDraft] = useState("");
    const [savingLocation, setSavingLocation] = useState(false);
    const streamScrollRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        const el = streamScrollRef.current;
        if (!el) return;
        el.scrollTop = el.scrollHeight;
    }, [selectedThread?.id, selectedThread?.messages.length]);

    useEffect(() => {
        setAttachedImage(null);
        setEditingLocation(false);
        setLocationDraft(selectedThread?.location || "");
    }, [selectedThread?.id, selectedThread?.location]);

    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = "auto";
        const clampedHeight = Math.min(144, Math.max(44, el.scrollHeight));
        el.style.height = `${clampedHeight}px`;
    }, [messageText]);

    const applyInlineFormat = (format: WhatsAppInlineFormatType) => {
        const el = textareaRef.current;
        const start = el ? (el.selectionStart ?? messageText.length) : messageText.length;
        const end = el ? (el.selectionEnd ?? messageText.length) : messageText.length;
        const { nextText, nextStart, nextEnd } = applyWhatsAppInlineShortcut(
            messageText,
            start,
            end,
            format
        );
        onChangeMessageText(nextText);
        window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.focus();
            target.setSelectionRange(nextStart, nextEnd);
        });
    };

    const applyLineFormat = (prefixType: WhatsAppLinePrefixType) => {
        const el = textareaRef.current;
        const start = el ? (el.selectionStart ?? messageText.length) : messageText.length;
        const end = el ? (el.selectionEnd ?? messageText.length) : messageText.length;
        const { nextText, nextStart, nextEnd } = applyWhatsAppLinePrefix(
            messageText,
            start,
            end,
            prefixType
        );
        onChangeMessageText(nextText);
        window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.focus();
            target.setSelectionRange(nextStart, nextEnd);
        });
    };

    const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const result = typeof reader.result === "string" ? reader.result : "";
            const match = result.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
                setAttachedImage({
                    mimeType: match[1],
                    data: match[2],
                    previewUrl: result,
                    fileName: file.name,
                });
            }
        };
        reader.readAsDataURL(file);
        e.target.value = "";
    };

    const submitMessage = () => {
        if (sendingMessage) return;
        if (!messageText.trim() && !attachedImage) return;
        const imagePayload = attachedImage
            ? { data: attachedImage.data, mimeType: attachedImage.mimeType }
            : undefined;
        const textPayload =
            messageText.trim() ||
            (attachedImage ? "Sent payment screenshot" : "");
        setAttachedImage(null);
        onSendMessage(textPayload, imagePayload);
    };

    const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
            const key = e.key.toLowerCase();
            if (key === "b") {
                e.preventDefault();
                applyInlineFormat("bold");
                return;
            }
            if (key === "i") {
                e.preventDefault();
                applyInlineFormat("italic");
                return;
            }
        }
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submitMessage();
        }
    };

    if (!selectedThread) {
        return (
            <section
                className={cn(
                    "rounded-xl bg-white border border-slate-200/80 flex flex-col overflow-hidden min-h-0",
                    !mobileVisible && "hidden lg:flex"
                )}
            >
                <div className="p-12 text-center m-auto space-y-3">
                    <MessageSquare className="w-10 h-10 text-slate-300 mx-auto" />
                    <p className="text-sm text-slate-600">
                        Select a WhatsApp conversation to monitor AI replies or send a manual message.
                    </p>
                    <Button onClick={onStartNewChat}>New Chat</Button>
                </div>
            </section>
        );
    }

    const canSendEsewaQr = paymentMethods ? paymentMethods.esewa_enabled : true;
    const canSendKhaltiQr = paymentMethods ? paymentMethods.khalti_enabled : true;
    const hasPhone = Boolean(selectedThread.phone?.trim());
    const deliveryStatusText =
        composerMode === "customer"
            ? "Simulates customer message to preview AI"
            : !hasPhone
              ? "Missing phone — saved in inbox only"
              : waConnected
                ? `Delivers on WhatsApp to ${selectedThread.phone}`
                : "WhatsApp offline — saved in inbox";
    const isAwaitingPayment =
        selectedThread.status !== "completed" &&
        selectedThread.payment_status === "awaiting_screenshot";

    const statusLabel =
        selectedThread.status === "completed"
            ? "Confirmed"
            : isAwaitingPayment
              ? "Awaiting Payment"
              : selectedThread.status === "awaiting_details"
                ? "Needs Info"
                : "AI Active";

    const statusClass =
        selectedThread.status === "completed"
            ? "text-emerald-700"
            : isAwaitingPayment || selectedThread.status === "awaiting_details"
              ? "text-amber-700"
              : "text-slate-500";

    return (
        <section
            className={cn(
                "rounded-xl bg-white border border-slate-200/80 flex flex-col overflow-hidden min-h-0",
                !mobileVisible && "hidden lg:flex"
            )}
        >
            {/* Clean Chat-Only Header */}
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                    <button
                        type="button"
                        onClick={onBackMobile}
                        aria-label="Back to customer chats"
                        className="lg:hidden p-1.5 -ml-1 rounded-md text-slate-500 hover:bg-slate-100"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="font-semibold text-sm text-slate-900 truncate">
                                {selectedThread.customer_name}
                            </h2>
                            <span
                                className={cn(
                                    "text-[11px] font-medium whitespace-nowrap",
                                    statusClass
                                )}
                            >
                                · {statusLabel}
                            </span>
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span>{selectedThread.phone || "Phone pending"}</span>
                            {selectedThread.phone && (
                                <button
                                    type="button"
                                    onClick={onCopyPhone}
                                    aria-label="Copy customer phone"
                                    title="Copy phone number"
                                    className="text-slate-400 hover:text-slate-700"
                                >
                                    {copiedPhone ? (
                                        <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                        <Copy className="w-3 h-3" />
                                    )}
                                </button>
                            )}
                            {onUpdateLocation ? (
                                editingLocation ? (
                                    <form
                                        onSubmit={async (e) => {
                                            e.preventDefault();
                                            if (savingLocation) return;
                                            setSavingLocation(true);
                                            try {
                                                await onUpdateLocation(
                                                    selectedThread.id,
                                                    locationDraft.trim()
                                                );
                                                setEditingLocation(false);
                                            } finally {
                                                setSavingLocation(false);
                                            }
                                        }}
                                        className="inline-flex items-center gap-1"
                                    >
                                        <span aria-hidden="true">·</span>
                                        <input
                                            type="text"
                                            value={locationDraft}
                                            onChange={(e) =>
                                                setLocationDraft(e.target.value)
                                            }
                                            placeholder="Delivery area or city..."
                                            aria-label="Customer delivery location"
                                            className="h-6 w-40 rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                                            autoFocus
                                        />
                                        <button
                                            type="submit"
                                            disabled={savingLocation}
                                            className="h-6 px-2 rounded bg-emerald-700 text-white text-[11px] font-medium hover:bg-emerald-800 disabled:opacity-50"
                                        >
                                            {savingLocation ? "..." : "Save"}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setEditingLocation(false);
                                                setLocationDraft(
                                                    selectedThread.location || ""
                                                );
                                            }}
                                            className="h-6 px-1.5 rounded text-[11px] text-slate-500 hover:bg-slate-100"
                                        >
                                            Cancel
                                        </button>
                                    </form>
                                ) : (
                                    <>
                                        <span aria-hidden="true">·</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setLocationDraft(
                                                    selectedThread.location || ""
                                                );
                                                setEditingLocation(true);
                                            }}
                                            title={
                                                selectedThread.location
                                                    ? "Saved delivery location — click to update"
                                                    : "Save customer delivery location"
                                            }
                                            className={cn(
                                                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors max-w-[230px]",
                                                selectedThread.location
                                                    ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100/80"
                                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                                            )}
                                        >
                                            <MapPin className="w-3 h-3 shrink-0" />
                                            <span className="truncate">
                                                {selectedThread.location
                                                    ? `Saved: ${selectedThread.location}`
                                                    : "Set delivery area"}
                                            </span>
                                            <Pencil className="w-2.5 h-2.5 shrink-0 opacity-70" />
                                        </button>
                                    </>
                                )
                            ) : (
                                selectedThread.location && (
                                    <>
                                        <span aria-hidden="true">·</span>
                                        <span className="truncate max-w-[240px]">
                                            {selectedThread.location}
                                        </span>
                                    </>
                                )
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Pure Chat Stream */}
            <div
                ref={streamScrollRef}
                className="flex-1 overflow-y-auto p-4 bg-slate-50/50"
            >
                <WhatsAppMessageList
                    messages={selectedThread.messages}
                    customerName={selectedThread.customer_name}
                    currency={currency}
                    perspective="merchant"
                />
                <div ref={messagesEndRef} />
            </div>

            {/* Clean Composer with Formatting & Quick Actions */}
            <div className="p-3 sm:p-3.5 border-t border-slate-100 bg-white space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                        <button
                            type="button"
                            onClick={() => onChangeComposerMode("owner")}
                            className={cn(
                                "px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                                composerMode === "owner"
                                    ? "bg-white text-slate-900 shadow-sm"
                                    : "text-slate-600"
                            )}
                        >
                            Reply as Store
                        </button>
                        <button
                            type="button"
                            onClick={() => onChangeComposerMode("customer")}
                            className={cn(
                                "px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                                composerMode === "customer"
                                    ? "bg-white text-slate-900 shadow-sm"
                                    : "text-slate-600"
                            )}
                        >
                            Test Customer Reply (AI)
                        </button>
                    </div>

                    <span
                        className={cn(
                            "text-[11px] font-medium truncate",
                            composerMode === "customer"
                                ? "text-slate-500"
                                : !hasPhone
                                  ? "text-amber-700"
                                  : waConnected
                                    ? "text-emerald-700"
                                    : "text-slate-500"
                        )}
                    >
                        {deliveryStatusText}
                    </span>
                </div>

                {/* Action & Formatting Toolbar */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    {composerMode === "owner" ? (
                        <>
                            <div
                                className="inline-flex items-center gap-0.5 border border-slate-200 bg-slate-50/80 rounded-lg p-0.5"
                                role="toolbar"
                                aria-label="WhatsApp text formatting"
                            >
                                <button
                                    type="button"
                                    onClick={() => applyInlineFormat("bold")}
                                    disabled={sendingMessage}
                                    title="Bold (*text*) — Ctrl+B"
                                    aria-label="Format bold"
                                    className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-50"
                                >
                                    <Bold className="w-3.5 h-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => applyInlineFormat("italic")}
                                    disabled={sendingMessage}
                                    title="Italic (_text_) — Ctrl+I"
                                    aria-label="Format italic"
                                    className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-50"
                                >
                                    <Italic className="w-3.5 h-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => applyInlineFormat("strike")}
                                    disabled={sendingMessage}
                                    title="Strikethrough (~text~)"
                                    aria-label="Format strikethrough"
                                    className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-50"
                                >
                                    <Strikethrough className="w-3.5 h-3.5" />
                                </button>
                                <span
                                    className="h-4 w-px bg-slate-200 mx-0.5"
                                    aria-hidden="true"
                                />
                                <button
                                    type="button"
                                    onClick={() => applyLineFormat("bullet")}
                                    disabled={sendingMessage}
                                    title="Bulleted list (- item)"
                                    aria-label="Format bullet list"
                                    className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-50"
                                >
                                    <List className="w-3.5 h-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => applyLineFormat("number")}
                                    disabled={sendingMessage}
                                    title="Numbered list (1. item)"
                                    aria-label="Format numbered list"
                                    className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-50"
                                >
                                    <ListOrdered className="w-3.5 h-3.5" />
                                </button>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                                {onSuggestReply && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={sendingMessage || suggestingReply}
                                        onClick={onSuggestReply}
                                        className="h-7 px-2.5 text-xs bg-white border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                    >
                                        {suggestingReply ? (
                                            <Loader2 className="w-3 h-3 mr-1.5 animate-spin text-emerald-700" />
                                        ) : (
                                            <Sparkles className="w-3 h-3 mr-1.5 text-emerald-700" />
                                        )}
                                        Suggest Reply
                                    </Button>
                                )}
                                {canSendEsewaQr && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={sendingMessage}
                                        onClick={() =>
                                            onSendMessage(
                                                "Scan this *eSewa* QR code to complete your payment, then send a screenshot here.",
                                                undefined,
                                                undefined,
                                                "eSewa"
                                            )
                                        }
                                        className="h-7 px-2.5 text-xs bg-white border-emerald-200 text-emerald-800 hover:bg-emerald-50 whitespace-nowrap"
                                    >
                                        <QrCode className="w-3 h-3 mr-1" />
                                        Send eSewa QR
                                    </Button>
                                )}
                                {canSendKhaltiQr && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={sendingMessage}
                                        onClick={() =>
                                            onSendMessage(
                                                "Scan this *Khalti* QR code to complete your payment, then send a screenshot here.",
                                                undefined,
                                                undefined,
                                                "Khalti"
                                            )
                                        }
                                        className="h-7 px-2.5 text-xs bg-white border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                    >
                                        <QrCode className="w-3 h-3 mr-1" />
                                        Send Khalti QR
                                    </Button>
                                )}
                                {waConnected &&
                                    waMode === "cloud_api" &&
                                    hasPhone && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={sendingMessage}
                                            onClick={() =>
                                                onSendMessage(
                                                    "[Template: hello_world] Hello World! Welcome to MerchantHQ on WhatsApp.",
                                                    undefined,
                                                    "hello_world"
                                                )
                                            }
                                            className="h-7 px-2.5 text-xs whitespace-nowrap"
                                        >
                                            hello_world
                                        </Button>
                                    )}
                            </div>
                        </>
                    ) : (
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {[
                                {
                                    label: "Catalog",
                                    prompt: "Can you show me the list of items you have?",
                                },
                                {
                                    label: "Offers",
                                    prompt: "Do you have any offer or discount today?",
                                },
                                {
                                    label: "Order 1kg Rice",
                                    prompt: "1kg rice, deliver to Baneshwor, Kathmandu",
                                },
                                {
                                    label: "Request eSewa QR",
                                    prompt: "Ok send me esewa qr code",
                                },
                            ].map((sample) => (
                                <button
                                    key={sample.label}
                                    type="button"
                                    disabled={sendingMessage}
                                    onClick={() => {
                                        onChangeMessageText(sample.prompt);
                                        textareaRef.current?.focus();
                                    }}
                                    className="h-7 px-2.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap disabled:opacity-50"
                                >
                                    {sample.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {attachedImage && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                            <img
                                src={attachedImage.previewUrl}
                                alt="Attached screenshot preview"
                                className="w-9 h-9 rounded object-cover border border-slate-200 bg-white shrink-0"
                            />
                            <div className="min-w-0">
                                <p className="text-xs font-medium text-slate-800 truncate">
                                    {attachedImage.fileName}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                    {composerMode === "customer"
                                        ? "AI will verify payment screenshot on send"
                                        : "Attached image"}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setAttachedImage(null)}
                            aria-label="Remove attached image"
                            className="p-1 text-slate-400 hover:text-slate-700 shrink-0"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                )}

                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        submitMessage();
                    }}
                    className="flex items-end gap-2"
                >
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileSelect}
                        className="hidden"
                        aria-label="Upload payment screenshot"
                    />
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        disabled={sendingMessage}
                        onClick={() => fileInputRef.current?.click()}
                        title={
                            composerMode === "customer"
                                ? "Attach eSewa/Khalti payment screenshot"
                                : "Attach image"
                        }
                        aria-label="Attach screenshot or image"
                        className="shrink-0 h-10 w-10 bg-white border-slate-200 text-slate-600 hover:text-slate-900"
                    >
                        <ImagePlus className="w-4 h-4" />
                    </Button>
                    <textarea
                        ref={textareaRef}
                        rows={1}
                        value={messageText}
                        onChange={(e) => onChangeMessageText(e.target.value)}
                        onKeyDown={handleComposerKeyDown}
                        placeholder={
                            composerMode === "owner"
                                ? hasPhone && waConnected
                                    ? `Reply to ${selectedThread.customer_name} on WhatsApp...`
                                    : "Type reply to customer (*bold*, _italic_, Enter to send)..."
                                : waConnected && hasPhone
                                  ? `Simulate customer text (delivers to ${selectedThread.phone})...`
                                  : "Simulate customer message to test AI..."
                        }
                        aria-label="WhatsApp message input"
                        disabled={sendingMessage}
                        className="flex-1 min-h-[44px] max-h-[144px] resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                    <Button
                        type="submit"
                        disabled={
                            sendingMessage ||
                            (!messageText.trim() && !attachedImage)
                        }
                        className="shrink-0 whitespace-nowrap h-10"
                    >
                        {sendingMessage ? (
                            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                        ) : (
                            <Send className="w-4 h-4 mr-1.5" />
                        )}
                        Send
                    </Button>
                </form>
            </div>
        </section>
    );
}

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
import type { WhatsAppOrderThread } from "@/lib/api";
import {
    AlertCircle,
    Check,
    CheckCircle2,
    ChevronLeft,
    Copy,
    ImagePlus,
    Loader2,
    MessageSquare,
    QrCode,
    Send,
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

interface OrderChatStreamProps {
    selectedThread: WhatsAppOrderThread | null;
    currency?: string;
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
    onSendMessage: (
        override?: string,
        image?: { data: string; mimeType: string }
    ) => void;
    messagesEndRef: RefObject<HTMLDivElement | null>;
}

export default function OrderChatStream({
    selectedThread,
    currency = "NPR",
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
    onSendMessage,
    messagesEndRef,
}: OrderChatStreamProps) {
    const [attachedImage, setAttachedImage] =
        useState<AttachedChatImage | null>(null);
    const streamScrollRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const el = streamScrollRef.current;
        if (!el) return;
        el.scrollTop = el.scrollHeight;
    }, [selectedThread?.id, selectedThread?.messages.length]);

    useEffect(() => {
        setAttachedImage(null);
    }, [selectedThread?.id]);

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
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submitMessage();
        }
    };

    if (!selectedThread) {
        return (
            <section
                className={cn(
                    "rounded-xl bg-white border border-slate-200/80 flex flex-col overflow-hidden min-h-[540px] lg:min-h-0",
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

    const rowCount = Math.min(4, Math.max(2, messageText.split("\n").length));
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
                "rounded-xl bg-white border border-slate-200/80 flex flex-col overflow-hidden min-h-[540px] lg:min-h-0",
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
                            {selectedThread.location && (
                                <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate max-w-[240px]">
                                        {selectedThread.location}
                                    </span>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Pure Chat Stream */}
            <div
                ref={streamScrollRef}
                className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50"
            >
                {selectedThread.messages.map((msg) => {
                    const isCustomer = msg.sender === "customer";

                    return (
                        <div
                            key={msg.id}
                            className={cn(
                                "flex flex-col max-w-[85%] space-y-1",
                                isCustomer
                                    ? "mr-auto items-start"
                                    : "ml-auto items-end"
                            )}
                        >
                            <span className="text-[11px] text-slate-400 px-1 tabular-nums">
                                {isCustomer
                                    ? selectedThread.customer_name
                                    : msg.sender === "owner"
                                      ? "Store Reply"
                                      : "WhatsApp AI"}{" "}
                                · {formatMessageTime(msg.created_at)}
                            </span>

                            <div
                                className={cn(
                                    "rounded-2xl px-4 py-2.5 text-sm leading-relaxed space-y-2.5",
                                    isCustomer
                                        ? "bg-white border border-slate-200/80 text-slate-800 rounded-tl-sm"
                                        : msg.sender === "owner"
                                          ? "bg-slate-900 text-white rounded-tr-sm"
                                          : "bg-emerald-50 border border-emerald-200/70 text-slate-800 rounded-tr-sm"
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
                                    variant={msg.sender}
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
                                                {msg.payment_verification.reference_id
                                                    ? `Ref: ${msg.payment_verification.reference_id} · `
                                                    : ""}
                                                {msg.payment_verification.reason}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
                <div ref={messagesEndRef} />
            </div>

            {/* Minimal Reply Composer */}
            <div className="p-3.5 border-t border-slate-100 bg-white space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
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
                            Simulate Customer
                        </button>
                    </div>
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
                        rows={rowCount}
                        value={messageText}
                        onChange={(e) => onChangeMessageText(e.target.value)}
                        onKeyDown={handleComposerKeyDown}
                        placeholder={
                            composerMode === "owner"
                                ? "Type manual reply to customer..."
                                : "Simulate customer message (e.g. '2kg rice, pay with eSewa')..."
                        }
                        aria-label="WhatsApp message input"
                        disabled={sendingMessage}
                        className="flex-1 resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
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

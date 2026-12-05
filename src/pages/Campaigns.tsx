import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import ChatSidebar from "@/components/ChatSidebar";
import SocialChannelsDialog from "@/components/SocialChannelsDialog";
import WhatsAppConnectDialog from "@/components/WhatsAppConnectDialog";
import {
    usePosters,
    posterApi,
    type PosterGeneration,
} from "@/hooks/use-posters";
import {
    businessProfileApi,
    socialApi,
    type SocialAccount,
    type SocialPlatform,
    type SocialPostJob,
} from "@/lib/api";
import { normalizeCurrency } from "@/lib/currency";
import { useToast } from "@/hooks/use-toast";
import {
    readImageFileForUpload,
    type UploadedImageAsset,
} from "@/lib/image-utils";
import {
    Copy,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    Facebook,
    Twitter,
    Linkedin,
    Instagram,
    MessageCircle,
    Plus,
    Upload,
    X,
    Loader2,
    Download,
    Trash2,
    ImageOff,
    Sparkles,
    SlidersHorizontal,
    Search,
    Send,
    Share2,
    Calendar,
    Clock,
    RefreshCw,
    ExternalLink,
    CheckCircle2,
    AlertCircle,
    Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";

const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
};

const formatDateTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });
};

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
    facebook_page: "Facebook Page",
    instagram: "Instagram",
    linkedin: "LinkedIn",
    telegram: "Telegram",
};

export default function Campaigns() {
    const [searchParams, setSearchParams] = useSearchParams();
    const [page, setPage] = useState(1);
    const pageSize = 12;
    const { posters, loading, error, totalPages, setPosters, setTotal } =
        usePosters(page, pageSize);
    const { toast } = useToast();
    const [searchQuery, setSearchQuery] = useState("");
    const [previewPoster, setPreviewPoster] = useState<PosterGeneration | null>(
        null
    );

    const [studioOpen, setStudioOpen] = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [productName, setProductName] = useState("");
    const [price, setPrice] = useState("");
    const [offer, setOffer] = useState("");
    const [channel, setChannel] = useState("Instagram & WhatsApp");
    const [uploadedImage, setUploadedImage] =
        useState<UploadedImageAsset | null>(null);
    const [generating, setGenerating] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const [failedImages, setFailedImages] = useState<Record<string, boolean>>(
        {}
    );
    const [posterToDelete, setPosterToDelete] =
        useState<PosterGeneration | null>(null);
    const [deleting, setDeleting] = useState(false);

    // Real Social Channels & Campaign Publishing state
    const [currency, setCurrency] = useState("NPR");
    const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
    const [whatsappPhone, setWhatsappPhone] = useState<string>("");
    const [jobs, setJobs] = useState<SocialPostJob[]>([]);
    const [channelsDialogOpen, setChannelsDialogOpen] = useState(false);
    const [whatsappDialogOpen, setWhatsappDialogOpen] = useState(false);
    const [runsOpen, setRunsOpen] = useState(false);
    const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
    const [deletingJobId, setDeletingJobId] = useState<string | null>(null);

    // Publish / Schedule Campaign modal state
    const [publishPoster, setPublishPoster] = useState<PosterGeneration | null>(
        null
    );
    const [publishTitle, setPublishTitle] = useState("");
    const [publishCaption, setPublishCaption] = useState("");
    const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
    const [includeWhatsAppCta, setIncludeWhatsAppCta] = useState(true);
    const [campaignWaPhone, setCampaignWaPhone] = useState("");
    const [scheduleMode, setScheduleMode] = useState<"now" | "later">("now");
    const [scheduledAtLocal, setScheduledAtLocal] = useState("");
    const [publishingCampaign, setPublishingCampaign] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);

    const loadSocialAndJobs = useCallback(async () => {
        try {
            const [accRes, jobsList, bpRes] = await Promise.all([
                socialApi.listAccounts(),
                socialApi.listJobs(),
                businessProfileApi.get().catch(() => null),
            ]);
            setSocialAccounts(accRes.accounts);
            setWhatsappPhone(accRes.whatsapp_business_phone || "");
            setJobs(jobsList);
            if (bpRes) setCurrency(normalizeCurrency(bpRes.profile.currency));
        } catch {
            // Non-blocking: Marketing Hub still works for poster studio & quick share
        }
    }, []);

    useEffect(() => {
        void loadSocialAndJobs();
        const handleUpdated = () => {
            businessProfileApi
                .get()
                .then((bp) => setCurrency(normalizeCurrency(bp.profile.currency)))
                .catch(() => {});
        };
        window.addEventListener("merchanthq:workspace-updated", handleUpdated);
        return () =>
            window.removeEventListener("merchanthq:workspace-updated", handleUpdated);
    }, [loadSocialAndJobs]);

    useEffect(() => {
        const paramProduct = searchParams.get("product");
        if (!paramProduct) return;
        setProductName(paramProduct);
        const paramPrice = searchParams.get("price");
        if (paramPrice) setPrice(paramPrice);
        const paramOffer = searchParams.get("offer");
        if (paramOffer) {
            setOffer(paramOffer);
            setShowAdvanced(true);
        }
        const paramChannel = searchParams.get("channel");
        if (paramChannel) {
            setChannel(paramChannel);
            setShowAdvanced(true);
        }
        setStudioOpen(true);
        setSearchParams({}, { replace: true });
    }, [searchParams, setSearchParams]);

    const visiblePosters = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return posters;
        return posters.filter((p) =>
            (p.image_caption || "").toLowerCase().includes(q)
        );
    }, [posters, searchQuery]);

    const sharePlatforms = [
        {
            key: "whatsapp" as const,
            label: "WhatsApp",
            icon: MessageCircle,
            className: "text-emerald-600",
        },
        {
            key: "instagram" as const,
            label: "Instagram",
            icon: Instagram,
            className: "text-[#D62976]",
        },
        {
            key: "facebook" as const,
            label: "Facebook",
            icon: Facebook,
            className: "text-[#1877F2]",
        },
        {
            key: "twitter" as const,
            label: "Twitter",
            icon: Twitter,
            className: "text-[#1DA1F2]",
        },
        {
            key: "linkedin" as const,
            label: "LinkedIn",
            icon: Linkedin,
            className: "text-[#0A66C2]",
        },
    ];

    const handleFileSelected = async (file?: File) => {
        if (!file) return;
        try {
            const asset = await readImageFileForUpload(file);
            setUploadedImage(asset);
        } catch (err) {
            toast({
                title: "Image upload failed",
                description:
                    err instanceof Error
                        ? err.message
                        : "Could not process image",
                variant: "destructive",
            });
        }
    };

    const handleGenerateCampaign = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!productName.trim()) {
            toast({
                title: "Product name required",
                description: "Enter a product name to generate your campaign.",
                variant: "destructive",
            });
            return;
        }

        setGenerating(true);
        try {
            const created = await posterApi.generatePoster({
                productName: productName.trim(),
                price: price.trim() || undefined,
                offer: offer.trim() || undefined,
                channel,
                image: uploadedImage
                    ? {
                          data: uploadedImage.data,
                          mimeType: uploadedImage.mimeType,
                      }
                    : null,
            });

            setPosters((prev) => [created, ...prev]);
            setTotal((prev) => prev + 1);
            setProductName("");
            setPrice("");
            setOffer("");
            setUploadedImage(null);
            setShowAdvanced(false);
            setStudioOpen(false);
            toast({
                title: "Campaign created",
                description:
                    "Your ad poster and caption have been added to the wall.",
            });
        } catch (err) {
            const detail = axios.isAxiosError(err)
                ? err.response?.data?.detail ?? err.message
                : err instanceof Error
                  ? err.message
                  : "Failed to generate campaign";
            toast({
                title: "Generation failed",
                description: detail,
                variant: "destructive",
            });
        } finally {
            setGenerating(false);
        }
    };

    const handleCopyCaption = async (caption: string | null) => {
        if (!caption) {
            toast({
                title: "No caption",
                description: "This poster doesn't have a caption to copy.",
                variant: "destructive",
            });
            return;
        }

        try {
            await navigator.clipboard.writeText(caption);
            toast({
                title: "Caption copied",
                description: "Copied caption to your clipboard.",
            });
        } catch {
            toast({
                title: "Copy failed",
                description: "Failed to copy caption to clipboard.",
                variant: "destructive",
            });
        }
    };

    const isSvgPosterSource = (url: string) =>
        url.startsWith("data:image/svg") ||
        url.endsWith(".svg") ||
        /\/api\/v1\/posters\/[^/]+\/image(\?|$)/.test(url);

    const triggerBlobDownload = (href: string, filename: string) => {
        const a = document.createElement("a");
        a.href = href;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    const rasterizeSvgUrlToPngDataUrl = async (
        svgUrl: string
    ): Promise<string | null> => {
        const resp = await fetch(svgUrl);
        if (!resp.ok) return null;
        const svgText = await resp.text();
        const svgBlob = new Blob([svgText], {
            type: "image/svg+xml;charset=utf-8",
        });
        const objectUrl = URL.createObjectURL(svgBlob);
        try {
            const img = await new Promise<HTMLImageElement>(
                (resolve, reject) => {
                    const el = new Image();
                    el.onload = () => resolve(el);
                    el.onerror = () => reject(new Error("SVG render failed"));
                    el.src = objectUrl;
                }
            );
            const canvas = document.createElement("canvas");
            canvas.width = 1200;
            canvas.height = 1500;
            const ctx = canvas.getContext("2d");
            if (!ctx) return null;
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL("image/png");
        } finally {
            URL.revokeObjectURL(objectUrl);
        }
    };

    const handleDownloadPoster = async (
        poster: PosterGeneration,
        index: number
    ) => {
        const baseName = `merchanthq-campaign-${index + 1}`;
        if (isSvgPosterSource(poster.image_url)) {
            try {
                const pngDataUrl = await rasterizeSvgUrlToPngDataUrl(
                    poster.image_url
                );
                if (pngDataUrl) {
                    triggerBlobDownload(pngDataUrl, `${baseName}.png`);
                    return;
                }
            } catch {
                // Fall back to downloading the clean SVG file rather than a corrupt .jpg
            }
            triggerBlobDownload(poster.image_url, `${baseName}.svg`);
            return;
        }
        const extMatch = poster.image_url.match(/\.(png|jpe?g|webp)(?:$|\?)/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : "jpg";
        triggerBlobDownload(poster.image_url, `${baseName}.${ext}`);
    };

    const confirmDeletePoster = async () => {
        if (!posterToDelete) return;
        setDeleting(true);
        try {
            await posterApi.deletePoster(posterToDelete.id);
            setPosters((prev) =>
                prev.filter((item) => item.id !== posterToDelete.id)
            );
            setTotal((prev) => Math.max(0, prev - 1));
            setPosterToDelete(null);
            toast({
                title: "Campaign deleted",
                description: "Removed poster from your campaign wall.",
            });
        } catch {
            toast({
                title: "Delete failed",
                description: "Could not delete this campaign poster.",
                variant: "destructive",
            });
        } finally {
            setDeleting(false);
        }
    };

    const openExternalShareLink = (url: string) => {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
    };

    const getShareableImageUrl = (poster: PosterGeneration) => {
        if (poster.image_url.startsWith("data:")) {
            return window.location.href;
        }
        if (/\/api\/v1\/posters\/[^/]+\/image(\?|$)/.test(poster.image_url)) {
            return new URL(
                `/api/v1/posters/${encodeURIComponent(poster.id)}/image.png`,
                window.location.origin
            ).toString();
        }
        return new URL(poster.image_url, window.location.origin).toString();
    };

    const buildFreeShareText = (poster: PosterGeneration) => {
        const base = (poster.image_caption || "").trim();
        const digits = whatsappPhone.replace(/\D/g, "");
        if (!digits) return base;
        const orderLink = `https://wa.me/${digits}?text=${encodeURIComponent("Hi! I want to order from this campaign.")}`;
        return base
            ? `${base}\n\nOrder directly on WhatsApp: ${orderLink}`
            : `Order directly on WhatsApp: ${orderLink}`;
    };

    const handleNativeShare = async (poster: PosterGeneration) => {
        const caption = buildFreeShareText(poster);
        const canShareFiles =
            typeof navigator !== "undefined" &&
            typeof navigator.share === "function";

        if (canShareFiles) {
            try {
                let pngBlob: Blob | null = null;
                if (isSvgPosterSource(poster.image_url)) {
                    const pngResp = await fetch(
                        `/api/v1/posters/${encodeURIComponent(poster.id)}/image.png`
                    );
                    if (pngResp.ok) {
                        pngBlob = await pngResp.blob();
                    } else {
                        const dataUrl = await rasterizeSvgUrlToPngDataUrl(
                            poster.image_url
                        );
                        if (dataUrl) {
                            const r = await fetch(dataUrl);
                            pngBlob = await r.blob();
                        }
                    }
                } else {
                    const imgResp = await fetch(poster.image_url);
                    if (imgResp.ok) {
                        pngBlob = await imgResp.blob();
                    }
                }

                const file = pngBlob
                    ? new File(
                          [pngBlob],
                          `merchanthq-campaign-${poster.id.slice(0, 8)}.png`,
                          { type: pngBlob.type || "image/png" }
                      )
                    : null;

                if (
                    file &&
                    typeof navigator.canShare === "function" &&
                    navigator.canShare({ files: [file] })
                ) {
                    await navigator.share({
                        title: "Store Campaign",
                        text: caption,
                        files: [file],
                    });
                    return;
                }

                await navigator.share({
                    title: "Store Campaign",
                    text: caption,
                    url: getShareableImageUrl(poster),
                });
                return;
            } catch (err) {
                if ((err as { name?: string })?.name === "AbortError") {
                    return;
                }
            }
        }

        try {
            if (caption) await navigator.clipboard.writeText(caption);
        } catch {
            // Ignore clipboard errors
        }
        await handleDownloadPoster(poster, 0);
        toast({
            title: "Poster & caption ready",
            description:
                "Caption copied and PNG downloaded — ready to paste into WhatsApp Status, Instagram, or TikTok.",
        });
    };

    const shareToSocialMedia = async (
        poster: PosterGeneration,
        platform: "whatsapp" | "facebook" | "twitter" | "linkedin" | "instagram"
    ) => {
        const caption = buildFreeShareText(poster);
        const shareableUrl = getShareableImageUrl(poster);

        if (platform === "instagram") {
            try {
                await navigator.clipboard.writeText(caption);
                toast({
                    title: "Ready for Instagram",
                    description:
                        "Caption copied! Connect Instagram via Channels for direct API publishing or upload the PNG.",
                });
            } catch {
                toast({
                    title: "Copy failed",
                    description: "Failed to copy caption for Instagram.",
                    variant: "destructive",
                });
            }
            return;
        }

        if (platform === "whatsapp") {
            try {
                if (caption) await navigator.clipboard.writeText(caption);
            } catch {
                // Ignore clipboard failure; wa.me still carries the caption
            }
            const waText = caption
                ? `${caption}\n\n${shareableUrl}`
                : shareableUrl;
            openExternalShareLink(
                `https://wa.me/?text=${encodeURIComponent(waText)}`
            );
            toast({
                title: "Opening WhatsApp",
                description:
                    "Caption pre-filled in WhatsApp and copied to your clipboard.",
            });
            return;
        }

        let shareUrl = "";
        switch (platform) {
            case "facebook":
                shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
                    shareableUrl
                )}&quote=${encodeURIComponent(caption)}`;
                break;

            case "twitter":
                shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
                    caption
                )}&url=${encodeURIComponent(shareableUrl)}`;
                break;

            case "linkedin":
                shareUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(
                    shareableUrl
                )}`;
                break;
        }

        openExternalShareLink(shareUrl);
        toast({
            title: "Opening share link",
            description: `Sharing to ${platform}...`,
        });
    };

    const openPublishDialog = (poster: PosterGeneration) => {
        setPublishPoster(poster);
        setPublishTitle(
            (poster.image_caption || "Store Campaign").split("\n")[0].slice(0, 60)
        );
        setPublishCaption(poster.image_caption || "");
        setSelectedAccountIds(socialAccounts.map((a) => a.id));
        setCampaignWaPhone(whatsappPhone);
        setIncludeWhatsAppCta(Boolean(whatsappPhone));
        setScheduleMode("now");
        setScheduledAtLocal("");
    };

    const toggleAccountSelection = (accountId: string) => {
        setSelectedAccountIds((prev) =>
            prev.includes(accountId)
                ? prev.filter((id) => id !== accountId)
                : [...prev, accountId]
        );
    };

    const handleLaunchCampaign = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!publishPoster || publishingCampaign) return;
        if (selectedAccountIds.length === 0) {
            toast({
                title: "Select at least one channel",
                description:
                    "Connect Facebook, Instagram, LinkedIn, or Telegram first.",
                variant: "destructive",
            });
            return;
        }
        if (scheduleMode === "later" && !scheduledAtLocal) {
            toast({
                title: "Pick a date and time",
                description: "Choose when this scheduled campaign should publish.",
                variant: "destructive",
            });
            return;
        }

        let scheduledIso: string | null = null;
        if (scheduleMode === "later" && scheduledAtLocal) {
            const d = new Date(scheduledAtLocal);
            if (Number.isNaN(d.getTime())) {
                toast({
                    title: "Invalid schedule time",
                    variant: "destructive",
                });
                return;
            }
            scheduledIso = d.toISOString();
        }

        setPublishingCampaign(true);
        try {
            const res = await socialApi.publishCampaign({
                poster_id: publishPoster.id,
                account_ids: selectedAccountIds,
                caption: publishCaption,
                campaign_title: publishTitle.trim() || undefined,
                include_whatsapp_cta: includeWhatsAppCta,
                whatsapp_phone: includeWhatsAppCta
                    ? campaignWaPhone.trim() || undefined
                    : undefined,
                scheduled_for: scheduledIso,
            });
            setPublishPoster(null);
            setRunsOpen(true);
            await loadSocialAndJobs();
            toast({
                title:
                    res.queued_count > 0 && res.published_count === 0
                        ? "Campaign scheduled"
                        : res.failed_count > 0
                          ? "Campaign finished with warnings"
                          : "Campaign published live",
                description: `${res.published_count} published · ${res.queued_count} scheduled · ${res.failed_count} failed.`,
                variant:
                    res.failed_count > 0 && res.published_count === 0
                        ? "destructive"
                        : "default",
            });
        } catch (err) {
            const detail = axios.isAxiosError(err)
                ? err.response?.data?.detail ?? err.message
                : "Could not publish campaign";
            toast({
                title: "Publish failed",
                description: detail,
                variant: "destructive",
            });
        } finally {
            setPublishingCampaign(false);
        }
    };

    const handleRetryJob = async (jobId: string) => {
        setRetryingJobId(jobId);
        try {
            const updated = await socialApi.retryJob(jobId);
            setJobs((prev) =>
                prev.map((j) => (j.id === jobId ? updated : j))
            );
            toast({
                title:
                    updated.status === "published"
                        ? "Published on retry"
                        : "Retry failed",
                description: updated.error_message || updated.account_name,
                variant:
                    updated.status === "failed" ? "destructive" : "default",
            });
        } catch {
            toast({ title: "Retry failed", variant: "destructive" });
        } finally {
            setRetryingJobId(null);
        }
    };

    const handleDeleteJob = async (jobId: string) => {
        setDeletingJobId(jobId);
        try {
            await socialApi.deleteJob(jobId);
            setJobs((prev) => prev.filter((j) => j.id !== jobId));
        } catch {
            toast({ title: "Could not remove run", variant: "destructive" });
        } finally {
            setDeletingJobId(null);
        }
    };

    const renderPlatformIcon = (platform: SocialPlatform) => {
        switch (platform) {
            case "facebook_page":
                return <Facebook className="w-3.5 h-3.5 text-[#1877F2]" />;
            case "instagram":
                return <Instagram className="w-3.5 h-3.5 text-[#D62976]" />;
            case "linkedin":
                return <Linkedin className="w-3.5 h-3.5 text-[#0A66C2]" />;
            case "telegram":
                return <Send className="w-3.5 h-3.5 text-[#0088cc]" />;
        }
    };

    return (
        <div className="flex min-h-screen bg-[#FAFAFA]">
            <ChatSidebar currentPath="/campaigns" />

            <main className="flex-1 overflow-y-auto">
                <div className="container mx-auto px-6 py-8 pt-16 md:pt-8 max-w-6xl space-y-6">
                    {/* Clean Header */}
                    <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div>
                            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                                Marketing Hub
                            </h1>
                            <p className="text-sm text-slate-500 mt-0.5">
                                Create product ad posters and publish or schedule directly to connected free channels.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                            <div className="relative w-44 sm:w-48">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <Input
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Search captions..."
                                    aria-label="Search campaign posters"
                                    className="pl-8 h-9 text-xs bg-white border-slate-200"
                                />
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setChannelsDialogOpen(true)}
                                className="whitespace-nowrap gap-1.5 h-9 bg-white tabular-nums"
                            >
                                <Radio className="w-3.5 h-3.5 text-emerald-700" />
                                Channels ({socialAccounts.length})
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setRunsOpen((v) => !v)}
                                className="whitespace-nowrap gap-1.5 h-9 bg-white tabular-nums"
                            >
                                <Clock className="w-3.5 h-3.5 text-slate-600" />
                                Runs ({jobs.length})
                            </Button>
                            <Button
                                onClick={() => setStudioOpen((open) => !open)}
                                className="whitespace-nowrap gap-2 shadow-sm h-9"
                            >
                                {studioOpen ? (
                                    <>
                                        <X className="w-4 h-4" />
                                        Close Studio
                                    </>
                                ) : (
                                    <>
                                        <Plus className="w-4 h-4" />
                                        Create Campaign
                                    </>
                                )}
                            </Button>
                        </div>
                    </header>

                    {/* Campaign Runs & Scheduled Posts History */}
                    {runsOpen && (
                        <Card className="border-slate-200/80 bg-white">
                            <CardContent className="p-5 space-y-3">
                                <div className="flex items-center justify-between gap-3">
                                    <div>
                                        <h2 className="text-sm font-semibold text-slate-900">
                                            Published &amp; Scheduled Campaign Runs
                                        </h2>
                                        <p className="text-xs text-slate-500">
                                            Real API dispatches to your connected channels. Scheduled runs publish automatically.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => void loadSocialAndJobs()}
                                            className="h-8 text-xs gap-1.5"
                                        >
                                            <RefreshCw className="w-3.5 h-3.5" />
                                            Refresh
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            aria-label="Close campaign runs"
                                            onClick={() => setRunsOpen(false)}
                                            className="h-8 w-8"
                                        >
                                            <X className="w-4 h-4" />
                                        </Button>
                                    </div>
                                </div>

                                {jobs.length === 0 ? (
                                    <p className="text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg p-4 text-center">
                                        No campaign runs yet. Click &ldquo;Publish&rdquo; on any poster below to post or schedule to Facebook, Instagram, LinkedIn, or Telegram.
                                    </p>
                                ) : (
                                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
                                        {jobs.slice(0, 12).map((job) => (
                                            <div
                                                key={job.id}
                                                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                            >
                                                <div className="flex items-start gap-3 min-w-0">
                                                    <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center shrink-0 mt-0.5">
                                                        {renderPlatformIcon(job.platform)}
                                                    </div>
                                                    <div className="min-w-0 space-y-0.5">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="text-sm font-medium text-slate-900 truncate">
                                                                {job.account_name}
                                                            </span>
                                                            <span className="text-xs text-slate-400">
                                                                · {PLATFORM_LABELS[job.platform]}
                                                            </span>
                                                            {job.status === "published" && (
                                                                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                                                    <CheckCircle2 className="w-3 h-3" />
                                                                    Published
                                                                </span>
                                                            )}
                                                            {job.status === "queued" && (
                                                                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                                                                    <Clock className="w-3 h-3" />
                                                                    Scheduled {job.scheduled_for ? formatDateTime(job.scheduled_for) : ""}
                                                                </span>
                                                            )}
                                                            {job.status === "publishing" && (
                                                                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                                                                    <Loader2 className="w-3 h-3 animate-spin" />
                                                                    Publishing
                                                                </span>
                                                            )}
                                                            {job.status === "failed" && (
                                                                <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600">
                                                                    <AlertCircle className="w-3 h-3" />
                                                                    Failed
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-slate-600 line-clamp-1">
                                                            {job.caption}
                                                        </p>
                                                        {job.error_message && (
                                                            <p className="text-xs text-red-600">
                                                                {job.error_message}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                                                    {job.external_permalink && (
                                                        <a
                                                            href={job.external_permalink}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                                        >
                                                            View Post
                                                            <ExternalLink className="w-3 h-3" />
                                                        </a>
                                                    )}
                                                    {job.status === "failed" && (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            disabled={retryingJobId === job.id}
                                                            onClick={() =>
                                                                void handleRetryJob(job.id)
                                                            }
                                                            className="h-7 px-2.5 text-xs"
                                                        >
                                                            {retryingJobId === job.id ? (
                                                                <Loader2 className="w-3 h-3 animate-spin" />
                                                            ) : (
                                                                "Retry"
                                                            )}
                                                        </Button>
                                                    )}
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        aria-label="Delete campaign run"
                                                        disabled={deletingJobId === job.id}
                                                        onClick={() =>
                                                            void handleDeleteJob(job.id)
                                                        }
                                                        className="h-7 w-7 text-slate-400 hover:text-red-600"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}

                    {/* Collapsible Campaign Studio */}
                    {studioOpen && (
                        <Card className="border-emerald-200/80 bg-white shadow-sm">
                            <CardContent className="p-6">
                                <form
                                    onSubmit={handleGenerateCampaign}
                                    className="space-y-5"
                                >
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h2 className="text-base font-semibold text-slate-900">
                                                Campaign Studio
                                            </h2>
                                            <p className="text-xs text-slate-500">
                                                Upload a product photo and let
                                                AI compose a matching ad poster
                                                and caption.
                                            </p>
                                        </div>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() =>
                                                setShowAdvanced((v) => !v)
                                            }
                                            className="text-xs text-slate-600 gap-1.5 whitespace-nowrap"
                                        >
                                            <SlidersHorizontal className="w-3.5 h-3.5" />
                                            Advanced options
                                            <ChevronDown
                                                className={cn(
                                                    "w-3.5 h-3.5 transition-transform",
                                                    showAdvanced && "rotate-180"
                                                )}
                                            />
                                        </Button>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                                        <div className="md:col-span-7 space-y-4">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="campaign-product-name">
                                                        Product Name
                                                    </Label>
                                                    <Input
                                                        id="campaign-product-name"
                                                        value={productName}
                                                        onChange={(e) =>
                                                            setProductName(
                                                                e.target.value
                                                            )
                                                        }
                                                        placeholder="e.g., Vitamin C Face Serum"
                                                        required
                                                    />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="campaign-price">
                                                        Price (optional)
                                                    </Label>
                                                    <Input
                                                        id="campaign-price"
                                                        value={price}
                                                        onChange={(e) =>
                                                            setPrice(
                                                                e.target.value
                                                            )
                                                        }
                                                        placeholder={`e.g., ${currency} 1,800`}
                                                    />
                                                </div>
                                            </div>

                                            {showAdvanced && (
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="campaign-offer">
                                                            Offer or Key Benefit
                                                        </Label>
                                                        <Input
                                                            id="campaign-offer"
                                                            value={offer}
                                                            onChange={(e) =>
                                                                setOffer(
                                                                    e.target
                                                                        .value
                                                                )
                                                            }
                                                            placeholder="e.g., 20% off today · Free delivery"
                                                        />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="campaign-channel">
                                                            Target Channel
                                                        </Label>
                                                        <select
                                                            id="campaign-channel"
                                                            value={channel}
                                                            onChange={(e) =>
                                                                setChannel(
                                                                    e.target
                                                                        .value
                                                                )
                                                            }
                                                            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                        >
                                                            <option value="Instagram & WhatsApp">
                                                                Instagram &
                                                                WhatsApp
                                                            </option>
                                                            <option value="Facebook Feed">
                                                                Facebook Feed
                                                            </option>
                                                            <option value="Shopify & Web">
                                                                Shopify & Web
                                                            </option>
                                                        </select>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="flex items-center gap-3 pt-1">
                                                <Button
                                                    type="submit"
                                                    disabled={
                                                        generating ||
                                                        !productName.trim()
                                                    }
                                                    className="gap-2 whitespace-nowrap"
                                                >
                                                    {generating ? (
                                                        <>
                                                            <Loader2 className="w-4 h-4 animate-spin" />
                                                            Creating Poster...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Sparkles className="w-4 h-4" />
                                                            Generate Poster
                                                        </>
                                                    )}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() =>
                                                        setStudioOpen(false)
                                                    }
                                                >
                                                    Cancel
                                                </Button>
                                            </div>
                                        </div>

                                        {/* Product Photo Upload */}
                                        <div className="md:col-span-5">
                                            <Label className="block mb-1.5">
                                                Product Photo (optional)
                                            </Label>
                                            <input
                                                ref={fileInputRef}
                                                type="file"
                                                accept="image/*"
                                                className="hidden"
                                                aria-label="Upload product photo"
                                                onChange={(e) => {
                                                    const file =
                                                        e.target.files?.[0];
                                                    handleFileSelected(file);
                                                    e.target.value = "";
                                                }}
                                            />

                                            {uploadedImage ? (
                                                <div className="relative rounded-xl border border-emerald-200 bg-emerald-50/30 p-3 flex items-center gap-3">
                                                    <img
                                                        src={
                                                            uploadedImage.previewUrl
                                                        }
                                                        alt={uploadedImage.name}
                                                        className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-sm font-medium text-slate-800 truncate">
                                                            {uploadedImage.name}
                                                        </p>
                                                        <p className="text-xs text-emerald-700">
                                                            Photo ready for
                                                            poster composition
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setUploadedImage(
                                                                null
                                                            )
                                                        }
                                                        aria-label="Remove product photo"
                                                        className="h-8 w-8 rounded-lg hover:bg-white flex items-center justify-center text-slate-500 hover:text-slate-800"
                                                    >
                                                        <X className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        fileInputRef.current?.click()
                                                    }
                                                    onDragOver={(e) => {
                                                        e.preventDefault();
                                                        setDragOver(true);
                                                    }}
                                                    onDragLeave={() =>
                                                        setDragOver(false)
                                                    }
                                                    onDrop={(e) => {
                                                        e.preventDefault();
                                                        setDragOver(false);
                                                        const file =
                                                            e.dataTransfer
                                                                .files?.[0];
                                                        handleFileSelected(
                                                            file
                                                        );
                                                    }}
                                                    className={cn(
                                                        "w-full rounded-xl border border-dashed px-4 py-6 text-center transition-colors",
                                                        dragOver
                                                            ? "border-primary bg-emerald-50/70"
                                                            : "border-slate-300 bg-slate-50/60 hover:border-primary/60 hover:bg-emerald-50/30"
                                                    )}
                                                >
                                                    <Upload className="w-6 h-6 mx-auto text-emerald-600 mb-2" />
                                                    <p className="text-sm font-medium text-slate-700">
                                                        Drop product photo or
                                                        browse
                                                    </p>
                                                    <p className="text-xs text-slate-500 mt-0.5">
                                                        PNG, JPG, or WebP up to
                                                        10 MB
                                                    </p>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </form>
                            </CardContent>
                        </Card>
                    )}

                    {/* Error State */}
                    {error && (
                        <Card className="border-red-200 bg-red-50">
                            <CardContent className="pt-6">
                                <p className="text-red-600 text-center text-sm">
                                    {error}
                                </p>
                            </CardContent>
                        </Card>
                    )}

                    {/* Loading State */}
                    {loading && (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                            {[...Array(6)].map((_, i) => (
                                <Card key={i} className="overflow-hidden">
                                    <Skeleton className="aspect-[3/4] w-full" />
                                    <CardContent className="p-4">
                                        <Skeleton className="h-4 w-3/4 mb-2" />
                                        <Skeleton className="h-4 w-1/2" />
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    )}

                    {/* Empty State */}
                    {!loading && !error && posters.length === 0 && (
                        <Card className="border-dashed bg-white">
                            <CardContent className="pt-12 pb-12 text-center">
                                <div className="flex flex-col items-center gap-4">
                                    <div className="w-12 h-12 rounded-xl border border-emerald-200/80 bg-emerald-50/70 flex items-center justify-center">
                                        <Sparkles className="w-7 h-7 text-emerald-600" />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-semibold text-slate-900 mb-1">
                                            No campaigns yet
                                        </h3>
                                        <p className="text-sm text-slate-500 max-w-md">
                                            Create your first product ad poster
                                            with or without a product photo.
                                        </p>
                                    </div>
                                    <Button
                                        onClick={() => setStudioOpen(true)}
                                        className="gap-2"
                                    >
                                        <Plus className="w-4 h-4" />
                                        Create Campaign
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {/* 3-Column Poster Wall */}
                    {!loading && !error && posters.length > 0 && visiblePosters.length === 0 && (
                        <Card className="bg-white border-slate-200/80">
                            <CardContent className="py-10 text-center space-y-2">
                                <p className="text-sm font-medium text-slate-700">
                                    No campaign posters match &ldquo;{searchQuery}&rdquo;
                                </p>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setSearchQuery("")}
                                >
                                    Clear search
                                </Button>
                            </CardContent>
                        </Card>
                    )}
                    {!loading && !error && visiblePosters.length > 0 && (
                        <>
                            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                                {visiblePosters.map((poster, index) => {
                                    const imageFailed =
                                        failedImages[poster.id] === true;
                                    const labelHint =
                                        poster.image_caption?.slice(0, 32) ||
                                        `Campaign ${index + 1}`;
                                    return (
                                        <article
                                            key={poster.id}
                                            className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition-colors hover:border-emerald-300/80"
                                        >
                                            <div className="relative aspect-[3/4] overflow-hidden bg-slate-100">
                                                {imageFailed ? (
                                                    <div className="h-full w-full flex flex-col items-center justify-center text-slate-400 gap-2 p-4 text-center">
                                                        <ImageOff className="w-8 h-8" />
                                                        <span className="text-xs">
                                                            Poster preview
                                                            unavailable
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setPreviewPoster(poster)}
                                                        className="block h-full w-full text-left cursor-zoom-in"
                                                        aria-label={`Preview poster ${labelHint}`}
                                                    >
                                                        <img
                                                            src={poster.image_url}
                                                            alt={
                                                                poster.image_caption ||
                                                                "Campaign poster"
                                                            }
                                                            referrerPolicy="no-referrer"
                                                            onError={() =>
                                                                setFailedImages(
                                                                    (prev) => ({
                                                                        ...prev,
                                                                        [poster.id]:
                                                                            true,
                                                                    })
                                                                )
                                                            }
                                                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                                                            loading="lazy"
                                                        />
                                                    </button>
                                                )}

                                                {/* Top-right Download & Delete */}
                                                <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleDownloadPoster(
                                                                poster,
                                                                index
                                                            )
                                                        }
                                                        aria-label={`Download poster ${labelHint}`}
                                                        className="h-8 w-8 rounded-lg bg-white/95 text-slate-700 hover:bg-white shadow-sm flex items-center justify-center transition-colors"
                                                    >
                                                        <Download className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setPosterToDelete(
                                                                poster
                                                            )
                                                        }
                                                        aria-label={`Delete poster ${labelHint}`}
                                                        className="h-8 w-8 rounded-lg bg-white/95 text-red-600 hover:bg-white shadow-sm flex items-center justify-center transition-colors"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="flex flex-1 flex-col gap-3 p-5">
                                                <p className="text-[11px] font-medium text-slate-400">
                                                    Created{" "}
                                                    {formatDate(
                                                        poster.created_at
                                                    )}
                                                </p>

                                                {poster.image_caption ? (
                                                    <p className="text-sm leading-relaxed font-medium text-slate-800 line-clamp-3">
                                                        {poster.image_caption}
                                                    </p>
                                                ) : (
                                                    <p className="text-sm italic text-slate-400">
                                                        No caption yet.
                                                    </p>
                                                )}

                                                <div className="mt-auto space-y-2.5 border-t border-slate-100 pt-3.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1">
                                                            {sharePlatforms.map(
                                                                ({
                                                                    key,
                                                                    label,
                                                                    icon: Icon,
                                                                    className,
                                                                }) => (
                                                                    <button
                                                                        key={key}
                                                                        type="button"
                                                                        onClick={() =>
                                                                            shareToSocialMedia(
                                                                                poster,
                                                                                key
                                                                            )
                                                                        }
                                                                        className={cn(
                                                                            "flex h-7 w-7 items-center justify-center rounded-md border border-slate-200/80 transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400",
                                                                            className
                                                                        )}
                                                                        aria-label={`Free share ${labelHint} on ${label}`}
                                                                    >
                                                                        <Icon className="h-3.5 w-3.5" />
                                                                    </button>
                                                                )
                                                            )}
                                                        </div>

                                                        <div className="flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    void handleNativeShare(
                                                                        poster
                                                                    )
                                                                }
                                                                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200/80 px-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                                                                aria-label={`Native free share ${labelHint}`}
                                                            >
                                                                <Share2 className="h-3.5 w-3.5" />
                                                                Share
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    handleCopyCaption(
                                                                        poster.image_caption
                                                                    )
                                                                }
                                                                className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200/80 text-slate-600 transition-colors hover:bg-slate-50"
                                                                aria-label={`Copy caption for ${labelHint}`}
                                                            >
                                                                <Copy className="h-3.5 w-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        onClick={() =>
                                                            openPublishDialog(
                                                                poster
                                                            )
                                                        }
                                                        className="w-full h-8 text-xs gap-1.5 whitespace-nowrap"
                                                    >
                                                        <Send className="h-3.5 w-3.5" />
                                                        Publish / Schedule Campaign
                                                    </Button>
                                                </div>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>

                            {totalPages > 1 && (
                                <div className="flex items-center justify-center gap-4 pt-4">
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="rounded-lg border-slate-200 text-slate-700 hover:bg-slate-50"
                                        aria-label="Previous page"
                                        onClick={() =>
                                            setPage((p) => Math.max(1, p - 1))
                                        }
                                        disabled={page === 1}
                                    >
                                        <ChevronLeft className="w-4 h-4" />
                                    </Button>

                                    <span className="text-sm text-slate-500 tabular-nums">
                                        Page {page} of {totalPages}
                                    </span>

                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="rounded-lg border-slate-200 text-slate-700 hover:bg-slate-50"
                                        aria-label="Next page"
                                        onClick={() =>
                                            setPage((p) =>
                                                Math.min(totalPages, p + 1)
                                            )
                                        }
                                        disabled={page === totalPages}
                                    >
                                        <ChevronRight className="w-4 h-4" />
                                    </Button>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </main>

            <Dialog
                open={Boolean(posterToDelete)}
                onOpenChange={(open) => {
                    if (!open && !deleting) setPosterToDelete(null);
                }}
            >
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>Delete campaign poster?</DialogTitle>
                        <DialogDescription>
                            This removes the poster and its caption from your
                            Marketing Hub.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            variant="outline"
                            onClick={() => setPosterToDelete(null)}
                            disabled={deleting}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={confirmDeletePoster}
                            disabled={deleting}
                        >
                            {deleting ? "Deleting..." : "Delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <Dialog
                open={Boolean(previewPoster)}
                onOpenChange={(open) => {
                    if (!open) setPreviewPoster(null);
                }}
            >
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Campaign Preview</DialogTitle>
                    </DialogHeader>
                    {previewPoster && (
                        <div className="space-y-4">
                            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 max-h-[60vh] flex items-center justify-center">
                                <img
                                    src={previewPoster.image_url}
                                    alt={previewPoster.image_caption || "Campaign poster"}
                                    className="max-h-[60vh] w-auto object-contain"
                                />
                            </div>
                            {previewPoster.image_caption && (
                                <p className="text-sm text-slate-700 leading-relaxed">
                                    {previewPoster.image_caption}
                                </p>
                            )}
                            <DialogFooter className="gap-2">
                                <Button
                                    variant="outline"
                                    onClick={() => handleCopyCaption(previewPoster.image_caption)}
                                >
                                    <Copy className="w-4 h-4 mr-1.5" />
                                    Copy Caption
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={() => handleDownloadPoster(previewPoster, 0)}
                                >
                                    <Download className="w-4 h-4 mr-1.5" />
                                    Download
                                </Button>
                                <Button
                                    onClick={() => {
                                        const target = previewPoster;
                                        setPreviewPoster(null);
                                        openPublishDialog(target);
                                    }}
                                >
                                    <Send className="w-4 h-4 mr-1.5" />
                                    Publish
                                </Button>
                            </DialogFooter>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {/* Real Official Publish & Schedule Campaign Modal */}
            <Dialog
                open={Boolean(publishPoster)}
                onOpenChange={(open) => {
                    if (!open && !publishingCampaign) setPublishPoster(null);
                }}
            >
                <DialogContent className="sm:max-w-xl w-[calc(100vw-2rem)] max-h-[88vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Publish or Schedule Ad Campaign</DialogTitle>
                        <DialogDescription>
                            Post your campaign PNG and caption directly via official free channel APIs with optional WhatsApp checkout link.
                        </DialogDescription>
                    </DialogHeader>

                    {publishPoster && (
                        <form onSubmit={handleLaunchCampaign} className="space-y-4">
                            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                                <img
                                    src={publishPoster.image_url}
                                    alt={publishPoster.image_caption || "Campaign poster"}
                                    className="w-16 h-20 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                                />
                                <div className="flex-1 min-w-0 space-y-2">
                                    <div>
                                        <Label htmlFor="pub-title" className="text-xs">
                                            Campaign Name (for history)
                                        </Label>
                                        <Input
                                            id="pub-title"
                                            value={publishTitle}
                                            onChange={(e) => setPublishTitle(e.target.value)}
                                            className="bg-white h-8 text-xs mt-1"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="pub-caption">Post Caption</Label>
                                <textarea
                                    id="pub-caption"
                                    rows={4}
                                    value={publishCaption}
                                    onChange={(e) => setPublishCaption(e.target.value)}
                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    placeholder="Write or refine your ad copy..."
                                />
                            </div>

                            {/* Free WhatsApp Order CTA */}
                            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-white">
                                <div className="flex items-center justify-between gap-3">
                                    <div>
                                        <p className="text-sm font-medium text-slate-900">
                                            Include free WhatsApp &ldquo;Order Now&rdquo; link
                                        </p>
                                        <p className="text-xs text-slate-500">
                                            Appends a clickable <code className="font-mono">wa.me</code> checkout link at $0 cost.
                                        </p>
                                    </div>
                                    <Switch
                                        aria-label="Include free WhatsApp order link"
                                        checked={includeWhatsAppCta}
                                        onCheckedChange={setIncludeWhatsAppCta}
                                    />
                                </div>

                                {includeWhatsAppCta && (
                                    <div className="flex items-center gap-2 pt-1">
                                        <Input
                                            value={campaignWaPhone}
                                            onChange={(e) => setCampaignWaPhone(e.target.value)}
                                            placeholder="+9779841000000"
                                            aria-label="WhatsApp business phone number"
                                            className="h-8 text-xs"
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setWhatsappDialogOpen(true)}
                                            className="h-8 text-xs shrink-0 whitespace-nowrap"
                                        >
                                            WhatsApp Setup
                                        </Button>
                                    </div>
                                )}
                            </div>

                            {/* Target Channels */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label>Target Channels ({selectedAccountIds.length} selected)</Label>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setChannelsDialogOpen(true)}
                                        className="h-7 text-xs text-emerald-700"
                                    >
                                        + Connect Channel
                                    </Button>
                                </div>

                                {socialAccounts.length === 0 ? (
                                    <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center space-y-2.5">
                                        <p className="text-xs text-slate-600">
                                            No official channels connected yet. Connect a free Telegram Channel (instant), Facebook Page, Instagram Business, or LinkedIn account.
                                        </p>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setChannelsDialogOpen(true)}
                                        >
                                            Connect Official Channels ($0/mo)
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="grid sm:grid-cols-2 gap-2">
                                        {socialAccounts.map((acc) => {
                                            const checked = selectedAccountIds.includes(acc.id);
                                            return (
                                                <label
                                                    key={acc.id}
                                                    className={cn(
                                                        "flex items-center gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-colors",
                                                        checked
                                                            ? "border-emerald-500 bg-emerald-50/50"
                                                            : "border-slate-200 bg-white hover:bg-slate-50"
                                                    )}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() =>
                                                            toggleAccountSelection(acc.id)
                                                        }
                                                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                                    />
                                                    <div className="shrink-0">
                                                        {renderPlatformIcon(acc.platform)}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-medium text-slate-900 truncate">
                                                            {acc.account_name}
                                                        </p>
                                                        <p className="text-[11px] text-slate-500 truncate">
                                                            {PLATFORM_LABELS[acc.platform]}
                                                        </p>
                                                    </div>
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Timing Selector */}
                            <div className="space-y-2">
                                <Label>Schedule</Label>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setScheduleMode("now")}
                                        className={cn(
                                            "flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                                            scheduleMode === "now"
                                                ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                                                : "border-slate-200 bg-white text-slate-600"
                                        )}
                                    >
                                        <Send className="w-3.5 h-3.5" />
                                        Publish Now
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setScheduleMode("later")}
                                        className={cn(
                                            "flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                                            scheduleMode === "later"
                                                ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                                                : "border-slate-200 bg-white text-slate-600"
                                        )}
                                    >
                                        <Calendar className="w-3.5 h-3.5" />
                                        Schedule Date &amp; Time
                                    </button>
                                </div>
                                {scheduleMode === "later" && (
                                    <Input
                                        type="datetime-local"
                                        value={scheduledAtLocal}
                                        onChange={(e) => setScheduledAtLocal(e.target.value)}
                                        className="text-xs h-9"
                                    />
                                )}
                            </div>

                            <DialogFooter className="gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setPublishPoster(null)}
                                    disabled={publishingCampaign}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={
                                        publishingCampaign ||
                                        selectedAccountIds.length === 0
                                    }
                                    className="gap-1.5 whitespace-nowrap"
                                >
                                    {publishingCampaign ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : scheduleMode === "later" ? (
                                        <Calendar className="w-4 h-4" />
                                    ) : (
                                        <Send className="w-4 h-4" />
                                    )}
                                    {publishingCampaign
                                        ? "Launching..."
                                        : scheduleMode === "later"
                                          ? "Schedule Campaign"
                                          : `Publish to ${selectedAccountIds.length} Channel${selectedAccountIds.length === 1 ? "" : "s"}`}
                                </Button>
                            </DialogFooter>
                        </form>
                    )}
                </DialogContent>
            </Dialog>

            <SocialChannelsDialog
                open={channelsDialogOpen}
                onOpenChange={setChannelsDialogOpen}
                onAccountsUpdated={(accounts) => {
                    setSocialAccounts(accounts);
                    if (publishPoster && selectedAccountIds.length === 0) {
                        setSelectedAccountIds(accounts.map((a) => a.id));
                    }
                }}
            />

            <WhatsAppConnectDialog
                open={whatsappDialogOpen}
                onOpenChange={setWhatsappDialogOpen}
                onStatusChange={() => {
                    void loadSocialAndJobs();
                }}
            />
        </div>
    );
}

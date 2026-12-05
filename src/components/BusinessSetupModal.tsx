import { useEffect, useMemo, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import WhatsAppConnectDialog from "@/components/WhatsAppConnectDialog";
import SocialChannelsDialog from "@/components/SocialChannelsDialog";
import {
    api,
    businessProfileApi,
    socialApi,
    type AiReplyTone,
    type BusinessCategory,
    type BusinessCategoryMeta,
    type BusinessProfile,
    type CurrencyOption,
    type SocialAccount,
    type WorkspaceInitMode,
} from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
    ArrowLeft,
    ArrowRight,
    Building2,
    Check,
    CheckCircle2,
    Clock,
    Globe,
    Loader2,
    MessageCircle,
    Share2,
    Sparkles,
} from "lucide-react";

interface BusinessSetupModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialProfile: BusinessProfile;
    categories: BusinessCategoryMeta[];
    currencies: CurrencyOption[];
    onProfileUpdated: (profile: BusinessProfile) => void;
}

const AI_TONES: Array<{
    id: AiReplyTone;
    label: string;
    description: string;
}> = [
    {
        id: "warm_friendly",
        label: "Warm & Friendly",
        description: "Conversational, welcoming replies ideal for neighborhood & lifestyle brands.",
    },
    {
        id: "professional_concise",
        label: "Professional & Concise",
        description: "Direct, structured answers focused on specs, clarity, and fast turnaround.",
    },
    {
        id: "energetic_sales",
        label: "Energetic & Sales-Focused",
        description: "Upbeat product highlights with clear calls-to-action and bundle suggestions.",
    },
    {
        id: "editorial_boutique",
        label: "Editorial & Boutique",
        description: "Refined, thoughtful brand voice suited for fashion, skincare, and studios.",
    },
];

export default function BusinessSetupModal({
    open,
    onOpenChange,
    initialProfile,
    categories,
    currencies,
    onProfileUpdated,
}: BusinessSetupModalProps) {
    const { toast } = useToast();

    const [step, setStep] = useState<number>(initialProfile.onboarding_step || 1);
    const [saving, setSaving] = useState(false);
    const [skipping, setSkipping] = useState(false);

    // Step 1 state
    const [businessName, setBusinessName] = useState(initialProfile.business_name || "");
    const [businessCategory, setBusinessCategory] = useState<BusinessCategory>(
        initialProfile.business_category || "general_retail"
    );
    const [customCategoryLabel, setCustomCategoryLabel] = useState(
        initialProfile.custom_category_label || ""
    );
    const [location, setLocation] = useState(initialProfile.location || "");
    const [currency, setCurrency] = useState(initialProfile.currency || "NPR");

    // Step 2 state (Website AI learning)
    const [websiteUrl, setWebsiteUrl] = useState(initialProfile.website_url || "");
    const [websiteNotes, setWebsiteNotes] = useState("");
    const [analyzingWebsite, setAnalyzingWebsite] = useState(false);
    const [websiteSummary, setWebsiteSummary] = useState(
        initialProfile.website_summary || ""
    );
    const [brandTone, setBrandTone] = useState(initialProfile.brand_tone || "");
    const [extractedOfferings, setExtractedOfferings] = useState(
        initialProfile.extracted_offerings || []
    );
    const [workspaceMode, setWorkspaceMode] = useState<WorkspaceInitMode>(
        initialProfile.workspace_init_mode ||
            (initialProfile.extracted_offerings?.length > 0
                ? "website_import"
                : "category_template")
    );
    const [importOfferingsChecked, setImportOfferingsChecked] = useState(true);

    // Step 3 state (Channels)
    const [whatsappConnected, setWhatsappConnected] = useState(false);
    const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
    const [waDialogOpen, setWaDialogOpen] = useState(false);
    const [socialDialogOpen, setSocialDialogOpen] = useState(false);

    // Step 4 state (Delivery, hours & AI tone)
    const selectedCategoryMeta = useMemo(
        () =>
            categories.find((c) => c.id === businessCategory) || categories[0],
        [categories, businessCategory]
    );
    const [workingHours, setWorkingHours] = useState(
        initialProfile.working_hours || selectedCategoryMeta?.defaultHours || ""
    );
    const [deliveryPolicy, setDeliveryPolicy] = useState(
        initialProfile.delivery_policy ||
            selectedCategoryMeta?.sampleDeliveryRule ||
            ""
    );
    const [returnRefundPolicy, setReturnRefundPolicy] = useState(
        initialProfile.return_refund_policy || ""
    );
    const [aiReplyTone, setAiReplyTone] = useState<AiReplyTone>(
        initialProfile.ai_reply_tone || "warm_friendly"
    );

    useEffect(() => {
        if (!open) return;
        setStep(Math.min(4, Math.max(1, initialProfile.onboarding_step || 1)));
        setBusinessName(initialProfile.business_name || "");
        setBusinessCategory(initialProfile.business_category || "general_retail");
        setCustomCategoryLabel(initialProfile.custom_category_label || "");
        setLocation(initialProfile.location || "");
        setCurrency(initialProfile.currency || "NPR");
        setWebsiteUrl(initialProfile.website_url || "");
        setWebsiteSummary(initialProfile.website_summary || "");
        setBrandTone(initialProfile.brand_tone || "");
        setExtractedOfferings(initialProfile.extracted_offerings || []);
        setWorkingHours(initialProfile.working_hours || "");
        setDeliveryPolicy(initialProfile.delivery_policy || "");
        setReturnRefundPolicy(initialProfile.return_refund_policy || "");
        setAiReplyTone(initialProfile.ai_reply_tone || "warm_friendly");

        // Fetch channel connection status silently
        Promise.allSettled([
            api.get("/api/v1/instance_connect"),
            socialApi.listAccounts(),
        ]).then(([waRes, socRes]) => {
            if (waRes.status === "fulfilled") {
                setWhatsappConnected(Boolean(waRes.value.data?.is_connected));
            }
            if (socRes.status === "fulfilled") {
                setSocialAccounts(socRes.value.accounts || []);
            }
        });
    }, [open, initialProfile]);

    const handleCategorySelect = (nextCat: BusinessCategory) => {
        const prevMeta = categories.find((c) => c.id === businessCategory);
        const nextMeta = categories.find((c) => c.id === nextCat);
        setBusinessCategory(nextCat);
        if (nextMeta) {
            if (!workingHours || workingHours === prevMeta?.defaultHours) {
                setWorkingHours(nextMeta.defaultHours);
            }
            if (!deliveryPolicy || deliveryPolicy === prevMeta?.sampleDeliveryRule) {
                setDeliveryPolicy(nextMeta.sampleDeliveryRule);
            }
        }
    };

    const handleAnalyzeWebsite = async () => {
        if (!websiteUrl.trim()) {
            toast({
                title: "Enter a website URL",
                description: "Paste your store or business website URL first.",
                variant: "destructive",
            });
            return;
        }

        setAnalyzingWebsite(true);
        try {
            const { analysis, profile } = await businessProfileApi.analyzeWebsite(
                websiteUrl.trim(),
                websiteNotes.trim() || undefined
            );
            setWebsiteUrl(analysis.website_url);
            setWebsiteSummary(analysis.summary || "");
            setBrandTone(analysis.brand_tone || "");
            setExtractedOfferings(analysis.offerings || []);
            if (analysis.suggested_business_name && (!businessName || businessName === "My Business")) {
                setBusinessName(analysis.suggested_business_name);
            }
            if (analysis.suggested_category) {
                setBusinessCategory(analysis.suggested_category);
            }
            if (analysis.working_hours) setWorkingHours(analysis.working_hours);
            if (analysis.delivery_policy) setDeliveryPolicy(analysis.delivery_policy);
            if (analysis.return_refund_policy) setReturnRefundPolicy(analysis.return_refund_policy);
            if (analysis.offerings.length > 0) {
                setWorkspaceMode("website_import");
                setImportOfferingsChecked(true);
            }
            onProfileUpdated(profile);
            toast({
                title: "Website analyzed",
                description: `Learned brand tone, summary, and ${analysis.offerings.length} offerings.`,
            });
        } catch (err: unknown) {
            const detail =
                (err as { response?: { data?: { detail?: string } } })?.response?.data
                    ?.detail || "Could not scan that website URL.";
            toast({
                title: "Website scan failed",
                description: detail,
                variant: "destructive",
            });
        } finally {
            setAnalyzingWebsite(false);
        }
    };

    const buildProfilePatch = (
        status: BusinessProfile["onboarding_status"],
        nextStep: number
    ): Partial<BusinessProfile> => ({
        business_name: businessName.trim() || "My Business",
        business_category: businessCategory,
        custom_category_label:
            businessCategory === "other" ? customCategoryLabel.trim() || null : null,
        location: location.trim(),
        currency,
        website_url: websiteUrl.trim() || null,
        website_summary: websiteSummary.trim() || null,
        brand_tone: brandTone.trim() || null,
        ai_reply_tone: aiReplyTone,
        working_hours: workingHours.trim() || null,
        delivery_policy: deliveryPolicy.trim() || null,
        return_refund_policy: returnRefundPolicy.trim() || null,
        extracted_offerings: extractedOfferings,
        onboarding_status: status,
        onboarding_step: nextStep,
    });

    const handleSetupLater = async () => {
        if (skipping || saving) return;
        setSkipping(true);
        try {
            const updated = await businessProfileApi.update(
                buildProfilePatch("skipped", step)
            );
            onProfileUpdated(updated);
            window.dispatchEvent(new CustomEvent("merchanthq:workspace-updated"));
            onOpenChange(false);
            toast({
                title: "Setup saved for later",
                description: "You can finish configuring your business anytime in Store Settings.",
            });
        } catch {
            onOpenChange(false);
        } finally {
            setSkipping(false);
        }
    };

    const handleNextStep = async () => {
        if (step < 4) {
            const nextStep = step + 1;
            setSaving(true);
            try {
                const updated = await businessProfileApi.update(
                    buildProfilePatch(
                        initialProfile.onboarding_status === "completed"
                            ? "completed"
                            : "pending",
                        nextStep
                    )
                );
                onProfileUpdated(updated);
            } catch {
                // Allow stepping locally even if background save hiccups
            } finally {
                setSaving(false);
            }
            setStep(nextStep);
            return;
        }

        // Final step: save full profile & apply chosen workspace catalog mode
        setSaving(true);
        try {
            await businessProfileApi.update(buildProfilePatch("completed", 4));

            const effectiveMode: WorkspaceInitMode =
                extractedOfferings.length > 0 && importOfferingsChecked
                    ? "website_import"
                    : workspaceMode === "website_import"
                      ? "category_template"
                      : workspaceMode;

            const applied = await businessProfileApi.applyWorkspaceMode({
                mode: effectiveMode,
                category: businessCategory,
                offerings:
                    effectiveMode === "website_import" ? extractedOfferings : undefined,
                complete_onboarding: true,
            });

            onProfileUpdated(applied.profile);
            window.dispatchEvent(new CustomEvent("merchanthq:workspace-updated"));
            onOpenChange(false);
            toast({
                title: "Business setup complete",
                description:
                    applied.inventory.length > 0
                        ? `${applied.profile.business_name} is ready with ${applied.inventory.length} catalog items.`
                        : `${applied.profile.business_name} is ready—add your first product or connect WhatsApp anytime.`,
            });
        } catch (err: unknown) {
            const detail =
                (err as { response?: { data?: { detail?: string } } })?.response?.data
                    ?.detail || "Could not finish business setup.";
            toast({
                title: "Save failed",
                description: detail,
                variant: "destructive",
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            <Dialog
                open={open}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        handleSetupLater();
                    }
                }}
            >
                <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto bg-white border-slate-200 p-0">
                    {/* Crisp Progress Header */}
                    <div className="px-6 pt-6 pb-4 border-b border-slate-100">
                        <div className="flex items-start justify-between gap-4 pr-6">
                            <DialogHeader className="space-y-1 text-left">
                                <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
                                    <span>Step {step} of 4</span>
                                    <span className="text-slate-300">·</span>
                                    <span>Business Setup</span>
                                </div>
                                <DialogTitle className="text-xl font-bold tracking-tight text-slate-900">
                                    {step === 1 && "Tell us about your business"}
                                    {step === 2 && "Connect your website for AI learning"}
                                    {step === 3 && "Connect WhatsApp & social channels"}
                                    {step === 4 && "Hours, delivery rules & AI tone"}
                                </DialogTitle>
                                <DialogDescription className="text-sm text-slate-500">
                                    {step === 1 &&
                                        "Tailors your AI assistant, currency, and workspace catalog to any industry."}
                                    {step === 2 &&
                                        "Optional: Paste your website URL so MerchantHQ learns your offerings, brand tone, and store policies."}
                                    {step === 3 &&
                                        "Connect free customer messaging and social channels—or skip and link them later."}
                                    {step === 4 &&
                                        "Set operating rules and choose how your AI communicates with customers."}
                                </DialogDescription>
                            </DialogHeader>

                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={skipping || saving}
                                onClick={handleSetupLater}
                                className="text-slate-500 hover:text-slate-900 shrink-0"
                            >
                                {skipping ? "Saving..." : "Setup Later"}
                            </Button>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5 mt-4">
                            {[1, 2, 3, 4].map((idx) => (
                                <div
                                    key={idx}
                                    className={cn(
                                        "h-1.5 rounded-full transition-colors",
                                        idx <= step ? "bg-emerald-600" : "bg-slate-200"
                                    )}
                                />
                            ))}
                        </div>
                    </div>

                    {/* Step Body */}
                    <div className="px-6 py-5 space-y-5">
                        {step === 1 && (
                            <>
                                <div className="grid sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="setup-biz-name">
                                            Business / Brand Name
                                        </Label>
                                        <Input
                                            id="setup-biz-name"
                                            value={businessName}
                                            onChange={(e) => setBusinessName(e.target.value)}
                                            placeholder="e.g., Peak Roast Coffee or Himalayan Threads"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="setup-currency">Operating Currency</Label>
                                        <Select value={currency} onValueChange={setCurrency}>
                                            <SelectTrigger id="setup-currency">
                                                <SelectValue placeholder="Select currency" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {currencies.map((cur) => (
                                                    <SelectItem key={cur.code} value={cur.code}>
                                                        {cur.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="setup-location">City / Operating Region</Label>
                                    <Input
                                        id="setup-location"
                                        value={location}
                                        onChange={(e) => setLocation(e.target.value)}
                                        placeholder="e.g., Kathmandu, Nepal · Austin, TX · Online Worldwide"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label>Business Category</Label>
                                    <div className="grid sm:grid-cols-2 gap-2.5">
                                        {categories.map((cat) => {
                                            const active = businessCategory === cat.id;
                                            return (
                                                <button
                                                    key={cat.id}
                                                    type="button"
                                                    onClick={() => handleCategorySelect(cat.id)}
                                                    className={cn(
                                                        "rounded-lg border p-3 text-left transition-colors",
                                                        active
                                                            ? "border-emerald-600 bg-emerald-50/50"
                                                            : "border-slate-200 hover:border-slate-300 bg-white"
                                                    )}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-sm font-medium text-slate-900">
                                                            {cat.shortLabel}
                                                        </span>
                                                        {active && (
                                                            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                                                        {cat.description}
                                                    </p>
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {businessCategory === "other" && (
                                        <div className="pt-2">
                                            <Input
                                                value={customCategoryLabel}
                                                onChange={(e) =>
                                                    setCustomCategoryLabel(e.target.value)
                                                }
                                                placeholder="Describe your business type (e.g., Pet Care, Bookstore, Photography Studio)"
                                            />
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-2 pt-1">
                                    <Label>Starting Catalog Preference</Label>
                                    <div className="grid sm:grid-cols-2 gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => setWorkspaceMode("category_template")}
                                            className={cn(
                                                "rounded-lg border p-3 text-left transition-colors",
                                                workspaceMode !== "blank"
                                                    ? "border-emerald-600 bg-emerald-50/50"
                                                    : "border-slate-200 bg-white hover:border-slate-300"
                                            )}
                                        >
                                            <p className="text-sm font-medium text-slate-900">
                                                Tailored Starter Catalog
                                            </p>
                                            <p className="text-xs text-slate-500 mt-0.5">
                                                Pre-load sample items for {selectedCategoryMeta?.shortLabel} (or replace from your website on Step 2).
                                            </p>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setWorkspaceMode("blank")}
                                            className={cn(
                                                "rounded-lg border p-3 text-left transition-colors",
                                                workspaceMode === "blank"
                                                    ? "border-emerald-600 bg-emerald-50/50"
                                                    : "border-slate-200 bg-white hover:border-slate-300"
                                            )}
                                        >
                                            <p className="text-sm font-medium text-slate-900">
                                                Start with Clean Empty Catalog
                                            </p>
                                            <p className="text-xs text-slate-500 mt-0.5">
                                                No demo products—add your exact products or services yourself.
                                            </p>
                                        </button>
                                    </div>
                                </div>
                            </>
                        )}

                        {step === 2 && (
                            <>
                                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="setup-website-url">
                                            Business Website URL
                                        </Label>
                                        <div className="flex gap-2">
                                            <div className="relative flex-1">
                                                <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                                <Input
                                                    id="setup-website-url"
                                                    value={websiteUrl}
                                                    onChange={(e) => setWebsiteUrl(e.target.value)}
                                                    placeholder="https://yourbusiness.com"
                                                    className="pl-9 bg-white"
                                                />
                                            </div>
                                            <Button
                                                type="button"
                                                onClick={handleAnalyzeWebsite}
                                                disabled={analyzingWebsite}
                                                className="shrink-0 gap-1.5"
                                            >
                                                {analyzingWebsite ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                    <Sparkles className="w-4 h-4" />
                                                )}
                                                {analyzingWebsite ? "Scanning..." : "Analyze Website"}
                                            </Button>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="setup-website-notes" className="text-xs text-slate-600">
                                            Optional notes if you don't have a website yet
                                        </Label>
                                        <Input
                                            id="setup-website-notes"
                                            value={websiteNotes}
                                            onChange={(e) => setWebsiteNotes(e.target.value)}
                                            placeholder="e.g., Custom wedding cakes & specialty espresso, same-day city delivery"
                                            className="bg-white"
                                        />
                                    </div>
                                </div>

                                {(websiteSummary || brandTone || extractedOfferings.length > 0) && (
                                    <div className="space-y-4 rounded-xl border border-emerald-200/80 bg-white p-4">
                                        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                            AI Learned Business Knowledge (Editable)
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="setup-summary">Business Summary</Label>
                                            <Textarea
                                                id="setup-summary"
                                                rows={3}
                                                value={websiteSummary}
                                                onChange={(e) => setWebsiteSummary(e.target.value)}
                                                placeholder="What your business offers and who it serves"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="setup-brand-tone">Brand Voice &amp; Tone</Label>
                                            <Input
                                                id="setup-brand-tone"
                                                value={brandTone}
                                                onChange={(e) => setBrandTone(e.target.value)}
                                                placeholder="e.g., Warm, craft-focused, concise"
                                            />
                                        </div>

                                        {extractedOfferings.length > 0 && (
                                            <div className="space-y-2 pt-1">
                                                <div className="flex items-center justify-between">
                                                    <Label>
                                                        Discovered Offerings ({extractedOfferings.length})
                                                    </Label>
                                                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                                        <Checkbox
                                                            checked={importOfferingsChecked}
                                                            onCheckedChange={(checked) =>
                                                                setImportOfferingsChecked(Boolean(checked))
                                                            }
                                                        />
                                                        Import into Catalog on finish
                                                    </label>
                                                </div>
                                                <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 text-sm">
                                                    {extractedOfferings.map((item, idx) => (
                                                        <div
                                                            key={`${item.name}-${idx}`}
                                                            className="px-3 py-2 flex items-center justify-between gap-2"
                                                        >
                                                            <div className="min-w-0">
                                                                <p className="font-medium text-slate-900 truncate">
                                                                    {item.name}
                                                                </p>
                                                                {item.description && (
                                                                    <p className="text-xs text-slate-500 truncate">
                                                                        {item.description}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <span className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                                                                {item.price > 0
                                                                    ? `${currency} ${item.price.toLocaleString()} / ${item.unit}`
                                                                    : item.unit}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </>
                        )}

                        {step === 3 && (
                            <div className="space-y-3">
                                <div className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
                                            <MessageCircle className="w-5 h-5 text-emerald-700" />
                                        </div>
                                        <div>
                                            <p className="font-semibold text-slate-900 text-sm">
                                                WhatsApp Business
                                            </p>
                                            <p className="text-xs text-slate-500 mt-0.5">
                                                {whatsappConnected
                                                    ? "Connected · Ready for AI customer replies & order capture"
                                                    : "Free wa.me store link, Meta Cloud API, or open-source QR sync"}
                                            </p>
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setWaDialogOpen(true)}
                                    >
                                        {whatsappConnected ? "Manage" : "Connect"}
                                    </Button>
                                </div>

                                <div className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
                                            <Share2 className="w-5 h-5 text-emerald-700" />
                                        </div>
                                        <div>
                                            <p className="font-semibold text-slate-900 text-sm">
                                                Social Media Channels (Free Official APIs)
                                            </p>
                                            <p className="text-xs text-slate-500 mt-0.5">
                                                {socialAccounts.length > 0
                                                    ? `Connected · ${socialAccounts.length} official account${socialAccounts.length === 1 ? "" : "s"} linked`
                                                    : "Publish posters directly to Facebook Page, Instagram Business, LinkedIn, or Telegram"}
                                            </p>
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSocialDialogOpen(true)}
                                    >
                                        {socialAccounts.length > 0 ? "Manage" : "Connect"}
                                    </Button>
                                </div>

                                <p className="text-xs text-slate-500 pt-1">
                                    You can skip channel connections right now and link them anytime from{" "}
                                    <span className="font-medium text-slate-700">
                                        Settings → Connections
                                    </span>{" "}
                                    or the Marketing Hub.
                                </p>
                            </div>
                        )}

                        {step === 4 && (
                            <div className="space-y-4">
                                <div className="grid sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="setup-hours" className="flex items-center gap-1.5">
                                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                                            Operating Hours
                                        </Label>
                                        <Input
                                            id="setup-hours"
                                            value={workingHours}
                                            onChange={(e) => setWorkingHours(e.target.value)}
                                            placeholder="e.g., 9:00 AM – 8:00 PM Daily"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="setup-returns" className="flex items-center gap-1.5">
                                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                                            Return / Booking Policy (Optional)
                                        </Label>
                                        <Input
                                            id="setup-returns"
                                            value={returnRefundPolicy}
                                            onChange={(e) => setReturnRefundPolicy(e.target.value)}
                                            placeholder="e.g., 7-day easy exchange with receipt"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="setup-delivery">
                                        Delivery / Fulfillment Rules
                                    </Label>
                                    <Textarea
                                        id="setup-delivery"
                                        rows={2}
                                        value={deliveryPolicy}
                                        onChange={(e) => setDeliveryPolicy(e.target.value)}
                                        placeholder={`e.g., Free local delivery over ${currency || "NPR"} 1,500; in-store pickup always free.`}
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label>AI Reply Tone</Label>
                                    <div className="grid sm:grid-cols-2 gap-2.5">
                                        {AI_TONES.map((t) => {
                                            const active = aiReplyTone === t.id;
                                            return (
                                                <button
                                                    key={t.id}
                                                    type="button"
                                                    onClick={() => setAiReplyTone(t.id)}
                                                    className={cn(
                                                        "rounded-lg border p-3 text-left transition-colors",
                                                        active
                                                            ? "border-emerald-600 bg-emerald-50/50"
                                                            : "border-slate-200 hover:border-slate-300 bg-white"
                                                    )}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-sm font-medium text-slate-900">
                                                            {t.label}
                                                        </span>
                                                        {active && (
                                                            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-slate-500 mt-1">
                                                        {t.description}
                                                    </p>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Footer Controls */}
                    <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            {step > 1 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={saving || skipping}
                                    onClick={() => setStep((s) => Math.max(1, s - 1))}
                                >
                                    <ArrowLeft className="w-4 h-4 mr-1.5" />
                                    Back
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={saving || skipping}
                                onClick={handleSetupLater}
                                className="text-slate-600"
                            >
                                Setup Later
                            </Button>
                        </div>

                        <Button
                            type="button"
                            onClick={handleNextStep}
                            disabled={saving || skipping || analyzingWebsite}
                            className="gap-1.5"
                        >
                            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                            {step < 4 ? (
                                <>
                                    Continue
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            ) : (
                                <>
                                    Finish Setup
                                    <Check className="w-4 h-4" />
                                </>
                            )}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <WhatsAppConnectDialog
                open={waDialogOpen}
                onOpenChange={setWaDialogOpen}
                onStatusChange={setWhatsappConnected}
            />

            <SocialChannelsDialog
                open={socialDialogOpen}
                onOpenChange={setSocialDialogOpen}
                onAccountsUpdated={setSocialAccounts}
            />
        </>
    );
}

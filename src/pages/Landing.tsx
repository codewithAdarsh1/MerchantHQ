import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import AuthModal from "@/components/AuthModal";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { authApi } from "@/lib/api";
import {
    ArrowRight,
    Calculator,
    CheckCircle2,
    Globe,
    Menu,
    MessageSquare,
    Package,
    Share2,
    ShieldCheck,
    X,
} from "lucide-react";

const HERO_IMAGE_PATH =
    "/src/assets/images/hero_commerce_workspace_1796462676513.jpg";

export default function Landing() {
    const [authModal, setAuthModal] = useState<{
        open: boolean;
        mode: "login" | "signup";
    }>({
        open: false,
        mode: "login",
    });
    const [walkthroughOpen, setWalkthroughOpen] = useState(false);
    const [demoLoading, setDemoLoading] = useState(false);
    const [heroImgFailed, setHeroImgFailed] = useState(false);
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();

    useEffect(() => {
        if (searchParams.get("autostart") === "1") {
            const target = searchParams.get("to") || "/dashboard";
            setDemoLoading(true);
            authApi
                .login("demo@merchanthq.app", "MerchantDemo123!")
                .then(() => navigate(target, { replace: true }))
                .catch(() => setDemoLoading(false));
        }
    }, [searchParams, navigate]);

    const handleQuickDemo = async () => {
        setDemoLoading(true);
        try {
            await authApi.login("demo@merchanthq.app", "MerchantDemo123!");
            navigate("/dashboard");
        } catch {
            setAuthModal({ open: true, mode: "login" });
        } finally {
            setDemoLoading(false);
        }
    };

    const capabilities = [
        {
            id: "storefront-website",
            tag: "Instant Setup",
            icon: Globe,
            title: "Instant Storefront & Website AI",
            description:
                "Launch a live customer storefront link immediately, or paste your existing website URL so AI learns your products, brand tone, and store rules automatically.",
            span: "md:col-span-2",
        },
        {
            id: "whatsapp-ai",
            tag: "24/7 Orders",
            icon: MessageSquare,
            title: "WhatsApp & Storefront AI Auto-Reply",
            description:
                "Automatically reply to customers on WhatsApp and your storefront link with live stock, multi-currency pricing, and instant order capture.",
            span: "md:col-span-1",
        },
        {
            id: "inventory-bundles",
            tag: "Catalog",
            icon: Package,
            title: "Universal Inventory & Bundles",
            description:
                "Built for retail shops, cafes, salons, electronics, or groceries—supporting custom units, packs, and multi-item combos.",
            span: "md:col-span-1",
        },
        {
            id: "accounting",
            tag: "Finance",
            icon: Calculator,
            title: "Multi-Currency Bookkeeping",
            description:
                "Track every confirmed order, pending payment, expense, and profit statement in USD, EUR, GBP, INR, NPR, AED, and more.",
            span: "md:col-span-1",
        },
        {
            id: "auto-publish",
            tag: "Marketing",
            icon: Share2,
            title: "Auto-Publish Ads with Hashtags & Links",
            description:
                "Pick an item, attach your photo, and publish posters with auto-linked hashtags, store links, and WhatsApp order buttons to Instagram, Facebook, Telegram, and WhatsApp.",
            span: "md:col-span-1",
        },
    ];

    return (
        <div className="min-h-screen bg-[#FAFAFA] text-slate-900 font-sans selection:bg-emerald-100 selection:text-emerald-950">
            {/* Top Bar Contract: 3 zones (Brand wordmark — concise nav links — 1 primary CTA) */}
            <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-sm border-b border-slate-200/90">
                <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
                    <Link
                        to="/"
                        className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
                    >
                        MerchantHQ
                    </Link>

                    <nav
                        aria-label="Primary navigation"
                        className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
                    >
                        <a
                            href="#capabilities"
                            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                        >
                            Capabilities
                        </a>
                        <a
                            href="#workflow"
                            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                        >
                            Website AI
                        </a>
                        <a
                            href="#setup"
                            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                        >
                            How It Works
                        </a>
                        <button
                            type="button"
                            onClick={() =>
                                setAuthModal({ open: true, mode: "login" })
                            }
                            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                        >
                            Sign In
                        </button>
                    </nav>

                    <div className="hidden md:flex items-center shrink-0">
                        <Button
                            size="sm"
                            onClick={() =>
                                setAuthModal({ open: true, mode: "signup" })
                            }
                            className="h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-medium whitespace-nowrap shrink-0"
                        >
                            Get Started
                        </Button>
                    </div>

                    <div className="md:hidden">
                        <Sheet>
                            <SheetTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Open menu"
                                >
                                    <Menu className="w-5 h-5" />
                                </Button>
                            </SheetTrigger>
                            <SheetContent>
                                <div className="flex flex-col gap-3 mt-8">
                                    <a
                                        href="#capabilities"
                                        className="px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                                    >
                                        Capabilities
                                    </a>
                                    <a
                                        href="#workflow"
                                        className="px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                                    >
                                        Website AI
                                    </a>
                                    <a
                                        href="#setup"
                                        className="px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                                    >
                                        How It Works
                                    </a>
                                    <hr className="border-slate-200 my-2" />
                                    <Button
                                        variant="outline"
                                        onClick={() =>
                                            setAuthModal({
                                                open: true,
                                                mode: "login",
                                            })
                                        }
                                    >
                                        Sign In
                                    </Button>
                                    <Button
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                        onClick={() =>
                                            setAuthModal({
                                                open: true,
                                                mode: "signup",
                                            })
                                        }
                                    >
                                        Get Started
                                    </Button>
                                </div>
                            </SheetContent>
                        </Sheet>
                    </div>
                </div>
            </header>

            <main>
                {/* Hero Split Section */}
                <section className="border-b border-slate-200/80 bg-white">
                    <div className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
                            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
                                <div className="space-y-5">
                                    <p className="text-xs font-medium text-slate-500 tracking-wide">
                                        Retail · Cafes · Salons · Electronics · Services
                                    </p>
                                    <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] font-bold tracking-tight leading-[1.08] text-slate-900">
                                        Run your storefront, WhatsApp sales, and books from one clean workspace.
                                    </h1>
                                    <p className="text-base md:text-lg text-slate-600 leading-relaxed max-w-xl">
                                        Built for real-world businesses in any currency. Scan your website once so AI learns your products, brand voice, and policies—then sell, track inventory, and reconcile accounts in one place.
                                    </p>
                                </div>

                                <div className="space-y-6">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <Button
                                            size="lg"
                                            disabled={demoLoading}
                                            onClick={handleQuickDemo}
                                            className="h-11 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-medium whitespace-nowrap shrink-0"
                                        >
                                            {demoLoading
                                                ? "Opening Workspace..."
                                                : "Try Live Demo"}
                                            <ArrowRight className="w-4 h-4 ml-2" />
                                        </Button>
                                        <Button
                                            size="lg"
                                            variant="outline"
                                            onClick={() =>
                                                setAuthModal({
                                                    open: true,
                                                    mode: "signup",
                                                })
                                            }
                                            className="h-11 px-6 border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium whitespace-nowrap shrink-0"
                                        >
                                            Create Free Account
                                        </Button>
                                    </div>

                                    <div className="pt-4 border-t border-slate-200/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
                                        <span className="inline-flex items-center gap-1.5">
                                            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                                            Multi-currency ledgers &amp; CSV exports
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span>Free WhatsApp &amp; social sharing</span>
                                        <span aria-hidden="true">·</span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setWalkthroughOpen(true)
                                            }
                                            className="text-slate-700 font-medium hover:text-emerald-700 underline underline-offset-4"
                                        >
                                            View agent walkthrough
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="lg:col-span-6">
                                <div className="h-full min-h-[280px] rounded-xl border border-slate-200 bg-slate-100 overflow-hidden flex flex-col">
                                    <div className="relative flex-1 min-h-[260px] bg-gradient-to-br from-slate-100 via-stone-100 to-emerald-50/40">
                                        {!heroImgFailed ? (
                                            <img
                                                src={HERO_IMAGE_PATH}
                                                alt="Merchant studio workspace showing clean analytics tablets, folded apparel samples, and ceramic coffee cup in natural daylight"
                                                referrerPolicy="no-referrer"
                                                onError={() =>
                                                    setHeroImgFailed(true)
                                                }
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                                                <Package className="w-10 h-10 text-emerald-700 mb-3" />
                                                <p className="text-sm font-semibold text-slate-800">
                                                    MerchantHQ Operations Workspace
                                                </p>
                                                <p className="text-xs text-slate-500 mt-1">
                                                    Catalog, WhatsApp Orders, and Multi-Currency Accounting
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                    <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between gap-4 text-xs text-slate-600">
                                        <span className="font-medium text-slate-800 truncate">
                                            Unified catalog, conversational orders &amp; P&amp;L
                                        </span>
                                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                                            USD · EUR · GBP · NPR · INR · AED
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* 4-column metric/capability strip below hero split */}
                        <div className="mt-10 pt-8 border-t border-slate-200/80 grid grid-cols-2 lg:grid-cols-4 gap-6">
                            <div>
                                <p className="text-xs text-slate-500">
                                    Business Categories
                                </p>
                                <p className="text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                                    8 Industry Kits
                                </p>
                            </div>
                            <div>
                                <p className="text-xs text-slate-500">
                                    Website AI Import
                                </p>
                                <p className="text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                                    Tone, Catalog &amp; Rules
                                </p>
                            </div>
                            <div>
                                <p className="text-xs text-slate-500">
                                    Supported Currencies
                                </p>
                                <p className="text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                                    9 Global Codes
                                </p>
                            </div>
                            <div>
                                <p className="text-xs text-slate-500">
                                    Channels Included
                                </p>
                                <p className="text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                                    WhatsApp &amp; Social
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Asymmetric Capabilities Bento Grid */}
                <section id="capabilities" className="py-16 lg:py-24">
                    <div className="max-w-6xl mx-auto px-6 space-y-10">
                        <div className="max-w-2xl space-y-2">
                            <p className="text-xs font-medium text-emerald-700">
                                Core Capabilities
                            </p>
                            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
                                Five coordinated agents on one structured ledger.
                            </h2>
                            <p className="text-base text-slate-600">
                                Replace disconnected spreadsheets, inbox notes, and billing apps with one flat, fast workspace.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {capabilities.map((cap) => {
                                const Icon = cap.icon;
                                return (
                                    <div
                                        key={cap.id}
                                        className={`${cap.span} bg-white border border-slate-200/90 rounded-xl p-6 flex flex-col justify-between gap-6`}
                                    >
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between text-xs text-slate-500">
                                                <span className="font-medium text-emerald-700">
                                                    {cap.tag}
                                                </span>
                                                <Icon className="w-4 h-4 text-emerald-700" />
                                            </div>
                                            <h3 className="text-lg font-semibold text-slate-900">
                                                {cap.title}
                                            </h3>
                                            <p className="text-sm text-slate-600 leading-relaxed">
                                                {cap.description}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setWalkthroughOpen(true)
                                            }
                                            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 self-start"
                                        >
                                            See how it works
                                            <ArrowRight className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* Mechanism-to-Outcome Showcase */}
                <section
                    id="workflow"
                    className="py-16 lg:py-24 bg-white border-y border-slate-200/80"
                >
                    <div className="max-w-6xl mx-auto px-6 space-y-20">
                        {/* Block 1: Website Learning + Sales */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                            <div className="lg:col-span-6 space-y-4">
                                <p className="text-xs font-medium text-emerald-700">
                                    Instant Business Memory
                                </p>
                                <h3 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
                                    Every reply sounds like your brand and respects live stock.
                                </h3>
                                <p className="text-base text-slate-600 leading-relaxed">
                                    Whether you run a linen studio, specialty bakery, repair shop, or skincare clinic, connecting your website teaches the AI your catalog, hours, and delivery rules before a single customer chats.
                                </p>
                                <ul className="space-y-2.5 pt-2 text-sm text-slate-700">
                                    <li className="flex items-center gap-2.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                        Extracts summary, brand tone, products, and policies
                                    </li>
                                    <li className="flex items-center gap-2.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                        One-click catalog import or clean blank workspace start
                                    </li>
                                    <li className="flex items-center gap-2.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                        Automatically rejects out-of-stock requests and offers smart alternatives
                                    </li>
                                </ul>
                            </div>

                            <div className="lg:col-span-6 bg-[#FAFAFA] border border-slate-200 rounded-xl p-6 space-y-4">
                                <div className="flex items-center justify-between pb-3 border-b border-slate-200 text-xs text-slate-500">
                                    <span className="font-medium text-slate-800">
                                        Customer WhatsApp Conversation
                                    </span>
                                    <span className="font-mono">
                                        Brand Tone · Editorial Boutique
                                    </span>
                                </div>
                                <div className="space-y-3 text-sm">
                                    <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 max-w-[85%] text-slate-700">
                                        Hi, do you have the Relaxed Linen Overshirt in stock and how fast do you deliver?
                                    </div>
                                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg px-4 py-3 ml-auto max-w-[88%] text-slate-800">
                                        Yes! We have 14 pcs of Relaxed Linen Overshirt ready at USD 22 each. Standard shipping arrives in 1–3 business days, with 7-day unworn size exchanges. Reply with your quantity and address to reserve yours.
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Block 2: Multi-Currency Bookkeeping */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                            <div className="lg:col-span-6 order-2 lg:order-1 bg-[#FAFAFA] border border-slate-200 rounded-xl p-6 space-y-4">
                                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                                    <span className="text-xs font-medium text-slate-700">
                                        Monthly Profit &amp; Loss Summary
                                    </span>
                                    <span className="text-xs font-mono text-slate-500">
                                        Currency · USD
                                    </span>
                                </div>
                                <div className="divide-y divide-slate-200 text-sm">
                                    <div className="py-2.5 flex items-center justify-between">
                                        <span className="text-slate-600">
                                            Settled Orders
                                        </span>
                                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                            USD 18,450
                                        </span>
                                    </div>
                                    <div className="py-2.5 flex items-center justify-between">
                                        <span className="text-slate-600">
                                            Operating Expenses
                                        </span>
                                        <span className="font-mono font-medium text-slate-700 tabular-nums">
                                            -USD 6,120
                                        </span>
                                    </div>
                                    <div className="py-2.5 flex items-center justify-between">
                                        <span className="font-medium text-slate-900">
                                            Net Margin
                                        </span>
                                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                                            USD 12,330 (66.8%)
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div className="lg:col-span-6 order-1 lg:order-2 space-y-4">
                                <p className="text-xs font-medium text-emerald-700">
                                    Built-In Accounting
                                </p>
                                <h3 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
                                    Real-time invoices, expenses, and tax-ready CSV exports.
                                </h3>
                                <p className="text-base text-slate-600 leading-relaxed">
                                    Every confirmed chat order automatically deducts stock, logs revenue in your chosen currency, tracks fulfillment stages, and exports clean statements for your accountant.
                                </p>
                                <ul className="space-y-2.5 pt-2 text-sm text-slate-700">
                                    <li className="flex items-center gap-2.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                        Works with Cash on Delivery, QR wallets, or card transfers
                                    </li>
                                    <li className="flex items-center gap-2.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                        Optional Google Sheets sync when needed
                                    </li>
                                    <li className="flex items-center gap-2.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                        Instant printable &amp; copyable customer invoices
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>
                </section>

                {/* How It Works */}
                <section id="setup" className="py-16 lg:py-24">
                    <div className="max-w-6xl mx-auto px-6 space-y-10">
                        <div className="max-w-2xl space-y-2">
                            <p className="text-xs font-medium text-emerald-700">
                                Guided Setup
                            </p>
                            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
                                Go live in minutes—or start using your store right away.
                            </h2>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {[
                                {
                                    label: "Connect Store",
                                    title: "Set Category & Currency",
                                    description:
                                        "Pick your industry, city, and primary currency—or start completely blank and customize as you go.",
                                },
                                {
                                    label: "Auto-Reply Setup",
                                    title: "Link WhatsApp & Storefront",
                                    description:
                                        "Connect WhatsApp and share your live storefront link so AI answers customers and takes orders around the clock.",
                                },
                                {
                                    label: "Auto-Publish",
                                    title: "Post Ads & Track Profit",
                                    description:
                                        "Publish campaigns with auto-linked hashtags and order links while tracking inventory and net margin in real time.",
                                },
                            ].map((item) => (
                                <div
                                    key={item.title}
                                    className="bg-white border border-slate-200/90 rounded-xl p-6 space-y-3"
                                >
                                    <span className="text-xs font-medium text-emerald-700">
                                        {item.label}
                                    </span>
                                    <h3 className="text-lg font-semibold text-slate-900">
                                        {item.title}
                                    </h3>
                                    <p className="text-sm text-slate-600 leading-relaxed">
                                        {item.description}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* High-contrast Editorial Conversion Band */}
                <section className="pb-16 lg:pb-24 px-6">
                    <div className="max-w-6xl mx-auto bg-slate-900 text-white rounded-xl p-8 md:p-14 flex flex-col md:flex-row md:items-center justify-between gap-8">
                        <div className="space-y-3 max-w-xl">
                            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-white">
                                Ready to organize your business operations?
                            </h2>
                            <p className="text-sm md:text-base text-slate-300 leading-relaxed">
                                Create a clean workspace for your business in under a minute, or explore the interactive demo account right away.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <Button
                                size="lg"
                                onClick={() =>
                                    setAuthModal({ open: true, mode: "signup" })
                                }
                                className="h-11 px-6 bg-emerald-600 hover:bg-emerald-500 text-white font-medium whitespace-nowrap"
                            >
                                Create Free Account
                            </Button>
                            <Button
                                size="lg"
                                variant="outline"
                                onClick={handleQuickDemo}
                                disabled={demoLoading}
                                className="h-11 px-6 border-slate-700 bg-transparent text-white hover:bg-slate-800 hover:text-white whitespace-nowrap"
                            >
                                Try Live Demo
                            </Button>
                        </div>
                    </div>
                </section>
            </main>

            {/* Quiet Editorial Footer */}
            <footer className="border-t border-slate-200 bg-white py-10 px-6">
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div className="space-y-1">
                        <span className="text-sm font-bold text-slate-900">
                            MerchantHQ
                        </span>
                        <p className="text-xs text-slate-500">
                            Universal commerce, WhatsApp sales, and bookkeeping platform.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-6 text-xs text-slate-500">
                        <a
                            href="#capabilities"
                            className="hover:text-slate-900 transition-colors"
                        >
                            Capabilities
                        </a>
                        <Link
                            to="/privacy-policy"
                            className="hover:text-slate-900 transition-colors"
                        >
                            Privacy Policy
                        </Link>
                        <Link
                            to="/terms"
                            className="hover:text-slate-900 transition-colors"
                        >
                            Terms of Service
                        </Link>
                        <span>&copy; 2026 MerchantHQ</span>
                    </div>
                </div>
            </footer>

            {/* Clean Platform Walkthrough Modal */}
            <AnimatePresence>
                {walkthroughOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
                        onClick={() => setWalkthroughOpen(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.96, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.96, opacity: 0 }}
                            transition={{ duration: 0.16 }}
                            className="relative w-full max-w-2xl bg-white rounded-xl border border-slate-200 p-6 md:p-8"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button
                                type="button"
                                onClick={() => setWalkthroughOpen(false)}
                                aria-label="Close walkthrough"
                                className="absolute top-4 right-4 w-8 h-8 rounded-md hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-900 transition-colors"
                            >
                                <X className="w-4 h-4" />
                            </button>
                            <div className="space-y-6">
                                <div>
                                    <h3 className="text-xl font-bold text-slate-900">
                                        How MerchantHQ Works
                                    </h3>
                                    <p className="text-sm text-slate-600 mt-1">
                                        Coordinated workflows built for any product or service business.
                                    </p>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {capabilities.slice(0, 4).map((cap) => {
                                        const Icon = cap.icon;
                                        return (
                                            <div
                                                key={cap.id}
                                                className="p-4 rounded-lg border border-slate-200 bg-[#FAFAFA] space-y-1.5"
                                            >
                                                <div className="flex items-center gap-2">
                                                    <Icon className="w-4 h-4 text-emerald-700" />
                                                    <span className="text-sm font-semibold text-slate-900">
                                                        {cap.title}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-600 leading-relaxed">
                                                    {cap.description}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                                    <Button
                                        variant="outline"
                                        onClick={() =>
                                            setWalkthroughOpen(false)
                                        }
                                    >
                                        Close
                                    </Button>
                                    <Button
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                        onClick={() => {
                                            setWalkthroughOpen(false);
                                            setAuthModal({
                                                open: true,
                                                mode: "signup",
                                            });
                                        }}
                                    >
                                        Create Free Workspace
                                        <ArrowRight className="w-4 h-4 ml-1.5" />
                                    </Button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <AuthModal
                open={authModal.open}
                onClose={() => setAuthModal({ ...authModal, open: false })}
                mode={authModal.mode}
                onSuccess={() => navigate("/dashboard")}
            />
        </div>
    );
}

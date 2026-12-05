# MerchantHQ

MerchantHQ is an AI-powered commerce operations workspace built for retail stores, boutiques, restaurants, salons, electronics shops, pharmacies, and service businesses. It unifies customer sales conversations, inventory and combo bundles, multi-currency bookkeeping, AI campaign poster generation, official social publishing, and business advisory into a single workspace.

---

## Product Walkthrough

<video src="./public/assets/aistudio/merchanthq-launch-reel__6__45b0e5eb.mp4" controls muted playsinline width="360">
  Your browser or Markdown viewer does not support inline video playback.
</video>

> [Watch the MerchantHQ Launch Reel (MP4)](./public/assets/aistudio/merchanthq-launch-reel__6__45b0e5eb.mp4)

---

## Core Capabilities

### 1. Universal Business Onboarding & Website AI Context
- **Multi-Step Guided Setup Modal**: First-time merchants configure business category, location, currency (`USD`, `EUR`, `GBP`, `INR`, `NPR`, `AED`, `AUD`, `CAD`, `SGD`), website URL, social/WhatsApp channels, operating hours, delivery/return rules, and AI reply tone—with a **Setup Later** option that can be resumed anytime.
- **Website AI Brand & Catalog Scanner**: Paste your storefront URL in **Guided Setup**, **Store Settings → Connections**, or **Store Settings → Store & Profile**. MerchantHQ safely fetches public pages (with SSRF protections) and extracts your business summary, brand tone, products/services, operating hours, and policies.
- **Flexible Catalog Initialization**: Start from a blank workspace, import offerings detected from your website, or seed a category-tailored starter kit scaled to your chosen currency.

### 2. WhatsApp Sales Desk & Payment Verification
- **Real-Time Order Conversations**: AI handles customer inquiries, pack-size validation, decimal quantities, stock checks, personalized loyalty or owner-configured discounts, and delivery confirmation before syncing invoices to the ledger.
- **Free WhatsApp Connection Modes**: Connect via free `wa.me` Store Link & Click-to-Chat QR, official Meta WhatsApp Cloud API (free tier service conversations), or self-hosted Evolution API QR sync.
- **QR Payments & Screenshot Verification**: Supports Cash on Delivery (COD) and merchant payment QRs (eSewa / Khalti) with AI screenshot verification inside the chat thread.

### 3. Marketing Studio & Official Social Publishing
- **AI Ad Poster Studio**: Generate product posters with optional product photo uploads and copy tailored to your store, currency, and brand tone.
- **Free Official Social Channels**: Connect and schedule or publish posts directly via official APIs (Facebook Page, Instagram Business, LinkedIn, and Telegram Bot API) or share directly via WhatsApp, without paid third-party schedulers.
- See [`docs/SOCIAL_MEDIA_FREE_CONNECTION_PDR.md`](./docs/SOCIAL_MEDIA_FREE_CONNECTION_PDR.md) for architecture and setup details.

### 4. Multi-Currency Orders, Bookkeeping & P&L
- **Dynamic Currency Everywhere**: Every metric, invoice, ledger row, discount simulator, CSV export, WhatsApp reply, and AI insight adapts live to the merchant's selected `BusinessProfile.currency`.
- **Built-in P&L & Exports**: Track settled revenue, pending collections, categorized operating expenses, estimated VAT, net profit, and downloadable CSV statements (`/api/v1/accounting/export.csv`).

### 5. Inventory, Combos & Growth Intelligence
- **SKU & Stock Management**: Track unit pricing, stock quantities, pack sizes, demand misses, and optional multi-item combo bundles that never block individual SKU sales.
- **Actionable Insights & AI Business Advisor**: Streaming AI advisor chat (`/chat`) with business memory, dashboard charts, and actionable restock, clearance, marketing, and payment follow-up recommendations.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Radix UI, Lucide React, Recharts
- **Backend**: Node.js, Express 4, TypeScript (`tsx`)
- **AI & Rendering**: `@google/genai` (Gemini models), optional Groq streaming, `@resvg/resvg-js` (SVG-to-PNG poster rasterization)
- **Persistence**: Atomic JSON disk storage (`server/store.ts`)
- **Testing**: Node built-in test runner (`node:test`) executed with `tsx`

---

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in the keys you need:
```bash
cp .env.example .env
```

Minimum required for AI features:
- `GEMINI_API_KEY`: Google Gemini API key (or `GROQ_API_KEY` for chat streaming)
- `JWT_SECRET`: Secret used to sign access and refresh tokens (change from default in production)
- `APP_URL`: Public base URL of your deployment (for OAuth callbacks and media links)

Optional integration variables (configured only if you enable those connectors):
- **Google Sheets Sync**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- **Meta (Facebook Page / Instagram / WhatsApp Cloud)**: `META_APP_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`
- **LinkedIn Publishing**: `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`
- **Evolution API (WhatsApp QR sync)**: `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_WEBHOOK_SECRET`
- **Email Alerts**: `RESEND_API_KEY`
- **Token Encryption**: `TOKEN_ENCRYPTION_KEY`

### 3. Run in development
```bash
npm run dev
```
The Express + Vite middleware server runs on port `3000`.

### 4. Build, typecheck, and run tests
```bash
# TypeScript check
npm run lint

# Production frontend bundle
npm run build

# Start production server
npm start

# Run server & shared library test suites
npx tsx --test server/*.test.ts src/lib/*.test.ts
```

---

## Project Structure

```text
├── docs/
│   └── SOCIAL_MEDIA_FREE_CONNECTION_PDR.md   # Architecture & setup for free official social/WhatsApp APIs
├── server/
│   ├── accounting.ts                         # P&L calculation and multi-currency CSV export
│   ├── auth.ts                               # Password hashing & JWT token utilities
│   ├── business-intelligence.ts              # SKU scorecards, growth insights & recommendations
│   ├── business-templates.ts                 # Category starter templates & currency price scaling
│   ├── commerce-engine.ts                    # Universal catalog parsing & order validation
│   ├── evolution.ts                          # Evolution API WhatsApp connector helpers
│   ├── gemini.ts                             # Gemini SDK integration & model routing
│   ├── payment-qr.ts                         # Merchant QR handling
│   ├── poster-builder.ts                     # SVG ad poster generation & PNG conversion
│   ├── social.ts & social-runner.ts          # Official social channel OAuth, publishing & scheduler
│   ├── store.ts                              # Tenant workspace store & atomic disk persistence
│   ├── types.ts                              # Shared backend domain types
│   ├── website-analyzer.ts                   # SSRF-safe website scraper & AI brand extractor
│   └── whatsapp-orders.ts                    # WhatsApp order flow & deterministic fallback replies
├── src/
│   ├── components/                           # Sidebar, setup wizard, settings cards, WhatsApp stream, UI kit
│   ├── hooks/                                # React hooks (posters, toast, mobile)
│   ├── lib/                                  # API client, currency formatters, chart/recommendation helpers
│   └── pages/                                # Landing, Dashboard, Chat, WhatsAppOrders, Payments, Inventory, Campaigns, Automations, Settings
├── server.ts                                 # Express API & Vite dev/static entrypoint
├── .env.example                              # Environment variable template
└── package.json
```

---

## Workspace Routes

| Route | View |
| --- | --- |
| `/` | Public editorial landing page & auth modal |
| `/dashboard` | Business overview, revenue charts & priority actions |
| `/chat` | AI Business Advisor chat with saved store memory |
| `/whatsapp-orders` | Real-time WhatsApp customer order desk |
| `/chat/payments` | Orders ledger, Bookkeeping & P&L, and WhatsApp payment QR settings |
| `/inventory` | Product catalog & combo bundles |
| `/campaigns` | AI Poster Studio & official social publishing |
| `/automations` | Workflow rules & channel connector status |
| `/chat/settings` | Store Profile, Website AI, Discounts & Offers, and Connections |

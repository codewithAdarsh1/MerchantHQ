import {
  type FunctionDeclaration,
  GoogleGenAI,
  ThinkingLevel,
  Type,
} from "@google/genai";
import type { PosterTheme } from "./poster-builder.ts";
import type {
  AiReplyTone,
  BusinessProfile,
  ChatActionResult,
  ComboBundleRecord,
  CustomerPurchaseProfile,
  InventoryItemRecord,
  PaymentVerificationResult,
  PersonalizedOffer,
  RecipeBundleSuggestion,
  SmartProductRecommendation,
  WhatsAppOrderLine,
  WhatsAppRejectedLine,
} from "./types.ts";
import { getCategoryMeta, normalizeCurrencyCode } from "./business-templates.ts";
import {
  formatQtyDisplay,
  normalizePositiveQty,
  parseCustomerIntentRuleBased,
  type ParsedCustomerIntent,
} from "./whatsapp-orders.ts";

const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const FALLBACK_GEMINI_MODEL = "gemini-3.1-flash-lite";
let hydrogenCooldownUntil = 0;

export function isFallbackableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /503|UNAVAILABLE|high demand|overloaded|429|RESOURCE_EXHAUSTED|quota/i.test(
    msg
  );
}

function isTransientDemandError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /503|UNAVAILABLE|high demand|overloaded|ETIMEDOUT|ECONNRESET/i.test(
    msg
  );
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function markHydrogenCooldown(err: unknown, nowMs = Date.now()): number {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const isQuotaError = /429|RESOURCE_EXHAUSTED|quota/i.test(msg);
  let durationMs = isQuotaError ? 60 * 60_000 : 5 * 60_000;
  const retryMatch = msg.match(/retry(?:\s+in|Delay["']?\s*[:=]\s*["']?)\s*(\d+(?:\.\d+)?)\s*s/i);
  if (retryMatch) {
    const parsedMs = Math.ceil(Number(retryMatch[1]) * 1000);
    if (Number.isFinite(parsedMs) && parsedMs > durationMs) {
      durationMs = parsedMs;
    }
  }
  hydrogenCooldownUntil = Math.max(hydrogenCooldownUntil, nowMs + durationMs);
  return hydrogenCooldownUntil;
}

export function resetHydrogenCooldownForTest(): void {
  hydrogenCooldownUntil = 0;
}

export function selectGeminiModelForRequest(
  preferFastModel = false,
  nowMs = Date.now()
): string {
  if (preferFastModel || nowMs < hydrogenCooldownUntil) {
    return FALLBACK_GEMINI_MODEL;
  }
  return DEFAULT_GEMINI_MODEL;
}

export interface ImageAttachmentInput {
  data: string;
  mimeType: string;
}

export interface ChatTurnInput {
  role: string;
  content: string;
  images?: ImageAttachmentInput[];
}

export interface CampaignCreativeResult {
  headline: string;
  subheadline: string;
  badge: string;
  bullets: string[];
  cta: string;
  caption: string;
  theme: PosterTheme;
}

export interface ToolExecutionOutcome {
  response: Record<string, unknown>;
  actionCard?: ChatActionResult;
}

export type ChatToolExecutor = (
  name: string,
  args: Record<string, unknown>
) => Promise<ToolExecutionOutcome>;

function getGroqConfig(): { apiKey: string; model: string } | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GROQ_API_KEY") {
    return null;
  }
  const model = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  return { apiKey, model };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function isAiConfigured(): boolean {
  return getGeminiClient() !== null || getGroqConfig() !== null;
}

export function getActiveModelName(): string {
  if (getGeminiClient() !== null) {
    return selectGeminiModelForRequest(false);
  }
  const groq = getGroqConfig();
  if (groq) return groq.model;
  return DEFAULT_GEMINI_MODEL;
}

export function parseGroqSseLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === "[DONE]") return null;
  try {
    const parsed = JSON.parse(payload) as {
      choices?: Array<{ delta?: { content?: string } }>;
    };
    const content = parsed.choices?.[0]?.delta?.content;
    return typeof content === "string" && content.length > 0 ? content : null;
  } catch {
    return null;
  }
}

async function* streamGroqReply(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  messages: ChatTurnInput[];
}): AsyncGenerator<{ text?: string; actionCard?: ChatActionResult }> {
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        stream: true,
        messages: [
          { role: "system", content: params.systemInstruction },
          ...params.messages.map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: m.content,
          })),
        ],
      }),
    }
  );

  if (!response.ok) {
    let errorDetail = `Groq API request failed (${response.status})`;
    try {
      const errJson = (await response.json()) as {
        error?: { message?: string };
      };
      if (errJson.error?.message) {
        errorDetail = errJson.error.message;
      }
    } catch {
      // Ignore parse failure
    }
    throw new Error(errorDetail);
  }

  if (!response.body) {
    throw new Error("Groq API returned an empty stream");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const text = parseGroqSseLine(line);
      if (text) {
        yield { text };
      }
    }
  }

  if (buffer.trim()) {
    const text = parseGroqSseLine(buffer);
    if (text) {
      yield { text };
    }
  }
}

const CHAT_TOOLS: FunctionDeclaration[] = [
  {
    name: "create_campaign_poster",
    description:
      "Create and save a marketing ad poster + social caption to the Marketing Hub. Use this whenever the user asks to create, design, or generate a campaign, ad, or poster (with or without an uploaded product photo).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        productName: {
          type: Type.STRING,
          description: "Product name for the campaign poster",
        },
        price: {
          type: Type.STRING,
          description: "Product price, e.g. NPR 1,800",
        },
        offer: {
          type: Type.STRING,
          description: "Special discount, key benefit, or short promo angle",
        },
        channel: {
          type: Type.STRING,
          description: "Target channel, e.g. Instagram & WhatsApp",
        },
      },
      required: ["productName"],
    },
  },
  {
    name: "manage_automation",
    description:
      "Create a new workflow automation rule OR enable/pause an existing automation (e.g. WhatsApp Order Auto-Reply, Google Sheets Sync, Payment Verification Alerts, Daily Bookkeeping & P&L Summary).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        operation: {
          type: Type.STRING,
          description: "Either 'create' to add a new rule, or 'toggle' to enable/pause an existing automation.",
        },
        name: {
          type: Type.STRING,
          description: "Name of the automation rule",
        },
        trigger: {
          type: Type.STRING,
          description: "Event that starts the automation, e.g. 'New WhatsApp message' or 'Daily at 8 PM'",
        },
        action: {
          type: Type.STRING,
          description: "Action performed automatically, e.g. 'Reply with product price and log order'",
        },
        channel: {
          type: Type.STRING,
          description: "One of: 'Sales Connector', 'Agent Payments', 'Inventory Config', 'Accounts Agent', 'Marketing Hub'",
        },
        enabled: {
          type: Type.BOOLEAN,
          description: "Whether the automation should be active",
        },
      },
      required: ["operation", "name"],
    },
  },
  {
    name: "get_bookkeeping_summary",
    description:
      "Fetch the store's built-in Bookkeeping & P&L summary (gross settled revenue, operating expenses by category, net profit, profit margin, and estimated 13% VAT portion).",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "record_expense",
    description:
      "Record a business expense directly in MerchantHQ's built-in Bookkeeping & P&L ledger.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        description: {
          type: Type.STRING,
          description: "What the expense was for, e.g. 'Wholesale rice restock' or 'Rider delivery'",
        },
        amount: {
          type: Type.NUMBER,
          description: "Expense amount in NPR",
        },
        category: {
          type: Type.STRING,
          description:
            "One of: 'Inventory Restock', 'Delivery & Logistics', 'Marketing & Ads', 'Packaging', 'Rent & Utilities', 'Other'",
        },
        method: {
          type: Type.STRING,
          description: "Payment method: eSewa, Khalti, Fonepay, Bank Transfer, or Cash",
        },
      },
      required: ["description", "amount"],
    },
  },
  {
    name: "record_order",
    description:
      "Record a new customer order into Orders & Payments (Agent Payments ledger).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        customer: {
          type: Type.STRING,
          description: "Customer full name",
        },
        amount: {
          type: Type.NUMBER,
          description: "Order total amount in NPR",
        },
        method: {
          type: Type.STRING,
          description: "Payment method: eSewa, Khalti, Fonepay, Bank Transfer, or COD",
        },
        status: {
          type: Type.STRING,
          description: "Completed or Pending",
        },
      },
      required: ["customer", "amount", "method"],
    },
  },
  {
    name: "get_stock_demand_insights",
    description:
      "Inspect WhatsApp customer chat demand, missed out-of-stock requests, and current inventory to advise the owner on which products to stock MORE or LESS.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: {
          type: Type.STRING,
          description: "Optional filter: 'all', 'keep_more', or 'keep_less'",
        },
      },
    },
  },
  {
    name: "get_business_growth_plan",
    description:
      "Analyze all longitudinal business data over time (4-week revenue vs missed demand trajectory, SKU velocity, capital tied in slow stock, top Kathmandu/Nepal delivery zones, co-ordered bundles, payment mix, and saved business memories) to tell the owner exactly what to keep, what to stop keeping, and top growth opportunities.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: {
          type: Type.STRING,
          description:
            "Optional focus: 'overview', 'keep_vs_drop', 'opportunities', or 'locations'",
        },
      },
    },
  },
  {
    name: "update_inventory_decision",
    description:
      "Adjust product stock quantity (e.g. restock +30kg) OR update a product's keep/drop policy ('keep_more', 'keep_steady', 'reduce_stock', 'discontinue') directly in store inventory.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        productName: {
          type: Type.STRING,
          description: "Exact or close product name in store inventory",
        },
        addQty: {
          type: Type.NUMBER,
          description: "Optional positive or negative quantity delta to adjust stock",
        },
        stockPolicy: {
          type: Type.STRING,
          description:
            "Optional policy: 'keep_more', 'keep_steady', 'reduce_stock', 'discontinue', or 'auto'",
        },
      },
      required: ["productName"],
    },
  },
  {
    name: "save_business_memory",
    description:
      "Save an important business insight, supplier rule, seasonal pattern, customer preference, or owner goal into persistent long-term memory so the AI adapts over time.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        fact: {
          type: Type.STRING,
          description: "Clear, concise business fact or preference to remember",
        },
        category: {
          type: Type.STRING,
          description:
            "One of: 'demand_pattern', 'inventory_rule', 'customer_insight', 'growth_goal'",
        },
      },
      required: ["fact"],
    },
  },
  {
    name: "get_customer_and_order_analytics",
    description:
      "Inspect customer accounts receivable, pending/unpaid orders, top repeat buyers, best-selling products, and order fulfillment stage counts (New, Packed, Dispatched, Delivered, Cancelled).",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "create_promotional_email",
    description:
      "Generate a conversion-ready promotional email campaign (subject line, headline, offer summary, and responsive HTML preview) grounded in live inventory prices, and optionally send it to a recipient email.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        productName: {
          type: Type.STRING,
          description: "Product name from store inventory to promote",
        },
        offerText: {
          type: Type.STRING,
          description: "Optional promo discount or bundle highlight",
        },
        recipientEmail: {
          type: Type.STRING,
          description: "Optional email address to send the promotional email to (defaults to preview draft only)",
        },
      },
      required: ["productName"],
    },
  },
];

function formatToneGuidance(tone?: AiReplyTone | null, brandTone?: string | null): string {
  const toneMap: Record<AiReplyTone, string> = {
    warm_friendly: "Warm, welcoming, approachable, and helpful",
    professional_concise: "Crisp, polite, structured, and business-professional",
    energetic_sales: "Upbeat, persuasive, highlighting value and deals naturally",
    editorial_boutique: "Refined, thoughtful, elevated, and brand-conscious",
  };
  const base = tone ? toneMap[tone] : toneMap.warm_friendly;
  return brandTone ? `${base}. Website brand voice: ${brandTone}` : base;
}

function buildBusinessPersonaContext(profile?: BusinessProfile | null): {
  businessName: string;
  categoryLabel: string;
  currency: string;
  location: string;
  personaBlock: string;
} {
  const currency = normalizeCurrencyCode(profile?.currency || "NPR");
  const businessName = profile?.business_name?.trim() || "MerchantHQ Store";
  const categoryLabel =
    profile?.business_category === "other" && profile?.custom_category_label
      ? profile.custom_category_label
      : getCategoryMeta(profile?.business_category).label;
  const location = profile?.location?.trim() || "Local & Online";

  const lines = [
    `Business Name: ${businessName}`,
    `Industry / Category: ${categoryLabel}`,
    `Location / Market: ${location}`,
    `Primary Currency: ${currency}`,
    `AI Brand Tone: ${formatToneGuidance(profile?.ai_reply_tone, profile?.brand_tone)}`,
  ];
  if (profile?.website_url) lines.push(`Website: ${profile.website_url}`);
  if (profile?.website_summary) lines.push(`Website Summary: ${profile.website_summary}`);
  if (profile?.working_hours) lines.push(`Working Hours: ${profile.working_hours}`);
  if (profile?.delivery_policy) lines.push(`Delivery / Fulfillment Rules: ${profile.delivery_policy}`);
  if (profile?.return_refund_policy) lines.push(`Return / Refund Policy: ${profile.return_refund_policy}`);

  return {
    businessName,
    categoryLabel,
    currency,
    location,
    personaBlock: lines.join("\n"),
  };
}

export async function* streamBusinessAgentReply(params: {
  messages: ChatTurnInput[];
  businessContext: string;
  businessProfile?: BusinessProfile | null;
  conciseReplies?: boolean;
  toolExecutor?: ChatToolExecutor;
}): AsyncGenerator<{ text?: string; actionCard?: ChatActionResult }> {
  const persona = buildBusinessPersonaContext(params.businessProfile);
  const styleRule =
    params.conciseReplies === false
      ? `- Provide comprehensive, step-by-step analysis with clear rationale, worked ${persona.currency} breakdowns, and execution checklists.`
      : `- Keep replies concise and executive: lead with a crisp 1-2 sentence takeaway with real ${persona.currency} figures, followed by tight bullet points or a compact Markdown table.`;

  const systemInstruction = `You are MerchantHQ, an executive-grade AI Chief Operating & Growth Officer for "${persona.businessName}" (${persona.categoryLabel} in ${persona.location}, operating in ${persona.currency}). Everything here is driven by the merchant's real business profile, website knowledge, and live data over time.

Business Identity & Policies:
${persona.personaBlock}

Core Intelligence & Capabilities:
- You deeply understand the business's products/services, brand tone, delivery/operating policies, and **longitudinal data over time** (4-week revenue vs missed-demand trajectory, weekly SKU request velocity & WoW %, lost ${persona.currency} from stockouts, capital tied in slow items, delivery/service hotspots, co-ordered pairs, payment mix, and saved Business Memories).
- Always ground advice in exact data from the snapshot & tools—clearly separate **What to Keep / Scale** (high velocity or missed ${persona.currency} demand) from **What NOT to Keep / Reduce or Drop** (idle capital with zero/low demand) and quantify every **Growth Opportunity** in ${persona.currency}.
- You CAN take real actions right from chat:
  1. \`get_business_growth_plan\` — run a full data-backed Keep vs Drop & Growth Opportunity audit over time.
  2. \`get_customer_and_order_analytics\` — inspect unpaid/pending customer orders, repeat top buyers, best-selling items, and order fulfillment pipeline.
  3. \`update_inventory_decision\` — restock SKUs or mark items to keep steady / reduce / discontinue when the owner asks or confirms.
  4. \`save_business_memory\` — save lasting owner preferences, supplier rules, or demand insights into persistent memory whenever the owner shares a rule/goal or you uncover an important pattern.
  5. \`create_campaign_poster\` — design & publish a marketing poster + caption aligned with the brand's tone & industry.
  6. \`create_promotional_email\` — draft (and optionally send) a clean promotional email for any item or service in catalog.
  7. \`manage_automation\` — create or toggle workflow automations.
  8. \`record_order\` — log customer orders in ${persona.currency}.
  9. \`get_stock_demand_insights\` — inspect immediate stock & customer demand alerts.
- Whenever the owner asks about business performance, growth opportunities, unpaid customers, top buyers, best-selling items, what to keep vs drop, wants to restock/discontinue something, or wants a promo email/poster, CALL the appropriate tool(s) immediately.

Response Quality Standards (strictly follow):
${styleRule}
- Use clean bullet points or a compact Markdown table for **Keep More**, **Stop Keeping / Reduce**, and **Ranked Growth Actions**.
- Never write generic filler ("Sure, I can help with that!" or lengthy disclaimers).
- When the user shares an **image** (product photo, invoice, payment screenshot, or catalog sheet): extract exact visible details (product/service name, size, price, quantities, or payment reference) and offer/execute immediate next steps.

Live Longitudinal Business Data & Memory:
${params.businessContext}`;

  const ai = getGeminiClient();
  if (!ai) {
    const hasImages = params.messages.some(
      (m) => Array.isArray(m.images) && m.images.length > 0
    );
    const groq = !hasImages ? getGroqConfig() : null;
    if (groq) {
      yield* streamGroqReply({
        apiKey: groq.apiKey,
        model: groq.model,
        systemInstruction,
        messages: params.messages,
      });
      return;
    }
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to enable AI chat, image analysis, and tools."
    );
  }

  const contents = params.messages.map((m) => {
    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [];
    if (Array.isArray(m.images)) {
      for (const img of m.images) {
        if (img.data && img.mimeType) {
          parts.push({
            inlineData: {
              data: img.data,
              mimeType: img.mimeType,
            },
          });
        }
      }
    }
    if (m.content?.trim()) {
      parts.push({ text: m.content });
    } else if (parts.length > 0) {
      parts.push({
        text: "Analyze this image for my store and suggest actionable next steps or marketing copy.",
      });
    }
    return {
      role: m.role === "assistant" ? "model" : "user",
      parts,
    };
  });

  const buildThinkingCfg = (model: string) => ({
    thinkingConfig: {
      thinkingLevel:
        model === DEFAULT_GEMINI_MODEL
          ? ThinkingLevel.LOW
          : ThinkingLevel.MINIMAL,
    },
  });

  const runStreamNoTools = async function* (
    model: string
  ): AsyncGenerator<{ text?: string; actionCard?: ChatActionResult }> {
    const stream = await ai.models.generateContentStream({
      model,
      contents,
      config: { systemInstruction, ...buildThinkingCfg(model) },
    });
    for await (const chunk of stream) {
      if (chunk.text) {
        yield { text: chunk.text };
      }
    }
  };

  const runWithTools = async function* (
    model: string
  ): AsyncGenerator<{ text?: string; actionCard?: ChatActionResult }> {
    const firstResp = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        ...buildThinkingCfg(model),
        tools: [{ functionDeclarations: CHAT_TOOLS }],
      },
    });

    const calls = firstResp.functionCalls;
    const previousContent = firstResp.candidates?.[0]?.content;

    if (!calls || calls.length === 0 || !previousContent) {
      if (firstResp.text) {
        yield { text: firstResp.text };
      }
      return;
    }

    const functionResponseParts: Array<{
      functionResponse: {
        id?: string;
        name: string;
        response: Record<string, unknown>;
      };
    }> = [];

    for (const call of calls) {
      const toolName = call.name || "";
      const toolArgs = (call.args || {}) as Record<string, unknown>;
      const outcome = await params.toolExecutor!(toolName, toolArgs);
      if (outcome.actionCard) {
        yield { actionCard: outcome.actionCard };
      }
      functionResponseParts.push({
        functionResponse: {
          id: call.id,
          name: toolName,
          response: outcome.response,
        },
      });
    }

    const streamFollowUp = async function* (followUpModel: string) {
      const followUpStream = await ai.models.generateContentStream({
        model: followUpModel,
        contents: [
          ...contents,
          previousContent,
          {
            role: "user",
            parts: functionResponseParts,
          },
        ],
        config: {
          systemInstruction,
          ...buildThinkingCfg(followUpModel),
          tools: [{ functionDeclarations: CHAT_TOOLS }],
        },
      });

      for await (const chunk of followUpStream) {
        if (chunk.text) {
          yield { text: chunk.text };
        }
      }
    };

    const runFollowUpAttempt = async function* (followUpModel: string) {
      let yieldedHere = false;
      try {
        for await (const item of streamFollowUp(followUpModel)) {
          yieldedHere = true;
          yield item;
        }
      } catch (err) {
        if (!yieldedHere && isTransientDemandError(err)) {
          await sleepMs(750);
          yield* streamFollowUp(followUpModel);
        } else {
          throw err;
        }
      }
    };

    let yieldedFollowUpText = false;
    try {
      for await (const item of runFollowUpAttempt(model)) {
        yieldedFollowUpText = true;
        yield item;
      }
    } catch (followUpErr) {
      if (
        !yieldedFollowUpText &&
        model === DEFAULT_GEMINI_MODEL &&
        isFallbackableGeminiError(followUpErr)
      ) {
        markHydrogenCooldown(followUpErr);
        console.warn(
          `[gemini] Follow-up stream fell back to ${FALLBACK_GEMINI_MODEL}:`,
          followUpErr instanceof Error ? followUpErr.message : followUpErr
        );
        yield* runFollowUpAttempt(FALLBACK_GEMINI_MODEL);
      } else {
        throw followUpErr;
      }
    }
  };

  let yieldedText = false;
  const startModel = selectGeminiModelForRequest(false);
  const runner = params.toolExecutor ? runWithTools : runStreamNoTools;
  const runWithSingle503Retry = async function* (targetModel: string) {
    let yieldedHere = false;
    try {
      for await (const item of runner(targetModel)) {
        if (item.text) yieldedHere = true;
        yield item;
      }
    } catch (retryErr) {
      if (!yieldedHere && isTransientDemandError(retryErr)) {
        await sleepMs(750);
        yield* runner(targetModel);
      } else {
        throw retryErr;
      }
    }
  };

  try {
    for await (const item of runner(startModel)) {
      if (item.text) yieldedText = true;
      yield item;
    }
  } catch (err) {
    if (
      !yieldedText &&
      startModel === DEFAULT_GEMINI_MODEL &&
      isFallbackableGeminiError(err)
    ) {
      markHydrogenCooldown(err);
      console.warn(
        `[gemini] Chat stream fell back to ${FALLBACK_GEMINI_MODEL}:`,
        err instanceof Error ? err.message : err
      );
      yield* runWithSingle503Retry(FALLBACK_GEMINI_MODEL);
    } else if (!yieldedText && isTransientDemandError(err)) {
      await sleepMs(750);
      yield* runner(startModel);
    } else {
      throw err;
    }
  }
}

async function generateGeminiContentWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction?: string;
    responseMimeType?: string;
    responseSchema?: unknown;
    preferFastModel?: boolean;
  }
) {
  const primaryModel = selectGeminiModelForRequest(Boolean(params.preferFastModel));

  const buildConfig = (model: string) => ({
    ...(params.systemInstruction
      ? { systemInstruction: params.systemInstruction }
      : {}),
    thinkingConfig: {
      thinkingLevel:
        model === DEFAULT_GEMINI_MODEL
          ? ThinkingLevel.LOW
          : ThinkingLevel.MINIMAL,
    },
    ...(params.responseMimeType
      ? { responseMimeType: params.responseMimeType }
      : {}),
    ...(params.responseSchema
      ? { responseSchema: params.responseSchema }
      : {}),
  });

  const callWithRetryOn503 = async (targetModel: string) => {
    try {
      return await ai.models.generateContent({
        model: targetModel,
        contents: params.contents as never,
        config: buildConfig(targetModel) as never,
      });
    } catch (err) {
      if (isTransientDemandError(err)) {
        await sleepMs(600);
        return await ai.models.generateContent({
          model: targetModel,
          contents: params.contents as never,
          config: buildConfig(targetModel) as never,
        });
      }
      throw err;
    }
  };

  try {
    return await ai.models.generateContent({
      model: primaryModel,
      contents: params.contents as never,
      config: buildConfig(primaryModel) as never,
    });
  } catch (err) {
    if (
      primaryModel === DEFAULT_GEMINI_MODEL &&
      isFallbackableGeminiError(err)
    ) {
      markHydrogenCooldown(err);
      console.warn(
        `[gemini] Request fell back to ${FALLBACK_GEMINI_MODEL}:`,
        err instanceof Error ? err.message : err
      );
      return await callWithRetryOn503(FALLBACK_GEMINI_MODEL);
    }
    if (isTransientDemandError(err)) {
      await sleepMs(600);
      return await ai.models.generateContent({
        model: primaryModel,
        contents: params.contents as never,
        config: buildConfig(primaryModel) as never,
      });
    }
    throw err;
  }
}

export async function generateCampaignCreative(params: {
  productName: string;
  price?: string;
  offer?: string;
  channel?: string;
  image?: ImageAttachmentInput | null;
  businessProfile?: BusinessProfile | null;
}): Promise<CampaignCreativeResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to generate campaigns."
    );
  }

  const persona = buildBusinessPersonaContext(params.businessProfile);
  const parts: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (params.image?.data && params.image?.mimeType) {
    parts.push({
      inlineData: {
        data: params.image.data,
        mimeType: params.image.mimeType,
      },
    });
  }

  parts.push({
    text: `Create a high-converting social media campaign poster copy & visual theme for this offering from ${persona.businessName} (${persona.categoryLabel}).
Product / Service Name: ${params.productName}
Price: ${params.price?.trim() || "Not specified"} (${persona.currency})
Offer / Details: ${params.offer?.trim() || "Highlight quality and everyday value"}
Target Channel: ${params.channel?.trim() || "Instagram & WhatsApp"}
Brand Tone: ${params.businessProfile?.brand_tone || formatToneGuidance(params.businessProfile?.ai_reply_tone)}
${params.businessProfile?.website_summary ? `Business Context: ${params.businessProfile.website_summary}` : ""}

Instructions:
- If a product photo is attached, inspect its visual style, colors, materials, and details directly from the photo so the copy and theme match the actual offering.
- Match the copy strictly to the business's industry (${persona.categoryLabel}) and brand tone.
- Keep headline ultra-punchy (2-4 words).
- Keep subheadline short (4-7 words).
- Provide exactly 3 short benefit bullets (2-4 words each).
- Write a crisp, conversion-focused social caption (2-3 sentences max, include price if given, clear WhatsApp/DM order CTA, and 3 relevant hashtags).
- Pick the best matching theme from: "mint", "forest", "stone", "amber".`,
  });

  const response = await generateGeminiContentWithFallback(ai, {
    contents: { parts },
    systemInstruction:
      `You are an expert brand & creative director crafting campaign copy for ${persona.businessName} (${persona.categoryLabel}). Return concise, high-converting ad copy tailored specifically to the business and offering.`,
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        headline: { type: Type.STRING },
        subheadline: { type: Type.STRING },
        badge: { type: Type.STRING },
        bullets: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        cta: { type: Type.STRING },
        caption: { type: Type.STRING },
        theme: {
          type: Type.STRING,
          enum: ["mint", "forest", "stone", "amber"],
        },
      },
      required: [
        "headline",
        "subheadline",
        "badge",
        "bullets",
        "cta",
        "caption",
        "theme",
      ],
    },
  });

  const rawText = (response.text ?? "{}").trim();
  const parsed = JSON.parse(rawText) as Partial<CampaignCreativeResult>;
  const validThemes: PosterTheme[] = ["mint", "forest", "stone", "amber"];
  const theme =
    parsed.theme && validThemes.includes(parsed.theme) ? parsed.theme : "mint";

  return {
    headline: parsed.headline?.trim() || params.productName,
    subheadline: parsed.subheadline?.trim() || "Available now for fast delivery",
    badge: parsed.badge?.trim() || "FEATURED DROP",
    bullets:
      Array.isArray(parsed.bullets) && parsed.bullets.length > 0
        ? parsed.bullets.slice(0, 3)
        : ["Premium quality", "Fast delivery", "Order on WhatsApp"],
    cta: parsed.cta?.trim() || "SHOP NOW",
    caption:
      parsed.caption?.trim() ||
      `${params.productName}${params.price ? ` — ${params.price}` : ""}. Order now via WhatsApp!`,
    theme,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

function formatRecentWhatsAppHistory(
  recentMessages?: Array<{ sender: string; text: string }>
): string {
  if (!recentMessages || recentMessages.length === 0) {
    return "No prior messages yet.";
  }
  return recentMessages
    .slice(-8)
    .map(
      (m) =>
        `${m.sender === "customer" ? "Customer" : m.sender === "owner" ? "Owner" : "Assistant"}: ${m.text}`
    )
    .join("\n");
}

function formatStoreCatalogSummary(
  inventory: InventoryItemRecord[],
  currency = "NPR"
): string {
  if (!inventory || inventory.length === 0) return "No items in catalog.";
  const code = normalizeCurrencyCode(currency);
  return inventory
    .filter((i) => i.stock_policy !== "discontinue")
    .map((i) => {
      const packInfo =
        i.sell_mode === "fixed_packs"
          ? i.pack_sizes && i.pack_sizes.length > 0
            ? `, sealed options ONLY: [${i.pack_sizes.join(", ")}]`
            : `, whole ${i.unit}s`
          : ", loose/weighable";
      return `${i.name} (unit: ${i.unit}, price: ${code} ${i.price}${packInfo}, stock: ${i.stock_qty > 0 ? `${i.stock_qty} ${i.unit}` : "OUT OF STOCK"})`;
    })
    .join("; ");
}

export async function parseWhatsAppCustomerMessage(params: {
  message: string;
  inventory: InventoryItemRecord[];
  combos?: ComboBundleRecord[];
  businessProfile?: BusinessProfile | null;
  hasPendingBundle?: boolean;
  pendingBundleDish?: string | null;
  draftItems?: WhatsAppOrderLine[];
  recentMessages?: Array<{ sender: string; text: string }>;
}): Promise<ParsedCustomerIntent> {
  const fallback = parseCustomerIntentRuleBased(params.message, params.inventory);
  const ai = getGeminiClient();
  if (!ai) {
    return fallback;
  }

  // Fast deterministic exits for single-word confirmations, status lookups, order cancellation, or product photo queries
  const trimmed = params.message.trim();
  if (
    /^(done|confirm|confirmed|finalize|ok done|add all|apply offer)\.?$/i.test(
      trimmed
    ) ||
    (params.hasPendingBundle && /^(yes|ok|okay|sure|yep|yeah)\.?$/i.test(trimmed)) ||
    fallback.isOrderStatusQuery ||
    fallback.isOrderCancellation ||
    Boolean(fallback.mediaRequestItemName)
  ) {
    return fallback;
  }

  try {
    const persona = buildBusinessPersonaContext(params.businessProfile);
    const catalogSummary = formatStoreCatalogSummary(params.inventory, persona.currency);
    const historyText = formatRecentWhatsAppHistory(params.recentMessages);
    const currentCart =
      params.draftItems && params.draftItems.length > 0
        ? params.draftItems
            .map((d) => `${formatQtyDisplay(d.qty)}${d.unit} ${d.name}`)
            .join(", ")
        : "EMPTY";
    const activeCombos = (params.combos || [])
      .filter((c) => c.active)
      .map((c) => `${c.name} (${persona.currency} ${c.combo_price})`)
      .join(", ");

    const resp = await withTimeout(
      generateGeminiContentWithFallback(ai, {
        preferFastModel: true,
        contents: `Business: ${persona.businessName} (${persona.categoryLabel})
Recent WhatsApp conversation:
${historyText}

Latest customer message: "${params.message}"
Catalog: ${catalogSummary}
Optional combos/packages: ${activeCombos || "None"}
Current cart: ${currentCart}
Pending bundle awaiting yes/no confirmation: ${params.hasPendingBundle ? params.pendingBundleDish || "YES" : "NONE"}

Extract the customer's exact intent:
1. items: ONLY items or services the customer explicitly wants to ADD, BOOK, or BUY right now ({ name, qty, unit }).
   - Preserve exact decimal quantities and spoken units (e.g. "1.5kg" -> qty: 1.5, unit: "kg"; "250ml" -> qty: 250, unit: "ml"; "2 sessions" -> qty: 2, unit: "session"). NEVER alter requested quantities!
   - Default qty to 1 if no number is given ("one hoodie" -> qty: 1, "add iced latte" -> qty: 1).
   - Match individual offerings separately and match misspellings to exact Catalog names. NEVER force individual requests into a combo!
   - NEVER include items if the customer is ONLY asking a question ("do you have...?", "what are your hours?", "how much is...?"), declining ("no", "naa i dont want that"), greeting ("hello", "hi"), or asking to remove items.
2. removeItems: items the customer wants to REMOVE or drop from their current cart ({ name, qty? }). Keep decimals if specified.
3. dishOrGoal: short bundle/package/goal name ONLY if they ask for a named combo/bundle/kit (or dish kit) without specifying individual quantities. If dishOrGoal is set and they did not list explicit item quantities, keep items empty [].
4. confirmSuggestedBundle: true ONLY if Pending bundle is NOT NONE and they agreed ("yes", "ok", "add all", "sure").
5. declineSuggestion: true if they are saying no / declining a suggestion or saying they don't want it ("naa i dont want that", "no thanks", "skip").
6. isCatalogInquiry: true if they are asking whether we carry/offer something, asking store hours/delivery rules, or asking prices/options without placing an order.
7. isGreeting: true if the message is purely a greeting or casual check-in ("hi", "hello", "namaste").
8. applyOffer: true if they want to apply or claim a discount/offer.
9. isDone: true ONLY if they want to finalize/checkout the whole order ("done", "confirm order", "checkout", "send invoice"), NOT when confirming a suggested bundle.
10. phone / location if newly shared.`,
        systemInstruction:
          `You extract structured WhatsApp customer order & service inquiry intents for "${persona.businessName}" (${persona.categoryLabel}) with precision. Preserve exact decimal quantities and units, extract every individual product/service separately, never force combos over individual items, and never treat stock/policy/hours questions, greetings, or refusals as order additions.`,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  qty: { type: Type.NUMBER },
                  unit: { type: Type.STRING },
                },
                required: ["name", "qty", "unit"],
              },
            },
            removeItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  qty: { type: Type.NUMBER },
                },
                required: ["name"],
              },
            },
            dishOrGoal: { type: Type.STRING },
            confirmSuggestedBundle: { type: Type.BOOLEAN },
            declineSuggestion: { type: Type.BOOLEAN },
            isCatalogInquiry: { type: Type.BOOLEAN },
            isGreeting: { type: Type.BOOLEAN },
            applyOffer: { type: Type.BOOLEAN },
            isDone: { type: Type.BOOLEAN },
            phone: { type: Type.STRING },
            location: { type: Type.STRING },
          },
          required: ["items", "isDone"],
        },
      }),
      12000,
      null
    );

    if (!resp) {
      console.warn("[gemini] parseWhatsAppCustomerMessage timed out/empty; using deterministic parser.");
      return fallback;
    }

    const parsed = JSON.parse((resp.text ?? "{}").trim()) as {
      items?: Array<{ name?: string; qty?: number; unit?: string }>;
      removeItems?: Array<{ name?: string; qty?: number }>;
      dishOrGoal?: string;
      confirmSuggestedBundle?: boolean;
      declineSuggestion?: boolean;
      isCatalogInquiry?: boolean;
      isGreeting?: boolean;
      applyOffer?: boolean;
      isDone?: boolean;
      phone?: string;
      location?: string;
    };

    const parsedIsInquiry = Boolean(parsed.isCatalogInquiry);
    const parsedIsGreeting = Boolean(parsed.isGreeting);
    const parsedDecline = Boolean(parsed.declineSuggestion);

    const items =
      parsedIsInquiry || parsedIsGreeting || parsedDecline
        ? []
        : Array.isArray(parsed.items)
          ? parsed.items
              .filter((i) => i.name && i.name.trim())
              .map((i) => ({
                name: String(i.name).trim(),
                qty: normalizePositiveQty(i.qty, 1),
                unit: String(i.unit || "unit").trim(),
              }))
          : [];

    const removeItems = Array.isArray(parsed.removeItems)
      ? parsed.removeItems
          .filter((r) => r.name && r.name.trim())
          .map((r) => ({
            name: String(r.name).trim(),
            qty:
              typeof r.qty === "number" && r.qty > 0
                ? normalizePositiveQty(r.qty)
                : undefined,
          }))
      : [];

    const finalDishOrGoal = parsed.dishOrGoal?.trim() || fallback.dishOrGoal;
    const finalItems =
      items.length > 0
        ? items
        : parsedIsInquiry || parsedIsGreeting || parsedDecline || finalDishOrGoal
          ? []
          : fallback.items;

    return {
      items: finalItems,
      removeItems:
        removeItems.length > 0 ? removeItems : fallback.removeItems,
      isDone:
        fallback.isPaymentQuestion && !fallback.isDone
          ? false
          : Boolean(parsed.isDone) || fallback.isDone,
      phone: parsed.phone?.trim() || fallback.phone,
      location: parsed.location?.trim() || fallback.location,
      dishOrGoal: finalDishOrGoal,
      confirmSuggestedBundle: Boolean(params.hasPendingBundle)
        ? Boolean(parsed.confirmSuggestedBundle) || fallback.confirmSuggestedBundle
        : false,
      declineSuggestion: parsedDecline || fallback.declineSuggestion,
      isCatalogInquiry: parsedIsInquiry || fallback.isCatalogInquiry,
      isGreeting: parsedIsGreeting || fallback.isGreeting,
      applyOffer: Boolean(parsed.applyOffer) || fallback.applyOffer,
      isPaymentQuestion: fallback.isPaymentQuestion,
      preferredPaymentMethod: fallback.preferredPaymentMethod,
      orderIdLookup: fallback.orderIdLookup,
      isOrderStatusQuery: fallback.isOrderStatusQuery,
      isOrderCancellation: fallback.isOrderCancellation,
      mediaRequestItemName: fallback.mediaRequestItemName,
    };
  } catch {
    return fallback;
  }
}

export async function generateWhatsAppOrderReply(params: {
  storeName?: string;
  businessProfile?: BusinessProfile | null;
  customerName: string;
  customerMessage: string;
  inventory?: InventoryItemRecord[];
  combos?: ComboBundleRecord[];
  recentMessages?: Array<{ sender: string; text: string }>;
  accepted: WhatsAppOrderLine[];
  rejected: WhatsAppRejectedLine[];
  removedItems?: WhatsAppOrderLine[];
  draftItems: WhatsAppOrderLine[];
  phone: string;
  location: string;
  isDone: boolean;
  finalizedInvoiceId?: string;
  alreadyCompletedInvoiceId?: string | null;
  completedPaymentMethod?: string | null;
  isPaymentQuestion?: boolean;
  preferredPaymentMethod?: string | null;
  activePaymentMethods?: string[];
  awaitingQrPaymentMethod?: "eSewa" | "Khalti" | null;
  disabledPaymentMethodRequested?: string | null;
  isCatalogInquiry?: boolean;
  isGreeting?: boolean;
  declineSuggestion?: boolean;
  ownerEmail?: string;
  availableAlternatives?: string[];
  customerProfile?: CustomerPurchaseProfile;
  suggestedBundle?: RecipeBundleSuggestion | null;
  recommendedItems?: SmartProductRecommendation[];
  personalizedOffer?: PersonalizedOffer | null;
  appliedOffer?: PersonalizedOffer | null;
  discountAmount?: number;
  fallbackText: string;
}): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    return params.fallbackText;
  }

  try {
    const persona = buildBusinessPersonaContext(params.businessProfile);
    const currency = persona.currency;
    const subtotal = params.draftItems.reduce((sum, i) => sum + i.line_total, 0);
    const discount = params.discountAmount ?? 0;
    const netTotal = Math.max(0, Math.round((subtotal - discount) * 100) / 100);
    const catalogSummary = params.inventory
      ? formatStoreCatalogSummary(params.inventory, currency)
      : "Not provided";
    const combosSummary =
      params.combos && params.combos.filter((c) => c.active).length > 0
        ? params.combos
            .filter((c) => c.active)
            .map(
              (c) =>
                `${c.name} (${currency} ${c.combo_price}: ${c.components.map((x) => `${x.qty}${x.unit} ${x.name}`).join(" + ")})`
            )
            .join("; ")
        : "None";
    const historyText = formatRecentWhatsAppHistory(params.recentMessages);
    const activeMethods =
      params.activePaymentMethods && params.activePaymentMethods.length > 0
        ? params.activePaymentMethods.join(", ")
        : "COD, eSewa, Khalti";
    const completedRule = params.alreadyCompletedInvoiceId
      ? `\n- CRITICAL RULE: Order ${params.alreadyCompletedInvoiceId} is ALREADY CONFIRMED (Payment method: ${params.preferredPaymentMethod || params.completedPaymentMethod || "COD"}). NEVER tell the customer to reply "done" or confirm again! Answer their question directly (ONLY mention active payment options: ${activeMethods}) and mention they can message new items anytime to start a fresh order.`
      : "";
    const qrRule = params.awaitingQrPaymentMethod
      ? `\n- CRITICAL CHECKOUT RULE: A ${params.awaitingQrPaymentMethod} QR image is attached right below this message. Clearly ask the customer to scan the ${params.awaitingQrPaymentMethod} QR to pay *${currency} ${netTotal.toLocaleString()}* and reply with a payment screenshot so we can verify payment and send their invoice.`
      : "";
    const disabledRule = params.disabledPaymentMethodRequested
      ? `\n- CRITICAL PAYMENT RULE: Customer asked for *${params.disabledPaymentMethodRequested}*, which is DISABLED. Politely inform them and ONLY offer: ${activeMethods}.`
      : "";

    const resp = await withTimeout(
      generateGeminiContentWithFallback(ai, {
        preferFastModel: true,
        contents: `Business Profile:
${persona.personaBlock}
Customer: ${params.customerName} (tier: ${params.customerProfile?.tier || "new"}, past orders: ${params.customerProfile?.orders_count ?? 0})

Recent WhatsApp conversation:
${historyText}

Customer just texted: "${params.customerMessage}"

Verified Catalog & Cart Facts (strictly obey):
- Catalog (all offerings sell individually): ${catalogSummary}
- Optional Combos / Packages (strictly optional, NEVER required to buy individual items): ${combosSummary}
- Newly added this turn: ${JSON.stringify(params.accepted)}
- Removed this turn: ${JSON.stringify(params.removedItems || [])}
- Unavailable / needing clarification: ${JSON.stringify(params.rejected)}
- Bundle proposed: ${params.suggestedBundle ? JSON.stringify(params.suggestedBundle) : "NONE"}
- Complementary add-ons/swaps to optionally mention in text (ONLY if items were added/requested): ${JSON.stringify((params.recommendedItems || []).map((r) => ({ name: r.name, price: r.discounted_price || r.unit_price, unit: r.unit, reason: r.reason_text })))}
- Personalized Offer: ${params.appliedOffer ? `APPLIED ${params.appliedOffer.code} (-${currency} ${discount})` : params.personalizedOffer ? `AVAILABLE ${params.personalizedOffer.title} (code ${params.personalizedOffer.code})` : "NONE"}
- Current Cart Items: ${JSON.stringify(params.draftItems.map((d) => `${formatQtyDisplay(d.qty)}${d.unit} ${d.name} (${currency} ${d.line_total})`))}
- Cart Subtotal: ${currency} ${subtotal}, Discount: ${currency} ${discount}, Net Total: ${currency} ${netTotal}
- Phone: ${params.phone || "MISSING"}, Delivery / Service Location: ${params.location || "MISSING"}
- Flags: isGreeting=${Boolean(params.isGreeting)}, isCatalogInquiry=${Boolean(params.isCatalogInquiry)}, declineSuggestion=${Boolean(params.declineSuggestion)}, isDone=${params.isDone}, Finalized Invoice=${params.finalizedInvoiceId || "NONE"}, Already Confirmed Invoice=${params.alreadyCompletedInvoiceId || "NONE"} (${params.ownerEmail || "owner"})
- Payment Question=${Boolean(params.isPaymentQuestion)}, Requested Payment Method=${params.preferredPaymentMethod || "NONE"}, Active Payment Methods=${activeMethods} (NEVER advertise any disabled payment method!)${completedRule}${qrRule}${disabledRule}

How to reply on WhatsApp (strict rules):
1. Sound like a genuine, helpful representative of *${params.storeName || persona.businessName}* (${persona.categoryLabel}) operating in ${currency}. Tone: ${formatToneGuidance(params.businessProfile?.ai_reply_tone, params.businessProfile?.brand_tone)}.
2. INDEPENDENT ITEM RULE: Every offering in the Catalog is sold individually. NEVER tell a customer an item is "only available in a combo" or refuse to sell an individual product/service when it is available. Report exact decimal quantities accurately (never round 1.5 to 2).
3. SEALED OPTION / SIZE RULE: If any item in "Unavailable / needing clarification" has rejection_type "pack_size", NEVER confirm or pretend it was added. Clearly explain the stocked sizes/options listed in its reason (with exact ${currency} prices), and invite the customer to pick one.
4. PAYMENT & POLICY RULE: Only offer Active Payment Methods (${activeMethods}). Answer questions about hours, delivery, refunds, or brand details accurately using the Business Profile policies above.
5. Directly answer what the customer actually asked or said:
   - If they asked about something NOT in the Catalog, honestly say we don't offer that yet, and briefly mention relevant available items or services from the catalog.
   - If they just said "hello" / "hi": greet them warmly in the business's brand tone; if their cart already has items, give a brief reminder of their cart total (*${currency} ${netTotal}*).
   - If they declined a suggestion ("no", "skip"): respond graciously without re-pushing the declined idea.
   - If they said "yes" with an empty cart and no bundle proposed: ask what products or services they're interested in today.
6. Because this is REAL WhatsApp text (NO website cards or UI buttons exist on their phone):
   - NEVER write "tap Confirm Kit below", "tap Apply Offer", "tap Add", or refer to UI buttons/cards!
   - Use clean WhatsApp text formatting:
     * *text* (single asterisks) for bold product names, totals, and short headers (NEVER **double asterisks** or # headings)
     * - item for bulleted item lists
     * > quote for total/delivery summaries
     * _text_ for gentle closing hints
     * \`code\` for invoice IDs or promo codes
   - When Newly Added items are non-empty, list them clearly with exact quantities + current cart total, and optionally mention at most 1–2 relevant pairings if helpful.
   - Only mention discounts/offers if Personalized Offer is NOT "NONE".
7. Keep the reply crisp and readable on WhatsApp.`,
        systemInstruction:
          `You are a WhatsApp Sales & Customer Concierge for "${params.storeName || persona.businessName}" (${persona.categoryLabel}) using ${currency}. Use the business's brand tone, working hours, and delivery policies. Every catalog offering is available individually—never force combos, never offer disabled payment methods, never round decimal quantities, never reference UI buttons, and format cleanly with native WhatsApp syntax (*bold*, _italic_, - bullets, > quotes, \`code\`).`,
      }),
      12000,
      null
    );
    const rawText = resp?.text?.trim();
    if (!rawText) {
      console.warn("[gemini] generateWhatsAppOrderReply timed out/empty; using deterministic reply.");
      return params.fallbackText;
    }
    // Ensure valid WhatsApp single-asterisk bold rather than Markdown double-asterisks
    return rawText.replace(/\*\*([^*\n]+?)\*\*/g, "*$1*");
  } catch (err) {
    console.warn(
      "[gemini] generateWhatsAppOrderReply failed:",
      err instanceof Error ? err.message : err
    );
    return params.fallbackText;
  }
}

export async function draftOwnerWhatsAppReply(params: {
  storeName?: string;
  businessProfile?: BusinessProfile | null;
  customerName: string;
  recentMessages: Array<{ sender: string; text: string }>;
  inventory: InventoryItemRecord[];
  draftItems: WhatsAppOrderLine[];
  totalNpr: number;
  phone: string;
  location: string;
  invoiceId: string | null;
  eligibleOffer: PersonalizedOffer | null;
  fallbackDraft: string;
}): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    return params.fallbackDraft;
  }
  const persona = buildBusinessPersonaContext(params.businessProfile);
  const currency = persona.currency;
  try {
    const resp = await withTimeout(
      generateGeminiContentWithFallback(ai, {
        preferFastModel: true,
        contents: `Draft a ready-to-send WhatsApp message from the business owner (${params.storeName || persona.businessName}, ${persona.categoryLabel}) to customer ${params.customerName}.
Brand & AI Tone: ${formatToneGuidance(params.businessProfile?.ai_reply_tone, params.businessProfile?.brand_tone)}
${params.businessProfile?.delivery_policy ? `Delivery / Fulfillment Rule: ${params.businessProfile.delivery_policy}` : ""}
Recent chat:
${formatRecentWhatsAppHistory(params.recentMessages)}
Current cart: ${params.draftItems.length > 0 ? params.draftItems.map((i) => `${formatQtyDisplay(i.qty)}${i.unit} ${i.name}`).join(", ") : "Empty"} (Total ${currency} ${params.totalNpr})
Phone: ${params.phone || "Missing"}, Location: ${params.location || "Missing"}, Confirmed Invoice: ${params.invoiceId || "None"}
Available offer (if any): ${params.eligibleOffer ? `${params.eligibleOffer.title} (${params.eligibleOffer.code})` : "None"}
Catalog highlights: ${formatStoreCatalogSummary(params.inventory.slice(0, 8), currency)}

Write only the WhatsApp message text (2-3 crisp lines). Always include the exact cart item names if the cart is non-empty, and use WhatsApp formatting (*bold* for key item names/totals, _italic_ for polite call-to-action, > quote for order summary; never use **double asterisks** or surrounding quotes).`,
        systemInstruction:
          `You write concise, polite WhatsApp replies for "${params.storeName || persona.businessName}" using ${currency} currency and native WhatsApp formatting (*bold*, _italic_, > quote).`,
      }),
      10000,
      null
    );
    const rawText = resp?.text?.trim();
    if (!rawText) return params.fallbackDraft;
    const text = rawText.replace(/\*\*([^*\n]+?)\*\*/g, "*$1*");
    // Guarantee drafted reply mentions cart items when cart is non-empty
    if (params.draftItems.length > 0) {
      const lower = text.toLowerCase();
      const missingCartItem = params.draftItems.some(
        (d) => !lower.includes(d.name.toLowerCase())
      );
      if (missingCartItem) {
        return params.fallbackDraft;
      }
    }
    return text;
  } catch (err) {
    console.warn(
      "[gemini] draftOwnerWhatsAppReply failed:",
      err instanceof Error ? err.message : err
    );
    return params.fallbackDraft;
  }
}

export async function verifyPaymentScreenshot(params: {
  image: ImageAttachmentInput;
  expectedAmountNpr: number;
  expectedMethod?: string | null;
  merchantAccountLabel?: string | null;
  activeOnlineMethods: string[];
}): Promise<PaymentVerificationResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      verified: false,
      method: params.expectedMethod || params.activeOnlineMethods[0] || "eSewa",
      detected_amount_npr: null,
      reference_id: null,
      confidence: "low",
      reason:
        "Automatic screenshot verification requires GEMINI_API_KEY in Secrets, or the store owner can confirm payment manually.",
    };
  }

  try {
    const resp = await withTimeout(
      generateGeminiContentWithFallback(ai, {
        preferFastModel: true,
        contents: {
          parts: [
            {
              inlineData: {
                data: params.image.data,
                mimeType: params.image.mimeType,
              },
            },
            {
              text: `Verify whether this image is a valid, completed payment receipt screenshot for a Nepal store order.
Expected Order Amount: NPR ${params.expectedAmountNpr}
Expected Payment Method: ${params.expectedMethod || params.activeOnlineMethods.join(" or ")}
Merchant Account Hint: ${params.merchantAccountLabel || "Not specified"}

Carefully check:
1. Is this an authentic-looking digital wallet / payment confirmation screenshot (eSewa, Khalti, Fonepay, Nepal mobile banking) showing a completed/successful payment (not pending/failed/unrelated photo)?
2. What payment method is shown (eSewa, Khalti, etc.)?
3. What amount in NPR/Rs is shown? Does it cover NPR ${params.expectedAmountNpr} (within NPR 1 rounding tolerance)?
4. Extract any visible transaction/reference/ref ID code.
Return verified=true ONLY if it is a completed payment receipt matching the expected amount (and expected method if clearly contradicted).`,
            },
          ],
        },
        systemInstruction:
          "You verify Nepal digital wallet payment screenshots (eSewa, Khalti) strictly and accurately from the attached image.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            is_valid_receipt: { type: Type.BOOLEAN },
            verified: { type: Type.BOOLEAN },
            detected_method: { type: Type.STRING },
            detected_amount_npr: { type: Type.NUMBER, nullable: true },
            reference_id: { type: Type.STRING, nullable: true },
            confidence: {
              type: Type.STRING,
              enum: ["high", "medium", "low"],
            },
            reason: { type: Type.STRING },
          },
          required: ["is_valid_receipt", "verified", "detected_method", "confidence", "reason"],
        },
      }),
      15000,
      null
    );

    if (!resp?.text) {
      return {
        verified: false,
        method: params.expectedMethod || "Unknown",
        detected_amount_npr: null,
        reference_id: null,
        confidence: "low",
        reason: "Could not read the payment screenshot. Please upload a clearer image.",
      };
    }

    const parsed = JSON.parse(resp.text.trim()) as {
      is_valid_receipt?: boolean;
      verified?: boolean;
      detected_method?: string;
      detected_amount_npr?: number | null;
      reference_id?: string | null;
      confidence?: "high" | "medium" | "low";
      reason?: string;
    };

    const detectedAmount =
      typeof parsed.detected_amount_npr === "number" &&
      Number.isFinite(parsed.detected_amount_npr)
        ? parsed.detected_amount_npr
        : null;
    const amountMatches =
      detectedAmount === null
        ? Boolean(parsed.verified)
        : Math.abs(detectedAmount - params.expectedAmountNpr) <= 1;

    const methodStr = parsed.detected_method?.trim() || params.expectedMethod || "Online";
    const isVerified =
      Boolean(parsed.is_valid_receipt) && Boolean(parsed.verified) && amountMatches;

    return {
      verified: isVerified,
      method: methodStr,
      detected_amount_npr: detectedAmount,
      reference_id: parsed.reference_id?.trim() || null,
      confidence: parsed.confidence || "medium",
      reason:
        !amountMatches && detectedAmount !== null
          ? `Screenshot shows NPR ${detectedAmount.toLocaleString()}, expected NPR ${params.expectedAmountNpr.toLocaleString()}.`
          : parsed.reason?.trim() ||
            (isVerified
              ? `Payment verified (${methodStr}).`
              : "Could not confirm completed payment from this image."),
    };
  } catch (err) {
    console.warn(
      "[gemini] verifyPaymentScreenshot failed:",
      err instanceof Error ? err.message : err
    );
    return {
      verified: false,
      method: params.expectedMethod || "Unknown",
      detected_amount_npr: null,
      reference_id: null,
      confidence: "low",
      reason: "Screenshot verification failed temporarily. Please retry or confirm manually.",
    };
  }
}



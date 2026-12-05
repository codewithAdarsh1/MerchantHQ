import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import type {
  PosterRecord,
  SocialAccountRecord,
  SocialPlatform,
} from "./types.ts";

const META_GRAPH_VERSION = "v22.0";

const EPHEMERAL_ENC_KEY = crypto.randomBytes(32);

function resolveEncryptionKey(): Buffer {
  const configured =
    process.env.TOKEN_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    "";
  if (!configured) {
    return EPHEMERAL_ENC_KEY;
  }
  return crypto.createHash("sha256").update(configured).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", resolveEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted token format");
  }
  const [ivStr, tagStr, dataStr] = parts;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    resolveEncryptionKey(),
    Buffer.from(ivStr, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagStr, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataStr, "base64url")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

interface OAuthStatePayload {
  tenantId: string;
  provider: "meta" | "linkedin";
  origin: string;
  nonce: string;
  exp: number;
}

const usedOAuthNonces = new Set<string>();

export function createOAuthStateToken(params: {
  tenantId: string;
  provider: "meta" | "linkedin";
  origin: string;
}): string {
  const payload: OAuthStatePayload = {
    tenantId: params.tenantId,
    provider: params.provider,
    origin: params.origin,
    nonce: crypto.randomUUID(),
    exp: Date.now() + 10 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", resolveEncryptionKey())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOAuthStateToken(
  state: string,
  expectedProvider: "meta" | "linkedin"
): OAuthStatePayload | null {
  try {
    const parts = state.split(".");
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", resolveEncryptionKey())
      .update(encoded)
      .digest("base64url");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (
      sigBuf.length !== expBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expBuf)
    ) {
      return null;
    }
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as OAuthStatePayload;
    if (
      !payload ||
      payload.provider !== expectedProvider ||
      typeof payload.exp !== "number" ||
      payload.exp < Date.now() ||
      !payload.tenantId ||
      !payload.nonce ||
      usedOAuthNonces.has(payload.nonce)
    ) {
      return null;
    }
    usedOAuthNonces.add(payload.nonce);
    if (usedOAuthNonces.size > 5000) {
      usedOAuthNonces.clear();
    }
    return payload;
  } catch {
    return null;
  }
}

export async function resolvePosterRasterBuffer(
  poster: PosterRecord,
  rootDir: string
): Promise<{
  buffer: Buffer;
  mimeType: "image/png" | "image/jpeg";
  ext: "png" | "jpg";
} | null> {
  if (poster.svg_markup && poster.svg_markup.trim()) {
    const resvg = new Resvg(poster.svg_markup, {
      fitTo: { mode: "width", value: 1200 },
    });
    const pngData = resvg.render().asPng();
    return {
      buffer: Buffer.from(pngData),
      mimeType: "image/png",
      ext: "png",
    };
  }

  const imageUrl = (poster.image_url || "").trim();
  const dataMatch = imageUrl.match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/i);
  if (dataMatch) {
    const isPng = dataMatch[1].toLowerCase().includes("png");
    return {
      buffer: Buffer.from(dataMatch[2], "base64"),
      mimeType: isPng ? "image/png" : "image/jpeg",
      ext: isPng ? "png" : "jpg",
    };
  }

  if (imageUrl.startsWith("/src/assets/images/")) {
    const filename = path.basename(imageUrl.split("?")[0]);
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return null;
    }
    const assetsDir = path.resolve(rootDir, "src", "assets", "images");
    const resolved = path.resolve(assetsDir, filename);
    if (!resolved.startsWith(assetsDir + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    const buffer = fs.readFileSync(resolved);
    const isPng = filename.toLowerCase().endsWith(".png");
    return {
      buffer,
      mimeType: isPng ? "image/png" : "image/jpeg",
      ext: isPng ? "png" : "jpg",
    };
  }

  return null;
}

export function serializeSocialAccount(account: SocialAccountRecord) {
  return {
    id: account.id,
    platform: account.platform,
    account_name: account.account_name,
    handle: account.handle,
    external_account_id: account.external_account_id,
    avatar_url: account.avatar_url,
    scopes: account.scopes,
    status: account.status,
    last_error: account.last_error,
    token_expires_at: account.token_expires_at,
    connected_at: account.connected_at,
    updated_at: account.updated_at,
  };
}

export function getSocialProviderAvailability() {
  return {
    meta_oauth_configured: Boolean(
      process.env.META_APP_ID?.trim() && process.env.META_APP_SECRET?.trim()
    ),
    linkedin_oauth_configured: Boolean(
      process.env.LINKEDIN_CLIENT_ID?.trim() &&
        process.env.LINKEDIN_CLIENT_SECRET?.trim()
    ),
    telegram_ready: true,
    whatsapp_cloud_webhook_configured: Boolean(
      process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() || true
    ),
    whatsapp_evolution_configured: Boolean(
      process.env.EVOLUTION_API_URL?.trim() &&
        process.env.EVOLUTION_API_KEY?.trim()
    ),
  };
}

// ============================================================================
// Official Meta Graph API (Facebook Pages + Instagram Business/Creator) — Free
// ============================================================================
export function buildMetaOAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const query = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    state: params.state,
    response_type: "code",
    scope: [
      "pages_show_list",
      "pages_manage_posts",
      "pages_read_engagement",
      "instagram_basic",
      "instagram_content_publish",
    ].join(","),
  });
  return `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth?${query.toString()}`;
}

export interface DiscoveredMetaAccount {
  platform: "facebook_page" | "instagram";
  externalAccountId: string;
  accountName: string;
  handle: string | null;
  avatarUrl: string | null;
  accessToken: string;
  expiresAt: string | null;
  scopes: string[];
  metadata?: Record<string, string | null>;
}

export async function exchangeMetaCodeAndFetchAccounts(params: {
  code: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<DiscoveredMetaAccount[]> {
  const tokenQuery = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    code: params.code,
  });
  const tokenRes = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token?${tokenQuery.toString()}`,
    { signal: AbortSignal.timeout(12_000) }
  );
  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error?.message || "Failed to exchange Meta authorization code"
    );
  }

  // Upgrade to long-lived user token (60 days); derived Page tokens never expire unless revoked
  let userToken = tokenData.access_token;
  let expiresAt: string | null = tokenData.expires_in
    ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
    : null;

  const longQuery = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: params.clientId,
    client_secret: params.clientSecret,
    fb_exchange_token: userToken,
  });
  const longRes = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token?${longQuery.toString()}`,
    { signal: AbortSignal.timeout(12_000) }
  );
  if (longRes.ok) {
    const longData = (await longRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (longData.access_token) {
      userToken = longData.access_token;
      expiresAt = longData.expires_in
        ? new Date(Date.now() + longData.expires_in * 1000).toISOString()
        : null;
    }
  }

  const pagesQuery = new URLSearchParams({
    fields:
      "id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}",
    access_token: userToken,
  });
  const pagesRes = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/me/accounts?${pagesQuery.toString()}`,
    { signal: AbortSignal.timeout(12_000) }
  );
  const pagesData = (await pagesRes.json()) as {
    data?: Array<{
      id: string;
      name: string;
      access_token?: string;
      picture?: { data?: { url?: string } };
      instagram_business_account?: {
        id: string;
        username?: string;
        name?: string;
        profile_picture_url?: string;
      };
    }>;
    error?: { message?: string };
  };
  if (!pagesRes.ok) {
    throw new Error(
      pagesData.error?.message || "Failed to load connected Facebook Pages"
    );
  }

  const discovered: DiscoveredMetaAccount[] = [];
  for (const page of pagesData.data || []) {
    const pageToken = page.access_token || userToken;
    discovered.push({
      platform: "facebook_page",
      externalAccountId: page.id,
      accountName: page.name || `Facebook Page ${page.id}`,
      handle: null,
      avatarUrl: page.picture?.data?.url || null,
      accessToken: pageToken,
      expiresAt: null,
      scopes: ["pages_manage_posts", "pages_read_engagement"],
      metadata: { page_id: page.id },
    });

    if (page.instagram_business_account?.id) {
      const ig = page.instagram_business_account;
      discovered.push({
        platform: "instagram",
        externalAccountId: ig.id,
        accountName: ig.name || (ig.username ? `@${ig.username}` : page.name),
        handle: ig.username ? `@${ig.username}` : null,
        avatarUrl: ig.profile_picture_url || page.picture?.data?.url || null,
        accessToken: pageToken,
        expiresAt,
        scopes: ["instagram_basic", "instagram_content_publish"],
        metadata: { linked_page_id: page.id },
      });
    }
  }

  return discovered;
}

export async function publishToFacebookPage(params: {
  pageId: string;
  pageAccessToken: string;
  caption: string;
  imageBuffer: Buffer;
  mimeType: "image/png" | "image/jpeg";
  ext: "png" | "jpg";
}): Promise<{ postId: string; permalink: string | null }> {
  const form = new FormData();
  form.append(
    "source",
    new Blob([new Uint8Array(params.imageBuffer)], { type: params.mimeType }),
    `campaign.${params.ext}`
  );
  form.append("message", params.caption);
  form.append("published", "true");
  form.append("access_token", params.pageAccessToken);

  const res = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(params.pageId)}/photos`,
    {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20_000),
    }
  );
  const data = (await res.json()) as {
    id?: string;
    post_id?: string;
    error?: { message?: string };
  };
  if (!res.ok || (!data.id && !data.post_id)) {
    throw new Error(
      data.error?.message || `Facebook Page photo upload failed (${res.status})`
    );
  }
  const postId = data.post_id || data.id!;
  return {
    postId,
    permalink: `https://www.facebook.com/${postId}`,
  };
}

export function isPublicHttpsImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host.endsWith(".local")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function publishToInstagram(params: {
  igUserId: string;
  accessToken: string;
  caption: string;
  publicImageUrl: string;
}): Promise<{ postId: string; permalink: string | null }> {
  if (!isPublicHttpsImageUrl(params.publicImageUrl)) {
    throw new Error(
      "Instagram's official API requires a public HTTPS poster URL. Deploy or set APP_URL to your HTTPS URL to publish directly to Instagram."
    );
  }

  const containerParams = new URLSearchParams({
    image_url: params.publicImageUrl,
    caption: params.caption,
    access_token: params.accessToken,
  });
  const containerRes = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(params.igUserId)}/media`,
    {
      method: "POST",
      body: containerParams,
      signal: AbortSignal.timeout(20_000),
    }
  );
  const containerData = (await containerRes.json()) as {
    id?: string;
    error?: { message?: string };
  };
  if (!containerRes.ok || !containerData.id) {
    throw new Error(
      containerData.error?.message ||
        `Instagram media container creation failed (${containerRes.status})`
    );
  }

  const publishParams = new URLSearchParams({
    creation_id: containerData.id,
    access_token: params.accessToken,
  });
  const publishRes = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(params.igUserId)}/media_publish`,
    {
      method: "POST",
      body: publishParams,
      signal: AbortSignal.timeout(20_000),
    }
  );
  const publishData = (await publishRes.json()) as {
    id?: string;
    error?: { message?: string };
  };
  if (!publishRes.ok || !publishData.id) {
    throw new Error(
      publishData.error?.message ||
        `Instagram media publish failed (${publishRes.status})`
    );
  }

  let permalink: string | null = null;
  try {
    const infoRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(publishData.id)}?fields=permalink&access_token=${encodeURIComponent(params.accessToken)}`,
      { signal: AbortSignal.timeout(8_000) }
    );
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { permalink?: string };
      if (info.permalink) permalink = info.permalink;
    }
  } catch {
    // Non-fatal
  }

  return { postId: publishData.id, permalink };
}

// ============================================================================
// Official LinkedIn Share API (Free, Self-Approved `w_member_social`)
// ============================================================================
export function buildLinkedInOAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    state: params.state,
    scope: "openid profile w_member_social",
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${query.toString()}`;
}

export async function exchangeLinkedInCodeAndFetchProfile(params: {
  code: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: params.clientId,
    client_secret: params.clientSecret,
  });

  const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(12_000),
  });
  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || "Failed to exchange LinkedIn auth code"
    );
  }

  const profileRes = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
    signal: AbortSignal.timeout(10_000),
  });
  const profile = (await profileRes.json()) as {
    sub?: string;
    name?: string;
    picture?: string;
  };
  if (!profileRes.ok || !profile.sub) {
    throw new Error("Failed to read LinkedIn member profile");
  }

  return {
    personSub: profile.sub,
    accountName: profile.name || "LinkedIn Member",
    avatarUrl: profile.picture || null,
    accessToken: tokenData.access_token,
    expiresAt: tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
      : null,
  };
}

export async function publishToLinkedIn(params: {
  personSub: string;
  accessToken: string;
  caption: string;
  imageBuffer: Buffer;
  mimeType: "image/png" | "image/jpeg";
}): Promise<{ postId: string; permalink: string | null }> {
  const ownerUrn = `urn:li:person:${params.personSub}`;
  const commonHeaders = {
    Authorization: `Bearer ${params.accessToken}`,
    "LinkedIn-Version": "202411",
    "X-Restli-Protocol-Version": "2.0.0",
    "Content-Type": "application/json",
  };

  const initRes = await fetch(
    "https://api.linkedin.com/rest/images?action=initializeUpload",
    {
      method: "POST",
      headers: commonHeaders,
      body: JSON.stringify({
        initializeUploadRequest: { owner: ownerUrn },
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );
  const initData = (await initRes.json()) as {
    value?: { uploadUrl?: string; image?: string };
    message?: string;
  };
  if (!initRes.ok || !initData.value?.uploadUrl || !initData.value?.image) {
    throw new Error(
      initData.message || `LinkedIn image init failed (${initRes.status})`
    );
  }

  const uploadRes = await fetch(initData.value.uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": params.mimeType,
    },
    body: new Uint8Array(params.imageBuffer),
    signal: AbortSignal.timeout(20_000),
  });
  if (!uploadRes.ok) {
    throw new Error(`LinkedIn image upload failed (${uploadRes.status})`);
  }

  const postRes = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: commonHeaders,
    body: JSON.stringify({
      author: ownerUrn,
      commentary: params.caption,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      content: {
        media: {
          title: "Campaign Poster",
          id: initData.value.image,
        },
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!postRes.ok) {
    const errText = await postRes.text().catch(() => "");
    throw new Error(errText || `LinkedIn post publish failed (${postRes.status})`);
  }

  const postId = postRes.headers.get("x-restli-id") || `li-${Date.now()}`;
  return {
    postId,
    permalink: postId.startsWith("urn:li:")
      ? `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}`
      : null,
  };
}

// ============================================================================
// Official Telegram Bot API (100% Free, Zero App Review)
// ============================================================================
export function normalizeTelegramChatId(input: string): string {
  const trimmed = input.trim();
  if (/^-?\d+$/.test(trimmed)) return trimmed;
  const cleaned = trimmed
    .replace(/^https?:\/\/t\.me\//i, "")
    .replace(/^@+/, "");
  return `@${cleaned}`;
}

export async function verifyTelegramBotChannel(params: {
  botToken: string;
  channelIdOrHandle: string;
}) {
  const token = params.botToken.trim();
  const chatId = normalizeTelegramChatId(params.channelIdOrHandle);

  const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
    signal: AbortSignal.timeout(10_000),
  });
  const meData = (await meRes.json()) as {
    ok?: boolean;
    description?: string;
    result?: { username?: string; first_name?: string };
  };
  if (!meRes.ok || !meData.ok || !meData.result) {
    throw new Error(
      meData.description || "Invalid Telegram Bot Token from @BotFather"
    );
  }

  const chatRes = await fetch(
    `https://api.telegram.org/bot${token}/getChat?chat_id=${encodeURIComponent(chatId)}`,
    { signal: AbortSignal.timeout(10_000) }
  );
  const chatData = (await chatRes.json()) as {
    ok?: boolean;
    description?: string;
    result?: { id: number; title?: string; username?: string; type?: string };
  };
  if (!chatRes.ok || !chatData.ok || !chatData.result) {
    throw new Error(
      chatData.description ||
        "Could not access Telegram channel. Make sure your bot is added as an Administrator in the channel."
    );
  }

  return {
    botUsername: meData.result.username || "bot",
    chatId: String(chatData.result.id),
    chatTitle:
      chatData.result.title ||
      (chatData.result.username ? `@${chatData.result.username}` : chatId),
    chatUsername: chatData.result.username
      ? `@${chatData.result.username}`
      : chatId,
  };
}

export async function publishToTelegramChannel(params: {
  botToken: string;
  chatId: string;
  caption: string;
  imageBuffer: Buffer;
  mimeType: "image/png" | "image/jpeg";
  ext: "png" | "jpg";
  channelUsername?: string | null;
}): Promise<{ postId: string; permalink: string | null }> {
  const form = new FormData();
  form.append("chat_id", params.chatId);
  form.append("caption", params.caption.slice(0, 1024));
  form.append(
    "photo",
    new Blob([new Uint8Array(params.imageBuffer)], { type: params.mimeType }),
    `campaign.${params.ext}`
  );

  const res = await fetch(
    `https://api.telegram.org/bot${params.botToken.trim()}/sendPhoto`,
    {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20_000),
    }
  );
  const data = (await res.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number };
  };
  if (!res.ok || !data.ok || !data.result?.message_id) {
    throw new Error(
      data.description || `Telegram sendPhoto failed (${res.status})`
    );
  }

  const msgId = String(data.result.message_id);
  const cleanHandle = params.channelUsername?.replace(/^@/, "");
  return {
    postId: msgId,
    permalink: cleanHandle ? `https://t.me/${cleanHandle}/${msgId}` : null,
  };
}

// ============================================================================
// Official Meta WhatsApp Cloud API (Free 24h Service Replies / Free Tier)
// ============================================================================
export async function verifyWhatsAppCloudCredentials(params: {
  phoneNumberId: string;
  accessToken: string;
}): Promise<{
  id: string;
  displayPhoneNumber: string;
  verifiedName: string;
}> {
  const res = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(params.phoneNumberId.trim())}?fields=id,display_phone_number,verified_name,quality_rating`,
    {
      headers: { Authorization: `Bearer ${params.accessToken.trim()}` },
      signal: AbortSignal.timeout(12_000),
    }
  );
  const data = (await res.json()) as {
    id?: string;
    display_phone_number?: string;
    verified_name?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data.id) {
    throw new Error(
      data.error?.message ||
        "Could not verify WhatsApp Phone Number ID & Access Token with Meta Graph API."
    );
  }
  return {
    id: data.id,
    displayPhoneNumber: data.display_phone_number || data.id,
    verifiedName: data.verified_name || "WhatsApp Business",
  };
}

export async function sendWhatsAppCloudText(params: {
  phoneNumberId: string;
  accessToken: string;
  toPhone: string;
  text: string;
}): Promise<{ sent: boolean; messageId?: string; detail?: string }> {
  const cleanPhone = params.toPhone.replace(/\D/g, "");
  if (!cleanPhone || !params.text.trim()) {
    return { sent: false, detail: "Missing recipient phone number or text" };
  }
  const res = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(params.phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanPhone,
        type: "text",
        text: { body: params.text },
      }),
      signal: AbortSignal.timeout(12_000),
    }
  );
  const data = (await res.json()) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    return {
      sent: false,
      detail: data.error?.message || `WhatsApp Cloud API returned ${res.status}`,
    };
  }
  return { sent: true, messageId: data.messages?.[0]?.id };
}

export async function sendWhatsAppCloudImage(params: {
  phoneNumberId: string;
  accessToken: string;
  toPhone: string;
  imageUrl: string;
  caption: string;
}): Promise<{ sent: boolean; detail?: string }> {
  const cleanPhone = params.toPhone.replace(/\D/g, "");
  if (!cleanPhone || !isPublicHttpsImageUrl(params.imageUrl)) {
    return sendWhatsAppCloudText({
      phoneNumberId: params.phoneNumberId,
      accessToken: params.accessToken,
      toPhone: params.toPhone,
      text: params.caption,
    });
  }
  const res = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(params.phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanPhone,
        type: "image",
        image: {
          link: params.imageUrl,
          caption: params.caption.slice(0, 1024),
        },
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );
  if (res.ok) {
    return { sent: true };
  }
  return sendWhatsAppCloudText({
    phoneNumberId: params.phoneNumberId,
    accessToken: params.accessToken,
    toPhone: params.toPhone,
    text: params.caption,
  });
}

export function verifyMetaWebhookSignature(params: {
  rawBody: Buffer | string;
  signatureHeader: string | undefined;
  appSecret: string;
}): boolean {
  if (!params.signatureHeader) return false;
  const expected =
    "sha256=" +
    crypto
      .createHmac("sha256", params.appSecret)
      .update(params.rawBody)
      .digest("hex");
  const sigBuf = Buffer.from(params.signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export interface ParsedWhatsAppCloudInbound {
  phone: string;
  customerName: string;
  text: string;
}

export function parseWhatsAppCloudWebhookPayload(
  body: unknown
): ParsedWhatsAppCloudInbound[] {
  if (!body || typeof body !== "object") return [];
  const root = body as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          contacts?: Array<{
            wa_id?: string;
            profile?: { name?: string };
          }>;
          messages?: Array<{
            from?: string;
            type?: string;
            text?: { body?: string };
            image?: { caption?: string };
          }>;
        };
      }>;
    }>;
  };

  const results: ParsedWhatsAppCloudInbound[] = [];
  for (const entry of root.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value;
      if (!value?.messages?.length) continue;
      const contactMap = new Map<string, string>();
      for (const c of value.contacts || []) {
        if (c.wa_id && c.profile?.name) {
          contactMap.set(c.wa_id, c.profile.name);
        }
      }
      for (const msg of value.messages) {
        const from = (msg.from || "").replace(/\D/g, "");
        if (!from) continue;
        const text =
          msg.text?.body?.trim() || msg.image?.caption?.trim() || "";
        if (!text) continue;
        results.push({
          phone: `+${from}`,
          customerName: contactMap.get(msg.from || "") || `+${from}`,
          text,
        });
      }
    }
  }
  return results;
}

export function renderOAuthCallbackHtml(params: {
  ok: boolean;
  provider: "meta" | "linkedin";
  count?: number;
  message: string;
}): string {
  const safePayload = JSON.stringify({
    type: params.ok ? "OAUTH_AUTH_SUCCESS" : "OAUTH_AUTH_ERROR",
    provider: params.provider,
    count: params.count ?? 0,
    message: params.message,
  }).replace(/</g, "\\u003c");

  const safeText = params.message
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>MerchantHQ Connection</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; padding: 32px; color: #0f172a; background: #f8fafc; }
      .card { max-width: 420px; margin: 40px auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; }
    </style>
  </head>
  <body>
    <div class="card">
      <p>${safeText}</p>
      <p style="font-size: 13px; color: #64748b;">This window will close automatically.</p>
    </div>
    <script>
      (function () {
        var payload = ${safePayload};
        if (window.opener) {
          window.opener.postMessage(payload, "*");
          window.close();
        } else {
          window.location.href = "/chat/settings?tab=connections";
        }
      })();
    </script>
  </body>
</html>`;
}

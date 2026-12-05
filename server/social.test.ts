import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server.ts";
import { store } from "./store.ts";
import { buildCommercialAdPosterSvg } from "./poster-builder.ts";
import {
  createOAuthStateToken,
  decryptSecret,
  encryptSecret,
  isPublicHttpsImageUrl,
  normalizeTelegramChatId,
  parseWhatsAppCloudWebhookPayload,
  renderOAuthCallbackHtml,
  resolvePosterRasterBuffer,
  verifyMetaWebhookSignature,
  verifyOAuthStateToken,
} from "./social.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

async function startTestServer() {
  const app = createApp();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

async function signupTenant(baseUrl: string, email: string) {
  const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password: "Password123!",
      name: "Social Test Store",
    }),
  });
  assert.equal(regRes.status, 201);

  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password: "Password123!",
    }),
  });
  assert.equal(loginRes.status, 200);
  const tokens = (await loginRes.json()) as { access_token: string };

  const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(meRes.status, 200);
  const me = (await meRes.json()) as { id: string };
  return {
    access_token: tokens.access_token,
    tenant_id: me.id,
  };
}

test("encryptSecret and decryptSecret roundtrip and tamper protection", () => {
  const secret = "EAAG_super_secret_token_12345";
  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(encrypted.split(".").length, 3);
  assert.equal(decryptSecret(encrypted), secret);

  const tampered = encrypted.slice(0, -4) + "AAAA";
  assert.throws(() => decryptSecret(tampered));
});

test("OAuth state tokens are single-use and provider-scoped", () => {
  const state = createOAuthStateToken({
    tenantId: "tenant-abc",
    provider: "meta",
    origin: "https://example.run.app",
  });

  // Wrong provider rejected without consuming
  assert.equal(verifyOAuthStateToken(state, "linkedin"), null);

  // Valid first verification
  const payload = verifyOAuthStateToken(state, "meta");
  assert.ok(payload);
  assert.equal(payload.tenantId, "tenant-abc");
  assert.equal(payload.origin, "https://example.run.app");

  // Replay rejected
  assert.equal(verifyOAuthStateToken(state, "meta"), null);

  // Tampered rejected
  assert.equal(verifyOAuthStateToken(state + "x", "meta"), null);
});

test("social helper validators and Meta webhook HMAC verification", () => {
  assert.equal(normalizeTelegramChatId("mystore_deals"), "@mystore_deals");
  assert.equal(normalizeTelegramChatId("https://t.me/mystore_deals"), "@mystore_deals");
  assert.equal(normalizeTelegramChatId("-1001234567890"), "-1001234567890");

  assert.equal(isPublicHttpsImageUrl("https://my-app.run.app/api/v1/posters/p1/image.png"), true);
  assert.equal(isPublicHttpsImageUrl("http://localhost:3000/api/v1/posters/p1/image.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://127.0.0.1/img.png"), false);

  const appSecret = "meta_secret_key_test";
  const rawBody = JSON.stringify({ object: "whatsapp_business_account" });
  const sig =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  assert.equal(
    verifyMetaWebhookSignature({ rawBody, signatureHeader: sig, appSecret }),
    true
  );
  assert.equal(
    verifyMetaWebhookSignature({
      rawBody,
      signatureHeader: "sha256=" + "0".repeat(64),
      appSecret,
    }),
    false
  );

  const parsed = parseWhatsAppCloudWebhookPayload({
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ wa_id: "9779841000001", profile: { name: "Sita Rai" } }],
              messages: [
                {
                  from: "9779841000001",
                  type: "text",
                  text: { body: "Hi, 2 kg Basmati Rice please" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].phone, "+9779841000001");
  assert.equal(parsed[0].customerName, "Sita Rai");
  assert.equal(parsed[0].text, "Hi, 2 kg Basmati Rice please");

  const html = renderOAuthCallbackHtml({
    ok: true,
    provider: "meta",
    count: 2,
    message: 'Connected <script>alert("xss")</script>',
  });
  assert.equal(html.includes('<script>alert("xss")</script>'), false);
  assert.ok(html.includes("window.opener.postMessage"));
});

test("resolvePosterRasterBuffer converts SVG poster to valid PNG buffer", async () => {
  const svg = buildCommercialAdPosterSvg({
    productName: "Organic Honey",
    price: "NPR 1,200",
    headline: "Pure Wild Honey",
    subheadline: "Harvested fresh",
    badge: "FRESH",
    bullets: ["Raw", "Unfiltered", "Local"],
    cta: "ORDER NOW",
    theme: "amber",
    productImageDataUrl: null,
  });

  const raster = await resolvePosterRasterBuffer(
    {
      id: "svg-test-1",
      tenant_id: "t1",
      image_url: "/api/v1/posters/svg-test-1/image",
      image_caption: "Pure honey",
      created_at: new Date().toISOString(),
      svg_markup: svg,
    },
    ROOT_DIR
  );
  assert.ok(raster);
  assert.equal(raster.mimeType, "image/png");
  assert.equal(raster.ext, "png");
  // PNG magic bytes: 0x89 0x50 0x4E 0x47
  assert.deepEqual(Array.from(raster.buffer.subarray(0, 4)), [0x89, 0x50, 0x4e, 0x47]);

  // Reject path traversal
  const badPath = await resolvePosterRasterBuffer(
    {
      id: "bad-1",
      tenant_id: "t1",
      image_url: "/src/assets/images/../../package.json",
      image_caption: "x",
      created_at: new Date().toISOString(),
    },
    ROOT_DIR
  );
  assert.equal(badPath, null);
});

test("Social API routes, poster PNG endpoint, campaign scheduling, and free WhatsApp modes", async () => {
  const srv = await startTestServer();
  try {
    const auth = await signupTenant(
      srv.baseUrl,
      `social-${Date.now()}@example.com`
    );
    const headers = {
      Authorization: `Bearer ${auth.access_token}`,
      "Content-Type": "application/json",
    };

    // 1. Seeded SVG poster renders as crisp PNG on /image.png
    const poster = store.createPoster(auth.tenant_id, {
      caption: "Weekend Sale on Silk Kurti",
      svgMarkup: buildCommercialAdPosterSvg({
        productName: "Silk Kurti",
        price: "NPR 2,400",
        headline: "Festive Drop",
        subheadline: "Limited stock",
        badge: "NEW",
        bullets: ["Breathable", "Handcrafted", "Free delivery"],
        cta: "BUY NOW",
        theme: "mint",
      }),
    });

    const pngRes = await fetch(
      `${srv.baseUrl}/api/v1/posters/${poster.id}/image.png`
    );
    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.headers.get("content-type"), "image/png");
    const pngBytes = new Uint8Array(await pngRes.arrayBuffer());
    assert.deepEqual(Array.from(pngBytes.subarray(0, 4)), [0x89, 0x50, 0x4e, 0x47]);

    const invalidIdRes = await fetch(
      `${srv.baseUrl}/api/v1/posters/bad!id/image.png`
    );
    assert.equal(invalidIdRes.status, 400);

    // 2. Social accounts & OAuth URL checks
    const accRes = await fetch(`${srv.baseUrl}/api/v1/social/accounts`, {
      headers,
    });
    assert.equal(accRes.status, 200);
    const accBody = (await accRes.json()) as {
      accounts: unknown[];
      availability: { telegram_ready: boolean };
      callback_urls: { meta: string; linkedin: string; whatsapp_cloud_webhook: string };
    };
    assert.equal(accBody.availability.telegram_ready, true);
    assert.ok(accBody.callback_urls.meta.endsWith("/api/v1/social/meta/callback"));
    assert.ok(accBody.callback_urls.linkedin.endsWith("/api/v1/social/linkedin/callback"));

    const metaUrlRes = await fetch(`${srv.baseUrl}/api/v1/social/meta/auth-url`, {
      headers,
    });
    assert.equal(metaUrlRes.status, 200);
    const metaUrlData = (await metaUrlRes.json()) as {
      configured: boolean;
      redirect_uri: string;
    };
    assert.ok(metaUrlData.redirect_uri.endsWith("/api/v1/social/meta/callback"));

    // 3. Free WhatsApp Store Link setup
    const badWa = await fetch(`${srv.baseUrl}/api/v1/whatsapp/free-link`, {
      method: "POST",
      headers,
      body: JSON.stringify({ business_phone: "123" }),
    });
    assert.equal(badWa.status, 400);

    const goodWa = await fetch(`${srv.baseUrl}/api/v1/whatsapp/free-link`, {
      method: "POST",
      headers,
      body: JSON.stringify({ business_phone: "+9779841009999" }),
    });
    assert.equal(goodWa.status, 200);
    const waBody = (await goodWa.json()) as Record<string, unknown>;
    assert.equal(waBody.is_connected, true);
    assert.equal(waBody.mode, "free_link");
    assert.equal(waBody.business_phone, "+9779841009999");
    assert.equal("cloud_encrypted_token" in waBody, false);

    // 4. WhatsApp Cloud API Webhook GET challenge verification
    const verifyOk = await fetch(
      `${srv.baseUrl}/api/v1/whatsapp/cloud-webhook/${auth.tenant_id}?hub.mode=subscribe&hub.verify_token=merchanthq-${auth.tenant_id.slice(0, 8)}&hub.challenge=CHALLENGE_99`
    );
    assert.equal(verifyOk.status, 200);
    assert.equal(await verifyOk.text(), "CHALLENGE_99");

    const verifyFail = await fetch(
      `${srv.baseUrl}/api/v1/whatsapp/cloud-webhook/${auth.tenant_id}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=X`
    );
    assert.equal(verifyFail.status, 403);

    // 5. WhatsApp Cloud API Webhook POST signature enforcement when META_APP_SECRET is set
    const prevMetaSecret = process.env.META_APP_SECRET;
    process.env.META_APP_SECRET = "test_meta_app_secret";
    try {
      const payload = JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  contacts: [{ wa_id: "9779800001122", profile: { name: "Hari K" } }],
                  messages: [
                    {
                      from: "9779800001122",
                      type: "text",
                      text: { body: "Do you have Basmati Rice?" },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      const unauthWebhook = await fetch(
        `${srv.baseUrl}/api/v1/whatsapp/cloud-webhook/${auth.tenant_id}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
        }
      );
      assert.equal(unauthWebhook.status, 401);

      const validSig =
        "sha256=" +
        crypto
          .createHmac("sha256", "test_meta_app_secret")
          .update(payload)
          .digest("hex");
      const validWebhook = await fetch(
        `${srv.baseUrl}/api/v1/whatsapp/cloud-webhook/${auth.tenant_id}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-hub-signature-256": validSig,
          },
          body: payload,
        }
      );
      assert.equal(validWebhook.status, 200);
      const webhookResp = (await validWebhook.json()) as {
        received: boolean;
        processed: number;
      };
      assert.equal(webhookResp.received, true);
      assert.equal(webhookResp.processed, 1);
    } finally {
      if (prevMetaSecret === undefined) {
        delete process.env.META_APP_SECRET;
      } else {
        process.env.META_APP_SECRET = prevMetaSecret;
      }
    }

    // 6. Schedule a real Social Post Job for connected account & verify CTA link + no secrets leaked
    const savedAcc = store.upsertSocialAccount(auth.tenant_id, {
      platform: "telegram",
      external_account_id: "-100999888777",
      account_name: "Test Store Deals",
      handle: "@test_store_deals",
      encrypted_access_token: encryptSecret("fake-bot-token"),
      scopes: ["bot"],
    });

    const accAfter = await fetch(`${srv.baseUrl}/api/v1/social/accounts`, {
      headers,
    });
    const accAfterBody = (await accAfter.json()) as {
      accounts: Array<Record<string, unknown>>;
    };
    assert.equal(accAfterBody.accounts.length, 1);
    assert.equal("encrypted_access_token" in accAfterBody.accounts[0], false);

    const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const pubRes = await fetch(`${srv.baseUrl}/api/v1/social/publish`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        poster_id: poster.id,
        account_ids: [savedAcc.id],
        caption: "Flash Festive Offer!",
        include_whatsapp_cta: true,
        scheduled_for: futureIso,
      }),
    });
    assert.equal(pubRes.status, 201);
    const pubBody = (await pubRes.json()) as {
      queued_count: number;
      published_count: number;
      jobs: Array<{ id: string; caption: string; status: string }>;
    };
    assert.equal(pubBody.queued_count, 1);
    assert.equal(pubBody.published_count, 0);
    assert.equal(pubBody.jobs[0].status, "queued");
    assert.ok(pubBody.jobs[0].caption.includes("https://wa.me/9779841009999"));

    // Delete job
    const delJobRes = await fetch(
      `${srv.baseUrl}/api/v1/social/jobs/${pubBody.jobs[0].id}`,
      { method: "DELETE", headers }
    );
    assert.equal(delJobRes.status, 200);
  } finally {
    await srv.close();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { createApp, processWhatsAppIncomingTurn } from "../server.ts";
import { parseEvolutionWebhookPayload } from "./evolution.ts";
import { store } from "./store.ts";

test("WhatsApp payment settings, QR generation, and screenshot verification workflow", async () => {
  const app = createApp();
  const server = app.listen(0);
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const email = `pay-flow-${Date.now()}@example.com`;
  const password = "Password123!";
  let createdTenantId: string | null = null;

  try {
    // Register & login
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name: "Patan Fresh Mart" }),
    });
    assert.equal(regRes.status, 201);

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginRes.status, 200);
    const { access_token } = (await loginRes.json()) as {
      access_token: string;
    };
    const authHeader = { Authorization: `Bearer ${access_token}` };

    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: authHeader,
    });
    const me = (await meRes.json()) as { id: string };
    createdTenantId = me.id;

    // 1. Disabling all payment methods returns 400
    const badPatchRes = await fetch(`${baseUrl}/api/v1/payments/settings`, {
      method: "PATCH",
      headers: { ...authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        cod_enabled: false,
        esewa_enabled: false,
        khalti_enabled: false,
      }),
    });
    assert.equal(badPatchRes.status, 400);

    // 2. Disable Khalti, keep COD + eSewa enabled, verify QR endpoint returns SVG
    const patchRes = await fetch(`${baseUrl}/api/v1/payments/settings`, {
      method: "PATCH",
      headers: { ...authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        cod_enabled: true,
        esewa_enabled: true,
        khalti_enabled: false,
        esewa_account_label: "Patan Fresh eSewa",
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = (await patchRes.json()) as {
      active_methods: string[];
      payment_methods: { khalti_enabled: boolean; esewa_account_label: string };
    };
    assert.deepEqual(patchJson.active_methods, ["COD", "eSewa"]);
    assert.equal(patchJson.payment_methods.khalti_enabled, false);
    assert.equal(
      patchJson.payment_methods.esewa_account_label,
      "Patan Fresh eSewa"
    );

    const qrRes = await fetch(
      `${baseUrl}/api/v1/payments/qr/${createdTenantId}/esewa`
    );
    assert.equal(qrRes.status, 200);
    assert.ok(qrRes.headers.get("content-type")?.includes("image/svg+xml"));
    const qrSvg = await qrRes.text();
    assert.ok(qrSvg.includes("eSewa Merchant QR"));

    // 3. Create customer thread with phone & location + cart items
    const threadRes = await fetch(`${baseUrl}/api/v1/whatsapp/threads`, {
      method: "POST",
      headers: { ...authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "Asha Thapa",
        phone: "+977 9841009988",
        location: "Jhamsikhel, Lalitpur",
      }),
    });
    assert.equal(threadRes.status, 201);
    const thread = (await threadRes.json()) as { id: string };

    // Add 2kg Rice via message
    const orderMsgRes = await fetch(
      `${baseUrl}/api/v1/whatsapp/threads/${thread.id}/message`,
      {
        method: "POST",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({
          sender: "customer",
          text: "2kg rice",
        }),
      }
    );
    assert.equal(orderMsgRes.status, 200);
    const orderTurn = (await orderMsgRes.json()) as {
      thread: {
        draft_items: Array<{ line_total: number }>;
      };
    };
    assert.ok(orderTurn.thread.draft_items.length >= 1);
    const expectedTotal = orderTurn.thread.draft_items.reduce(
      (sum, item) => sum + item.line_total,
      0
    );
    assert.ok(expectedTotal > 0);

    // 4. Customer tries disabled method Khalti -> AI says Khalti not active and lists COD / eSewa
    const khaltiTurn = await processWhatsAppIncomingTurn({
      tenantId: createdTenantId,
      threadId: thread.id,
      text: "pay with khalti",
    });
    assert.ok(khaltiTurn);
    assert.equal(khaltiTurn.finalized_invoice, null);
    assert.equal(khaltiTurn.ai_message?.attachment_kind, undefined);
    assert.ok(khaltiTurn.ai_message?.text.includes("eSewa"));

    // 5. Customer chooses active method eSewa -> AI sends QR and sets awaiting_screenshot
    const esewaTurn = await processWhatsAppIncomingTurn({
      tenantId: createdTenantId,
      threadId: thread.id,
      text: "ok pay with esewa",
    });
    assert.ok(esewaTurn);
    assert.equal(esewaTurn.finalized_invoice, null);
    assert.equal(esewaTurn.thread.payment_status, "awaiting_screenshot");
    assert.equal(esewaTurn.thread.selected_payment_method, "eSewa");
    assert.equal(esewaTurn.ai_message?.attachment_kind, "payment_qr");
    assert.ok(esewaTurn.ai_message?.image_url);

    // 6. Mismatched screenshot amount -> rejected, not finalized
    const wrongShotTurn = await processWhatsAppIncomingTurn({
      tenantId: createdTenantId,
      threadId: thread.id,
      text: "paid",
      image: { data: "ZmFrZXNjcmVlbnNob3Q=", mimeType: "image/png" },
      screenshotVerifier: async () => ({
        verified: false,
        method: "eSewa",
        detected_amount_npr: 50,
        reference_id: "ESW-WRONG",
        confidence: "high",
        reason: `Paid amount NPR 50 does not match NPR ${expectedTotal}.`,
      }),
    });
    assert.ok(wrongShotTurn);
    assert.equal(wrongShotTurn.finalized_invoice, null);
    assert.equal(wrongShotTurn.payment_verification?.verified, false);
    assert.notEqual(wrongShotTurn.thread.status, "completed");

    // 7. Verified screenshot matching exact NPR total -> completes order & marks Paid invoice
    const validShotTurn = await processWhatsAppIncomingTurn({
      tenantId: createdTenantId,
      threadId: thread.id,
      text: "here is payment screenshot",
      image: { data: "dmFsaWRzY3JlZW5zaG90", mimeType: "image/png" },
      screenshotVerifier: async () => ({
        verified: true,
        method: "eSewa",
        detected_amount_npr: expectedTotal,
        reference_id: "ESW-998877",
        confidence: "high",
        reason: "Payment verified for full order total.",
      }),
    });
    assert.ok(validShotTurn);
    assert.ok(validShotTurn.finalized_invoice);
    assert.equal(validShotTurn.thread.status, "completed");
    assert.equal(validShotTurn.thread.payment_status, "verified");
    assert.equal(validShotTurn.thread.verified_payment_ref, "ESW-998877");
    assert.equal(validShotTurn.finalized_invoice?.payment_status, "Paid");
    assert.equal(
      validShotTurn.finalized_invoice?.payment_reference,
      "ESW-998877"
    );
  } finally {
    if (createdTenantId) {
      store.tenants.delete(createdTenantId);
    }
    server.closeAllConnections?.();
    server.close();
  }
});

test("parseEvolutionWebhookPayload extracts incoming imageMessage base64 payment screenshots", () => {
  const parsed = parseEvolutionWebhookPayload({
    event: "messages.upsert",
    instance: "merchanthq-demo",
    data: {
      key: {
        remoteJid: "9779841009988@s.whatsapp.net",
        fromMe: false,
      },
      pushName: "Sita Rai",
      message: {
        imageMessage: {
          caption: "eSewa payment done",
          mimetype: "image/png; codecs=vp8",
        },
      },
      base64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    },
  });

  assert.equal(parsed.kind, "message");
  if (parsed.kind === "message") {
    assert.equal(parsed.customerName, "Sita Rai");
    assert.equal(parsed.text, "eSewa payment done");
    assert.equal(parsed.imageMimeType, "image/png");
    assert.ok(parsed.imageBase64 && parsed.imageBase64.length > 20);
  }
});

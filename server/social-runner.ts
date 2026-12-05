import {
  getEvolutionConfig,
  getTenantInstanceName,
  sendEvolutionMediaMessage,
  sendEvolutionTextMessage,
} from "./evolution.ts";
import {
  decryptSecret,
  publishToFacebookPage,
  publishToInstagram,
  publishToLinkedIn,
  publishToTelegramChannel,
  resolvePosterRasterBuffer,
  sendWhatsAppCloudImage,
  sendWhatsAppCloudText,
} from "./social.ts";
import { store } from "./store.ts";
import type { SocialPostJobRecord } from "./types.ts";

export async function executeSocialPostJob(params: {
  tenantId: string;
  jobId: string;
  publicOrigin: string;
  rootDir: string;
}): Promise<SocialPostJobRecord | null> {
  const job = store
    .getSocialPostJobs(params.tenantId)
    .find((j) => j.id === params.jobId);
  if (!job) return null;

  const account = store
    .getSocialAccounts(params.tenantId)
    .find((a) => a.id === job.social_account_id);
  if (!account) {
    return store.updateSocialPostJob(params.tenantId, job.id, {
      status: "failed",
      error_message: "Connected social account was removed before publishing.",
    });
  }

  const poster = store.posters.get(job.poster_id);
  if (!poster || poster.tenant_id !== params.tenantId) {
    return store.updateSocialPostJob(params.tenantId, job.id, {
      status: "failed",
      error_message: "Campaign poster was deleted before publishing.",
    });
  }

  store.updateSocialPostJob(params.tenantId, job.id, {
    status: "publishing",
    error_message: null,
  });

  try {
    const accessToken = decryptSecret(account.encrypted_access_token);
    const raster = await resolvePosterRasterBuffer(poster, params.rootDir);
    if (!raster) {
      throw new Error("Could not render raster PNG/JPEG image for this poster.");
    }

    const publicImageUrl = `${params.publicOrigin.replace(/\/+$/, "")}/api/v1/posters/${encodeURIComponent(poster.id)}/image.png`;

    let result: { postId: string; permalink: string | null };
    switch (account.platform) {
      case "facebook_page":
        result = await publishToFacebookPage({
          pageId: account.external_account_id,
          pageAccessToken: accessToken,
          caption: job.caption,
          imageBuffer: raster.buffer,
          mimeType: raster.mimeType,
          ext: raster.ext,
        });
        break;
      case "instagram":
        result = await publishToInstagram({
          igUserId: account.external_account_id,
          accessToken,
          caption: job.caption,
          publicImageUrl,
        });
        break;
      case "linkedin":
        result = await publishToLinkedIn({
          personSub: account.external_account_id,
          accessToken,
          caption: job.caption,
          imageBuffer: raster.buffer,
          mimeType: raster.mimeType,
        });
        break;
      case "telegram":
        result = await publishToTelegramChannel({
          botToken: accessToken,
          chatId: account.external_account_id,
          caption: job.caption,
          imageBuffer: raster.buffer,
          mimeType: raster.mimeType,
          ext: raster.ext,
          channelUsername: account.handle,
        });
        break;
      default:
        throw new Error(`Unsupported platform: ${account.platform}`);
    }

    return store.updateSocialPostJob(params.tenantId, job.id, {
      status: "published",
      external_post_id: result.postId,
      external_permalink: result.permalink,
      published_at: new Date().toISOString(),
      error_message: null,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to publish social campaign";
    return store.updateSocialPostJob(params.tenantId, job.id, {
      status: "failed",
      error_message: message,
    });
  }
}

export async function runDueSocialJobs(
  defaultOrigin: string,
  rootDir: string
): Promise<number> {
  const due = store.getDueScheduledSocialJobs();
  let processed = 0;
  for (const job of due) {
    await executeSocialPostJob({
      tenantId: job.tenant_id,
      jobId: job.id,
      publicOrigin: defaultOrigin,
      rootDir,
    });
    processed += 1;
  }
  return processed;
}

export async function dispatchTenantWhatsAppMessage(params: {
  tenantId: string;
  phone: string;
  text: string;
  mediaUrl?: string | null;
  fileName?: string;
}): Promise<{ sent: boolean; detail?: string }> {
  const waState = store.whatsappByTenant.get(params.tenantId);
  if (!waState?.is_connected || !params.phone) {
    return { sent: false };
  }

  if (
    waState.mode === "cloud_api" &&
    waState.cloud_phone_number_id &&
    waState.cloud_encrypted_token
  ) {
    try {
      const accessToken = decryptSecret(waState.cloud_encrypted_token);
      if (params.mediaUrl) {
        return await sendWhatsAppCloudImage({
          phoneNumberId: waState.cloud_phone_number_id,
          accessToken,
          toPhone: params.phone,
          imageUrl: params.mediaUrl,
          caption: params.text,
        });
      }
      return await sendWhatsAppCloudText({
        phoneNumberId: waState.cloud_phone_number_id,
        accessToken,
        toPhone: params.phone,
        text: params.text,
      });
    } catch (err) {
      return {
        sent: false,
        detail:
          err instanceof Error ? err.message : "WhatsApp Cloud API send failed",
      };
    }
  }

  const evoConfig = getEvolutionConfig();
  if (evoConfig && waState.mode !== "free_link") {
    if (params.mediaUrl) {
      return sendEvolutionMediaMessage(evoConfig, {
        instanceName:
          waState.instance_name || getTenantInstanceName(params.tenantId),
        number: params.phone,
        media: params.mediaUrl,
        caption: params.text,
        fileName: params.fileName || "payment-qr.png",
      }).catch(() => ({ sent: false, detail: "Evolution sendMedia failed" }));
    }
    return sendEvolutionTextMessage(evoConfig, {
      instanceName:
        waState.instance_name || getTenantInstanceName(params.tenantId),
      number: params.phone,
      text: params.text,
    }).catch(() => ({ sent: false, detail: "Evolution send failed" }));
  }

  return { sent: false };
}

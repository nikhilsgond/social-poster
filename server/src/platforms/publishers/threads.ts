// server/src/platforms/publishers/threads.ts
// Real Threads publisher.
// Uses the Threads Graph API client to publish text, image, video, carousel
// and poll posts. Any of them can be a reply (reply_to_id).
// The Threads client (src/lib/threads.ts) is completely isolated from the
// Facebook and Instagram clients — separate host, endpoints, tokens, and errors.
// Respects the existing scheduled_at scheduling semantics.
// Never logs the access token.

import type { Post } from "../../types";
import type { PlatformPublisher, PublishResult } from "./interface";
import { ThreadsGraphClient, type ThreadsMediaType } from "../../lib/threads";
import { logInfo, logError, logWarn } from "../../lib/logger";
import { getContentTypeCapability, validatePlatformPostCapability } from "../../platform-capabilities";

const PUBLISH_RETRY_DELAYS_MS = [5000, 10000, 20000] as const;
const VIDEO_PUBLISH_RETRY_DELAYS_MS = [20000, 30000, 45000, 60000] as const;

// ── Threads media_type mapping ──
function mapToThreadsMediaType(contentType: string | undefined): ThreadsMediaType {
  const capability = getContentTypeCapability("th", contentType);
  if (!capability) throw new Error(`Unsupported Threads content type: ${contentType || "(empty)"}`);
  return capability.backendType as ThreadsMediaType;
}

const POLL_OPTION_KEYS = ["option_a", "option_b", "option_c", "option_d"] as const;

// A reply targets either a raw Threads media ID or a planner Threads post that
// must already be published (the due worker publishes earlier posts first).
async function resolveReplyToId(post: Post): Promise<string | undefined> {
  if (post.replyToId) return post.replyToId.trim();
  if (!post.replyToPostId) return undefined;
  const { getPostById } = await import("../../posts");
  const parent = await getPostById(post.replyToPostId);
  if (!parent || parent.platform !== "th") throw new Error("Reply parent Threads post was not found.");
  if (parent.status !== "published" || !parent.platformPostId) {
    throw new Error("Reply parent Threads post is not published yet.");
  }
  return parent.platformPostId;
}

export class ThreadsPublisher implements PlatformPublisher {
  private client: ThreadsGraphClient;

  constructor(userId: string, accessToken: string) {
    this.client = new ThreadsGraphClient({ userId, accessToken });
  }

  async publish(post: Post): Promise<PublishResult> {
    logInfo(`Threads publish received`, { postId: post.id, platform: post.platform });

    const validation = validatePlatformPostCapability(post);
    if (validation.errors.length > 0) {
      const error = validation.errors.join(" ");
      logError("Threads publish validation failed", { postId: post.id, error });
      return { success: false, error };
    }

    const scheduledAt = post.scheduledAt;
    const isScheduled = scheduledAt && new Date(scheduledAt) > new Date();

    if (isScheduled) {
      logInfo(`Threads post ${post.id} is scheduled for ${scheduledAt} — not yet due`);
      return { success: false, error: "Post is scheduled and not yet due", isScheduled: true };
    }

    try {
      // Determine content type — map Social Planner contentType to Threads API media_type
      const threadsMediaType = mapToThreadsMediaType(post.contentType);
      const caption = post.caption || post.content || "";
      const extraParams: Record<string, string> = {};
      const replyToId = await resolveReplyToId(post);
      if (replyToId) extraParams.reply_to_id = replyToId;
      if (validation.canonicalContentType === "Poll") {
        extraParams.poll_attachment = JSON.stringify(Object.fromEntries(
          (post.pollOptions || []).map((option, index) => [POLL_OPTION_KEYS[index], option.trim()]),
        ));
      }

      // Carousel: one item container per image, in order, then the parent.
      if (threadsMediaType === "CAROUSEL") {
        const children: string[] = [];
        for (const imageUrl of post.mediaUrls || []) {
          const item = await this.client.createMediaContainer("", imageUrl, "IMAGE", { is_carousel_item: "true" });
          if (!item.success || !item.containerId) {
            logError("Threads carousel item creation failed", { postId: post.id, error: item.error });
            return { success: false, error: item.error || "Carousel item container creation failed" };
          }
          children.push(item.containerId);
        }
        extraParams.children = children.join(",");
      }

      // Step 1: Create media container
      const containerResult = await this.client.createMediaContainer(
        caption,
        threadsMediaType === "CAROUSEL" ? undefined : post.mediaUrl ?? undefined,
        threadsMediaType,
        extraParams
      );

      if (!containerResult.success || !containerResult.containerId) {
        logError("Threads container creation failed", { error: containerResult.error });
        return { success: false, error: containerResult.error || "Container creation failed" };
      }

      logInfo(`Threads container created`, { containerId: containerResult.containerId });

      // Step 2: Publish the existing container. A newly created container may
      // not yet be visible to the publish endpoint; never recreate it on retry.
      const containerId = containerResult.containerId;
      const isVideo = threadsMediaType === "VIDEO";
      const retryDelays = isVideo ? VIDEO_PUBLISH_RETRY_DELAYS_MS : PUBLISH_RETRY_DELAYS_MS;
      let publishResult = await this.client.publishContainer(containerId);

      for (const [retryIndex, retryInMs] of retryDelays.entries()) {
        if (publishResult.success || !publishResult.containerNotReady) break;

        logWarn(isVideo
          ? `Threads video container not ready; retrying same container in ${retryInMs / 1000}s (attempt ${retryIndex + 1}/${retryDelays.length})`
          : "Threads container not ready; retrying publish", {
          postId: post.id,
          containerId,
          attempt: retryIndex + 1,
          retryInMs,
        });
        await new Promise<void>((resolve) => setTimeout(resolve, retryInMs));
        publishResult = await this.client.publishContainer(containerId);
      }

      if (publishResult.success) {
        logInfo(`Threads publish successful`, {
          postId: post.id,
          platformPostId: publishResult.postId,
          permalink: publishResult.permalink,
        });
      } else {
        logError(`Threads publish failed`, { postId: post.id, error: publishResult.error });
      }

      return {
        success: publishResult.success,
        platformPostId: publishResult.postId ?? null,
        socialUrl: publishResult.permalink ?? null,
        error: publishResult.error ?? null,
      };
    } catch (err: any) {
      logError(`Threads publish exception`, { postId: post.id, error: err.message });
      return { success: false, error: err.message || "Threads publish failed" };
    }
  }
}

// ── Singleton ──

let threadsInstance: ThreadsPublisher | null = null;

export function getThreadsPublisher(
  userId?: string,
  accessToken?: string
): ThreadsPublisher {
  if (!threadsInstance && userId && accessToken) {
    threadsInstance = new ThreadsPublisher(userId, accessToken);
  }
  if (!threadsInstance) {
    throw new Error(
      "Threads publisher not configured. Provide userId and accessToken."
    );
  }
  return threadsInstance;
}

export function resetThreadsInstance(): void {
  threadsInstance = null;
}

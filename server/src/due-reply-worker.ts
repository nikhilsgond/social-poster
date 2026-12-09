import { logError, logInfo } from "./lib/logger";
import {
  claimDueReply,
  failScheduledReply,
  getDueReplies,
  markReplyFailed,
  markReplyPublished,
  resolveReplyParent,
} from "./replies";
import { routeReply } from "./platforms/router";

export interface DueReplyWorkerResult {
  due: number;
  published: number;
  failed: number;
  waiting: number;
}

// Runs after the due-post worker, so a parent published in this tick can be
// replied to in the same tick. Replies whose parent is not live yet stay
// scheduled and are retried on the next tick.
export async function runDueReplyWorker(): Promise<DueReplyWorkerResult> {
  const dueReplies = await getDueReplies();
  let published = 0;
  let failed = 0;
  let waiting = 0;

  for (const reply of dueReplies) {
    try {
      const parent = await resolveReplyParent(reply);
      if (parent.error) {
        if (await failScheduledReply(reply.id, parent.error)) failed += 1;
        continue;
      }
      if (!parent.platformPostId) {
        waiting += 1;
        continue;
      }

      const claimed = await claimDueReply(reply.id);
      if (!claimed) continue;

      const result = await routeReply(claimed, parent.platformPostId);
      if (result.success && result.platformPostId) {
        await markReplyPublished(claimed.id, result.platformPostId, result.socialUrl ?? "");
        published += 1;
      } else {
        await markReplyFailed(claimed.id, result.error || "Publish returned no platform post ID");
        failed += 1;
      }
    } catch (err: any) {
      const message = err?.message || "Unexpected reply publishing error";
      logError("Unexpected due-reply publishing error", { replyId: reply.id, error: message });
      await markReplyFailed(reply.id, message).catch(() => null);
      failed += 1;
    }
  }

  const summary = { due: dueReplies.length, published, failed, waiting };
  logInfo("Due-reply worker finished", { ...summary });
  return summary;
}

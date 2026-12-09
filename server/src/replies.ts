// server/src/replies.ts
// Scheduled replies (public.post_replies). A reply targets a planner post, another
// planner reply, or a raw platform ID, and is only published once that parent
// has a platform post ID.

import { supabaseServer } from "./lib/supabase";
import { DatabaseError } from "./lib/errors";
import { normalizeRow } from "./posts";
import type { Post } from "./types";

export interface PostReply extends Post {
  replyToPostId: string | null;
  replyToReplyId: string | null;
  replyToId: string | null;
}

function toReply(row: any): PostReply {
  return {
    ...normalizeRow(row),
    replyToPostId: row.reply_to_post_id ?? null,
    replyToReplyId: row.reply_to_reply_id ?? null,
    replyToId: row.reply_to_id ?? null,
  };
}

export async function getDueReplies(): Promise<PostReply[]> {
  const { data, error } = await supabaseServer
    .from("post_replies")
    .select("*")
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString())
    .order("scheduled_at", { ascending: true });
  if (error) throw new DatabaseError(error.message);
  return (data || []).map(toReply);
}

// The parent's platform ID once it is live, an error when it never will be,
// or neither while it is still waiting to be published.
export async function resolveReplyParent(reply: PostReply): Promise<{ platformPostId?: string; error?: string }> {
  if (reply.replyToId?.trim()) return { platformPostId: reply.replyToId.trim() };
  const table = reply.replyToPostId ? "posts" : "post_replies";
  const { data: parent, error } = await supabaseServer
    .from(table)
    .select("platform, status, platform_post_id, scheduled_at")
    .eq("id", reply.replyToPostId || reply.replyToReplyId)
    .maybeSingle();
  if (error) throw new DatabaseError(error.message);
  if (!parent) return { error: "Reply parent was not found." };
  if (parent.platform !== reply.platform) return { error: "Reply parent is on a different platform." };
  if (parent.status === "failed") return { error: "Reply parent failed to publish." };
  // Natively scheduled parents (Facebook) hold their ID while still "scheduled".
  const live = parent.status === "published"
    || (parent.status === "scheduled" && parent.scheduled_at && new Date(parent.scheduled_at) <= new Date());
  return live && parent.platform_post_id ? { platformPostId: parent.platform_post_id } : {};
}

async function updateReply(id: string, fromStatus: Post["status"], changes: Record<string, unknown>): Promise<PostReply | null> {
  const { data, error } = await supabaseServer
    .from("post_replies")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", fromStatus)
    .select()
    .maybeSingle();
  if (error) throw new DatabaseError(error.message);
  return data ? toReply(data) : null;
}

// Atomic claim: only one worker can move a reply out of "scheduled".
export const claimDueReply = (id: string) => updateReply(id, "scheduled", { status: "publishing", error_message: null });

export const failScheduledReply = (id: string, message: string) =>
  updateReply(id, "scheduled", { status: "failed", error_message: message });

export const markReplyPublished = (id: string, platformPostId: string, socialUrl: string) =>
  updateReply(id, "publishing", {
    status: "published",
    platform_post_id: platformPostId,
    social_url: socialUrl,
    published_at: new Date().toISOString(),
    error_message: null,
  });

export const markReplyFailed = (id: string, message: string) =>
  updateReply(id, "publishing", { status: "failed", error_message: message });

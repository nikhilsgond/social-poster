// Edit-post form schema: liberal on input (trims, adds https://), strict on output.
import { z } from "zod";
import type { Platform, Post, PostStatus } from "../types/post";

export const POST_STATUSES = ["draft", "scheduled", "publishing", "published", "failed"] as const satisfies readonly PostStatus[];

/** Accepts "example.com/a.jpg" or "https://…"; returns a full http(s) URL or "". */
export function normalizeUrl(input: string): string {
  const text = input.trim();
  if (!text) return "";
  return /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text.replace(/^\/+/, "")}`;
}

const optionalText = z.string().transform((value) => value.trim());

export const postFormSchema = z.object({
  platform: z.enum(["yt", "ig", "fb", "th", "li", "x"]),
  contentType: z.string().trim().min(1, "Choose a content type."),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date, e.g. 7 Dec 2026."),
  time: z.string().trim().refine((value) => !value || /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value), "Use 24-hour time, e.g. 14:30."),
  title: optionalText,
  topic: optionalText,
  text: optionalText,
  mediaUrl: z.string().transform(normalizeUrl).refine((value) => {
    if (!value) return true;
    try { return /^https?:$/.test(new URL(value).protocol); } catch { return false; }
  }, "Enter a web address (http or https)."),
  status: z.enum(POST_STATUSES),
});

export type PostFormInput = z.input<typeof postFormSchema>;
export type PostFormValues = z.output<typeof postFormSchema>;

/** Which Post field holds the main text for a platform (falls back to caption for imported posts). */
export function textFieldFor(platform: Platform, post?: Partial<Post>): "caption" | "content" | "description" {
  if (platform === "ig") return "caption";
  if (platform === "yt") return "description";
  return post?.caption && !post?.content ? "caption" : "content";
}

export function postToFormValues(post: Post): PostFormInput {
  const textKey = textFieldFor(post.platform, post);
  return {
    platform: post.platform,
    contentType: post.contentType || "",
    date: post.date || "",
    time: (post.time || "").slice(0, 5),
    title: post.title || "",
    topic: post.topic || "",
    text: post[textKey] || "",
    mediaUrl: post.mediaUrl || "",
    status: post.status,
  };
}

export function formValuesToChanges(values: PostFormValues, original: Post): Partial<Post> {
  const textKey = textFieldFor(values.platform, values.platform === original.platform ? original : undefined);
  return {
    platform: values.platform,
    contentType: values.contentType,
    date: values.date,
    time: values.time,
    title: values.platform === "yt" ? values.title || undefined : original.title,
    topic: values.platform === "yt" ? original.topic : values.topic || undefined,
    caption: textKey === "caption" ? values.text || undefined : original.caption,
    content: textKey === "content" ? values.text || undefined : original.content,
    description: textKey === "description" ? values.text || undefined : original.description,
    mediaUrl: values.mediaUrl || null,
    status: values.status,
  };
}

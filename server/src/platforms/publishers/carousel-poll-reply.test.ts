import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { ThreadsPublisher } from "./threads";
import { InstagramPublisher } from "./instagram";
import { validatePlatformPostCapability } from "../../platform-capabilities";
import type { Post } from "../../types";

const base: Post = { id: "p1", platform: "th", contentType: "Text", date: "2020-01-01", time: "09:30", status: "publishing" };
const images = ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"];

// Records every request; container IDs are c1, c2, ... in call order.
function mockMeta(t: TestContext) {
  const calls: { url: URL; body: Record<string, string> }[] = [];
  let next = 0;
  t.mock.method(globalThis, "fetch", async (input: string | URL, options: RequestInit = {}) => {
    const url = new URL(String(input));
    const body = options.body ? JSON.parse(String(options.body)) : Object.fromEntries(url.searchParams);
    calls.push({ url, body });
    if (options.method === "GET") return Response.json({ status_code: "FINISHED" });
    if (/(threads_publish|media_publish)$/.test(url.pathname)) return Response.json({ id: "published", permalink: "https://example/p" });
    return Response.json({ id: `c${++next}` });
  });
  for (const level of ["log", "warn", "error"] as const) t.mock.method(console, level, () => {});
  return calls;
}

test("Threads Poll sends poll_attachment on a TEXT container", async (t) => {
  const calls = mockMeta(t);
  const result = await new ThreadsPublisher("u", "token").publish({ ...base, contentType: "Poll", content: "Best?", pollOptions: ["Tea", " Coffee "] });
  assert.equal(result.success, true);
  assert.equal(calls[0].body.media_type, "TEXT");
  assert.equal(calls[0].body.poll_attachment, JSON.stringify({ option_a: "Tea", option_b: "Coffee" }));
});

test("Threads Carousel reply creates items in order, then a CAROUSEL parent with reply_to_id", async (t) => {
  const calls = mockMeta(t);
  const result = await new ThreadsPublisher("u", "token").publish({ ...base, contentType: "Carousel", content: "Look", mediaUrls: images, replyToId: "123" });
  assert.equal(result.success, true);
  assert.deepEqual(calls.slice(0, 2).map((call) => [call.body.image_url, call.body.is_carousel_item]), [[images[0], "true"], [images[1], "true"]]);
  assert.equal(calls[2].body.media_type, "CAROUSEL");
  assert.equal(calls[2].body.children, "c1,c2");
  assert.equal(calls[2].body.reply_to_id, "123");
  assert.equal(calls[3].body.creation_id, "c3");
});

test("Instagram Carousel creates item containers, then a CAROUSEL parent", async (t) => {
  const calls = mockMeta(t);
  const result = await new InstagramPublisher("u", "token").publish({ ...base, platform: "ig", contentType: "Carousel", caption: "Hi", mediaUrls: images });
  assert.equal(result.success, true);
  const posts = calls.filter((call) => call.url.pathname.endsWith("/media"));
  assert.deepEqual(posts.map((call) => call.body.media_type ?? call.body.is_carousel_item), ["true", "true", "CAROUSEL"]);
  assert.equal(posts[2].body.children, "c1,c2");
});

test("capabilities reject bad polls, non-Threads replies and oversized carousels", () => {
  const errors = (input: Parameters<typeof validatePlatformPostCapability>[0]) => validatePlatformPostCapability(input).errors.join(" ");
  assert.match(errors({ platform: "th", contentType: "Poll", content: "Q", pollOptions: ["only one"] }), /2-4 options/);
  assert.match(errors({ platform: "th", contentType: "Poll", content: "Q", pollOptions: ["a", "x".repeat(26)] }), /1-25 characters/);
  assert.match(errors({ platform: "th", contentType: "Text", content: "Q", pollOptions: ["a", "b"] }), /does not support poll options/);
  assert.match(errors({ platform: "fb", contentType: "Text", content: "Q", replyToId: "1" }), /only on Threads/);
  assert.match(errors({ platform: "th", contentType: "Text", content: "Q", replyToId: "abc" }), /numeric/);
  assert.match(errors({ platform: "ig", contentType: "Carousel", mediaUrls: Array(11).fill(images[0]) }), /at most 10/);
  assert.equal(errors({ platform: "th", contentType: "Carousel", mediaUrls: images, replyToPostId: "p0" }), "");
});

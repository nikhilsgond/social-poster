import assert from "node:assert/strict";
import test from "node:test";
import { FacebookMetricsProvider } from "./providers/facebook";
import { SyncMetricsService } from "./sync.service";

test("Facebook sync publishes the original planner row when discovery returns a Page-prefixed ID", async (t) => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  t.after(() => {
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
  });
  process.env.SUPABASE_URL = "https://supabase.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";

  const scheduledAt = "2026-11-24T15:30:00.000Z";
  const publishedAt = "2026-11-24T15:30:01.000Z";
  const photoId = "987654321012345678";
  const pageId = "1234567890123456";
  const pagePostId = `${pageId}_${photoId}`;
  const row = {
    id: "original-planner-row",
    platform: "fb",
    platform_post_id: photoId,
    content_type: "Image",
    status: "scheduled",
    date: "2026-11-24",
    time: "21:00:00",
    scheduled_at: scheduledAt,
    published_at: null,
    views: null,
  };
  let inserts = 0;
  let insightsAvailable = false;
  const snapshots: string[] = [];
  const insightsPaths: string[] = [];

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    if (url.hostname === "graph.facebook.com") {
      if (url.pathname.endsWith("/posts")) {
        return Response.json({ data: [{
          id: pagePostId,
          created_time: publishedAt,
          full_picture: "https://example.com/photo.jpg",
          permalink_url: `https://www.facebook.com/photo.php?fbid=${photoId}`,
          comments: { summary: { total_count: 0 } },
        }] });
      }
      insightsPaths.push(url.pathname);
      return insightsAvailable
        ? Response.json({ data: [{ name: "post_media_view", values: [{ value: 42 }] }] })
        : Response.json({ error: { message: "Insights unavailable" } }, { status: 500 });
    }
    assert.equal(url.hostname, "supabase.example");
    if (url.pathname === "/rest/v1/posts") {
      if (method === "GET") {
        assert.equal(url.searchParams.get("platform"), "eq.fb");
        const candidateIds = url.searchParams.get("platform_post_id")?.slice(4, -1).split(",");
        return Response.json(candidateIds?.includes(row.platform_post_id) ? [row] : []);
      }
      if (method === "PATCH") {
        assert.equal(url.searchParams.get("id"), `eq.${row.id}`);
        Object.assign(row, JSON.parse(String(init?.body)));
        return new Response(null, { status: 204 });
      }
      if (method === "POST") {
        inserts++;
        throw new Error("Sync tried to insert another Facebook row");
      }
    }
    if (url.pathname === "/rest/v1/post_metric_snapshots") return Response.json([]);
    assert.equal(url.pathname, "/rest/v1/rpc/upsert_metric_snapshot_raw");
    snapshots.push(JSON.parse(String(init?.body)).p_post_id);
    return new Response(null, { status: 204 });
  });

  const provider = new FacebookMetricsProvider("test-token", pageId);
  const service = new SyncMetricsService(new Map([["fb", provider]]));
  const scope = {
    startDate: "2026-11-24",
    endDateExclusive: "2026-11-25",
    startTime: "2026-11-24T00:00:00.000Z",
    endTimeExclusive: "2026-11-25T00:00:00.000Z",
    timeZone: "Asia/Kolkata",
    platform: "fb" as const,
  };
  const first = await service.syncAll(scope);
  assert.equal(first.summary.existing, 1);
  assert.equal(first.summary.failed, 1);
  assert.equal(row.status, "published");
  assert.equal(row.platform_post_id, pagePostId);
  assert.equal(row.published_at, publishedAt);
  assert.equal(row.scheduled_at, scheduledAt);

  insightsAvailable = true;
  const second = await service.syncAll(scope);
  assert.equal(second.success, true);
  assert.equal(second.summary.updated, 1);
  assert.equal(inserts, 0);
  assert.equal(row.views, 42);
  assert.deepEqual(snapshots, [row.id]);
  assert.deepEqual(insightsPaths, Array(2).fill(`/v26.0/${pagePostId}/insights`));
});

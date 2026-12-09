-- Scheduled replies live in their own table instead of public.posts.
-- A reply waits (status stays 'scheduled') until its parent has a platform
-- post ID; the /posts/due worker then publishes it as a real reply/comment.
-- Exactly one target: a planner post, another planner reply, or a raw
-- platform post/media ID. Existing reply rows in posts are moved here.
CREATE TABLE IF NOT EXISTS public.post_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform public.planner_platform NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'Text',
  content TEXT,
  caption TEXT,
  media_url TEXT,
  media_urls TEXT[],
  poll_options TEXT[],
  cloudinary_public_id TEXT,
  date DATE NOT NULL,
  time TIME NOT NULL DEFAULT '00:00:00',
  scheduled_at TIMESTAMPTZ,
  status public.planner_status NOT NULL DEFAULT 'scheduled',
  reply_to_post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reply_to_reply_id UUID REFERENCES public.post_replies(id) ON DELETE CASCADE,
  reply_to_id TEXT,
  platform_post_id TEXT,
  social_url TEXT,
  permalink TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT post_replies_one_target CHECK (
    num_nonnulls(reply_to_post_id, reply_to_reply_id, NULLIF(btrim(reply_to_id), '')) = 1),
  CONSTRAINT post_replies_scheduled_at_required CHECK (status <> 'scheduled' OR scheduled_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS post_replies_due_idx ON public.post_replies (scheduled_at) WHERE status = 'scheduled';
CREATE INDEX IF NOT EXISTS post_replies_reply_to_post_id_idx ON public.post_replies (reply_to_post_id);
CREATE INDEX IF NOT EXISTS post_replies_reply_to_reply_id_idx ON public.post_replies (reply_to_reply_id);

-- Same open anon access as public.posts.
ALTER TABLE public.post_replies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow read for anon" ON public.post_replies;
DROP POLICY IF EXISTS "Allow insert for anon" ON public.post_replies;
DROP POLICY IF EXISTS "Allow update for anon" ON public.post_replies;
DROP POLICY IF EXISTS "Allow delete for anon" ON public.post_replies;
CREATE POLICY "Allow read for anon" ON public.post_replies FOR SELECT TO anon USING (true);
CREATE POLICY "Allow insert for anon" ON public.post_replies FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow update for anon" ON public.post_replies FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow delete for anon" ON public.post_replies FOR DELETE TO anon USING (true);

-- Move reply rows out of posts (ids kept). A reply whose parent is itself a
-- reply points at the moved row through reply_to_reply_id.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'posts' AND column_name = 'reply_to_post_id') THEN
    CREATE TEMP TABLE moved_replies ON COMMIT DROP AS
      SELECT * FROM public.posts WHERE reply_to_post_id IS NOT NULL OR NULLIF(btrim(reply_to_id), '') IS NOT NULL;

    INSERT INTO public.post_replies (
      id, platform, content_type, content, caption, media_url, media_urls, poll_options,
      cloudinary_public_id, date, time, scheduled_at, status,
      reply_to_post_id, reply_to_reply_id, reply_to_id,
      platform_post_id, social_url, permalink, error_message, attempts, published_at, created_at, updated_at)
    SELECT m.id, m.platform, m.content_type, m.content, m.caption, m.media_url, m.media_urls, m.poll_options,
      m.cloudinary_public_id, m.date, m.time, m.scheduled_at, m.status,
      CASE WHEN m.reply_to_post_id IN (SELECT id FROM moved_replies) THEN NULL ELSE m.reply_to_post_id END,
      CASE WHEN m.reply_to_post_id IN (SELECT id FROM moved_replies) THEN m.reply_to_post_id END,
      CASE WHEN m.reply_to_post_id IS NULL THEN NULLIF(btrim(m.reply_to_id), '') END,
      m.platform_post_id, m.social_url, m.permalink, m.error_message, m.attempts, m.published_at, m.created_at, m.updated_at
    FROM moved_replies m
    ON CONFLICT (id) DO NOTHING;

    DELETE FROM public.posts WHERE id IN (SELECT id FROM moved_replies);
    ALTER TABLE public.posts DROP COLUMN IF EXISTS reply_to_post_id;
    ALTER TABLE public.posts DROP COLUMN IF EXISTS reply_to_id;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

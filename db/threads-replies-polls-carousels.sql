-- Superseded for replies: db/post-replies.sql moves replies to public.post_replies
-- and drops posts.reply_to_post_id / posts.reply_to_id.
-- Run once in the Supabase SQL Editor before using Threads Poll or scheduled
-- Threads replies. Carousels reuse media_urls (db/facebook-multiple-images.sql).
-- Existing rows are unchanged.
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS media_urls TEXT[];
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS poll_options TEXT[];
-- Reply target: a planner Threads post (published before the reply is due)...
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS reply_to_post_id UUID
  REFERENCES public.posts(id) ON DELETE SET NULL;
-- ...or an existing Threads media ID.
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS reply_to_id TEXT;
NOTIFY pgrst, 'reload schema';

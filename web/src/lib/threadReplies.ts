import type { Post } from "../types/post";

export interface ThreadTree {
  /** Posts with no parent in the given list, in input order. */
  roots: Post[];
  /** Direct replies per parent id, oldest first. */
  replies: Map<string, Post[]>;
  /** Root post id for every post in the list. */
  rootIdOf: Map<string, string>;
}

export interface ThreadRow {
  post: Post;
  depth: number;
}

export const isThreadReply = (post: Post) => Boolean(post.replyToPostId || post.replyToId);

const chrono = (post: Post) => `${post.date || ""} ${post.time || "99:99"}`;

/**
 * Groups Threads replies under their parent post. A reply whose parent is not
 * in `posts` (filtered out, or an external Threads ID) stays a root.
 */
export function buildThreadTree(posts: Post[]): ThreadTree {
  const byId = new Map(posts.map((post) => [post.id, post]));
  const byPlatformId = new Map<string, Post>();
  posts.forEach((post) => { if (post.platformPostId) byPlatformId.set(post.platformPostId, post); });

  const parentOf = (post: Post): Post | undefined => {
    const parent = (post.replyToPostId && byId.get(post.replyToPostId)) || (post.replyToId && byPlatformId.get(post.replyToId)) || undefined;
    return parent && parent.id !== post.id ? parent : undefined;
  };

  const replies = new Map<string, Post[]>();
  const roots: Post[] = [];
  posts.forEach((post) => {
    const parent = parentOf(post);
    if (!parent) { roots.push(post); return; }
    const list = replies.get(parent.id) || [];
    list.push(post);
    replies.set(parent.id, list);
  });
  replies.forEach((list) => list.sort((a, b) => chrono(a).localeCompare(chrono(b))));

  // Walk down from roots; anything unreached sits in a reply cycle, so promote it to a root.
  const rootIdOf = new Map<string, string>();
  const visit = (post: Post, rootId: string) => {
    if (rootIdOf.has(post.id)) return;
    rootIdOf.set(post.id, rootId);
    (replies.get(post.id) || []).forEach((reply) => visit(reply, rootId));
  };
  roots.forEach((root) => visit(root, root.id));
  posts.forEach((post) => {
    if (rootIdOf.has(post.id)) return;
    roots.push(post);
    visit(post, post.id);
  });

  return { roots, replies, rootIdOf };
}

/** A root followed by its replies (and replies to replies), depth-first. */
export function flattenThread(tree: ThreadTree, root: Post): ThreadRow[] {
  const rows: ThreadRow[] = [];
  const seen = new Set<string>();
  const walk = (post: Post, depth: number) => {
    if (seen.has(post.id)) return;
    seen.add(post.id);
    rows.push({ post, depth });
    (tree.replies.get(post.id) || []).forEach((reply) => walk(reply, depth + 1));
  };
  walk(root, 0);
  return rows;
}

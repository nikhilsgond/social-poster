import * as React from "react";
import { BarChart3, CalendarDays, Download, FileJson, Images, Plus, Rows3 } from "lucide-react";
import type { Post } from "@/types/post";
import type { View } from "@/hooks/useAppView";
import { PlatformIcon } from "@/components/common/PlatformIcon";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatDate } from "@/lib/dates";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  posts: Post[];
  onNavigate: (view: View) => void;
  onCreate: () => void;
  onImport: () => void;
  onExport: () => void;
  onOpenPost: (post: Post) => void;
}

const postText = (post: Post) => post.title || post.caption || post.content || post.description || post.topic || "Untitled post";

/** Cmd/Ctrl+K: jump anywhere, run frequent actions, find a post by its text. */
export function CommandPalette({ open, onOpenChange, posts, onNavigate, onCreate, onImport, onExport, onOpenPost }: CommandPaletteProps) {
  const [query, setQuery] = React.useState("");
  React.useEffect(() => { if (!open) setQuery(""); }, [open]);
  const run = (action: () => void) => { onOpenChange(false); action(); };

  // Searching 1.5k posts in cmdk is slow; pre-filter to the top matches ourselves.
  const matches = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length < 2) return [];
    return posts.filter((post) => `${postText(post)} ${post.platformPostId || ""}`.toLowerCase().includes(needle)).slice(0, 8);
  }, [posts, query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showClose={false} className="overflow-hidden p-0 sm:top-[18%] sm:max-w-xl sm:translate-y-0">
        <DialogTitle className="sr-only">Search or jump to</DialogTitle>
        <DialogDescription className="sr-only">Type a command, a view or text from a post.</DialogDescription>
        <Command shouldFilter={true} className="max-sm:h-dvh">
          <CommandInput placeholder="Search posts, views and actions…" value={query} onValueChange={setQuery} />
          <CommandList className="max-h-[min(60dvh,420px)] max-sm:max-h-none max-sm:flex-1">
            <CommandEmpty>Nothing found.</CommandEmpty>
            {matches.length > 0 && (
              <CommandGroup heading="Posts">
                {matches.map((post) => (
                  <CommandItem key={post.id} value={`post ${post.id} ${query}`} onSelect={() => run(() => onOpenPost(post))}>
                    <PlatformIcon platform={post.platform} />
                    <span className="min-w-0 flex-1 truncate">{postText(post)}</span>
                    <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">{formatDate(post.date, { short: true })}</span>
                    <StatusBadge status={post.status} className="shrink-0" />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandGroup heading="Actions">
              <CommandItem value="create new post" onSelect={() => run(onCreate)}><Plus />Create post<CommandShortcut>N</CommandShortcut></CommandItem>
              <CommandItem value="import json bulk" onSelect={() => run(onImport)}><FileJson />Import from JSON</CommandItem>
              <CommandItem value="export download csv" onSelect={() => run(onExport)}><Download />Export posts</CommandItem>
            </CommandGroup>
            <CommandGroup heading="Go to">
              <CommandItem value="go calendar" onSelect={() => run(() => onNavigate("calendar"))}><CalendarDays />Calendar</CommandItem>
              <CommandItem value="go posts table" onSelect={() => run(() => onNavigate("tables"))}><Rows3 />Posts</CommandItem>
              <CommandItem value="go analytics metrics" onSelect={() => run(() => onNavigate("metrics"))}><BarChart3 />Analytics</CommandItem>
              <CommandItem value="go media upload" onSelect={() => run(() => onNavigate("media-upload"))}><Images />Media</CommandItem>
            </CommandGroup>
          </CommandList>
          <p className="hidden border-t border-border px-3 py-2 text-2xs text-subtle sm:block">Shortcuts: N new post · ← → change month · T today · Esc close</p>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

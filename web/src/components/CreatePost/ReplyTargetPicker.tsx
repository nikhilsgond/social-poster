import * as React from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import type { Post } from "@/types/post";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface ReplyTargetPickerProps {
  posts: Post[];
  label: (post: Post) => string;
  /** Planner post ID, or "". */
  value: string;
  /** Raw Threads media ID, or "". */
  externalId: string;
  onChange: (replyToPostId: string, replyToId: string) => void;
  id?: string;
  "aria-describedby"?: string;
}

/**
 * Searchable combobox: pick a planner Threads post, or type/paste a numeric
 * Threads post ID (digits are pulled out of a pasted URL).
 */
export function ReplyTargetPicker({ posts, label, value, externalId, onChange, id, ...aria }: ReplyTargetPickerProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const selected = posts.find((post) => post.id === value);
  const typedId = (query.match(/\d{6,}/) || [""])[0];
  const display = selected ? label(selected) : externalId ? `Threads post ${externalId}` : "Not a reply";

  return (
    <div className="flex min-w-0 gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-describedby={aria["aria-describedby"]}
            className={cn("flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-md border border-input bg-panel-alt px-3 text-left text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 pointer-coarse:h-11", !selected && !externalId && "text-subtle")}
          >
            <span className="min-w-0 truncate">{display}</span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(32rem,calc(100vw-1.5rem))] p-0" align="start">
          <Command>
            <CommandInput placeholder="Search Threads posts or paste a post ID…" value={query} onValueChange={setQuery} />
            <CommandList>
              <CommandEmpty>No matching planner post.</CommandEmpty>
              {typedId && (
                <CommandGroup heading="Threads post ID">
                  <CommandItem value={`id-${typedId}`} onSelect={() => { onChange("", typedId); setOpen(false); setQuery(""); }}>Reply to Threads post {typedId}</CommandItem>
                </CommandGroup>
              )}
              <CommandGroup heading="Planner posts">
                {posts.map((post) => (
                  <CommandItem key={post.id} value={`${post.id} ${label(post)}`} onSelect={() => { onChange(post.id, ""); setOpen(false); setQuery(""); }}>
                    <Check className={cn("size-4", post.id === value ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                    <span className="min-w-0 truncate">{label(post)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {(selected || externalId) && (
        <button type="button" aria-label="Clear reply target" className="icon-btn size-10 shrink-0" onClick={() => onChange("", "")}><X className="size-4" aria-hidden="true" /></button>
      )}
    </div>
  );
}

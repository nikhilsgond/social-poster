import React, { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CornerDownRight, ImageOff, Plus, RefreshCw, Rows3 } from "lucide-react";
import { PlatformIcon, platformDataMap } from "../common/PlatformIcon";
import type { Platform, Post } from "../../types/post";
import type { MetricsSyncPlatform } from "../../lib/backend";
import { formatDate, formatTime, todayIso } from "@/lib/dates";
import { buildThreadTree, type ThreadTree } from "@/lib/threadReplies";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { DatePicker } from "@/components/app/DatePicker";
import { FormField } from "@/components/app/FormField";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const PLATFORMS: Platform[] = ["yt", "ig", "fb", "th", "li", "x"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface CalendarProps {
  year: number;
  month: number;
  posts: Post[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onAddPost: (defaults?: Partial<Post>) => void;
  onOpenPost: (post: Post) => void;
  onJumpToTable: (postId: string, platform: Platform) => void;
  onMovePost?: (postId: string, newDate: string) => void;
  onSync: (request: CalendarSyncRequest) => void;
  monthSync: CalendarMonthSyncState;
}

export type CalendarSyncStatus = "pending" | "running" | "succeeded" | "partial" | "failed" | "unavailable";
export type CalendarSyncPreset = "7d" | "30d" | "90d" | "custom" | "all";
export type CalendarSyncPlatform = MetricsSyncPlatform | "all";

export interface CalendarSyncRequest {
  platform: CalendarSyncPlatform;
  preset: CalendarSyncPreset;
  startDate?: string;
  endDate?: string;
}

export interface CalendarPlatformSyncState {
  status: CalendarSyncStatus;
  discovered: number;
  added: number;
  existing: number;
  processed: number;
  failed: number;
  snapshotFailures: number;
  message?: string;
}

export interface CalendarMonthSyncState {
  running: boolean;
  monthLabel: string;
  results: Partial<Record<MetricsSyncPlatform, CalendarPlatformSyncState>>;
}

const postPreview = (post: Post) => String(post.title || post.topic || post.content || post.caption || post.description || "Untitled post");

const timeLabel = (post: Post) => {
  if (post.status === "published" && post.publishedAt) {
    const published = new Date(post.publishedAt);
    if (!Number.isNaN(published.getTime())) return published.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  return post.time ? formatTime(post.time) : "No time";
};

const canShowThumbnail = (post: Post) => Boolean(post.mediaUrl) && !/(video|reel|short|live)/i.test(post.contentType || "");

/** One post row used by the hover popover and the day sheet. */
function PostRow({ post, onOpen, onDragStart, isReply, dayDate }: { post: Post; onOpen: () => void; onDragStart?: (event: React.DragEvent) => void; isReply?: boolean; dayDate?: string }) {
  const [thumbFailed, setThumbFailed] = useState(false);
  return (
    <button
      type="button"
      draggable={Boolean(onDragStart)}
      onDragStart={onDragStart}
      onClick={onOpen}
      className="row-enter flex w-full min-w-0 items-start gap-3 rounded-md bg-transparent p-2 text-left outline-none transition-colors duration-micro hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring [&[draggable=true]]:cursor-grab"
    >
      {canShowThumbnail(post) && !thumbFailed
        ? <img src={post.mediaUrl || undefined} alt="" loading="lazy" onError={() => setThumbFailed(true)} className="size-10 shrink-0 rounded-md border border-border object-cover" />
        : canShowThumbnail(post) ? <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border text-subtle"><ImageOff className="size-4" aria-hidden="true" /></span> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-muted-foreground">
          {isReply && <CornerDownRight className="size-3 shrink-0" aria-label="Reply" />}
          <span className="tabular-nums">{dayDate && post.date && post.date !== dayDate ? `${formatDate(post.date, { short: true })} · ` : ""}{timeLabel(post)}</span>
          <span className="truncate">{post.contentType || "Post"}</span>
          <StatusBadge status={post.status} />
        </span>
        <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{postPreview(post)}</span>
      </span>
    </button>
  );
}

/** A post with its Threads replies nested underneath, indented one level per reply depth. */
function PostThread({ post, tree, renderRow, depth = 0 }: { post: Post; tree: ThreadTree; renderRow: (post: Post, isReply: boolean) => React.ReactNode; depth?: number }) {
  const replies = depth < 8 ? tree.replies.get(post.id) || [] : [];
  return (
    <div className="flex min-w-0 flex-col">
      {renderRow(post, depth > 0)}
      {replies.length > 0 && (
        <div role="group" aria-label={`${replies.length} ${replies.length === 1 ? "reply" : "replies"}`} className="ml-5 flex min-w-0 flex-col border-l border-border pl-1.5">
          {replies.map((reply) => <PostThread key={reply.id} post={reply} tree={tree} renderRow={renderRow} depth={depth + 1} />)}
        </div>
      )}
    </div>
  );
}

export const Calendar: React.FC<CalendarProps> = ({
  year, month, posts, onPrevMonth, onNextMonth, onToday, onAddPost, onOpenPost, onJumpToTable, onMovePost, onSync, monthSync,
}) => {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ key: string; pinned: boolean } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const hoverTimer = useRef<number | null>(null);

  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startDay = (firstDay.getDay() + 6) % 7;
  const today = todayIso();
  const monthLabel = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(firstDay);

  // Replies are nested under their parent post, so only thread roots get placed on days.
  const threadTree = useMemo(() => buildThreadTree(posts), [posts]);
  const postsByDate = useMemo(() => {
    const grouped = new Map<string, Post[]>();
    threadTree.roots.forEach((post) => {
      if (!post.date) return;
      const dayPosts = grouped.get(post.date) || [];
      dayPosts.push(post);
      grouped.set(post.date, dayPosts);
    });
    grouped.forEach((dayPosts) => dayPosts.sort((a, b) => (a.time || "99").localeCompare(b.time || "99")));
    return grouped;
  }, [threadTree]);
  const selectedDayPosts = selectedDay ? postsByDate.get(selectedDay) || [] : [];

  // Hover opens after a short delay (pointer devices); click pins it open.
  const clearHover = () => { if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current); hoverTimer.current = null; };
  const hoverOpen = (key: string) => {
    clearHover();
    if (preview?.pinned) return;
    hoverTimer.current = window.setTimeout(() => setPreview({ key, pinned: false }), 250);
  };
  const hoverClose = () => {
    clearHover();
    hoverTimer.current = window.setTimeout(() => setPreview((current) => (current && !current.pinned ? null : current)), 150);
  };

  const openPost = (post: Post) => { setPreview(null); setSelectedDay(null); onOpenPost(post); };
  const dragStart = (post: Post) => (event: React.DragEvent) => {
    event.dataTransfer.setData("text/post-id", post.id);
    event.dataTransfer.effectAllowed = "move";
    window.setTimeout(() => setPreview(null), 0); // let the drag begin before the popover unmounts
  };

  const cells: React.ReactNode[] = [];
  for (let index = 0; index < startDay; index += 1) cells.push(<div key={`lead-${index}`} className="cal-cell cal-cell-dim" aria-hidden="true" />);

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dayPosts = postsByDate.get(date) || [];
    const openDay = () => { setPreview(null); if (dayPosts.length > 0) setSelectedDay(date); else onAddPost({ date }); };

    cells.push(
      <div
        key={date}
        className={cn("cal-cell group", date === today && "cal-cell-today", dragOver === date && "drag-over")}
        onClick={openDay}
        onDragOver={(event) => { if (onMovePost) { event.preventDefault(); setDragOver(date); } }}
        onDragLeave={() => setDragOver((current) => (current === date ? null : current))}
        onDrop={(event) => {
          setDragOver(null);
          if (!onMovePost) return;
          event.preventDefault();
          const postId = event.dataTransfer.getData("text/post-id");
          if (postId) onMovePost(postId, date);
        }}
      >
        <div className="flex items-center justify-between">
          {/* The whole cell is a mouse/touch target; this button is the keyboard and screen-reader target. */}
          <button
            type="button"
            className={cn("cal-cell-num", date === today && "cal-cell-num-today")}
            aria-label={`${formatDate(date, { weekday: true })}: ${dayPosts.length ? `${dayPosts.length} ${dayPosts.length === 1 ? "post" : "posts"}, open day` : "no posts, create one"}`}
            aria-current={date === today ? "date" : undefined}
            onClick={(event) => { event.stopPropagation(); openDay(); }}
          >
            {day}
          </button>
          <button
            type="button"
            aria-label={`Add post on ${formatDate(date)}`}
            className="icon-btn size-6 opacity-0 transition-opacity duration-micro group-hover:opacity-100 focus-visible:opacity-100 max-md:hidden"
            onClick={(event) => { event.stopPropagation(); onAddPost({ date }); }}
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="cal-chip-list">
          {PLATFORMS.map((platform) => {
            const platformPosts = dayPosts.filter((post) => post.platform === platform);
            if (!platformPosts.length) return null;
            const key = `${date}-${platform}`;
            const name = platformDataMap[platform].name;
            return (
              <Popover key={platform} open={preview?.key === key} onOpenChange={(open) => setPreview(open ? { key, pinned: true } : null)}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="cal-platform-btn"
                    onClick={(event) => event.stopPropagation()}
                    onPointerEnter={(event) => { if (event.pointerType === "mouse") hoverOpen(key); }}
                    onPointerLeave={(event) => { if (event.pointerType === "mouse") hoverClose(); }}
                    aria-label={`${name}: ${platformPosts.length} ${platformPosts.length === 1 ? "post" : "posts"}`}
                  >
                    <PlatformIcon platform={platform} />
                    <span className="min-w-0 flex-1 truncate max-md:hidden">{name}</span>
                    {platformPosts.length > 1 && <span className="platform-count">{platformPosts.length}</span>}
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-80 p-1.5"
                  onClick={(event) => event.stopPropagation()}
                  onPointerEnter={clearHover}
                  onPointerLeave={(event) => { if (event.pointerType === "mouse") hoverClose(); }}
                  onOpenAutoFocus={(event) => { if (!preview?.pinned) event.preventDefault(); }}
                >
                  <div className="flex items-center gap-2 border-b border-border px-2 pb-2 pt-1 text-sm font-bold">
                    <PlatformIcon platform={platform} />
                    <span className="min-w-0 flex-1 truncate">{name} · {formatDate(date, { short: true })}</span>
                    {platformPosts.length > 1 && <span className="tabular-nums text-muted-foreground">{platformPosts.length}</span>}
                  </div>
                  <div className="flex max-h-80 flex-col overflow-y-auto overscroll-contain pt-1">
                    {platformPosts.map((root) => (
                      <PostThread key={root.id} post={root} tree={threadTree} renderRow={(post, isReply) => (
                        <PostRow post={post} isReply={isReply} dayDate={date} onOpen={() => openPost(post)} onDragStart={onMovePost ? dragStart(post) : undefined} />
                      )} />
                    ))}
                  </div>
                  {onMovePost && <p className="px-2 pb-1 pt-1.5 text-2xs text-subtle">Drag a post onto another day to reschedule it.</p>}
                </PopoverContent>
              </Popover>
            );
          })}
        </div>
      </div>,
    );
  }
  while (cells.length % 7 !== 0) cells.push(<div key={`trail-${cells.length}`} className="cal-cell cal-cell-dim" aria-hidden="true" />);

  return (
    <>
      <PageHeader
        title={monthLabel}
        actions={<>
          <SyncPopover monthSync={monthSync} onSync={onSync} />
          <div className="flex items-center gap-1">
            <Tooltip><TooltipTrigger asChild><Button variant="secondary" size="icon" aria-label="Previous month" onClick={onPrevMonth}><ChevronLeft aria-hidden="true" /></Button></TooltipTrigger><TooltipContent>Previous month <kbd>←</kbd></TooltipContent></Tooltip>
            <Button variant="secondary" onClick={onToday}>Today</Button>
            <Tooltip><TooltipTrigger asChild><Button variant="secondary" size="icon" aria-label="Next month" onClick={onNextMonth}><ChevronRight aria-hidden="true" /></Button></TooltipTrigger><TooltipContent>Next month <kbd>→</kbd></TooltipContent></Tooltip>
          </div>
        </>}
      />
      <SyncResults monthSync={monthSync} />
      <div className="cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((weekday) => <div className="cal-weekday" key={weekday}><span className="max-sm:hidden">{weekday}</span><span className="sm:hidden">{weekday[0]}</span></div>)}
      </div>
      <div className="cal-grid">{cells}</div>

      <Sheet open={selectedDay !== null} onOpenChange={(open) => { if (!open) setSelectedDay(null); }}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{selectedDay ? formatDate(selectedDay, { weekday: true }) : ""}</SheetTitle>
            <SheetDescription>{selectedDayPosts.length} {selectedDayPosts.length === 1 ? "post" : "posts"}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-5">
            {PLATFORMS.map((platform) => {
              const platformPosts = selectedDayPosts.filter((post) => post.platform === platform);
              if (!platformPosts.length) return null;
              return (
                <section key={platform} className="flex flex-col gap-1">
                  <h3 className="flex items-center gap-2 px-2 text-xs font-bold text-muted-foreground">
                    <PlatformIcon platform={platform} />
                    <span className="flex-1">{platformDataMap[platform].name}</span>
                    <span className="tabular-nums">{platformPosts.length}</span>
                  </h3>
                  {platformPosts.map((root) => (
                    <PostThread key={root.id} post={root} tree={threadTree} renderRow={(post, isReply) => (
                    <div className="group/row flex items-start gap-1">
                      <PostRow post={post} isReply={isReply} dayDate={selectedDay || undefined} onOpen={() => openPost(post)} />
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" aria-label="Show in posts table" className="icon-btn mt-2 shrink-0" onClick={() => { setSelectedDay(null); onJumpToTable(post.id, post.platform); }}>
                            <Rows3 className="size-4" aria-hidden="true" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>Show in posts table</TooltipContent>
                      </Tooltip>
                    </div>
                    )} />
                  ))}
                </section>
              );
            })}
          </SheetBody>
          <SheetFooter>
            <Button onClick={() => { const date = selectedDay!; setSelectedDay(null); onAddPost({ date }); }}><Plus aria-hidden="true" />Add post on this day</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
};

const SYNC_PLATFORMS: CalendarSyncPlatform[] = ["all", "ig", "th", "fb", "yt"];
const SYNC_PRESETS: [CalendarSyncPreset, string][] = [["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["all", "Everything"], ["custom", "Custom"]];

/** Rare action: metrics sync lives behind one button instead of a permanent toolbar. */
function SyncPopover({ monthSync, onSync }: { monthSync: CalendarMonthSyncState; onSync: (request: CalendarSyncRequest) => void }) {
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<CalendarSyncPlatform>("all");
  const [preset, setPreset] = useState<CalendarSyncPreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const days = startDate && endDate ? Math.floor((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1 : 0;
  const error = preset !== "custom" ? null
    : !startDate || !endDate ? "Choose both dates."
    : startDate > endDate ? "End date is before the start date."
    : days > 366 ? "Custom sync covers up to 366 days. Use Everything for full history."
    : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="secondary" aria-label="Sync metrics">
          <RefreshCw className={monthSync.running ? "animate-spin" : undefined} aria-hidden="true" />
          <span className="max-sm:hidden">{monthSync.running ? "Syncing…" : "Sync metrics"}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-[min(24rem,calc(100vw-1.5rem))] gap-4 p-4">
        <div>
          <p className="text-sm font-bold">Sync metrics</p>
          <p className="text-xs text-muted-foreground">Pull the latest views, likes and comments from each platform.</p>
        </div>
        <div className="grid gap-1.5">
          <Label id="sync-platform">Platform</Label>
          <ToggleGroup type="single" aria-labelledby="sync-platform" value={platform} onValueChange={(value) => value && setPlatform(value as CalendarSyncPlatform)} disabled={monthSync.running}>
            {SYNC_PLATFORMS.map((key) => <ToggleGroupItem key={key} value={key} aria-label={key === "all" ? "All platforms" : platformDataMap[key].name}>{key === "all" ? "All" : <PlatformIcon platform={key} />}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <div className="grid gap-1.5">
          <Label id="sync-range">Range</Label>
          <ToggleGroup type="single" aria-labelledby="sync-range" value={preset} onValueChange={(value) => value && setPreset(value as CalendarSyncPreset)} disabled={monthSync.running}>
            {SYNC_PRESETS.map(([key, label]) => <ToggleGroupItem key={key} value={key}>{label}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        {preset === "custom" && (
          <div className="enter-fade grid grid-cols-2 gap-3">
            <FormField label="From">{(control) => <DatePicker {...control} value={startDate} onChange={setStartDate} max={endDate || undefined} />}</FormField>
            <FormField label="To">{(control) => <DatePicker {...control} value={endDate} onChange={setEndDate} min={startDate || undefined} />}</FormField>
            {error && <p role="alert" className="field-error col-span-2 text-xs font-medium text-destructive">{error}</p>}
          </div>
        )}
        <Button
          loading={monthSync.running}
          disabled={Boolean(error)}
          onClick={() => { onSync({ platform, preset, startDate, endDate }); setOpen(false); }}
        >
          Sync now
        </Button>
      </PopoverContent>
    </Popover>
  );
}

const SYNC_STATUS_LABEL: Record<CalendarSyncStatus, string> = { pending: "Waiting", running: "Syncing", succeeded: "Done", partial: "Partial", failed: "Failed", unavailable: "Unavailable" };

function SyncResults({ monthSync }: { monthSync: CalendarMonthSyncState }) {
  const entries = (["ig", "th", "fb", "yt"] as MetricsSyncPlatform[]).flatMap((platform) => monthSync.results[platform] ? [[platform, monthSync.results[platform]!] as const] : []);
  if (!entries.length) return null;
  return (
    <div className="enter-fade mb-4 flex flex-wrap items-center gap-2" aria-live="polite">
      <span className="text-xs font-semibold text-muted-foreground">{monthSync.running ? "Syncing" : "Last sync"} · {monthSync.monthLabel}</span>
      {entries.map(([platform, result]) => (
        <Tooltip key={platform}>
          <TooltipTrigger asChild>
            <span tabIndex={0} className={cn("sync-chip", `is-${result.status}`)}>
              <PlatformIcon platform={platform} />
              <span className="font-semibold">{SYNC_STATUS_LABEL[result.status]}</span>
              {result.status !== "running" && result.status !== "pending" && <span className="tabular-nums text-muted-foreground">{result.processed}/{result.discovered}</span>}
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {platformDataMap[platform].name}: {result.discovered} found, {result.added} added, {result.existing} existing{result.failed ? `, ${result.failed} failed` : ""}{result.snapshotFailures ? `, ${result.snapshotFailures} snapshot failures` : ""}.{result.message ? ` ${result.message}` : ""}
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

// src/components/Tables/Tables.tsx
import React, { useEffect, useMemo } from "react";
import { ArrowDownNarrowWide, ArrowUpNarrowWide, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Copy, CornerDownRight, Download, ExternalLink, FileSearch, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { PlatformIcon, platformDataMap } from "../common/PlatformIcon";
import type { Platform, Post } from "../../types/post";
import { STATUS_OPTIONS } from "../../types/post";
import { FIELD_SCHEMA } from "../../lib/contentTypes";
import { formatDate, formatDateTime, formatTime, relativeTime } from "@/lib/dates";
import { formatMetric } from "@/lib/metrics";
import { buildThreadTree, flattenThread, isThreadReply } from "@/lib/threadReplies";
import { showToast } from "@/components/common/Toast";
import { EmptyState } from "@/components/app/EmptyState";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { TruncatedText } from "@/components/app/TruncatedText";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const PLATFORMS: Platform[] = ["yt", "ig", "fb", "th", "li", "x"];
const SORTS: [string, string][] = [
  ["date", "Scheduled date"], ["publishedAt", "Published date"], ["views", "Views"], ["likes", "Likes"],
  ["comments", "Comments"], ["platform", "Platform"], ["contentType", "Type"], ["status", "Status"],
];

interface TablesProps {
  currentTab: Platform | "all";
  onTabChange: (tab: Platform | "all") => void;
  tableSearch: string;
  onSearchChange: (val: string) => void;
  tableContentType: string;
  onContentTypeChange: (val: string) => void;
  tableStatus: string;
  onStatusChange: (val: string) => void;
  tableSort: string;
  onSortChange: (val: string) => void;
  tableSortDir: string;
  onSortDirChange: () => void;
  onDeleteSelected: () => void;
  onExport: () => void;
  onCreate: () => void;
  onViewPost: (post: Post) => void;
  onDeletePost: (id: string) => void;
  onReusePost: (post: Post) => void;
  onClearFilters: () => void;
  selectedPosts: Record<string, boolean>;
  onToggleSelect: (id: string) => void;
  onSelectVisible: (ids: string[], selected: boolean) => void;
  posts: Post[];
  pageSize: number;
  currentPage: number;
  onPageChange: (page: number) => void;
  focusPostId?: string | null;
}

export interface TablePostQuery {
  currentTab: Platform | "all";
  tableSearch: string;
  tableContentType: string;
  tableStatus: string;
  tableSort: string;
  tableSortDir: string;
}

function metricNumber(post: Post | null, key: string): number {
  const v = post ? Number((post as any)[key]) : 0;
  return Number.isFinite(v) ? v : 0;
}

export function getFilteredSortedPosts(posts: Post[], query: TablePostQuery): Post[] {
  const search = query.tableSearch.trim().toLowerCase();
  return posts.filter((post) => {
    if (query.currentTab !== "all" && post.platform !== query.currentTab) return false;
    if (query.tableContentType !== "all" && String(post.contentType || "") !== query.tableContentType) return false;
    if (query.tableStatus !== "all" && post.status !== query.tableStatus) return false;
    if (search) {
      const schema = FIELD_SCHEMA[post.platform] || FIELD_SCHEMA.x;
      const fields = schema.map((field) => (post as any)[field.key] || "").join(" ");
      const haystack = `${post.platform} ${post.contentType || ""} ${fields} ${post.title || post.topic || post.content || post.caption || ""} ${post.platformPostId || ""}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  }).sort((a, b) => {
    const direction = query.tableSortDir === "desc" ? -1 : 1;
    if (query.tableSort === "views" || query.tableSort === "likes" || query.tableSort === "comments") {
      return (metricNumber(a, query.tableSort) - metricNumber(b, query.tableSort)) * direction;
    }
    if (query.tableSort === "platform") return platformDataMap[a.platform].name.localeCompare(platformDataMap[b.platform].name) * direction;
    if (query.tableSort === "contentType") return (a.contentType || "").localeCompare(b.contentType || "") * direction;
    if (query.tableSort === "status") return (a.status || "").localeCompare(b.status || "") * direction;
    if (query.tableSort === "publishedAt") return (a.publishedAt || "").localeCompare(b.publishedAt || "") * direction;
    return `${a.date || ""} ${a.time || "99:99"}`.localeCompare(`${b.date || ""} ${b.time || "99:99"}`) * direction;
  });
}

const previewText = (post: Post) => post.title || post.caption || post.content || post.description || post.topic || "Untitled post";
const metric = (post: Post, key: "views" | "likes" | "comments") => (post[key] == null ? "—" : formatMetric(Number(post[key])));

/** Row actions: frequent ones are the row click; rare ones live here. */
function RowMenu({ post, onView, onReuse, onDelete }: { post: Post; onView: () => void; onReuse: () => void; onDelete: () => void }) {
  const copyId = async () => {
    try { await navigator.clipboard.writeText(post.platformPostId || ""); showToast("Copied", "Platform post ID copied.", "success", 1800); }
    catch { showToast("Copy failed", "Clipboard is not available here.", "error"); }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" data-row-control aria-label="Post actions" className="icon-btn" onClick={(event) => event.stopPropagation()}>
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        <DropdownMenuItem onSelect={onView}>{post.status === "published" ? <FileSearch /> : <Pencil />}{post.status === "published" ? "View details" : "Edit"}</DropdownMenuItem>
        <DropdownMenuItem onSelect={onReuse}><Copy />Reuse</DropdownMenuItem>
        {post.socialUrl && <DropdownMenuItem asChild><a href={post.socialUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />Open on {platformDataMap[post.platform].name}</a></DropdownMenuItem>}
        {post.platformPostId && <DropdownMenuItem onSelect={copyId}><Copy />Copy post ID</DropdownMenuItem>}
        {post.status !== "published" && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={onDelete}><Trash2 />Delete</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const Tables: React.FC<TablesProps> = ({
  currentTab, onTabChange, tableSearch, onSearchChange,
  tableContentType, onContentTypeChange, tableStatus, onStatusChange,
  tableSort, onSortChange, tableSortDir, onSortDirChange,
  onDeleteSelected, onExport, onCreate, onViewPost, onDeletePost, onReusePost, onClearFilters,
  selectedPosts, onToggleSelect, onSelectVisible, posts, pageSize, currentPage, onPageChange, focusPostId,
}) => {
  const filteredPosts = useMemo(() => getFilteredSortedPosts(posts, {
    currentTab, tableSearch, tableContentType, tableStatus, tableSort, tableSortDir,
  }), [posts, currentTab, tableSearch, tableContentType, tableStatus, tableSort, tableSortDir]);

  // Threads replies render under their parent row; pagination counts parent threads only.
  const threadTree = useMemo(() => buildThreadTree(filteredPosts), [filteredPosts]);
  const total = filteredPosts.length;
  const threadTotal = threadTree.roots.length;
  const totalPages = Math.max(1, Math.ceil(threadTotal / pageSize));
  const page = Math.min(currentPage, totalPages);
  const pageRows = useMemo(
    () => threadTree.roots.slice((page - 1) * pageSize, page * pageSize).flatMap((root) => flattenThread(threadTree, root)),
    [threadTree, page, pageSize],
  );
  const pagePosts = useMemo(() => pageRows.map((row) => row.post), [pageRows]);

  useEffect(() => {
    if (!focusPostId || !pagePosts.some((post) => post.id === focusPostId)) return;
    const frame = window.requestAnimationFrame(() => {
      const row = document.getElementById(`table-row-${focusPostId}`);
      row?.scrollIntoView({ behavior: "smooth", block: "center" });
      row?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusPostId, pagePosts]);

  const platformsShown = PLATFORMS.filter((platform) => platform !== "li" && platform !== "x" || posts.some((post) => post.platform === platform));
  const types = useMemo(() => [...new Set((currentTab === "all" ? posts : posts.filter((post) => post.platform === currentTab)).map((post) => String(post.contentType || "").trim()).filter(Boolean))].sort(), [posts, currentTab]);
  const selectedIds = Object.keys(selectedPosts).filter((id) => selectedPosts[id]);
  const pageSelected = pagePosts.filter((post) => selectedPosts[post.id]).length;
  const headerChecked = pageSelected === 0 ? false : pageSelected === pagePosts.length ? true : "indeterminate";
  const filtersActive = Boolean(tableSearch.trim()) || tableContentType !== "all" || tableStatus !== "all";
  const SortIcon = tableSortDir === "desc" ? ArrowDownNarrowWide : ArrowUpNarrowWide;

  const rowProps = (post: Post) => ({
    id: `table-row-${post.id}`,
    "data-post-row": post.id,
    tabIndex: 0,
    "data-state": selectedPosts[post.id] ? "selected" : undefined,
    className: cn("cursor-pointer outline-none focus-visible:bg-panel-alt", focusPostId === post.id && "row-highlight"),
    onClick: (event: React.MouseEvent) => { if (!(event.target as HTMLElement).closest("[data-row-control]")) onViewPost(post); },
    onKeyDown: (event: React.KeyboardEvent) => { if (event.target === event.currentTarget && event.key === "Enter") onViewPost(post); },
  });

  return (
    <div>
      <PageHeader
        title="Posts"
        description={`${total.toLocaleString()} ${total === 1 ? "post" : "posts"}${filtersActive ? " match the filters" : ""}`}
        actions={<Button variant="secondary" onClick={onExport}><Download aria-hidden="true" />Export</Button>}
      />

      <ToggleGroup type="single" aria-label="Platform" value={currentTab} onValueChange={(value) => value && onTabChange(value as Platform | "all")} className="mb-3 flex w-full flex-nowrap sm:w-fit">
        <ToggleGroupItem value="all" className="h-8 flex-1 text-sm sm:flex-none">All</ToggleGroupItem>
        {platformsShown.map((platform) => (
          <ToggleGroupItem key={platform} value={platform} aria-label={platformDataMap[platform].name} className="h-8 flex-1 text-sm sm:flex-none">
            <PlatformIcon platform={platform} /><span className="max-sm:hidden">{platformDataMap[platform].name}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-[1_1_16rem]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden="true" />
          <Input type="search" value={tableSearch} placeholder="Search text, topics, post IDs…" aria-label="Search posts" className="pl-9" onChange={(event) => onSearchChange(event.target.value)} />
        </div>
        <Select value={tableContentType} onValueChange={onContentTypeChange}>
          <SelectTrigger aria-label="Content type" className="w-auto min-w-36 flex-1 sm:flex-none"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {types.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={tableStatus} onValueChange={onStatusChange}>
          <SelectTrigger aria-label="Status" className="w-auto min-w-36 flex-1 sm:flex-none"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {STATUS_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex flex-1 items-center gap-1 sm:flex-none">
          <Select value={tableSort} onValueChange={onSortChange}>
            <SelectTrigger aria-label="Sort by" className="w-auto min-w-40 flex-1"><span className="text-muted-foreground">Sort:</span><SelectValue /></SelectTrigger>
            <SelectContent>{SORTS.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
          </Select>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="secondary" size="icon" onClick={onSortDirChange} aria-label={tableSortDir === "desc" ? "Sorted descending, switch to ascending" : "Sorted ascending, switch to descending"}>
                <SortIcon aria-hidden="true" className="transition-transform duration-standard ease-out" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{tableSortDir === "desc" ? "Descending" : "Ascending"}</TooltipContent>
          </Tooltip>
        </div>
        {filtersActive && <Button variant="ghost" onClick={onClearFilters}><X aria-hidden="true" />Clear</Button>}
      </div>

      {selectedIds.length > 0 && (
        <div className="enter-fade sticky top-0 z-sticky mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-panel-alt px-3 py-2" role="region" aria-label="Bulk actions">
          <span className="mr-auto text-sm font-semibold tabular-nums"><span className="count-bump" key={selectedIds.length}>{selectedIds.length}</span> selected</span>
          <Button variant="ghost" size="sm" onClick={() => onSelectVisible(selectedIds, false)}>Clear selection</Button>
          <Button variant="destructive" size="sm" className="delete-dip" onClick={onDeleteSelected}><Trash2 aria-hidden="true" />Delete {selectedIds.length}</Button>
        </div>
      )}

      {total === 0 ? (
        posts.length === 0
          ? <EmptyState icon={Plus} title="No posts yet" description="Create your first post or import a batch from JSON." action={<Button onClick={onCreate}><Plus aria-hidden="true" />Create post</Button>} />
          : <EmptyState icon={Search} title="No posts match these filters" description="Try another platform, type or status." action={<Button variant="secondary" onClick={onClearFilters}>Clear filters</Button>} />
      ) : (
        <>
          {/* Desktop and tablet: table */}
          <Table wrapperClassName="max-md:hidden" className="min-w-[920px] table-fixed">
            <colgroup>
              <col className="w-11" /><col /><col className="w-36" /><col className="w-32" /><col className="w-36" />
              <col className="w-20" /><col className="w-20" /><col className="w-24" /><col className="w-24" /><col className="w-12" />
            </colgroup>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pr-0">
                  <Checkbox aria-label="Select all on this page" checked={headerChecked} onCheckedChange={() => onSelectVisible(pagePosts.map((post) => post.id), headerChecked !== true)} />
                </TableHead>
                <TableHead>Post</TableHead>
                <TableHead>Scheduled</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Published</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Likes</TableHead>
                <TableHead className="text-right">Comments</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="stagger">
              {pageRows.map(({ post, depth }) => (
                <TableRow key={post.id} {...rowProps(post)}>
                  <TableCell className="pr-0" data-row-control>
                    <Checkbox aria-label="Select post" checked={Boolean(selectedPosts[post.id])} onCheckedChange={() => onToggleSelect(post.id)} />
                  </TableCell>
                  <TableCell>
                    <div className={cn("flex min-w-0 items-start gap-2.5", depth > 0 && "border-l border-border pl-2")} style={depth > 0 ? { marginLeft: `${(depth - 1) * 1.25 + 0.5}rem` } : undefined}>
                      {depth > 0 ? <CornerDownRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Reply" /> : <PlatformIcon platform={post.platform} className="mt-0.5" />}
                      <div className="min-w-0">
                        <TruncatedText text={previewText(post)} lines={2} className={depth > 0 ? "text-sm" : "font-medium"} />
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{platformDataMap[post.platform].name} · {isThreadReply(post) ? "Reply" : post.contentType || "Post"}</span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{formatDate(post.date)}<span className="block text-xs text-muted-foreground">{formatTime(post.time)}</span></TableCell>
                  <TableCell><StatusBadge status={post.status} /></TableCell>
                  <TableCell className="whitespace-nowrap text-sm tabular-nums">{post.publishedAt ? formatDateTime(post.publishedAt) : <span className="text-subtle">—</span>}</TableCell>
                  <TableCell className="text-right tabular-nums">{metric(post, "views")}</TableCell>
                  <TableCell className="text-right tabular-nums">{metric(post, "likes")}</TableCell>
                  <TableCell className="text-right tabular-nums">{metric(post, "comments")}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{relativeTime(post.metricsUpdatedAt)}</TableCell>
                  <TableCell className="px-1" data-row-control>
                    <RowMenu post={post} onView={() => onViewPost(post)} onReuse={() => onReusePost(post)} onDelete={() => onDeletePost(post.id)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {/* Phones: cards */}
          <ul className="stagger flex flex-col gap-2 md:hidden">
            {pageRows.map(({ post, depth }) => (
              <li key={post.id} {...rowProps(post)} style={depth > 0 ? { marginLeft: `${Math.min(depth, 3) * 1.25}rem` } : undefined} className={cn("flex min-w-0 cursor-pointer gap-3 rounded-lg border border-border bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring", depth > 0 && "-mt-1", selectedPosts[post.id] && "border-border-strong bg-panel-alt", focusPostId === post.id && "row-highlight")}>
                <div data-row-control className="pt-0.5"><Checkbox aria-label="Select post" checked={Boolean(selectedPosts[post.id])} onCheckedChange={() => onToggleSelect(post.id)} /></div>
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {depth > 0 ? <CornerDownRight className="size-3.5 shrink-0" aria-label="Reply" /> : <PlatformIcon platform={post.platform} />}
                    <span className="truncate">{isThreadReply(post) ? "Reply" : post.contentType || "Post"}</span>
                    <StatusBadge status={post.status} />
                  </div>
                  <TruncatedText text={previewText(post)} lines={2} className="text-sm font-medium" />
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    {formatDate(post.date)} · {formatTime(post.time)}{post.views != null && <> · {metric(post, "views")} views</>}
                  </p>
                </div>
                <div data-row-control><RowMenu post={post} onView={() => onViewPost(post)} onReuse={() => onReusePost(post)} onDelete={() => onDeletePost(post.id)} /></div>
              </li>
            ))}
          </ul>

          <nav aria-label="Pagination" className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span className="tabular-nums">{((page - 1) * pageSize + 1).toLocaleString()}–{Math.min(page * pageSize, threadTotal).toLocaleString()} of {threadTotal.toLocaleString()}{threadTotal !== total && " threads"}</span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" aria-label="First page" onClick={() => onPageChange(1)} disabled={page === 1}><ChevronsLeft aria-hidden="true" /></Button>
              <Button variant="ghost" size="icon" aria-label="Previous page" onClick={() => onPageChange(page - 1)} disabled={page === 1}><ChevronLeft aria-hidden="true" /></Button>
              <span className="px-2 tabular-nums">Page {page} of {totalPages}</span>
              <Button variant="ghost" size="icon" aria-label="Next page" onClick={() => onPageChange(page + 1)} disabled={page === totalPages}><ChevronRight aria-hidden="true" /></Button>
              <Button variant="ghost" size="icon" aria-label="Last page" onClick={() => onPageChange(totalPages)} disabled={page === totalPages}><ChevronsRight aria-hidden="true" /></Button>
            </div>
          </nav>
        </>
      )}
    </div>
  );
};

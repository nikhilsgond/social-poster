// src/App.tsx
// App shell: header, view switching, and the one place overlays are opened.
// Posts live in PostContext; this file owns view/filter/overlay state only.

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { PostProvider, usePostContext } from "./context/PostContext";
import { useToast, ToastProvider } from "./components/common/Toast";
import { platformDataMap } from "./components/common/PlatformIcon";
import { Calendar } from "./components/Calendar/Calendar";
import type { CalendarMonthSyncState, CalendarPlatformSyncState, CalendarSyncRequest } from "./components/Calendar/Calendar";
import { Tables, getFilteredSortedPosts } from "./components/Tables/Tables";
import { buildThreadTree } from "./lib/threadReplies";
import { Analysis } from "./components/Analysis/Analysis";
import { MediaUpload } from "./components/MediaUpload/MediaUpload";
import { CreatePostDialog, type CreateWorkflowMode } from "./components/CreatePost/CreatePostDialog";
import { EditPostDialog } from "./components/Post/EditPostDialog";
import { ExportDialog, type ExportRequest } from "./components/Export/ExportDialog";
import { ReuseSchedulerModal } from "./components/ReuseScheduler/ReuseSchedulerModal";
import { AppHeader } from "./components/app/AppHeader";
import { CommandPalette } from "./components/app/CommandPalette";
import { Button } from "./components/ui/button";
import { CloudOff, RefreshCw } from "lucide-react";
import { EmptyState } from "./components/app/EmptyState";
import { AnalyticsSkeleton, CalendarSkeleton, TableSkeleton } from "./components/app/LoadingSkeletons";
import { TooltipProvider } from "./components/ui/tooltip";
import type { Platform, Post } from "./types/post";
import { syncMetrics } from "./lib/backend";
import type { MetricsSyncPlatform } from "./lib/backend";
import { exportRecordsToCSV, filterPostsForExport, toExportRecords } from "./lib/exportPosts";
import type { ExportPostRecord } from "./lib/exportPosts";
import { useAppView, type View } from "./hooks/useAppView";
import "./index.css";

const METRICS_SYNC_PLATFORMS: MetricsSyncPlatform[] = ["ig", "th", "fb", "yt"];
const DEFAULT_MONTH = { year: new Date().getFullYear(), month: new Date().getMonth() };
const UNDO_WINDOW_MS = 6000;

type Overlay = "create" | "edit" | "reuse" | "export" | "palette" | null;

// ── URL State Helpers ──
function loadUrlState() {
  const params = new URLSearchParams(window.location.search);
  const month = params.get("month");
  return {
    year: Number(params.get("year")) || DEFAULT_MONTH.year,
    month: month !== null && month !== "" && !Number.isNaN(Number(month)) ? Number(month) : DEFAULT_MONTH.month,
    tableTab: params.get("tab") || "all",
    tableSearch: params.get("search") || "",
    tableContentType: params.get("type") || "all",
    tableStatus: params.get("status") || "all",
    tableSort: params.get("sort") || "date",
    tableSortDir: params.get("dir") || "asc",
    tablePage: Number(params.get("page")) || 1,
    editPostId: params.get("edit") || "",
  };
}

/** Mirror filter state into the URL (replace, so filters do not flood history). */
function syncUrlState(view: View, state: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  params.set("view", view);
  Object.entries(state).forEach(([key, value]) => {
    if (value !== undefined && value !== "" && value !== "all") params.set(key, String(value));
  });
  window.history.replaceState(window.history.state, "", `${window.location.pathname}?${params}`);
}

function isTypingTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.getAttribute("role") === "combobox");
}

// ── Main App Content ──
function AppContent() {
  const { showToast } = useToast();
  const { state, dispatch, addPostDetailed, updatePost, deletePost, movePost, refreshPosts, rebuildPostsCache, rebuildingPostsCache } = usePostContext();
  const { posts: allPosts, selectedPosts, loading, error } = state;

  const [view, navigate] = useAppView();
  const initialUrl = useRef(loadUrlState()).current;

  // ── Deferred delete: hidden at once, deleted for real after the undo window ──
  const [pendingDeletes, setPendingDeletes] = useState<Set<string>>(() => new Set());
  const posts = useMemo(() => pendingDeletes.size ? allPosts.filter((post) => !pendingDeletes.has(post.id)) : allPosts, [allPosts, pendingDeletes]);

  // ── Calendar state ──
  const [currentMonth, setCurrentMonth] = useState({ year: initialUrl.year, month: initialUrl.month });

  // ── Table filter state ──
  const [tableTab, setTableTab] = useState<Platform | "all">(initialUrl.tableTab as Platform | "all");
  const [tableSearch, setTableSearch] = useState(initialUrl.tableSearch);
  const [tableContentType, setTableContentType] = useState(initialUrl.tableContentType);
  const [tableStatus, setTableStatus] = useState(initialUrl.tableStatus);
  const [tableSort, setTableSort] = useState(initialUrl.tableSort);
  const [tableSortDir, setTableSortDir] = useState(initialUrl.tableSortDir);
  const tablePageSize = 15;
  const [tablePage, setTablePage] = useState(initialUrl.tablePage);
  const [focusedTablePostId, setFocusedTablePostId] = useState<string | null>(null);

  // ── Overlays: exactly one at a time. Payloads outlive `overlay` so exit animations keep their content. ──
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [createMode, setCreateMode] = useState<CreateWorkflowMode>("single");
  const [createPreset, setCreatePreset] = useState<{ date?: string; platform?: Platform } | null>(null);
  const [editPostId, setEditPostId] = useState<string | null>(null);
  const [reuseSource, setReuseSource] = useState<Post | null>(null);
  const closeOverlay = useCallback(() => setOverlay(null), []);
  const [retrying, setRetrying] = useState(false);
  const retryLoad = useCallback(async () => {
    setRetrying(true);
    try { await refreshPosts(); } catch { /* the error banner stays */ } finally { setRetrying(false); }
  }, [refreshPosts]);

  // Route change closes every overlay (dialogs here; popovers and menus unmount with their view).
  useEffect(() => { setOverlay(null); }, [view]);

  const [printExport, setPrintExport] = useState<{ records: ExportPostRecord[]; period: string; platform: string } | null>(null);
  const [monthSync, setMonthSync] = useState<CalendarMonthSyncState>({ running: false, monthLabel: "", results: {} });

  useEffect(() => {
    syncUrlState(view, {
      year: currentMonth.year, month: currentMonth.month,
      tab: tableTab, search: tableSearch, type: tableContentType, status: tableStatus,
      sort: tableSort === "date" ? undefined : tableSort, dir: tableSortDir === "asc" ? undefined : tableSortDir,
      page: tablePage > 1 ? tablePage : undefined,
    });
  }, [view, currentMonth, tableTab, tableSearch, tableContentType, tableStatus, tableSort, tableSortDir, tablePage]);

  // ?edit=<id> deep link opens the post once posts have loaded.
  const deepLinkHandled = useRef(false);
  useEffect(() => {
    if (deepLinkHandled.current || loading || !initialUrl.editPostId) return;
    deepLinkHandled.current = true;
    if (allPosts.some((post) => post.id === initialUrl.editPostId)) { setEditPostId(initialUrl.editPostId); setOverlay("edit"); }
  }, [allPosts, loading, initialUrl.editPostId]);

  // ── Openers ──
  const openCreate = useCallback((mode: CreateWorkflowMode = "single", preset?: { date?: string; platform?: Platform }) => {
    setCreateMode(mode);
    setCreatePreset(preset || null);
    setOverlay("create");
  }, []);
  const openEdit = useCallback((post: Post) => { setEditPostId(post.id); setOverlay("edit"); }, []);
  const openReuse = useCallback((post: Post | null = null) => { setReuseSource(post); setOverlay("reuse"); }, []);
  const openExport = useCallback(() => setOverlay("export"), []);

  // ── Delete with undo ──
  const requestDelete = useCallback((ids: string[]) => {
    if (!ids.length) return;
    setPendingDeletes((current) => new Set([...current, ...ids]));
    setOverlay((current) => (current === "edit" ? null : current));
    dispatch({ type: "SET_SELECTED", payload: {} });
    let undone = false;
    const restore = () => setPendingDeletes((current) => { const next = new Set(current); ids.forEach((id) => next.delete(id)); return next; });
    // shortcut: deletes queued in this tab are lost if it closes within the undo window; move to a server-side soft delete if that matters.
    window.setTimeout(async () => {
      if (undone) return;
      for (const id of ids) await deletePost(id, { notify: false });
      restore(); // failures stay in context state and reappear; successes are already gone
    }, UNDO_WINDOW_MS);
    showToast(ids.length === 1 ? "Post deleted" : `${ids.length} posts deleted`, "", "info", UNDO_WINDOW_MS, {
      label: "Undo",
      onClick: () => { undone = true; restore(); },
    });
  }, [deletePost, dispatch, showToast]);

  // ── Metrics sync ──
  const handleSync = useCallback(async (request: CalendarSyncRequest) => {
    if (monthSync.running) return;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const localDate = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
    let start: Date;
    let end: Date;
    let monthLabel: string;
    if (request.preset === "all") {
      start = new Date(2026, 0, 1);
      end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
      monthLabel = `1 Jan 2026 – today`;
    } else if (request.preset === "custom") {
      if (!request.startDate || !request.endDate || request.startDate > request.endDate) {
        showToast("Invalid sync range", "Choose a valid start and end date.", "warning");
        return;
      }
      start = new Date(`${request.startDate}T00:00:00`);
      const selectedEnd = new Date(`${request.endDate}T00:00:00`);
      end = new Date(selectedEnd.getFullYear(), selectedEnd.getMonth(), selectedEnd.getDate() + 1);
      monthLabel = `${request.startDate} – ${request.endDate}`;
    } else {
      const days = request.preset === "7d" ? 7 : request.preset === "30d" ? 30 : 90;
      start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
      end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
      monthLabel = `Last ${days} days`;
    }
    const startDate = localDate(start);
    const endDateExclusive = localDate(end);
    const requestedPlatforms = request.platform === "all" ? METRICS_SYNC_PLATFORMS : [request.platform];
    const pendingResults = Object.fromEntries(requestedPlatforms.map((platform) => [
      platform,
      { status: "pending", discovered: 0, added: 0, existing: 0, processed: 0, failed: 0, snapshotFailures: 0 } satisfies CalendarPlatformSyncState,
    ])) as Partial<Record<MetricsSyncPlatform, CalendarPlatformSyncState>>;
    const completedResults: Partial<Record<MetricsSyncPlatform, CalendarPlatformSyncState>> = {};
    setMonthSync({ running: true, monthLabel, results: pendingResults });

    for (const platform of requestedPlatforms) {
      setMonthSync((current) => ({ ...current, results: { ...current.results, [platform]: { ...current.results[platform]!, status: "running" } } }));
      let platformState: CalendarPlatformSyncState;
      try {
        const report = await syncMetrics({
          startDate, endDateExclusive,
          startTime: start.toISOString(), endTimeExclusive: end.toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          platforms: [platform],
        });
        const result = report.platforms[platform];
        const discovered = result?.discovered ?? report.summary.discovered;
        const failed = result?.failed ?? report.summary.failed;
        const updated = result?.updated ?? report.summary.updated;
        const hasErrors = Boolean(result?.errors.length || report.errors.length || report.success === false);
        platformState = {
          status: result?.unavailable ? "unavailable" : failed === 0 && !hasErrors ? "succeeded" : updated > 0 ? "partial" : "failed",
          discovered,
          added: result?.added ?? report.summary.added,
          existing: result?.existing ?? report.summary.existing,
          processed: updated + failed,
          failed,
          snapshotFailures: result?.snapshotFailures ?? report.summary.snapshotFailures,
          message: result?.errors[0] || report.errors[0],
        };
      } catch (err: any) {
        platformState = { status: "failed", discovered: 0, added: 0, existing: 0, processed: 0, failed: 0, snapshotFailures: 0, message: err?.message || "Metrics sync failed." };
      }
      completedResults[platform] = platformState;
      setMonthSync((current) => ({ ...current, results: { ...current.results, [platform]: platformState } }));
    }

    const refreshResults = await Promise.allSettled([refreshPosts({
      platforms: requestedPlatforms, startDate, endDateExclusive,
      startTime: start.toISOString(), endTimeExclusive: end.toISOString(),
    })]);
    setMonthSync((current) => ({ ...current, running: false }));
    const refreshFailed = refreshResults.some((result) => result.status === "rejected");
    const completed = Object.values(completedResults);
    const successfulPlatforms = completed.filter((result) => result.status === "succeeded").length;
    const attentionPlatforms = completed.length - successfulPlatforms;
    const syncTarget = request.platform === "all" ? "all supported platforms" : platformDataMap[request.platform].name;
    showToast(
      refreshFailed || attentionPlatforms > 0 ? "Sync finished with issues" : "Sync complete",
      refreshFailed
        ? `${monthLabel} synced, but some refreshed data could not be loaded.`
        : attentionPlatforms > 0
          ? `${successfulPlatforms} succeeded, ${attentionPlatforms} need attention. See the platform results.`
          : `${monthLabel}: metrics updated for ${syncTarget}.`,
      refreshFailed || attentionPlatforms > 0 ? "warning" : "success",
    );
  }, [monthSync.running, refreshPosts, showToast]);

  // ── Table helpers ──
  const clearFilters = useCallback(() => {
    setTableSearch(""); setTableContentType("all"); setTableStatus("all");
    setTableSort("date"); setTableSortDir("asc"); setTablePage(1);
  }, []);

  const navMonth = useCallback((delta: number) => {
    setCurrentMonth((prev) => {
      const m = prev.month + delta;
      return { year: prev.year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 };
    });
  }, []);
  const goToday = useCallback(() => setCurrentMonth({ year: new Date().getFullYear(), month: new Date().getMonth() }), []);

  const jumpToTable = useCallback((postId: string) => {
    const target = posts.find((post) => post.id === postId);
    if (!target) return;
    const tablePosts = getFilteredSortedPosts(posts, { currentTab: target.platform, tableSearch: "", tableContentType: "all", tableStatus: "all", tableSort, tableSortDir });
    // The table paginates by thread, so locate the thread that holds this post (it may be a reply).
    const tree = buildThreadTree(tablePosts);
    const rootId = tree.rootIdOf.get(postId);
    const postIndex = tree.roots.findIndex((post) => post.id === rootId);
    setTableTab(target.platform);
    setTableSearch(""); setTableContentType("all"); setTableStatus("all");
    setTablePage(postIndex >= 0 ? Math.floor(postIndex / tablePageSize) + 1 : 1);
    setFocusedTablePostId(postId);
    navigate("tables");
  }, [posts, tableSort, tableSortDir, navigate]);

  useEffect(() => {
    if (!focusedTablePostId) return;
    const timer = window.setTimeout(() => setFocusedTablePostId(null), 2400);
    return () => window.clearTimeout(timer);
  }, [focusedTablePostId]);

  // ── Export ──
  const downloadExport = useCallback((contents: string, type: string, filename: string) => {
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }, []);

  const platformLabel = tableTab === "all" ? "All platforms" : platformDataMap[tableTab].name;
  const runExport = useCallback(({ type, range, from, to }: ExportRequest) => {
    const matchingPosts = filterPostsForExport(posts, tableTab, { type: range, from, to });
    const period = range === "custom" ? `${from} to ${to}` : `last ${range} days`;
    if (!matchingPosts.length) {
      showToast("Nothing to export", `No ${tableTab === "all" ? "posts" : `${platformLabel} posts`} in the ${period}.`, "info");
      return;
    }
    const records = toExportRecords(matchingPosts);
    const basename = `social-planner-${tableTab === "all" ? "all-platforms" : tableTab}-${range === "custom" ? `${from}-to-${to}` : `${range}d`}`;
    setOverlay(null);
    const count = `${records.length} ${records.length === 1 ? "post" : "posts"}`;
    if (type === "json") {
      downloadExport(JSON.stringify(records, null, 2), "application/json", `${basename}.json`);
      showToast("Export ready", `${count} exported as JSON.`, "success");
    } else if (type === "csv") {
      downloadExport(`﻿${exportRecordsToCSV(records)}`, "text/csv;charset=utf-8", `${basename}.csv`);
      showToast("Export ready", `${count} exported as CSV.`, "success");
    } else {
      setPrintExport({ records, period, platform: platformLabel });
    }
  }, [downloadExport, platformLabel, posts, tableTab, showToast]);

  useEffect(() => {
    if (!printExport) return;
    const timer = window.setTimeout(() => { window.print(); setPrintExport(null); }, 0);
    return () => window.clearTimeout(timer);
  }, [printExport]);

  // ── Keyboard: Cmd/Ctrl+K palette, N new post, arrows/T/Home month on the calendar ──
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOverlay((current) => (current === "palette" ? null : current === null ? "palette" : current));
        return;
      }
      if (overlay || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      if (document.querySelector("[role=dialog], [role=alertdialog], [role=menu]")) return;
      if (event.key === "n" || event.key === "N") { event.preventDefault(); openCreate(); return; }
      if (view === "calendar") {
        if (event.key === "ArrowLeft") { event.preventDefault(); navMonth(-1); }
        else if (event.key === "ArrowRight") { event.preventDefault(); navMonth(1); }
        else if (event.key === "Home" || event.key === "t" || event.key === "T") { event.preventDefault(); goToday(); }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [overlay, view, navMonth, goToday, openCreate]);

  const editPost = editPostId ? allPosts.find((post) => post.id === editPostId) ?? null : null;

  return (
    <div className={`app${printExport ? " export-printing" : ""}`}>
      <AppHeader
        view={view}
        onNavigate={navigate}
        onCreate={() => openCreate()}
        onImport={() => openCreate("json")}
        onExport={openExport}
        onRebuildCache={() => void rebuildPostsCache().catch(() => showToast("Cache rebuild failed", "Could not refresh posts from Supabase. Try again.", "error"))}
        rebuildingCache={rebuildingPostsCache}
        onOpenPalette={() => setOverlay("palette")}
      />

      <main id="mainArea">
        <div className="view-panel">
          {error && !loading && (
            allPosts.length === 0 && view !== "media-upload" ? (
              <EmptyState icon={CloudOff} title="Couldn't load posts" description={error} action={<Button onClick={retryLoad} loading={retrying}><RefreshCw aria-hidden="true" />Try again</Button>} />
            ) : (
              <div role="alert" className="enter-fade mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--status-publishing-border)] bg-panel-alt px-3 py-2 text-sm">
                <CloudOff className="size-4 shrink-0 text-warning" aria-hidden="true" />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><strong>Showing saved data.</strong> <span className="text-muted-foreground">{error}</span></span>
                <Button size="sm" variant="secondary" onClick={retryLoad} loading={retrying}>Try again</Button>
              </div>
            )
          )}
          {loading && view === "calendar" && <CalendarSkeleton />}
          {loading && view === "tables" && <TableSkeleton />}
          {loading && view === "metrics" && <AnalyticsSkeleton />}

          <div hidden={view !== "media-upload"} className="view-enter">
            <MediaUpload />
          </div>

          {view === "calendar" && !loading && !(error && allPosts.length === 0) && (
            <div className="view-enter">
              <Calendar
                year={currentMonth.year}
                month={currentMonth.month}
                onPrevMonth={() => navMonth(-1)}
                onNextMonth={() => navMonth(1)}
                onToday={goToday}
                onOpenPost={openEdit}
                onAddPost={(preset) => openCreate("single", { date: preset?.date, platform: preset?.platform })}
                onJumpToTable={jumpToTable}
                posts={posts}
                onMovePost={movePost}
                onSync={handleSync}
                monthSync={monthSync}
              />
            </div>
          )}

          {view === "tables" && !loading && !(error && allPosts.length === 0) && (
            <div className="view-enter"><Tables
              currentTab={tableTab}
              onTabChange={(tab) => { setTableTab(tab); setTablePage(1); }}
              posts={posts}
              tableSearch={tableSearch}
              onSearchChange={(value) => { setTableSearch(value); setTablePage(1); }}
              tableContentType={tableContentType}
              onContentTypeChange={(value) => { setTableContentType(value); setTablePage(1); }}
              tableStatus={tableStatus}
              onStatusChange={(value) => { setTableStatus(value); setTablePage(1); }}
              tableSort={tableSort}
              onSortChange={(value) => { setTableSort(value); setTablePage(1); }}
              tableSortDir={tableSortDir}
              onSortDirChange={() => setTableSortDir((dir) => (dir === "asc" ? "desc" : "asc"))}
              onDeleteSelected={() => requestDelete(Object.keys(selectedPosts).filter((id) => selectedPosts[id]))}
              onExport={openExport}
              onCreate={() => openCreate()}
              onViewPost={openEdit}
              onDeletePost={(id) => requestDelete([id])}
              onReusePost={openReuse}
              onClearFilters={clearFilters}
              selectedPosts={selectedPosts}
              onToggleSelect={(id) => dispatch({ type: "SELECT_TOGGLE", payload: id })}
              onSelectVisible={(ids, selected) => dispatch({ type: "SET_SELECTED", payload: { ...selectedPosts, ...Object.fromEntries(ids.map((id) => [id, selected])) } })}
              pageSize={tablePageSize}
              currentPage={tablePage}
              onPageChange={setTablePage}
              focusPostId={focusedTablePostId}
            /></div>
          )}

          {view === "metrics" && !loading && !(error && allPosts.length === 0) && <div className="view-enter"><Analysis posts={posts} /></div>}
        </div>
      </main>

      <CreatePostDialog
        open={overlay === "create"}
        mode={createMode}
        onModeChange={setCreateMode}
        preset={createPreset}
        posts={posts}
        onCreate={addPostDetailed}
        onClose={closeOverlay}
      />
      <EditPostDialog
        open={overlay === "edit"}
        post={editPost}
        onClose={closeOverlay}
        onSave={updatePost}
        onDelete={(post) => requestDelete([post.id])}
        onReuse={openReuse}
      />
      <ReuseSchedulerModal open={overlay === "reuse"} sourcePost={reuseSource} onClose={closeOverlay} />
      <CommandPalette
        open={overlay === "palette"}
        onOpenChange={(open) => setOverlay(open ? "palette" : null)}
        posts={posts}
        onNavigate={navigate}
        onCreate={() => openCreate()}
        onImport={() => openCreate("json")}
        onExport={openExport}
        onOpenPost={openEdit}
      />
      <ExportDialog open={overlay === "export"} platformLabel={platformLabel} onClose={closeOverlay} onExport={runExport} />

      {printExport && (
        <section className="export-print-sheet">
          <h1>Social Planner export</h1>
          <p>{printExport.platform} · {printExport.period}</p>
          <table>
            <thead><tr><th>Platform</th><th>Type</th><th>Post</th><th>Status</th><th>Scheduled</th><th>Published</th><th>Views</th><th>Likes</th><th>Comments</th><th>Shares</th><th>Platform post ID</th><th>Post URL</th></tr></thead>
            <tbody>
              {printExport.records.map((record, index) => (
                <tr key={`${record.platformPostId}-${index}`}>
                  <td>{record.platform}</td><td>{record.contentType}</td><td>{record.title || record.caption || record.content || record.topic || record.description}</td><td>{record.status}</td><td>{record.scheduledAt}</td><td>{record.publishedAt}</td><td>{record.views}</td><td>{record.likes}</td><td>{record.comments}</td><td>{record.shares}</td><td>{record.platformPostId}</td><td>{record.postUrl}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

// ── Root App ──
export default function App() {
  return (
    <ToastProvider>
      <TooltipProvider delayDuration={400} skipDelayDuration={200}>
        <PostProvider>
          <AppContent />
        </PostProvider>
      </TooltipProvider>
    </ToastProvider>
  );
}

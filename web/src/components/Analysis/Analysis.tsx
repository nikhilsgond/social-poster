import React, { useMemo, useState } from "react";
import type { Post } from "../../types/post";
import { PlatformIcon, platformDataMap } from "../common/PlatformIcon";
import { BarChart3, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { TruncatedText } from "@/components/app/TruncatedText";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Label } from "@/components/ui/label";
import { FormField } from "@/components/app/FormField";
import { DatePicker } from "@/components/app/DatePicker";
import { ANALYSIS_PLATFORMS, MIN_COHORT_SIZE, averageGroups, cohortKey, cohorts, engagement, engagementRate, filterAnalysisPosts, metric, performanceIndex, postPreview, postUrl, publicationParts, sortPosts, summarize, timeline } from "../../lib/analysis";
import type { ChartPoint, Filters, Range, Sort } from "../../lib/analysis";

const number = (value: number | null, digits = 0) => value === null ? "N/A" : value.toLocaleString(undefined, { maximumFractionDigits: digits });
const percent = (value: number | null) => value === null ? "N/A" : `${number(value, 2)}%`;
const platformName = (key: string) => platformDataMap[key as Post["platform"]]?.name || key;
const shortDate = (value: string) => value.length === 7 ? value : value.slice(5);

// SVG keeps charts lightweight; every point has a visible, keyboard-accessible tooltip.
function Chart({ title, subtitle, points, line = false, horizontal = false, dates = false }: { title: string; subtitle: string; points: ChartPoint[]; line?: boolean; horizontal?: boolean; dates?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const width = 640, height = horizontal ? Math.max(200, points.length * 32 + 40) : 225;
  const maxValue = Math.max(1, ...points.map(p => p.value ?? 0));
  const left = horizontal ? 145 : Math.max(44, 16 + number(maxValue).length * 9), right = 18, top = 15, bottom = 38;
  const max = maxValue;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const x = (i: number) => left + (i + .5) / Math.max(1, points.length) * plotWidth;
  const y = (v: number) => top + plotHeight - v / max * plotHeight;
  const step = Math.max(1, Math.ceil(points.length / 6));
  let previous = false;
  const path = points.map((p, i) => {
    if (p.value === null) { previous = false; return ""; }
    const command = `${previous ? "L" : "M"}${x(i)},${y(p.value)}`; previous = true; return command;
  }).join(" ");
  return <Card className="analysis-chart p-4">
    <h2 className="truncate text-sm font-bold">{title}</h2><p className="chart-subtitle">{subtitle}</p>
    {!points.length ? <p className="analysis-empty-chart">No published posts in this selection.</p> : <>
      <div className="analysis-plot"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
        {!horizontal && [0, .5, 1].map(t => <g key={t}><line x1={left} x2={width - right} y1={y(max * t)} y2={y(max * t)} className="analysis-gridline" /><text x={left - 8} y={y(max * t) + 4} textAnchor="end">{number(max * t)}</text></g>)}
        {horizontal && <><text x={left} y={height - 12}>0</text><text x={width - right} y={height - 12} textAnchor="end">{number(max, 1)}</text></>}
        {line && <path d={path} fill="none" stroke="var(--text)" strokeWidth="2" className="chart-line" />}
        {points.map((point, i) => {
          const barWidth = Math.max(2, plotWidth / points.length * .65);
          const rowY = top + i * 32;
          const color = ANALYSIS_PLATFORMS.includes(point.label as any) ? platformDataMap[point.label as Post["platform"]].shade : "var(--muted)";
          return <g key={point.label} tabIndex={0} role="img" aria-label={`${point.label}: ${number(point.value, 1)}${point.count !== undefined ? `; ${point.count} posts` : ""}`} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}>
            <title>{`${point.label}: ${number(point.value, 1)}`}</title>
            {horizontal ? <><text x={left - 12} y={rowY + 12} textAnchor="end">{platformName(point.label).slice(0, 24)}</text><rect x={left} y={rowY} width={(point.value ?? 0) / max * plotWidth} height={16} fill={color} /><rect x={left} y={rowY - 3} width={plotWidth} height={25} fill="transparent" /></> : <>
              {line ? point.value !== null && <circle cx={x(i)} cy={y(point.value)} r={active === i ? 5 : 3} fill="var(--text)" /> : point.value !== null && <rect x={x(i) - barWidth / 2} y={y(point.value)} width={barWidth} height={plotHeight - (y(point.value) - top)} fill={color} />}
              <rect x={left + i / points.length * plotWidth} y={top} width={plotWidth / points.length} height={plotHeight} fill="transparent" />
              {(points.length <= 8 || i % step === 0 || i === points.length - 1) && <text x={x(i)} y={height - 12} textAnchor="middle">{dates ? shortDate(point.label) : point.label}</text>}
            </>}
          </g>;
        })}
      </svg></div>
      <div className="analysis-tooltip truncate" aria-live="polite">{active !== null ? `${dates ? points[active]?.label : platformName(points[active]?.label || "")}: ${number(points[active]?.value ?? null, 1)}${points[active]?.count !== undefined ? ` · ${points[active].count} posts` : ""}` : "Hover or focus a chart point for its value"}</div>
    </>}
  </Card>;
}

const SORT_OPTIONS: Array<[Sort, string]> = [["views", "Most Viewed"], ["engagement", "Most Engaged"], ["shares", "Most Shared"], ["comments", "Most Commented"], ["index", "Highest Performance Index"], ["newest", "Newest"], ["oldest", "Oldest"]];
export function Analysis({ posts }: { posts: Post[] }) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = publicationParts(new Date().toISOString(), timeZone).date;
  const [filters, setFilters] = useState<Filters>({ platform: "all", contentType: "all", range: "30d", start: today, end: today });
  const [sort, setSort] = useState<Sort>("views");
  const [page, setPage] = useState(1);
  const setFilter = (next: Partial<Filters>) => { setFilters(f => ({ ...f, ...next })); setPage(1); };
  const types = useMemo(() => [...new Set(posts.filter(p => p.status === "published" && (ANALYSIS_PLATFORMS as readonly string[]).includes(p.platform) && (filters.platform === "all" || p.platform === filters.platform)).map(p => p.contentType).filter(Boolean))].sort(), [posts, filters.platform]);
  const pool = useMemo(() => filterAnalysisPosts(posts, filters, timeZone), [posts, filters, timeZone, today]);
  const summary = useMemo(() => summarize(pool), [pool]);
  const groups = useMemo(() => cohorts(pool), [pool]);
  const indices = useMemo(() => { const map = new Map(groups.map(g => [g.key, g])); return new Map(pool.map(p => [p.id, performanceIndex(p, map.get(cohortKey(p)))])); }, [pool, groups]);
  const sorted = useMemo(() => sortPosts(pool, sort, indices), [pool, sort, indices]);
  const trends = useMemo(() => timeline(pool, timeZone), [pool, timeZone]);
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const days = averageGroups(pool, p => weekdays[publicationParts(p.publishedAt!, timeZone).weekday]);
  const hours = averageGroups(pool, p => String(publicationParts(p.publishedAt!, timeZone).hour).padStart(2, "0"));
  const fill = (labels: string[], data: ChartPoint[]) => labels.map(label => data.find(p => p.label === label) || { label, value: null, count: 0 });
  const likesLabel = filters.platform === "fb" ? "Reactions" : filters.platform === "all" ? "Likes / Reactions" : "Likes";
  const coverage = (available: number) => `${available} / ${summary.count} posts with data`;
  const cards = [
    ["Total Views", number(summary.views.total), coverage(summary.views.available)],
    ["Total Engagements", number(summary.engagements.total), summary.partial ? "Partial · available metrics only" : "Likes/reactions + comments + shares"],
    ["Avg Views / Post", number(summary.avgViews, 1), coverage(summary.views.available)],
    ["Engagement Rate", percent(summary.rate), summary.partial ? "Partial · available engagements / views" : "Engagements / views"],
    ["Published Posts", number(summary.count), "In the selected publication cohort"],
    [`Avg ${likesLabel}`, number(summary.avgLikes, 1), coverage(summary.likes.available)],
    ["Avg Comments", number(summary.avgComments, 1), coverage(summary.comments.available)],
    ["Avg Shares", number(summary.avgShares, 1), coverage(summary.shares.available)],
  ];
  const formatDate = (timestamp: string) => new Date(timestamp).toLocaleString(undefined, { timeZone, year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const preview = (post: Post) => { const url = postUrl(post); return url ? <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 max-w-full items-start gap-1 hover:underline"><TruncatedText text={postPreview(post)} lines={2} /><ExternalLink className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden="true" /></a> : <TruncatedText text={postPreview(post)} lines={2} />; };
  const pageCount = Math.max(1, Math.ceil(sorted.length / 25)), currentPage = Math.min(page, pageCount);
  return <div>
    <PageHeader title="Analytics" description="Current performance of published posts, grouped by when they went out." />
    <div className="mb-3 flex flex-wrap items-end gap-3">
      <FormField label="Platform" className="min-w-40 flex-1 sm:flex-none">{(control) => (
        <Select value={filters.platform} onValueChange={(value) => setFilter({ platform: value as Filters["platform"], contentType: "all" })}>
          <SelectTrigger {...control}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All platforms</SelectItem>{ANALYSIS_PLATFORMS.map((p) => <SelectItem key={p} value={p}><PlatformIcon platform={p} />{platformName(p)}</SelectItem>)}</SelectContent>
        </Select>
      )}</FormField>
      <FormField label="Type" className="min-w-36 flex-1 sm:flex-none">{(control) => (
        <Select value={filters.contentType} onValueChange={(value) => setFilter({ contentType: value })}>
          <SelectTrigger {...control}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All types</SelectItem>{types.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
        </Select>
      )}</FormField>
      <div className="grid gap-1.5">
        <Label id="analysis-range">Published</Label>
        <ToggleGroup type="single" aria-labelledby="analysis-range" value={filters.range} onValueChange={(value) => value && setFilter({ range: value as Range })}>
          {([["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["all", "All time"], ["custom", "Custom"]] as const).map(([value, label]) => <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      {filters.range === "custom" && <>
        <FormField label="From" className="w-44">{(control) => <DatePicker {...control} value={filters.start} max={filters.end} onChange={(start) => setFilter({ start })} />}</FormField>
        <FormField label="To" className="w-44">{(control) => <DatePicker {...control} value={filters.end} min={filters.start} onChange={(end) => setFilter({ end })} />}</FormField>
      </>}
    </div>
    <p className="mb-4 text-xs leading-relaxed text-subtle">{summary.count} published posts · {timeZone} · Averages exclude unavailable metrics. N/A means unavailable or an undefined calculation; reported zero remains 0.{summary.partial && " Engagement includes available metrics only; missing metrics are not counted as zero."}</p>
    <div className="stagger mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(([label, value, note]) => <Card className="p-4" key={label}><p className="truncate text-xs font-semibold text-muted-foreground">{label}</p><p className="mt-1 truncate text-xl font-extrabold tabular-nums tracking-tight">{value}</p><TruncatedText text={note} className="mt-0.5 text-2xs text-subtle" /></Card>)}</div>
    {!pool.length && <EmptyState className="mb-4" icon={BarChart3} title="No published posts here" description="Try another platform, type or date range." />}
    <div className="analysis-charts">
      <Chart title="Views Over Time" subtitle={`Current views of posts published each ${trends.grouping}; not views gained.`} points={trends.views} line dates />
      <Chart title="Engagement Over Time" subtitle={`Available engagements of posts published each ${trends.grouping}${summary.partial ? " · partial coverage" : ""}.`} points={trends.engagement} line dates />
      <Chart title="Posts Published Over Time" subtitle={`Published posts per ${trends.grouping}.`} points={trends.posts} dates />
      <Chart title="Performance by Platform" subtitle="Average views per post with view data." points={fill(filters.platform === "all" ? [...ANALYSIS_PLATFORMS] : [filters.platform], averageGroups(pool, p => p.platform))} horizontal />
      <Chart title="Performance by Content Type" subtitle="Average views per post with view data." points={averageGroups(pool, p => p.contentType || "Other").sort((a, b) => (b.value ?? -1) - (a.value ?? -1))} horizontal />
      <Chart title="Average Views by Weekday" subtitle={`Actual publication weekday · ${timeZone}.`} points={fill(weekdays, days)} />
      <Chart title="Average Views by Posting Hour" subtitle={`Actual publication hour (00–23) · ${timeZone}.`} points={fill(Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")), hours)} />
      <Card className="p-4"><h2 className="truncate text-sm font-bold">Top Posts</h2><p className="chart-subtitle">Ranked by current views within this selection.</p><ol className="analysis-top">{sortPosts(pool, "views", indices).slice(0, 5).map(p => <li key={p.id}><div>{preview(p)}<small><PlatformIcon platform={p.platform} /> {platformName(p.platform)} · {p.contentType}</small></div><strong>{number(metric(p, "views"))}<small>views</small></strong></li>)}</ol>{!pool.length && <p className="analysis-empty-chart">No posts to rank.</p>}</Card>
    </div>
    <Card className="p-4"><h2 className="truncate text-sm font-bold">Platform + Content Type</h2><p className="chart-subtitle">Cohorts use the same filters. Engagement averages include available metrics{summary.partial ? " · partial coverage" : ""}.</p><div className="analysis-table-wrap"><table className="analysis-table"><thead><tr>{["Platform", "Content Type", "Posts", "Total Views", "Avg Views", "Median Views", "Avg Engagement", "Engagement Rate"].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{groups.map(g => <tr key={g.key}><td>{platformName(g.platform)}</td><td>{g.contentType}</td><td>{g.count}</td><td>{number(g.views.total)}</td><td>{number(g.avgViews, 1)}</td><td>{number(g.medianViews, 1)}</td><td>{number(g.avgEngagement, 1)}{g.partial && <small className="analysis-partial">partial</small>}</td><td>{percent(g.rate)}{g.partial && <small className="analysis-partial">partial</small>}</td></tr>)}</tbody></table></div>{!groups.length && <p className="analysis-empty-chart">No cohorts in this selection.</p>}</Card>
    <Card className="analysis-detail mt-4 p-4"><div className="analysis-table-head"><h2 className="truncate text-sm font-bold">Post Performance</h2><Select value={sort} onValueChange={(value) => { setSort(value as Sort); setPage(1); }}><SelectTrigger aria-label="Sort posts by" size="sm" className="w-auto min-w-48"><span className="text-muted-foreground">Sort:</span><SelectValue /></SelectTrigger><SelectContent>{SORT_OPTIONS.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div><p className="chart-subtitle">Performance Index = views / cohort median. Requires {MIN_COHORT_SIZE}+ posts with view data and a nonzero median. N/A sorts after numeric values.</p>
      <div className="analysis-table-wrap"><table className="analysis-table analysis-post-table"><thead><tr>{["Post", "Platform", "Content Type", "Published At", "Views", likesLabel, "Comments", "Shares", "Engagement Rate", "Performance Index"].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{sorted.slice((currentPage - 1) * 25, currentPage * 25).map(p => {
        const index = indices.get(p.id) ?? null, partial = (["likes", "comments", "shares"] as const).some(k => metric(p, k) === null);
        return <tr key={p.id}><td>{preview(p)}</td><td><PlatformIcon platform={p.platform} /> {platformName(p.platform)}</td><td>{p.contentType || "Other"}</td><td>{formatDate(p.publishedAt!)}</td><td>{number(metric(p, "views"))}</td><td>{number(metric(p, "likes"))}</td><td>{number(metric(p, "comments"))}</td><td>{number(metric(p, "shares"))}</td><td>{percent(engagementRate(engagement(p), metric(p, "views")))}{partial && <small className="analysis-partial">partial</small>}</td><td title={index === null ? `Requires ${MIN_COHORT_SIZE} posts with views and a nonzero cohort median` : "Relative to this filtered platform + content type cohort"}>{index === null ? "N/A" : `${number(index, 2)}x`}</td></tr>;
      })}</tbody></table></div>
      {!sorted.length && <p className="analysis-empty-chart">No posts in this selection.</p>}
      <nav aria-label="Pagination" className="mt-3 flex items-center justify-end gap-1 text-sm text-muted-foreground"><span className="mr-2 tabular-nums">{sorted.length} posts · Page {currentPage} of {pageCount}</span><Button variant="ghost" size="icon" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft aria-hidden="true" /></Button><Button variant="ghost" size="icon" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight aria-hidden="true" /></Button></nav>
    </Card>
  </div>;
}

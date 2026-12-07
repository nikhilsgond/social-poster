import { BarChart3, CalendarDays, Download, FileJson, Images, MoreHorizontal, Plus, RefreshCw, Rows3, Search } from "lucide-react";
import type { View } from "@/hooks/useAppView";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export const NAV_ITEMS: { view: View; label: string; icon: typeof CalendarDays }[] = [
  { view: "calendar", label: "Calendar", icon: CalendarDays },
  { view: "tables", label: "Posts", icon: Rows3 },
  { view: "metrics", label: "Analytics", icon: BarChart3 },
  { view: "media-upload", label: "Media", icon: Images },
];

const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";

interface AppHeaderProps {
  view: View;
  onNavigate: (view: View) => void;
  onCreate: () => void;
  onImport: () => void;
  onExport: () => void;
  onRebuildCache: () => void;
  rebuildingCache: boolean;
  onOpenPalette?: () => void;
}

export function AppHeader({ view, onNavigate, onCreate, onImport, onExport, onRebuildCache, rebuildingCache, onOpenPalette }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-header border-b border-border bg-panel/95 backdrop-blur supports-[backdrop-filter]:bg-panel/80">
      <div className="mx-auto flex max-w-[calc(var(--page-max)+2*var(--page-gutter))] flex-wrap items-center gap-x-4 gap-y-2 px-[var(--page-gutter)] py-3">
        <a href="?view=calendar" onClick={(event) => { event.preventDefault(); onNavigate("calendar"); }} className="mr-auto min-w-0 truncate text-lg font-extrabold tracking-tight md:mr-2">
          Social Planner
        </a>

        <nav aria-label="Main" className="order-last w-full md:order-none md:w-auto">
          <ul className="flex w-full gap-1 rounded-lg border border-border bg-bg p-1 md:w-auto">
            {NAV_ITEMS.map(({ view: item, label, icon: Icon }) => (
              <li key={item} className="flex-1 md:flex-none">
                <a
                  href={`?view=${item}`}
                  aria-current={view === item ? "page" : undefined}
                  onClick={(event) => { event.preventDefault(); onNavigate(item); }}
                  className={cn(
                    "nav-link flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2 text-xs min-[380px]:px-3 min-[380px]:text-sm font-semibold text-muted-foreground transition-[background-color,color,transform] duration-micro ease-out active:scale-[.96] pointer-coarse:h-10",
                    "hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring outline-none",
                    view === item && "bg-primary text-primary-foreground hover:text-primary-foreground",
                  )}
                >
                  <Icon className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
                  <span>{label}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2 md:ml-auto">
          {onOpenPalette && <Button variant="secondary" className="hidden w-56 justify-start text-muted-foreground lg:inline-flex" onClick={onOpenPalette}>
            <Search aria-hidden="true" />Search or jump to…
            <kbd className="ml-auto rounded-sm border border-border px-1.5 text-2xs font-semibold">{MOD} K</kbd>
          </Button>}
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label="More actions"><MoreHorizontal aria-hidden="true" /></Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>More actions</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end">
              {onOpenPalette && <DropdownMenuItem onSelect={onOpenPalette} className="lg:hidden"><Search />Search or jump to…<DropdownMenuShortcut>{MOD} K</DropdownMenuShortcut></DropdownMenuItem>}
              <DropdownMenuItem onSelect={onImport}><FileJson />Import from JSON</DropdownMenuItem>
              <DropdownMenuItem onSelect={onExport}><Download />Export posts</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onRebuildCache} disabled={rebuildingCache}><RefreshCw className={rebuildingCache ? "animate-spin" : undefined} />{rebuildingCache ? "Rebuilding cache…" : "Rebuild posts cache"}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button onClick={onCreate} className="launch-dip" aria-label="Create post"><Plus aria-hidden="true" /><span className="max-[379px]:hidden">Create post</span></Button>
            </TooltipTrigger>
            <TooltipContent>New post <kbd className="ml-1 font-semibold">N</kbd></TooltipContent>
          </Tooltip>
        </div>
      </div>
    </header>
  );
}

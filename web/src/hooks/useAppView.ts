import { useCallback, useEffect, useState } from "react";

export type View = "calendar" | "tables" | "metrics" | "media-upload";
const VIEWS: View[] = ["calendar", "tables", "metrics", "media-upload"];

export function viewFromUrl(): View {
  const value = new URLSearchParams(window.location.search).get("view");
  return VIEWS.includes(value as View) ? (value as View) : "calendar";
}

/**
 * The current view, kept in ?view= with a history entry per switch so
 * Back/Forward move between views (the app has no router).
 */
export function useAppView() {
  const [view, setView] = useState<View>(viewFromUrl);

  useEffect(() => {
    const onPop = () => setView(viewFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((next: View) => {
    setView((current) => {
      if (current !== next) {
        const params = new URLSearchParams(window.location.search);
        params.set("view", next);
        params.delete("page");
        window.history.pushState(null, "", `${window.location.pathname}?${params}`);
      }
      return next;
    });
  }, []);

  return [view, navigate] as const;
}

import { useEffect, useState } from "react";

export type Page = "overview" | "data" | "train" | "test" | "results" | "history";

export interface Route {
  page: Page;
  /** Solo per `results`: id di un'esecuzione salvata (`#/results/12`). */
  runId: number | null;
}

export const PAGES: { page: Page; label: string; path: string }[] = [
  { page: "overview", label: "Overview", path: "" },
  { page: "data", label: "Dataset", path: "data" },
  { page: "train", label: "Train", path: "train" },
  { page: "test", label: "Test", path: "test" },
  { page: "results", label: "Results", path: "results" },
  { page: "history", label: "History", path: "history" },
];

/** `#/results/12` -> { page: "results", runId: 12 }; qualsiasi percorso sconosciuto -> overview. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, "").split("?")[0].replace(/\/+$/, "");
  const [segment, arg] = path.split("/");
  const found = PAGES.find((p) => p.path === segment && p.path !== "");
  if (!found) return { page: "overview", runId: null };
  const id = Number(arg);
  const runId = found.page === "results" && Number.isInteger(id) && id > 0 ? id : null;
  return { page: found.page, runId };
}

export function routeHref(page: Page, runId?: number | null): string {
  const base = PAGES.find((p) => p.page === page)!.path;
  const suffix = page === "results" && runId ? `/${runId}` : "";
  return `#/${base}${suffix}`;
}

/** Vecchi link `/?run=12`: restituisce l'hash equivalente (o null se non applicabile). */
export function legacyRunHash(search: string, hash: string): string | null {
  if (hash && hash !== "#") return null;
  const id = Number(new URLSearchParams(search).get("run"));
  return Number.isInteger(id) && id > 0 ? routeHref("results", id) : null;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export function navigate(href: string) {
  window.location.hash = href;
}

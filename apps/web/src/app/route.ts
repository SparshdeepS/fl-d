import { useCallback, useEffect, useState } from "react";
import { findZone } from "../features/earth/zones";

/**
 * Hash routes:  /, #/         Houston flood simulator landing
 *               #/hospital    Saved trip, /flooded for the detour and /clear-drains
 *                             to compare drainage. Append /storm, /impact or /relief to edit.
 *               #/simulate    Area chooser (legacy #/atlas redirects here)
 *               #/earth       Legacy link to the scrolling landing page
 *               #/zone/<id>   Full interactive simulator for the selected area
 */
export type HospitalTool = "storm" | "impact" | "relief";
export type TripView = "dry" | "flooded" | "clear-drains";
export type Route = { name: "choose" } | { name: "landing" } | { name: "zone"; zoneId: string }
  | { name: "hospital"; view: TripView }
  | { name: "hospital"; view: HospitalTool; clearDrains?: true };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "").replace(/\/+$/, "");
  if (path === "" || path === "/") return { name: "landing" };
  if (path === "/earth") return { name: "landing" };
  if (path === "/simulate" || path === "/atlas") return { name: "choose" };
  if (path === "/hospital") return { name: "hospital", view: "dry" };
  if (path === "/hospital/flooded") return { name: "hospital", view: "flooded" };
  if (path === "/hospital/clear-drains") return { name: "hospital", view: "clear-drains" };
  for (const view of ["storm", "impact", "relief"] as const) {
    if (path === `/hospital/${view}`) return { name: "hospital", view };
    if (path === `/hospital/clear-drains/${view}`) return { name: "hospital", view, clearDrains: true };
  }
  const match = /^\/zone\/([a-z0-9-]+)$/.exec(path);
  if (match && findZone(match[1])) return { name: "zone", zoneId: match[1] };
  return { name: "landing" };
}

export function routeHash(route: Route): string {
  if (route.name === "choose") return "#/simulate";
  if (route.name === "landing") return "#/";
  if (route.name === "zone") return `#/zone/${route.zoneId}`;
  if (route.name === "hospital") {
    if (route.view === "dry") return "#/hospital";
    if ("clearDrains" in route && route.clearDrains) return `#/hospital/clear-drains/${route.view}`;
    return `#/hospital/${route.view}`;
  }
  return "#/";
}

export function useHashRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const navigate = useCallback((next: Route) => {
    const hash = routeHash(next);
    if (window.location.hash !== hash) window.location.hash = hash;
    else setRoute(next);
  }, []);
  return [route, navigate];
}

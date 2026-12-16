import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findZone } from "../earth/zones";
import trip from "../landing/hospital.json";
import { SimulatorHost } from "./SimulatorHost";

const zone = findZone(trip.region)!;
const props = { zone, onHome: vi.fn(), onExit: vi.fn(), onZoneChange: vi.fn() };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("opening an interactive map", () => {
  it("keeps the trip clickable when the simulator is unavailable", () => {
    vi.stubGlobal("window", { location: { origin: "https://example.test" } });
    vi.stubEnv("VITE_SIMULATOR_URL", "");
    const page = renderToStaticMarkup(<SimulatorHost {...props} />);
    expect(page).toContain("Offline example");
    expect(page).toContain('href="#/hospital"');
    expect(page).not.toContain("<iframe");
  });

  it("includes only the requested tool and its catalog IDs on hospital links", () => {
    vi.stubGlobal("window", { location: { origin: "https://example.test" } });
    vi.stubEnv("VITE_SIMULATOR_URL", "/simulator/");
    for (const tool of ["storm", "impact", "relief", undefined] as const) {
      const html = renderToStaticMarkup(<SimulatorHost {...props} hospitalTool={tool} />);
      const src = html.match(/<iframe[^>]* src="([^"]+)"/)?.[1];
      const url = new URL(src!.replaceAll("&amp;", "&"));
      expect(url.origin).toBe("https://example.test");
      expect(url.searchParams.get("zone")).toBe(zone.id);
      expect(url.searchParams.get("panel")).toBe(tool ?? null);
      for (const key of ["preset", "vehicle", "hospital", "dest"] as const)
        expect(url.searchParams.get(key)).toBe(tool ? trip[key] : null);
      expect(url.searchParams.has("rain")).toBe(false);
    }
  });
});

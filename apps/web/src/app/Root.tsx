import { useEffect, useRef } from "react";
import { findZone } from "../features/earth/zones";
import { SimulatorHost } from "../features/simulator/SimulatorHost";
import Landing from "../features/landing/Landing";
import hospital from "../features/landing/hospital.json";
import { useHashRoute, type TripView } from "./route";

export function Root() {
  const [route, navigate] = useHashRoute();
  const view = route.name === "hospital" ? route.view : undefined;
  const trip = view === "dry" || view === "flooded" || view === "clear-drains" ? view : undefined;
  const tool = view === "storm" || view === "impact" || view === "relief" ? view : undefined;
  const clearDrains = "clearDrains" in route && route.clearDrains;
  const zone = tool ? findZone(hospital.region) : route.name === "zone" ? findZone(route.zoneId) : undefined;
  // Keep the comparison underneath the chooser so cancelling preserves the
  // selected scenario, expanded explanation and scroll position.
  const previousTrip = useRef<TripView | undefined>(undefined);
  useEffect(() => {
    if (route.name !== "choose") previousTrip.current = trip;
    document.title = `${zone?.name ?? (route.name === "hospital" ? "Hospital trip" : "Houston flood simulation")} · flŭd`;
  }, [route.name, trip, zone]);
  if (zone) return <SimulatorHost key={zone.id} zone={zone} hospitalTool={tool} clearDrains={clearDrains}
    onExit={() => navigate(tool ? { name: "hospital", view: clearDrains ? "clear-drains" : "flooded" } : { name: "landing" })}
    onHome={() => navigate({ name: "landing" })}
    onZoneChange={zoneId => navigate({ name: "zone", zoneId })} />;
  const savedView = route.name === "choose" ? previousTrip.current : trip;
  return <Landing trip={savedView} chooseArea={route.name === "choose"}
    onCloseChooser={() => navigate(savedView ? { name: "hospital", view: savedView } : { name: "landing" })} />;
}

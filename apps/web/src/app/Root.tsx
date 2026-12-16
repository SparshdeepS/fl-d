import { useEffect } from "react";
import { findZone } from "../features/earth/zones";
import { SimulatorHost } from "../features/simulator/SimulatorHost";
import Landing from "../features/landing/Landing";
import hospital from "../features/landing/hospital.json";
import { useHashRoute } from "./route";

export function Root() {
  const [route, navigate] = useHashRoute();
  const view = route.name === "hospital" ? route.view : undefined;
  const tool = view === "dry" || view === "flooded" ? undefined : view;
  const zone = tool ? findZone(hospital.region) : route.name === "zone" ? findZone(route.zoneId) : undefined;
  useEffect(() => {
    document.title = `${zone?.name ?? (route.name === "hospital" ? "Hospital trip" : "Houston flood simulation")} · flŭd`;
  }, [route.name, zone]);
  if (zone) return <SimulatorHost key={zone.id} zone={zone} hospitalTool={tool}
    onExit={() => navigate(tool ? { name: "hospital", view: "flooded" } : { name: "landing" })}
    onHome={() => navigate({ name: "landing" })}
    onZoneChange={zoneId => navigate({ name: "zone", zoneId })} />;
  return <Landing trip={view === "dry" || view === "flooded" ? view : undefined}
    chooseArea={route.name === "choose"} onCloseChooser={() => navigate({ name: "landing" })} />;
}

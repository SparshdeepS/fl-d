import { HOUSTON_ARCHIVE_LAYERS } from "./archiveLayers";
import { regionBBox, type Region } from "./zones";

// Offset the labels, never the study bounds. The three inner-city areas are
// too close together to put touch targets directly over their centers.
const callouts: Record<string, [string, number, number]> = {
  "downtown-buffalo-bayou": ["Downtown", -64, -70],
  "medical-center-brays": ["Medical Center", 60, 58],
  "meyerland": ["Meyerland", -45, 46],
  "ship-channel": ["Ship Channel", 20, -82],
  "kingwood-lake-houston": ["Kingwood", -112, -32],
};

/** WGS84 index diagram. Letter keys correspond to the study-zone list. */
export function RegionInset({
  region,
  highlighted,
  zoneHref,
  onPreview,
}: {
  region: Region;
  highlighted: string | null;
  zoneHref?: (zoneId: string) => string;
  onPreview?: (zoneId: string) => void;
}) {
  const [west, south, east, north] = regionBBox(region);
  const midLat = (south + north) / 2;
  const lonScale = Math.cos((midLat * Math.PI) / 180);
  const [cx, cy, width, height] = zoneHref ? [296, 266, 370, 370] : [160, 78, 252, 132];
  const scale = Math.min(width / ((east - west) * lonScale), height / (north - south));
  const x = (lon: number) => cx + (lon - (east + west) / 2) * scale * lonScale;
  const y = (lat: number) => cy - (lat - midLat) * scale;
  const { url, bounds } = HOUSTON_ARCHIVE_LAYERS[0];
  return (
    <figure className="region-inset">
      <svg
        viewBox={zoneHref ? "0 0 560 560" : "0 0 320 156"}
        role={zoneHref ? "group" : "img"}
        aria-label="Houston study areas. Letters correspond to the area list."
      >
        <image
          href={url}
          x={x(bounds[0])}
          y={y(bounds[3])}
          width={x(bounds[2]) - x(bounds[0])}
          height={y(bounds[1]) - y(bounds[3])}
          preserveAspectRatio="none"
        />
        {region.zones.map((zone, i) => {
          const [w, s, e, n] = zone.bbox;
          const key = String.fromCharCode(65 + i);
          const [name, dx, dy] = callouts[zone.id] ?? [zone.name, 0, -48];
          const marker = (
            <g className={highlighted === zone.id ? "index-hot" : ""}>
              <rect className="index-box" x={x(w)} y={y(n)} width={x(e) - x(w)} height={y(s) - y(n)} />
              <g transform={`translate(${x((w + e) / 2)} ${y((s + n) / 2)})`}>
                {zoneHref ? <>
                  <path className="index-line" d={`M0 0 L${dx} ${dy}`} />
                  <circle className="index-point" r="4" />
                  <g transform={`translate(${dx} ${dy})`}>
                    <circle className="index-hit" r="25" fill="transparent" />
                    <circle className="index-badge" r="17" />
                    <text className="index-key" textAnchor="middle" dominantBaseline="central">{key}</text>
                    <text className="index-label" x={dx < 0 ? -26 : 26} textAnchor={dx < 0 ? "end" : "start"} dominantBaseline="central">{name}</text>
                  </g>
                </> : <text textAnchor="middle" dominantBaseline="central">{key}</text>}
              </g>
            </g>
          );
          return zoneHref ? (
            <a key={zone.id} href={zoneHref(zone.id)} aria-label={`Open ${zone.name} on the map`}
              onFocus={() => onPreview?.(zone.id)} onMouseEnter={() => onPreview?.(zone.id)}>
              {marker}
            </a>
          ) : <g key={zone.id}>{marker}</g>;
        })}
        {!zoneHref && <>
          <path className="index-north" d="M15 32V15m-4 6 4-6 4 6" />
          <text className="index-n" x="15" y="44" textAnchor="middle">N</text>
        </>}
      </svg>
      {zoneHref && <span className="area-compass" aria-label="North is up">
        N<svg viewBox="0 0 20 26" aria-hidden="true"><path fill="currentColor" d="M10 1 19 24 10 18 1 24Z" /><path fill="#516c82" d="M10 1 10 18 1 24Z" /></svg>
      </span>}
      <figcaption>USDA / USGS aerial reference</figcaption>
    </figure>
  );
}

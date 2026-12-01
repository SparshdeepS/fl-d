/** "Check my home": pure helpers for one building's modeled flood risk. */

export type RiskLevel = 'dry' | 'minor' | 'flooded' | 'deep'

/**
 * Risk band for a modeled water depth: dry < 5 cm ≤ minor ≤ 15 cm < flooded ≤ 50 cm < deep.
 * The 15 and 50 cm edges match FLOODED_CM / DEEP_CM in lib/relief.ts (strictly greater than).
 */
export function riskLevel(depthCm: number): RiskLevel {
  if (!(depthCm >= 5)) return 'dry'
  if (depthCm <= 15) return 'minor'
  if (depthCm <= 50) return 'flooded'
  return 'deep'
}

export const cmToInches = (cm: number) => cm / 2.54

/**
 * Footprint centroid (vertex average, closing vertex excluded) for each building in a
 * flat [lon, lat, z, ...] position buffer split by startIndices (length = count + 1).
 */
export function buildingCentroids(positions: ArrayLike<number>, startIndices: ArrayLike<number>, count: number): Float64Array {
  const out = new Float64Array(count * 2)
  for (let i = 0; i < count; i++) {
    const start = startIndices[i]
    let end = startIndices[i + 1]
    if (end - start > 1 && positions[start * 3] === positions[(end - 1) * 3] && positions[start * 3 + 1] === positions[(end - 1) * 3 + 1]) end -= 1
    let x = 0, y = 0
    for (let v = start; v < end; v++) { x += positions[v * 3]; y += positions[v * 3 + 1] }
    const n = Math.max(1, end - start)
    out[i * 2] = x / n
    out[i * 2 + 1] = y / n
  }
  return out
}

/** Index of the building whose centroid is nearest [lon, lat] (latitude-corrected), or -1 if none. */
export function nearestBuilding(centroids: Float64Array, [lon, lat]: [number, number]): number {
  const k = Math.cos((lat * Math.PI) / 180)
  let best = -1, bestD = Infinity
  for (let i = 0; i < centroids.length / 2; i++) {
    const dx = (centroids[i * 2] - lon) * k
    const dy = centroids[i * 2 + 1] - lat
    const d = dx * dx + dy * dy
    if (d < bestD) { bestD = d; best = i }
  }
  return best
}

/** Footprint ring of building i as [lon, lat] pairs. */
export function buildingRing(positions: ArrayLike<number>, startIndices: ArrayLike<number>, i: number): [number, number][] {
  const ring: [number, number][] = []
  for (let v = startIndices[i]; v < startIndices[i + 1]; v++) ring.push([positions[v * 3], positions[v * 3 + 1]])
  return ring
}

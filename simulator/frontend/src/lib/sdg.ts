/** SDG 11.5 figures from tract needs: shared by the SDG card and the drains-clear comparison. */
import type { Needs, ReliefTract } from './relief'

export const HIGH_SVI = 0.75

export type SdgFigures = {
  /** Estimated residents in flooded homes. */
  affected: number
  /** SDG 11.5.1: affected per 100,000 residents, rounded; null without population. */
  per100k: number | null
  /** Share of flooded residents (tracts with an SVI) living in tracts with SVI ≥ HIGH_SVI. */
  vulnFloodShare: number | null
  /** Those tracts' share of population (tracts with an SVI). */
  vulnPopShare: number | null
}

/** Modeled buildings in each tract (tract index per building, -1 = none). */
export function tractBuildingCounts(assign: ArrayLike<number>, tractCount: number): Uint32Array {
  const counts = new Uint32Array(tractCount)
  for (let i = 0; i < assign.length; i++) if (assign[i] >= 0) counts[assign[i]] += 1
  return counts
}

/**
 * SDG 11.5 figures. With `buildingCounts`, tracts that contain no modeled building are left out:
 * the model can't say whether their residents are affected, so they'd only dilute the rate.
 */
export function sdgFigures(tracts: Pick<ReliefTract, 'population' | 'svi'>[], needs: Pick<Needs, 'flooded'>[],
  buildingCounts?: ArrayLike<number>): SdgFigures {
  let pop = 0, affected = 0, vFlood = 0, kFlood = 0, vPop = 0, kPop = 0
  tracts.forEach((t, i) => {
    if (buildingCounts && !buildingCounts[i]) return
    const flooded = needs[i]?.flooded ?? 0
    pop += t.population
    affected += flooded
    if (t.svi === null) return
    kFlood += flooded
    kPop += t.population
    if (t.svi >= HIGH_SVI) { vFlood += flooded; vPop += t.population }
  })
  return {
    affected,
    per100k: pop > 0 ? Math.round((affected / pop) * 100000) : null,
    vulnFloodShare: kFlood > 0 ? vFlood / kFlood : null,
    vulnPopShare: kPop > 0 ? vPop / kPop : null,
  }
}

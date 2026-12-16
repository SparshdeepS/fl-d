import { CloudRain, Sun } from 'lucide-react'
import type { RouteComparison, RouteGeom } from '../lib/api'
import { useLang } from '../lib/i18n'
import { tripTime } from '../lib/routeSelection'

type Props = {
  route: RouteComparison
  dry: boolean
  clearDrains: boolean
  onSelect: (dry: boolean) => void
  updating: boolean
}

export default function TripComparison({ route, dry, clearDrains, onSelect, updating }: Props) {
  const { t } = useLang()
  const duration = (path: RouteGeom | null) => path ? tripTime(path.time_s) : t.noPath
  const change = !route.dry ? t.noBaseline : !route.current ? t.cutOffTrip
    : route.delay_s && route.delay_s > 3 ? t.tripDelay(tripTime(route.delay_s)) : t.tripUnchanged

  return <section className="sim-trip" aria-label={t.impRoute}>
    <div>
      <button type="button" aria-pressed={dry} onClick={() => onSelect(true)}>
        <Sun size={16} aria-hidden="true" />{t.tripDry}<strong>{duration(route.dry)}</strong>
      </button>
      <button type="button" data-clear={clearDrains} aria-pressed={!dry} onClick={() => onSelect(false)}>
        <CloudRain size={16} aria-hidden="true" />{clearDrains ? t.tripClear : t.tripStorm}<strong>{duration(route.current)}</strong>
      </button>
    </div>
    <p role="status">{updating ? t.impCalculating : change}</p>
  </section>
}
